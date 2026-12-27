"use client";

import { ALLEY_PATHS, CELLS, DISTRICTS, RING_PATH, RING_SIZE, SPOTS } from "../board";
import { COLORS } from "../content";
import { HILL_ALLEYS, HILL_RETURN, HILL_ROAD, HILL_SPOTS, RIVER_X, type MapStyle, type XYZ } from "../hill";
import type { PublicView } from "../view";

/** Карта города на телефоне: та же форма, что на планшете. Свою фигурку видно сразу. */

type Flat = { box: string; spots: [number, number][]; road: string; alleys: string[]; /** фуникулёр замыкает круг */ back?: string; river?: string; /** выше этой черты подпись ставим под фигуркой */ top: number; side: number };

const line = (path: [number, number][], close = false) => `${path.map(([x, z], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${z.toFixed(1)}`).join("")}${close ? "Z" : ""}`;
/** Склон на экране телефона раздвинут по вертикали: ряды клеток не должны слипаться. */
const lay = (path: XYZ[]) => path.map(([x, , z]): [number, number] => [x, z * 1.32]);
const LAYOUTS: Record<MapStyle, Flat> = {
  ring: { box: "-26.5 -17.5 53 35.5", spots: SPOTS, road: line(RING_PATH, true), alleys: ALLEY_PATHS.map((p) => line(p)), top: -8, side: 19.5 },
  hill: { box: "-22.4 -15.4 44 30", spots: lay(HILL_SPOTS), road: line(lay(HILL_ROAD)), alleys: HILL_ALLEYS.map((p) => line(lay(p))), back: line(lay(HILL_RETURN)), river: `M${RIVER_X} -9.6V15`, top: -5, side: 18.4 },
};
const MARKS: Record<string, [string, string, string]> = {
  start: ["С", "#ffd23e", "#14161a"], event: ["?", "#2f7fd0", "#ffffff"], transport: ["П", "#3d4650", "#ffffff"], shark: ["%", "#2c6b3c", "#ffffff"], fbi: ["Ф", "#1d2f45", "#ffffff"], casino: ["К", "#ffd23e", "#14161a"], races: ["И", "#b8433a", "#ffffff"], job: ["Д", "#ff9d3c", "#14161a"],
};

export function CityMap({ view, id }: { view: PublicView; id: number }) {
  const owner = (cell: number) => view.players.find((p) => p.cells.includes(cell));
  const me = view.players.find((p) => p.id === id)!;
  const crowd = new Map<number, number>();
  const { box, spots, road, alleys, back, river, top, side } = LAYOUTS[view.style];
  const [mx, mz] = spots[me.at];
  // подпись не должна вылезать за край карты
  const tag: [number, number] = [Math.min(side, Math.max(-side, mx)), mz < top ? mz + 5.1 : mz - 4.2];
  return (
    <svg className="map" viewBox={box} role="img" aria-label={`Ты стоишь на клетке «${CELLS[me.at].name}»`}>
      {river && <path d={river} fill="none" stroke="#9fd8e6" strokeWidth={2.1} />}
      {back && <path d={back} fill="none" stroke="#c9975b" strokeWidth={0.9} strokeDasharray=".5 .5" />}
      {alleys.map((d) => (
        <path key={d} d={d} fill="none" stroke="#b9aea0" strokeWidth={1.5} strokeDasharray="1.2 .7" />
      ))}
      <path d={road} fill="none" stroke="#aeb8c0" strokeWidth={2.1} strokeLinejoin="round" />
      {CELLS.map((c) => {
        const [x, z] = spots[c.id];
        if (c.id >= RING_SIZE) return <circle key={c.id} cx={x} cy={z} r={0.75} fill="#7d7266" />;
        const boss = owner(c.id);
        const mark = MARKS[c.kind];
        return (
          <g key={c.id}>
            <circle cx={x} cy={z} r={1.36} fill={mark ? mark[1] : DISTRICTS[c.district].color} stroke={boss ? COLORS[boss.color] : "#ffffff"} strokeWidth={boss ? 0.7 : 0.3} />
            {mark && (
              <text x={x} y={z + 0.68} textAnchor="middle" fontSize={1.9} fontWeight={800} fill={mark[2]}>
                {mark[0]}
              </text>
            )}
          </g>
        );
      })}
      {view.players.map((p) => {
        if (p.id === id) return null;
        const [x, z] = spots[p.at];
        const n = crowd.get(p.at) ?? 0;
        crowd.set(p.at, n + 1);
        return <image key={p.id} href={`/delo/${p.piece}-${p.color}.webp`} x={x - 1.9 + n * 1.5} y={z - 2.9} width={3.8} height={3.8} />;
      })}
      <circle className="map-ring" cx={mx} cy={mz} r={2.6} fill="none" stroke={COLORS[me.color]} strokeWidth={0.8} />
      <image href={`/delo/${me.piece}-${me.color}.webp`} x={mx - 2.7} y={mz - 3.9} width={5.4} height={5.4} />
      <g>
        <rect x={tag[0] - 2.9} y={tag[1] - 1.5} width={5.8} height={2.8} rx={0.7} fill={COLORS[me.color]} stroke="#ffffff" strokeWidth={0.35} />
        <text x={tag[0]} y={tag[1] + 0.72} textAnchor="middle" fontSize={2.1} fontWeight={900} fill={me.color === 2 ? "#14161a" : "#ffffff"}>
          ТЫ
        </text>
      </g>
    </svg>
  );
}

/** Одна строка, которая отвечает на вопрос «где я?». */
export function Here({ view, id }: { view: PublicView; id: number }) {
  const me = view.players.find((p) => p.id === id)!;
  const cell = CELLS[me.at];
  return (
    <p className="here">
      <i style={{ background: cell.district >= 0 ? DISTRICTS[cell.district].color : (MARKS[cell.kind]?.[1] ?? "#7d7266") }} aria-hidden="true" />
      <span>
        Ты здесь: <b>{cell.name}</b>
      </span>
    </p>
  );
}
