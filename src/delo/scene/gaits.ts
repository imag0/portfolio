import * as THREE from "three";
import type { PieceId } from "../content";
import type { Log } from "../types";
import type { Limb } from "./pieces";

/** Походки: как фигурка едет от клетки к клетке, чем занята в ожидании, как радуется и как горюет. */

export type Mood = "go" | "glad" | "sad";
type Turn = [number, number, number];
/** Поза: сдвиг и повороты всей фигурки, сплющивание (1 — как есть) и повороты лап. */
export type Pose = { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; tall?: number; long?: number; limbs?: Partial<Record<Limb, Turn>> };
type Gait = {
  /** едет ровно, без остановки на каждой клетке */
  flat: boolean;
  /** пыль и сплющивание, когда встала */
  dust: number;
  splat: number;
  /** k — доля пути между клетками, n — номер шага */
  step: (k: number, n: number) => Pose;
  wait: (t: number) => Pose;
  glad: (t: number) => Pose;
  sad: (t: number) => Pose;
};

export const STILL: Pose = {};
const { sin, cos, abs, PI, min, max } = Math;
const TAU = PI * 2;
const arc = (k: number) => sin(k * PI);
const side = (n: number) => (n % 2 ? 1 : -1);
/** Кувырок вперёд или назад вокруг середины, а не вокруг пяток. */
const flip = (a: number, middle: number): Pose => ({ rx: a, y: middle * (1 - cos(a)), z: -middle * sin(a) });
const wheel = (a: number, middle: number): Pose => ({ rz: a, y: middle * (1 - cos(a)), x: middle * sin(a) });
/** Шаг лапами: левая и правая вразнобой. */
const walk = (phase: number, arms: number, legs: number): Pose["limbs"] => ({ armL: [sin(phase) * arms, 0, 0], armR: [-sin(phase) * arms, 0, 0], legL: [-sin(phase) * legs, 0, 0], legR: [sin(phase) * legs, 0, 0] });

export const GAITS: Record<PieceId, Gait> = {
  // дрифтует, виляя багажником, и встаёт на дыбы
  cadillac: {
    flat: true, dust: 5, splat: 0.05,
    step: (k, n) => ({ ry: side(n) * arc(k) * 0.55, rz: side(n) * arc(k) * 0.16, y: 0.04 + abs(sin(k * TAU * 2)) * 0.05 }),
    wait: (t) => ({ y: max(0, sin(t * 5)) * 0.3, rx: -max(0, sin(t * 5)) * 0.3 }),
    glad: (t) => ({ ry: t * 7, y: 0.1, rz: 0.2 }),
    sad: (t) => ({ rz: 0.14, y: abs(sin(t * 18)) * 0.03, tall: 0.88 }),
  },
  // вразвалку, шеей вперёд, вот-вот ущипнёт
  goose: {
    flat: true, dust: 2, splat: 0.1,
    step: (k, n) => ({ rz: side(n) * arc(k) * 0.26, rx: 0.12, y: arc(k) * 0.1, ry: side(n) * arc(k) * -0.2, limbs: { ...walk((k + (n % 2)) * PI, 0, 0.9), head: [0.45 + sin(k * TAU) * 0.15, 0, 0], armL: [0.2, 0, -0.35 - arc(k) * 0.4], armR: [0.2, 0, 0.35 + arc(k) * 0.4] } }),
    wait: (t) => ({ rz: sin(t * 3) * 0.05, limbs: { head: [max(0, sin(t * 3)) ** 6 * 1.05, sin(t * 1.5) * 0.5, 0], armL: [0, 0, max(0, sin(t * 3)) ** 6 * -0.8], armR: [0, 0, max(0, sin(t * 3)) ** 6 * 0.8] } }),
    glad: (t) => ({ rz: sin(t * 15) * 0.16, y: abs(sin(t * 7.5)) * 0.35, ry: sin(t * 3) * 0.8, limbs: { head: [-0.35 + sin(t * 15) * 0.25, 0, sin(t * 7.5) * 0.3], armL: [0, 0, -1.2 - sin(t * 24) * 0.6], armR: [0, 0, 1.2 + sin(t * 24) * 0.6] } }),
    sad: (t) => ({ tall: 0.94, limbs: { head: [0.95 + sin(t * 2) * 0.05, 0, 0.12], armL: [0.2, 0, -0.2], armR: [0.2, 0, 0.2] } }),
  },
  // кувыркается с угла на угол, как с эскалатора
  suitcase: {
    flat: true, dust: 4, splat: 0.12,
    step: (k) => ({ ...flip(k * TAU, 0.65), long: 1 + arc(k) * 0.06 }),
    wait: (t) => ({ rz: sin(t * 9) * 0.13, y: abs(sin(t * 9)) * 0.08 }),
    glad: (t) => wheel(t * 6, 0.65),
    sad: () => ({ ...flip(-PI / 2, 0.3), y: 0.28 }),
  },
  // тяжело: качнулся, оторвался, грохнулся
  shoe: {
    flat: false, dust: 9, splat: 0.3,
    step: (k, n) => ({ y: arc(k) ** 0.7 * 0.55, rz: side(n) * arc(k) * 0.28, rx: cos(k * PI) * -0.3 }),
    wait: (t) => ({ rz: sin(t * 4) * 0.22, y: abs(sin(t * 4)) * 0.1 }),
    glad: (t) => ({ y: abs(sin(t * 6)) * 0.5, tall: 1 - (1 - abs(sin(t * 6))) * 0.3, ry: t * 2 }),
    sad: (t) => ({ rz: 0.35 + sin(t * 3) * 0.05, y: 0.12 }),
  },
  // ведро вертится юлой и расплёскивается
  boots: {
    flat: false, dust: 6, splat: 0.24,
    step: (k, n) => ({ y: arc(k) * 0.6, ry: side(n) * k * TAU, rz: side(n) * arc(k) * 0.3 }),
    wait: (t) => ({ ry: sin(t * 3.5) * 0.9, y: abs(sin(t * 7)) * 0.14 }),
    glad: (t) => ({ ry: t * 11, rz: sin(t * 5) * 0.25, y: abs(sin(t * 5)) * 0.35 }),
    sad: (t) => ({ rz: -0.5, y: 0.22, ry: sin(t) * 0.1 }),
  },
  // катится колобком
  dumpling: {
    flat: true, dust: 3, splat: 0.3,
    step: (k) => ({ ...flip(k * TAU, 0.72), long: 1 + arc(k) * 0.12, limbs: { armL: [0, 0, 0.7], armR: [0, 0, -0.7] } }),
    wait: (t) => ({ tall: 1 + sin(t * 6) * 0.1, rz: sin(t * 3) * 0.08, limbs: { armL: [-0.6 + sin(t * 6) * 0.3, 0, 0], armR: [-0.6 - sin(t * 6) * 0.3, 0, 0], legR: [max(0, sin(t * 9)) * -0.4, 0, 0] } }),
    glad: (t) => ({ y: abs(sin(t * 6)) * 0.8, tall: 0.82 + abs(sin(t * 6)) * 0.3, limbs: { armL: [0, 0, -1.9 + sin(t * 16) * 0.3], armR: [0, 0, 1.9 + sin(t * 16) * 0.3], legL: [sin(t * 12) * 0.5, 0, 0], legR: [-sin(t * 12) * 0.5, 0, 0] } }),
    sad: (t) => ({ tall: 0.62 + sin(t * 2) * 0.02 }),
  },
  // разбегается и едет на пузе
  duck: {
    flat: true, dust: 4, splat: 0.16,
    step: (k, n) => (n % 3 ? { rx: 1.1, y: 0.4 + arc(k) * 0.12, z: -0.62, rz: sin(k * TAU * 2) * 0.12, limbs: { head: [-0.95, 0, 0], legL: [1.3, 0, 0], legR: [1.3, 0, 0], armL: [0, 0, -1.1], armR: [0, 0, 1.1] } } : { rz: sin(k * TAU) * 0.3, y: abs(sin(k * TAU)) * 0.16, rx: 0.1, limbs: walk(k * TAU, 0.3, 0.9) }),
    wait: (t) => ({ ry: sin(t * 8) * 0.12, rz: sin(t * 8) * 0.12, limbs: { head: [0, sin(t * 2) * 0.45, sin(t * 4) * 0.15], armL: [0, 0, -0.25 - max(0, sin(t * 16)) * 0.3], armR: [0, 0, 0.25 + max(0, sin(t * 16)) * 0.3] } }),
    glad: (t) => ({ ry: t * 6, y: abs(sin(t * 7)) * 0.4, limbs: { armL: [0, 0, -1.3 - sin(t * 26) * 0.6], armR: [0, 0, 1.3 + sin(t * 26) * 0.6], head: [-0.3, 0, sin(t * 14) * 0.3] } }),
    sad: (t) => ({ rx: 1.1, y: 0.4, z: -0.55, rz: sin(t * 2) * 0.05, limbs: { head: [-0.2, 0, 0.3], armL: [0, 0, -1], armR: [0, 0, 1], legL: [1.3, 0, 0], legR: [1.3, 0, 0] } }),
  },
  // крадётся вприсядку, семенит и на каждом шагу озирается
  raccoon: {
    flat: true, dust: 1, splat: 0.12,
    step: (k, n) => {
      const phase = (k + (n % 2)) * TAU * 1.5;
      return { rx: 0.42, tall: 0.86, y: abs(sin(phase)) * 0.08, rz: sin(phase) * 0.12, limbs: { ...walk(phase, 1, 1.1), armL: [-1.5 + sin(phase) * 0.4, 0, 0], armR: [-1.5 - sin(phase) * 0.4, 0, 0], head: [-0.35, side(n) * arc(k) * 0.9, 0], tail: [0.5, 0, sin(phase) * 0.5] } };
    },
    // потирает лапки и косится по сторонам
    wait: (t) => ({ tall: 0.94, limbs: { head: [0.05, sin(t * 2.2) * 0.75, 0], armL: [-1.25 + sin(t * 16) * 0.16, 0.5, 0], armR: [-1.25 - sin(t * 16) * 0.16, -0.5, 0], tail: [0, 0, sin(t * 5) * 0.45] } }),
    glad: (t) => ({ y: abs(sin(t * 7)) * 0.35, ry: sin(t * 3.5) * 0.7, limbs: { armL: [0, 0, -2.5 + sin(t * 18) * 0.4], armR: [0, 0, 2.5 + sin(t * 18) * 0.4], head: [0, 0, sin(t * 7) * 0.25], tail: [0, 0, sin(t * 14) * 0.7] } }),
    sad: (t) => ({ tall: 0.86, limbs: { head: [0.5, sin(t * 7) * 0.18, 0], armL: [-2.3, 0.35, 0], armR: [-2.3, -0.35, 0], tail: [-1, 0, 0] } }),
  },
  // идёт, дёргая головой, потом паникует и машет крыльями почти впустую
  pigeon: {
    flat: true, dust: 2, splat: 0.1,
    step: (k, n) => {
      const flap = n % 3 === 0;
      const phase = (k + (n % 2)) * TAU;
      return { y: flap ? arc(k) * 0.75 : abs(sin(phase)) * 0.06, rx: flap ? -0.25 : 0.12, rz: flap ? sin(k * 40) * 0.12 : 0, limbs: { ...walk(phase, 0, flap ? 0.2 : 0.8), head: [((k * 2) % 1) * 0.55 - 0.1, 0, 0], armL: [0, 0, flap ? -1.1 - sin(k * 38) * 0.8 : 0], armR: [0, 0, flap ? 1.1 + sin(k * 38) * 0.8 : 0] } };
    },
    wait: (t) => ({ ry: sin(t * 1.4) * 0.35, limbs: { head: [max(0, sin(t * 5)) ** 3 * 0.75, Math.round(sin(t * 1.7) * 1.4) * 0.6, 0] } }),
    glad: (t) => ({ ry: t * 5, y: 0.25 + abs(sin(t * 9)) * 0.3, limbs: { armL: [0, 0, -1.2 - sin(t * 30) * 0.7], armR: [0, 0, 1.2 + sin(t * 30) * 0.7], head: [sin(t * 15) * 0.4, 0, 0] } }),
    sad: (t) => ({ tall: 0.86, limbs: { head: [0.75, 0, sin(t * 2) * 0.1], armL: [0, 0, -0.45], armR: [0, 0, 0.45] } }),
  },
  // прыгает так, что летят ноги, и шлёпается блином
  toad: {
    flat: false, dust: 8, splat: 0.42,
    step: (k) => ({ y: arc(k) * 1.15, rx: cos(k * PI) * -0.5, tall: 0.75 + arc(k) * 0.45, limbs: { legL: [arc(k) * 1.5, 0, 0], legR: [arc(k) * 1.5, 0, 0], armL: [-arc(k) * 1.9, 0, 0], armR: [-arc(k) * 1.9, 0, 0], head: [arc(k) * -0.25, 0, 0] } }),
    // дышит боками и строит глазки
    wait: (t) => ({ long: 1 + max(0, sin(t * 3.6)) * 0.14, tall: 1 - max(0, sin(t * 3.6)) * 0.08, limbs: { head: [0, sin(t * 1.8) * 0.35, sin(t * 3.6) * 0.14] } }),
    glad: (t) => ({ rz: sin(t * 7) * 0.22, y: abs(sin(t * 7)) * 0.35, limbs: { armL: [-2.6, 0, sin(t * 14) * 0.5], armR: [-2.6, 0, sin(t * 14) * 0.5], head: [-0.15, 0, sin(t * 7) * -0.3] } }),
    sad: (t) => ({ tall: 0.55, long: 1.15, limbs: { head: [0.12, sin(t * 1.5) * 0.12, 0] } }),
  },
  // не идёт, а скользит на тапочках и медленно вращается. Кофе не проливает
  capybara: {
    flat: true, dust: 1, splat: 0.04,
    step: (k, n) => ({ ry: ((n + k) * TAU) / 4, rz: sin((n + k) * PI) * 0.06, y: 0.02 }),
    wait: (t) => ({ tall: 1 + sin(t * 1.6) * 0.03, limbs: { head: [0, sin(t * 0.8) * 0.3, 0] } }),
    // радуется одной лапой
    glad: (t) => ({ tall: 1 + sin(t * 3) * 0.04, limbs: { armR: [-2.2, 0, sin(t * 5) * 0.2], head: [0, 0, sin(t * 2.5) * 0.08] } }),
    // горюет точно так же, как ждёт
    sad: (t) => ({ tall: 1 + sin(t * 1.6) * 0.03, limbs: { head: [0.1, 0, 0] } }),
  },
};

/** Ставит фигурку в позу. k = 1 — сразу, меньше — плавно догоняет. */
export function strike(figure: THREE.Group, pose: Pose, k = 1) {
  const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, tall = 1, long = 1 } = pose;
  const go = (from: number, to: number) => from + (to - from) * min(1, k);
  const thin = (1 / Math.sqrt(tall)) * long;
  // в кувырке сдвиг и поворот должны совпадать, иначе фигурка уходит под стол
  const tumbling = abs(rx) + abs(rz) > 1.6;
  if (tumbling && k < 1) return strike(figure, pose, 1);
  figure.position.set(go(figure.position.x, x), go(figure.position.y, y), go(figure.position.z, z));
  figure.scale.set(go(figure.scale.x, thin), go(figure.scale.y, tall), go(figure.scale.z, thin));
  // догоняем по короткой дуге: полный оборот не раскручиваем назад
  const wrap = (from: number, to: number) => (k >= 1 ? to : from + Math.atan2(sin(to - from), cos(to - from)) * k);
  figure.rotation.set(wrap(figure.rotation.x, rx), wrap(figure.rotation.y, ry), wrap(figure.rotation.z, rz));
  const limbs = figure.userData.limbs as Partial<Record<Limb, THREE.Object3D>>;
  for (const name in limbs) {
    const [a, b, c] = pose.limbs?.[name as Limb] ?? [0, 0, 0];
    const at = limbs[name as Limb]!.rotation;
    at.set(go(at.x, a), go(at.y, b), go(at.z, c));
  }
}

/** Кто подаёт голос в этой сцене и с каким настроением. */
export function cryOf(log: Log): { pid: number; mood: Mood } | null {
  const d = log.data;
  if (log.pid === null) return null;
  switch (log.kind) {
    case "duelwin":
    case "steal":
      return { pid: log.pid, mood: "glad" };
    case "job":
      return { pid: log.pid, mood: d.win ? "glad" : "sad" };
    case "raid":
    case "caught":
    case "ambush":
    case "broke":
      return { pid: log.pid, mood: "sad" };
    default:
      return null;
  }
}
