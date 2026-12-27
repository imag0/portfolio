import { ALLEYS, RING_SIZE } from "./board";

/**
 * Новая карта (бета): город на склоне. Клетки и правила те же, что на прежнем кольце, другая только форма:
 * дорога поднимается серпантином по четырём террасам от Свалки у моря до Холма наверху, а с Холма вниз едет фуникулёр.
 * Файл без зависимостей: его читают и 3D-сцена, и карта на телефоне.
 */

/** ring и hill — один и тот же город, isles — другая доска со своими клетками. */
export type MapStyle = "ring" | "hill" | "isles";
/** Все карты: чего в списке нет, того не запоминаем. */
export const MAP_STYLES: MapStyle[] = ["ring", "hill", "isles"];
export type XYZ = [number, number, number];

/** Шаг клеток вдоль дороги. */
export const STEP = 2.86;
/** Просвет под лестницу и под реку. */
const GAP = 1.5;
export const RIVER_WIDTH = 2.1;
/** Половина ширины дороги и подпорная стена перед ней: на стене стоят ценники. */
export const HALF_ROAD = 0.74;
export const RISE = 1.5;
export const RUN = 0.9;

/** Террасы снизу вверх: глубина и высота дороги. */
export const TERRACES = [
  { z: 7.9, y: 0 },
  { z: 2.85, y: RISE },
  { z: -2.2, y: RISE * 2 },
  { z: -8.2, y: RISE * 3 },
];

const CENTER = 16.4;
/** Пристани стоят у реки, поэтому она проходит в одном и том же месте всех террас. */
export const RIVER_X = 5.5 * STEP + GAP + RIVER_WIDTH / 2 - CENTER;

/** Где вдоль террасы стоит клетка: сколько шагов, просветов и рек левее неё. */
const at = (steps: number, gaps: number, rivers: number) => steps * STEP + gaps * GAP + rivers * RIVER_WIDTH - CENTER;
const ROWS: Record<number, number>[] = [
  { 0: at(0.82, 1, 0), 1: at(2, 1, 0), 2: at(3, 1, 0), 3: at(4, 1, 0), 4: at(5, 1, 0), 5: at(6, 1, 1), 6: at(7, 1, 1), 7: at(8, 2, 1), 8: at(9, 2, 1), 9: at(10, 2, 1) },
  { 20: at(0, 0, 0), 19: at(1, 0, 0), 18: at(2, 0, 0), 17: at(3, 1, 0), 16: at(4, 1, 0), 15: at(5, 1, 0), 14: at(6, 1, 1), 13: at(7, 1, 1), 12: at(8, 2, 1), 11: at(9, 2, 1), 10: at(10, 2, 1) },
  { 21: at(0, 0, 0), 22: at(1, 0, 0), 23: at(2, 0, 0), 24: at(3, 1, 0), 25: at(4, 1, 0), 26: at(5, 1, 0), 27: at(6, 1, 1), 28: at(7, 1, 1), 29: at(8, 2, 1), 30: at(9, 2, 1) },
  { 41: at(0, 0, 0), 40: at(1, 0, 0), 39: at(2, 0, 0), 38: at(3, 0, 0), 37: at(4, 0, 0), 36: at(5, 0, 0), 35: at(6, 1, 1), 34: at(7, 1, 1), 33: at(8, 1, 1), 32: at(9, 1, 1), 31: at(10, 1, 1) },
];

/** Террасы не по линейке: весь склон слегка изгибается. */
export const wave = (x: number) => 0.42 * Math.sin(x * 0.21 + 0.5);
/** На какой угол повёрнуты дома и ценники вслед за изгибом. */
export const turnAt = (x: number) => Math.atan2(-0.42 * 0.21 * Math.cos(x * 0.21 + 0.5), 1);

/** На какой террасе клетка. */
export const terraceOf = (cell: number) => ROWS.findIndex((row) => cell in row);

const ring: XYZ[] = Array.from({ length: RING_SIZE }, (_, id) => {
  const k = terraceOf(id);
  const x = ROWS[k][id];
  return [x, TERRACES[k].y, TERRACES[k].z + wave(x)];
});

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/** Сглаженная ломаная: углы срезаны дугами. */
export function round(points: XYZ[], r = 0.8): XYZ[] {
  const path: XYZ[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [p, q, s] = [points[i - 1], points[i], points[i + 1]];
    const to = (e: XYZ): XYZ => {
      const d = Math.hypot(e[0] - q[0], e[2] - q[2]) || 1;
      const k = Math.min(0.5, r / d);
      return [mix(q[0], e[0], k), mix(q[1], e[1], k), mix(q[2], e[2], k)];
    };
    const [a, b] = [to(p), to(s)];
    for (let j = 0; j <= 6; j++) {
      const t = j / 6;
      path.push([0, 1, 2].map((n) => (1 - t) ** 2 * a[n] + 2 * t * (1 - t) * q[n] + t * t * b[n]) as XYZ);
    }
  }
  path.push(points.at(-1)!);
  return path;
}

/** Та же ломаная, но точки стоят часто: по ней плавно меняется высота. */
export function dense(path: XYZ[], gap = 0.35): XYZ[] {
  return path.flatMap((q, i) => {
    if (!i) return [q];
    const p = path[i - 1];
    const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / gap));
    return Array.from({ length: n }, (_, j) => [0, 1, 2].map((k) => mix(p[k], q[k], (j + 1) / n)) as XYZ);
  });
}

/** Дорога от Дома Семьи до Виллы: четыре террасы и три крутых поворота. */
export const HILL_ROAD: XYZ[] = (() => {
  const road: XYZ[] = [];
  const ends = [[0, 9], [10, 20], [21, 30], [31, 41]];
  ends.forEach(([first, last], k) => {
    const [a, b] = [ring[first][0], ring[last][0]];
    const n = Math.round(Math.abs(b - a) / 0.4);
    for (let i = 0; i <= n; i++) {
      const x = mix(a, b, i / n);
      road.push([x, TERRACES[k].y, TERRACES[k].z + wave(x)]);
    }
    const up = TERRACES[k + 1];
    if (!up) return;
    // поворот огибает крайний ценник верхней террасы, а не режет его
    const out = Math.sign(b - a) * 2.5;
    const c = ring[ends[k + 1][0]][0];
    const [low, high] = [TERRACES[k], up];
    const flat = (x: number, z: number): XYZ => [x, 0, z + wave(x)];
    const bend = dense(round([flat(b, low.z), flat(b + out, low.z), flat(c + out, high.z), flat(c, high.z)], 1.9));
    for (const [x, , z] of bend.slice(1, -1)) {
      // к верхней террасе дорога уже поднялась, иначе она ушла бы под стену
      const climbed = (low.z - z + wave(x)) / (low.z - high.z);
      road.push([x, mix(low.y, high.y, smooth((climbed - 0.05) / 0.72)), z]);
    }
  });
  return road;
})();

/** Точка террасы k на глубине dz от середины дороги. */
const on = (k: number, x: number, dz: number, dy = 0): XYZ => [x, TERRACES[k].y + dy, TERRACES[k].z + dz + wave(x)];
/** На сколько поднят задний двор верхнего переулка: иначе его закрыли бы дома. */
export const LANE = 0.4;
/** Глубина середины заднего двора за третьей террасой. */
export const LANE_Z = -3.25;

/** Лестницы между домами: они срезают поворот, как и положено подворотням. */
export const HILL_ALLEYS: XYZ[][] = [
  // прямо вверх в просвете между домами
  ...[[6, 13], [18, 23]].map(([from, to], i) => {
    const x = ring[from][0] + STEP / 2 + GAP / 2;
    return round([on(i, ring[from][0], 0), on(i, x, -0.35), on(i, x, -1.1), on(i + 1, x, 0.8), on(i + 1, x, 0.35), on(i + 1, ring[to][0], 0)]);
  }),
  // задними дворами, через реку по мостику и вверх у водопада
  (() => {
    const down = ring[29][0] - STEP / 2 - GAP / 2;
    const up = ring[36][0] + STEP / 2 + GAP / 2;
    return round([on(2, ring[29][0], 0), on(2, down, -0.35), on(2, down, -1.1), on(2, down, LANE_Z, LANE), on(2, up, LANE_Z, LANE), on(3, up, 0.75), on(3, up, 0.35), on(3, ring[36][0], 0)]);
  })(),
];

/** Равные доли пути: так расставлены клетки переулков. */
function along(path: XYZ[], count: number): XYZ[] {
  const lengths = [0];
  for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2]));
  const total = lengths.at(-1)!;
  // у самых ступеней дороги клетка наехала бы на соседнюю
  const [from, to] = [3.15, total - 3.15];
  return Array.from({ length: count }, (_, k) => {
    const want = count === 1 ? total / 2 : mix(from, to, k / (count - 1));
    let i = 1;
    while (i < path.length - 1 && lengths[i] < want) i++;
    const t = (want - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
    return [0, 1, 2].map((n) => mix(path[i - 1][n], path[i][n], t)) as XYZ;
  });
}

/** Середина каждой клетки, номера как в CELLS. */
export const HILL_SPOTS: XYZ[] = [...ring, ...ALLEYS.flatMap((alley, i) => along(HILL_ALLEYS[i], alley.length))];

/** Фуникулёр: с Виллы прямо к Дому Семьи. По нему замыкается круг. */
export const FUNICULAR_X = at(0, 0, 0) - 4.05;
export const HILL_RETURN: XYZ[] = (() => {
  const [top, low] = [ring[41], ring[0]];
  const lift = 1;
  return round([top, [FUNICULAR_X, top[1] + 0.1, top[2] - 0.1], [FUNICULAR_X, top[1] + lift, top[2] + 1.4], [FUNICULAR_X, low[1] + lift, low[2] - 1.5], [FUNICULAR_X + 0.1, low[1] + 0.1, low[2]], low], 0.9);
})();
