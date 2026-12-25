"use client";

import { ALLEY_PATHS, CELLS, DISTRICTS, RING_PATH, RING_SIZE, SPOTS } from "../board";
import { COLORS } from "../content";
import type { PublicView } from "../view";

/** Карта города на телефоне: та же форма, что на планшете. Свою фигурку видно сразу, клетки, куда можно пойти, пронумерованы. */

const line = (path: [number, number][], close = false) => `${path.map(([x, z], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${z.toFixed(1)}`).join("")}${close ? "Z" : ""}`;
const RING = line(RING_PATH, true);
const ALLEYS = ALLEY_PATHS.map((p) => line(p));
const MARKS: Record<string, [string, string, string]> = {
  start: ["С", "#ffd23e", "#14161a"], event: ["?", "#2f7fd0", "#ffffff"], transport: ["Т", "#3d4650", "#ffffff"], shark: ["%", "#2c6b3c", "#ffffff"], fbi: ["Ф", "#1d2f45", "#ffffff"], casino: ["К", "#ffd23e", "#14161a"], races: ["И", "#b8433a", "#ffffff"], job: ["Д", "#ff9d3c", "#14161a"],
};

export type Target = { cell: number; label: string };

export function CityMap({ view, id, targets = [] }: { view: PublicView; id: number; targets?: Target[] }) {
  const owner = (cell: number) => view.players.find((p) => p.cells.includes(cell));
  const me = view.players.find((p) => p.id === id)!;
  const crowd = new Map<number, number>();
  const [mx, mz] = SPOTS[me.at];
  // подпись не должна вылезать за край карты
  const tag: [number, number] = [Math.min(19.5, Math.max(-19.5, mx)), mz < -8 ? mz + 5.1 : mz - 4.2];
  return (
    <svg className="map" viewBox="-26.5 -17.5 53 35.5" role="img" aria-label={`Ты стоишь на клетке «${CELLS[me.at].name}»`}>
      {ALLEYS.map((d) => (
        <path key={d} d={d} fill="none" stroke="#b9aea0" strokeWidth={1.5} strokeDasharray="1.2 .7" />
      ))}
      <path d={RING} fill="none" stroke="#aeb8c0" strokeWidth={2.1} strokeLinejoin="round" />
      {CELLS.map((c) => {
        const [x, z] = SPOTS[c.id];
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
        const [x, z] = SPOTS[p.at];
        const n = crowd.get(p.at) ?? 0;
        crowd.set(p.at, n + 1);
        return <image key={p.id} href={`/delo/${p.piece}-${p.color}.webp`} x={x - 1.9 + n * 1.5} y={z - 2.9} width={3.8} height={3.8} />;
      })}
      {view.van && (
        <g>
          <rect x={SPOTS[view.van.at][0] - 2.7} y={SPOTS[view.van.at][1] - 1.35} width={5.4} height={2.7} rx={0.7} fill="#0b6b3a" stroke="#ffd23e" strokeWidth={0.45} />
          <text x={SPOTS[view.van.at][0]} y={SPOTS[view.van.at][1] + 0.72} textAnchor="middle" fontSize={2} fontWeight={900} fill="#ffffff">
            ${view.van.cash}
          </text>
        </g>
      )}
      {targets.map((t) => {
        const [x, z] = SPOTS[t.cell];
        return (
          <g key={t.label + t.cell}>
            <circle cx={x} cy={z} r={2.05} fill="#14161a" stroke="#ffffff" strokeWidth={0.45} />
            <text x={x} y={z + 1.02} textAnchor="middle" fontSize={t.label.length > 1 ? 2.5 : 2.9} fontWeight={900} fill="#ffffff">
              {t.label}
            </text>
          </g>
        );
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
