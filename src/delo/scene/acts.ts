import * as THREE from "three";
import { COLORS, type PieceId } from "../content";
import type { BetResult, PlayingCard } from "../types";
import type { PublicPlayer } from "../view";
import { Build, out, part, pop, signboard } from "./kit";
import { GAITS, strike } from "./gaits";
import { makePiece, makeStand } from "./pieces";
import { bounce, makeCard, makeDie, tumble } from "./props";

/** Общее для крупных планов: участники, кости и карты перед ними, таблички с итогами. */

/** Крупный план: сцена, которая разыгрывается поверх города. update получает время от начала в секундах. */
export type Show = {
  group: THREE.Group;
  update: (t: number, total: number) => void;
  /** камера: высота, отдаление, куда смотреть по высоте и сколько единиц вбок от центра должно быть видно. Сцена может менять их на ходу */
  eye?: [number, number, number, number?];
  /** насколько приглушён город */
  veil?: number;
  /** своё помещение или небо: город не виден совсем, фон этого цвета */
  back?: string;
  table?: boolean;
  /** удары: когда и насколько сильно вздрагивает камера */
  hits?: [number, number][];
};

export type Cast = Map<number, PublicPlayer>;

export const actor = (p: PublicPlayer | undefined, scale = 1) => {
  const group = new THREE.Group();
  const color = COLORS[p?.color ?? 0];
  const piece = (p?.piece ?? "duck") as PieceId;
  const figure = makePiece(piece, color);
  const body = new THREE.Group();
  body.add(figure);
  body.position.y = 0.18;
  group.add(makeStand(color), body);
  group.scale.setScalar(scale);
  /** дурачится по-своему: ждёт, радуется, горюет или бежит */
  const play = (mood: "wait" | "glad" | "sad" | "run", t: number, k = 0.3) => (mood === "run" ? strike(figure, GAITS[piece].step((t * 3.4) % 1, Math.floor(t * 3.4))) : strike(figure, GAITS[piece][mood](t), k));
  return { group, body, play };
};

export const show = (group: THREE.Group, update: Show["update"], more: Partial<Show> = {}): Show => ({ group, update, ...more });
export const colorOf = (cast: Cast, id: number) => COLORS[cast.get(id)?.color ?? 0];

/** Реквизит одной руки: кубики или карты перед участником. */
export function handProps(group: THREE.Group, x: number, color: string, rolls?: [number, number], cards?: PlayingCard[], scale = 1, /** карты уже лежат на столе: open — лицом, closed — рубашкой, и их только переворачивают */ laid?: "open" | "closed") {
  if (rolls) {
    const dice = rolls.map((value, i) => {
      const die = makeDie(color, color === COLORS[2] ? "#14161a" : "#ffffff");
      die.scale.setScalar(1.15 * scale);
      group.add(die);
      return { die, value, i };
    });
    return (t: number) => {
      for (const { die, value, i } of dice) {
        const k = part(t, i * 0.08, 1.1);
        die.position.set(x + (i - 0.5) * 1.42 * scale, 0.58 * scale + bounce(k) * 3, 1.9 + (1 - out(k)) * 3);
        tumble(die, value, k, i * 5 + x * 3 + value, i * 0.3);
      }
    };
  }
  if (cards) {
    const list = cards.map((card, i) => {
      const mesh = makeCard(card);
      mesh.scale.setScalar(1.1 * scale);
      group.add(mesh);
      return { mesh, i };
    });
    return (t: number) => {
      for (const { mesh, i } of list) {
        const k = laid === "open" ? 1 : out(part(t, i * 0.12, 0.5 + i * 0.12));
        const spread = Math.min(0.82, 2.6 / cards.length) * scale;
        mesh.position.set(x + (i - (cards.length - 1) / 2) * spread, 1.05 * scale + (laid ? Math.sin(k * Math.PI) * 0.35 : (1 - k) * 3), 2.1 + i * 0.05);
        mesh.rotation.set(-0.35, (1 - k) * Math.PI, (i - (cards.length - 1) / 2) * -0.06);
      }
    };
  }
  return () => {};
}

/** Табличка с суммой под картами. */
export function sumBoard(x: number, sum: number, z = 3.1) {
  const board = signboard(sum > 21 ? "ПЕРЕБОР" : String(sum), sum > 21 ? 1.9 : 1.05, 0.62, sum > 21 ? "#c01f33" : "#14161a", "#ffffff", "#ffffff");
  board.position.set(x, 0.16, z);
  board.rotation.x = -0.75;
  return board;
}

/** Закрытые карты: столу видно, сколько их, но не какие. */
export function closed(group: THREE.Group, x: number, count: number, scale = 1) {
  for (let i = 0; i < count; i++) {
    const card = makeCard(null);
    card.scale.setScalar(1.1 * scale);
    card.position.set(x + (i - (count - 1) / 2) * Math.min(0.82, 2.6 / count) * scale, 1.05 * scale, 2.1 + i * 0.05);
    card.rotation.x = -0.35;
    group.add(card);
  }
}

export const gain = (r: BetResult) => r.back + (r.jack ?? 0) - r.stake;

/** Кто сколько унёс: участники в ряд, над каждым табличка с итогом. k от 0 до 1. */
export function winners(group: THREE.Group, cast: Cast, results: BetResult[], z = 0, scale = 1, wide = 3.5) {
  const gap = Math.min(wide, 11 / Math.max(1, results.length));
  const list = results.map((r, i) => {
    const x = (i - (results.length - 1) / 2) * gap;
    const who = actor(cast.get(r.pid), scale);
    who.group.position.set(x, 0, z);
    const diff = gain(r);
    const board = signboard(diff ? `${diff > 0 ? "+" : "−"}$${Math.abs(diff)}` : "$0", 2.3, 0.95, diff > 0 ? "#0b6b3a" : diff < 0 ? "#c01f33" : "#54606b", "#ffffff", colorOf(cast, r.pid));
    board.position.set(x, 2.95 * scale + 0.5, z + 0.3);
    group.add(who.group, board);
    return { who, board, good: diff > 0, bad: diff < 0, x };
  });
  return (t: number, k: number) =>
    list.forEach(({ who, board, good, bad }, i) => {
      board.visible = k > 0;
      board.scale.setScalar(Math.max(0.001, pop(k)));
      who.play(k > 0 && good ? "glad" : k > 0 && bad ? "sad" : "wait", t + i);
    });
}

/** Декорация строится один раз за вечер и переходит из сцены в сцену. */
export function once<T extends THREE.Object3D>(make: () => T): () => T {
  let kept: T | null = null;
  return () => {
    kept ??= make();
    kept.userData.keep = true;
    return kept;
  };
}

/** Плита со скруглёнными в плане углами: столы, дорожки, площадки. Верх на высоте y. */
export function slab(b: Build, w: number, d: number, h: number, r: number, x: number, y: number, z: number, color: string) {
  const s = new THREE.Shape();
  const [a, c] = [w / 2, d / 2];
  s.moveTo(-a + r, -c).lineTo(a - r, -c).absarc(a - r, -c + r, r, -Math.PI / 2, 0, false).lineTo(a, c - r).absarc(a - r, c - r, r, 0, Math.PI / 2, false).lineTo(-a + r, c).absarc(-a + r, c - r, r, Math.PI / 2, Math.PI, false).lineTo(-a, -c + r).absarc(-a + r, -c + r, r, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 14 });
  g.rotateX(-Math.PI / 2);
  return b.add(g, x, y - h, z, color);
}
