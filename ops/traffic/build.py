#!/usr/bin/env python3
"""
Writes public/data/traffic.json, the recording behind the traffic chart on /nereus.

    python3 ops/traffic/build.py RECORDING --nereus ../Nereus-RT --start "2017-07-05 16:20" --box 11.80 57.645 11.915 57.70

RECORDING is a day from the Danish Maritime Authority (the .csv from their AIS archive) or a GeoPackage with the same columns.
The predictions come from the Nereus RT predictor, compiled here from --nereus. Each one uses only reports received before
the moment it is made. Names and MMSI numbers are left out. Needs numpy, pandas and g++.
"""
import argparse
import json
import pathlib
import sqlite3
import struct
import subprocess
import tempfile

import numpy as np
import pandas as pd

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parents[1] / "public/data/traffic.json"
STEP = 10
HORIZONS = [30, 60, 90, 120]
KNOT = 1852 / 3600
MAX_GAP = 75          # seconds without a report before a track is cut
TURN_WINDOW = 30      # seconds of course history behind the turn rate
MOVING = 3            # knots
KINDS = {"passenger": "passenger", "hsc": "passenger", "cargo": "cargo", "tanker": "tanker", "tug": "tug", "towing": "tug",
         "pilot": "pilot", "sailing": "yacht", "pleasure": "yacht", "fishing": "fishing"}


def read(path):
    if path.suffix == ".gpkg":
        with sqlite3.connect(path) as db:
            table = db.execute("select table_name from gpkg_contents").fetchone()[0]
            rows = pd.read_sql(f'select * from "{table}"', db)
        envelope = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}
        points = [struct.unpack_from("<dd", blob, 13 + envelope[(blob[3] >> 1) & 7]) for blob in rows.pop("geom")]
        rows["lon"], rows["lat"] = np.array(points).T
    else:
        rows = pd.read_csv(path).rename(columns={"# Timestamp": "Timestamp", "Latitude": "lat", "Longitude": "lon", "Ship type": "ShipType"})
    rows["time"] = pd.to_datetime(rows["Timestamp"], dayfirst=True)
    return rows.dropna(subset=["lat", "lon", "SOG"]).sort_values(["MMSI", "time"]).drop_duplicates(["MMSI", "time"])


def kind_of(names):
    known = [KINDS[name.lower()] for name in names.dropna() if name.lower() in KINDS]
    return max(set(known), key=known.count) if known else "other"


def pieces(track):
    """Cuts a track wherever the ship was silent for too long."""
    cuts = np.flatnonzero(np.diff(track.t.values) > MAX_GAP) + 1
    return [track.iloc[part] for part in np.split(np.arange(len(track)), cuts)]


def simplify(points, tolerance):
    keep = np.zeros(len(points), bool)
    keep[[0, -1]] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        along = points[b] - points[a]
        inner = points[a + 1:b] - points[a]
        length = np.hypot(*along)
        off = np.abs(along[0] * inner[:, 1] - along[1] * inner[:, 0]) / length if length else np.hypot(*inner.T)
        worst = int(off.argmax())
        if off[worst] > tolerance:
            keep[a + 1 + worst] = True
            stack += [(a, a + 1 + worst), (a + 1 + worst, b)]
    return points[keep]


def states(piece, first, last):
    """What a receiver knows at each step: the newest report, carried forward to that moment."""
    t, course = piece.t.values, np.unwrap(np.radians(piece.COG.ffill().bfill().fillna(0).values))
    for moment in range(first, last + 1, STEP):
        i = np.searchsorted(t, moment, side="right") - 1
        speed = piece.SOG.values[i] * KNOT
        recent = (t <= moment) & (t > moment - TURN_WINDOW)
        turn = np.polyfit(t[recent] - moment, course[recent], 1)[0] if recent.sum() >= 3 and speed > 1 else 0.0
        run = speed * (moment - t[i])
        yield (piece.x.values[i] + run * np.sin(course[i]), piece.y.values[i] + run * np.cos(course[i]), course[i] % (2 * np.pi), speed, turn)


def predict(nereus, rows):
    sources = [str(p) for part in ("prediction", "dynamics", "inference", "core") for p in (nereus / "src" / part).glob("*.cpp")]
    with tempfile.TemporaryDirectory() as folder:
        program = f"{folder}/predict"
        subprocess.run(["g++", "-std=c++20", "-O2", f"-I{nereus}/include", str(HERE / "predict.cpp"), *sources, "-o", program], check=True)
        text = "\n".join(f"{i} " + " ".join(f"{value:.6f}" for value in row) for i, row in enumerate(rows))
        done = subprocess.run([program], input=text, capture_output=True, text=True, check=True).stdout
    return np.array([line.split()[1:] for line in done.splitlines()], float).reshape(len(rows), 120, 3)


def main():
    parse = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parse.add_argument("recording", type=pathlib.Path)
    parse.add_argument("--nereus", type=pathlib.Path, required=True)
    parse.add_argument("--start", required=True)
    parse.add_argument("--minutes", type=int, default=20)
    parse.add_argument("--box", type=float, nargs=4, metavar=("WEST", "SOUTH", "EAST", "NORTH"), required=True)
    args = parse.parse_args()

    west, south, east, north = args.box
    rows = read(args.recording)
    rows = rows[rows.lon.between(west, east) & rows.lat.between(south, north)].copy()
    # Metres east and north of the middle of the box, on the WGS 84 ellipsoid.
    middle = np.radians((south + north) / 2)
    rows["x"] = (rows.lon - (west + east) / 2) * (111412.84 * np.cos(middle) - 93.5 * np.cos(3 * middle))
    rows["y"] = (rows.lat - (south + north) / 2) * (111132.95 - 559.82 * np.cos(2 * middle))
    rows["t"] = (rows.time - pd.Timestamp(args.start)).dt.total_seconds()
    seconds, reach = args.minutes * 60, max(HORIZONS)

    ships, asked, wakes, moored = [], [], [], []
    for _, track in rows.groupby("MMSI"):
        for piece in pieces(track[track.SOG > 0.5]):
            if len(piece) > 5 and np.hypot(np.ptp(piece.x), np.ptp(piece.y)) > 300:
                wakes.append(simplify(piece[["x", "y"]].values, 12))
        near = track[track.t.between(-120, seconds + reach)]
        for piece in pieces(near) if len(near) else []:
            first = max(0, int(np.ceil(piece.t.iloc[0] / STEP)) * STEP)
            last = min(seconds + reach, int(piece.t.iloc[-1] // STEP) * STEP)
            shown = piece[piece.t.between(0, seconds)]
            if last - first < 180 or not len(shown):
                continue
            if shown.SOG.max() < MOVING:
                moored.append([shown.x.median(), shown.y.median()])
                continue
            grid = np.arange(first, last + 1, STEP)
            known = list(states(piece, first, last))
            ships.append({
                "kind": kind_of(track.ShipType), "from": first,
                "track": np.column_stack([np.interp(grid, piece.t, piece.x), np.interp(grid, piece.t, piece.y)]).round().astype(int).ravel().tolist(),
                "course": [round(np.degrees(s[2])) % 360 for s in known],
                "speed": [round(s[3] / KNOT, 1) for s in known],
            })
            asked += known

    # Moored far from every track means a wrong position or a boat ashore.
    sailed = np.vstack(wakes)
    moored = [p for p in moored if np.hypot(*(sailed - p).T).min() < 400]

    ahead = predict(args.nereus.resolve(), asked)
    at = [h - 1 for h in HORIZONS]
    inside, missed, used = np.zeros(len(HORIZONS)), [[] for _ in HORIZONS], 0
    for ship in ships:
        count = len(ship["course"])
        mine = ahead[used:used + count][:, at]
        used += count
        ship["ahead"] = mine[:, :, :2].round().astype(int).reshape(count, -1).tolist()
        track = np.array(ship["track"]).reshape(-1, 2)
        for k, h in enumerate(HORIZONS):
            later = track[h // STEP:]
            miss = np.hypot(*(mine[:len(later), k, :2] - later).T)
            missed[k] += miss.tolist()
            inside[k] += (miss <= mine[:len(later), k, 2]).sum()

    data = {
        "start": pd.Timestamp(args.start).strftime("%Y-%m-%dT%H:%M:%SZ"), "seconds": seconds, "step": STEP, "horizons": HORIZONS,
        "radius": ahead[0, at, 2].round().astype(int).tolist(),
        "bounds": [int(sailed[:, 0].min()), int(sailed[:, 1].min()), int(sailed[:, 0].max()), int(sailed[:, 1].max())],
        "ships": ships, "moored": np.array(moored).round().astype(int).tolist(),
        "wakes": [wake.round().astype(int).ravel().tolist() for wake in wakes],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, separators=(",", ":")))
    print(f"{OUT}: {OUT.stat().st_size / 1024:.0f} KB, {len(ships)} ships under way, {len(moored)} moored, {len(wakes)} tracks")
    for k, h in enumerate(HORIZONS):
        print(f"  after {h:3} s: median miss {np.median(missed[k]):.0f} m, mean {np.mean(missed[k]):.0f} m, inside the circle {inside[k] / len(missed[k]):.0%}")


if __name__ == "__main__":
    main()
