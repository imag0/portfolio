"use client";

import { useEffect, useRef, useState } from "react";
import type { Dictionary } from "./content";
import { closest, distance, DURATION, heading, LIMIT, other, own, STEP, type Mode, type Point } from "./crossing";
import { MILE, type Locale } from "./i18n";
import { BARS, Timeline } from "./Timeline";

const UNIT = 100;
const WEST = -0.45;
const NORTH = 3.35;
const WIDTH = 470;
const HEIGHT = 380;
const PLAY_SECONDS = 14;

const px = ([x, y]: Point): Point => [(x - WEST) * UNIT, (NORTH - y) * UNIT];
const line = (points: Point[]) => points.map((point) => px(point).map((v) => v.toFixed(1)).join(",")).join(" ");
const place = (point: Point, turn: number) => `translate(${px(point).map((v) => v.toFixed(1)).join(" ")}) rotate(${turn.toFixed(1)})`;
/** The distance between the ships through the whole meeting, for both choices on one scale. */
const APART = Object.fromEntries((["hold", "follow"] as const).map((mode) => {
  const top = distance(own.hold[0], other[0]);
  return [mode, Array.from({ length: BARS }, (_, i) => {
    const step = Math.round(((i + 0.5) * (own.hold.length - 1)) / BARS);
    const miles = distance(own[mode][step], other[step]);
    return { height: miles / top, alarm: miles < LIMIT };
  })];
})) as Record<Mode, { height: number; alarm: boolean }[]>;
const LIMIT_HEIGHT = LIMIT / distance(own.hold[0], other[0]);
const HULL = "M0-11C3.4-7 4-3 4 1V9H-4V1C-4-3-3.4-7 0-11Z";

export function Encounter({ copy, locale }: { copy: Dictionary["nereus"]["encounter"]; locale: Locale }) {
  const [mode, setMode] = useState<Mode>("follow");
  const [time, setTime] = useState(420);
  const [playing, setPlaying] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  // Start once, when the chart first comes into view.
  useEffect(() => {
    const element = root.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || started.current) return;
      started.current = true;
      setTime(0);
      setPlaying(true);
    }, { threshold: 0.5 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const passed = (Math.max(0, now - last) / 1000) * (DURATION / PLAY_SECONDS);
      last = now;
      setTime((value) => Math.min(DURATION, value + passed));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const finished = time >= DURATION;
  const running = playing && !finished;
  const step = Math.min(DURATION / STEP, Math.round(time / STEP));
  const track = own[mode];
  const ship = track[step];
  const target = other[step];
  const apart = distance(ship, target);
  const nearest = closest[mode];
  const gap: [Point, Point] = [track[nearest], other[nearest]];
  const inside = apart < LIMIT;

  const miles = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const unit = MILE[locale];
  const clock = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, "0")}`;
  const [gx, gy] = px([(gap[0][0] + gap[1][0]) / 2, (gap[0][1] + gap[1][1]) / 2]);

  const choose = (next: Mode) => {
    started.current = true;
    setMode(next);
    if (finished) setTime(0);
    setPlaying(true);
  };
  const toggle = () => {
    started.current = true;
    if (finished) setTime(0);
    setPlaying(!running);
  };

  return (
    <div className="encounter" ref={root}>
      <div className="chart">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={copy.chartLabel}>
          <g className="grid">
            {[0, 1, 2, 3, 4].map((x) => <path key={x} d={`M${(x - WEST) * UNIT} 0V${HEIGHT}`} />)}
            {[0, 1, 2, 3].map((y) => <path key={y} d={`M0 ${(NORTH - y) * UNIT}H${WIDTH}`} />)}
          </g>
          <polyline className="future" points={line(other)} />
          <polyline className={mode === "hold" ? "future" : "future faint"} points={line(own.hold)} />
          {mode === "follow" && <polyline className="advice" points={line(own.follow)} />}
          <polyline className="past" points={line(other.slice(0, step + 1))} />
          <polyline className="past" points={line(track.slice(0, step + 1))} />
          {step >= nearest && (
            <g className="gap">
              <polyline points={line(gap)} />
              <text x={gx + 7} y={gy + 4}>{miles.format(distance(...gap))} {unit}</text>
            </g>
          )}
          <circle className={inside ? "limit is-inside" : "limit"} cx={px(ship)[0]} cy={px(ship)[1]} r={LIMIT * UNIT} />
          <path className="hull" d={HULL} transform={place(target, 270)} />
          <path className="hull own" d={HULL} transform={place(ship, heading(mode, time))} />
          <text className="name" x={px(target)[0]} y={px(target)[1] - 15} textAnchor={step > 150 ? "start" : "end"} dx={step > 150 ? 0 : 14}>{copy.other}</text>
          <text className="name" x={px(ship)[0] + (step < 40 ? 16 : 0)} y={px(ship)[1] + 26} textAnchor={step < 40 ? "start" : "middle"}>{copy.own}</text>
        </svg>
        <p className="key"><span aria-hidden="true" /> {copy.limit}</p>
      </div>

      <div className="panel">
        <div className="choice" role="group" aria-label={copy.choose}>
          <button type="button" aria-pressed={mode === "hold"} onClick={() => choose("hold")}>{copy.hold}</button>
          <button type="button" aria-pressed={mode === "follow"} onClick={() => choose("follow")}>{copy.follow}</button>
        </div>
        <dl>
          <div className="lead"><dt>{copy.closest}</dt><dd>{miles.format(distance(...gap))} <small>{unit}</small></dd></div>
          <div><dt>{copy.distance}</dt><dd>{miles.format(apart)} <small>{unit}</small></dd></div>
          <div><dt>{copy.heading}</dt><dd>{String(Math.round(heading(mode, time))).padStart(3, "0")}°</dd></div>
          <div><dt>{copy.time}</dt><dd>{clock} <small>{copy.minutes}</small></dd></div>
        </dl>
        <Timeline bars={APART[mode]} limit={LIMIT_HEIGHT} caption={copy.apart} value={Math.round(time / STEP) * STEP} max={DURATION} step={STEP}
          label={copy.time} valueText={`${clock} ${copy.minutes}`} turn={(heading(mode, time) - heading(mode, 0)) * 4}
          onSeek={(to) => { started.current = true; setPlaying(false); setTime(to); }} />
        <div className="buttons">
          <button type="button" onClick={toggle}>{running ? copy.pause : copy.play}</button>
        </div>
      </div>
    </div>
  );
}
