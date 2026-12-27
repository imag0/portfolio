import { ISLES, ISLE_NAMES, ISLE_SIZE, cellsOf, isleOf } from "./board";
import { HALF_ROAD, RISE, RUN, STEP, dense, round, type XYZ } from "./hill";

/**
 * Форма островов. Слева и справа от площади по два острова: ближние у самой воды, дальние на скалах.
 * На каждом петля: туда по нижней улице, вокруг мыса и обратно по верхней. Все дороги сходятся на площади Дона.
 * Файл без зависимостей: его читают и 3D-сцена, и карта на телефоне.
 */

/** Улицы острова: нижняя, по ней уходят с площади, и верхняя, по ней возвращаются. */
export type Isle = { side: -1 | 1; low: { z: number; y: number }; high: { z: number; y: number } };
const near = { low: { z: 7.5, y: 0.55 }, high: { z: 2.5, y: 0.55 + RISE } };
const far = { low: { z: -3.65, y: 2.95 }, high: { z: -8.65, y: 2.95 + RISE } };
/** Порядок тот же, что у клеток: рыбачий, курортный, вулкан, золотой. */
export const ISLE_SHAPES: Isle[] = [
  { side: -1, ...near },
  { side: 1, ...near },
  { side: -1, ...far },
  { side: 1, ...far },
];

/** Первая клетка улицы от площади и мыс, вокруг которого поворачивает дорога. */
export const FIRST_X = 4.35;
const ROW = ISLE_SIZE / 2;
export const LAST_X = FIRST_X + (ROW - 1) * STEP;
export const CAPE = LAST_X + 2.45;

export const PLAZA: XYZ = [0, 2.5, -0.55];
export const PLAZA_R = 2.35;

const spotOf = (cell: number): XYZ => {
  const isle = isleOf(cell);
  if (isle < 0) return PLAZA;
  const { side, low, high } = ISLE_SHAPES[isle];
  const i = cell - cellsOf(isle)[0];
  const street = i < ROW ? low : high;
  return [side * (FIRST_X + (i < ROW ? i : ISLE_SIZE - 1 - i) * STEP), street.y, street.z];
};
/** Середина каждой клетки островов по её номеру в CELLS. */
export const ISLE_SPOTS: Record<number, XYZ> = Object.fromEntries(ISLES.cells.map((c) => [c, spotOf(c)]));

/** Мыс: дорога с нижней улицы на верхнюю. */
export const ISLE_CAPES: XYZ[][] = ISLE_SHAPES.map(({ side, low, high }) => {
  const x = side * CAPE;
  return dense(round([[side * LAST_X, low.y, low.z], [x, low.y, low.z], [x, high.y, high.z], [side * LAST_X, high.y, high.z]], 1.9)).map(([px, , z]): XYZ => {
    // наверх дорога взбирается раньше, чем начинается верхняя терраса
    const k = Math.min(1, Math.max(0, ((low.z - z) / (low.z - high.z) - 0.06) / 0.7));
    return [px, low.y + (high.y - low.y) * k * k * (3 - 2 * k), z];
  });
});

/** С площади на остров: к первой клетке нижней улицы. */
export const ISLE_OUT: XYZ[][] = ISLE_SHAPES.map(({ side, low }) => {
  const [px, py, pz] = PLAZA;
  // к ближним островам ведёт набережная прямо вниз, к дальним — мостик вбок
  const gate = low.z > pz ? [px, low.y, low.z] : [px, low.y, low.z];
  return dense(round([[px, py, pz], gate as XYZ, [side * FIRST_X, low.y, low.z]], 1.4));
});
/** Обратно на площадь: от последней клетки верхней улицы. */
export const ISLE_BACK: XYZ[][] = ISLE_SHAPES.map(({ side, high }) => dense(round([[side * FIRST_X, high.y, high.z], [0, high.y, high.z], PLAZA], 1.4)));

/** Паром ходит вдоль ближнего берега, перед самыми ценниками. */
export const FERRY_Z = near.low.z + HALF_ROAD + RUN + 1.75;
export const SEA = -1.7;
export const ISLE_COUNT = ISLE_NAMES.length;
