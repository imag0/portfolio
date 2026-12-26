import * as THREE from "three";
import { Sculpt, lumps, mixed, rough, type LimbMaker, type V3 } from "../sculpt";

/** Подвижная часть фигурки: лапа, крыло, хвост. Крутится вокруг своей точки крепления. */
export type Limb = "armL" | "armR" | "legL" | "legR" | "tail" | "head";
export type Model = (b: Sculpt, color: string, limb: LimbMaker<Limb>) => void;

export const GOLD = "#e9b93c";
export const STEEL = "#cfd6de";
export const INK = "#22252c";
export const BONE = "#efe6d2";

/** Цвет темнее или светлее: для изнанки, канта и тени. */
export const shadeOf = (color: string, k: number) => `#${new THREE.Color(color).multiplyScalar(k).getHexString()}`;
export const mixOf = (a: string, b: string, k: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`;

/** Пара лап: рисуем правую, левая зеркальна. */
export const both = (limb: LimbMaker<Limb>, kind: "arm" | "leg", x: number, y: number, z: number, draw: (s: Sculpt, side: number) => void) => {
  limb(`${kind}L`, -x, y, z, (s) => draw(s, -1));
  limb(`${kind}R`, x, y, z, (s) => draw(s, 1));
};

/** Мятая фетровая шляпа: загнутые поля с кантом, тулья с заломом, лента с узлом и перо. */
export function fedora(s: Sculpt, at: V3, r: number, felt: string, band: string, tilt = 0.12, turn = 0) {
  const brim = (v: THREE.Vector3) => {
    const d = Math.hypot(v.x, v.z);
    const k = Math.max(0, d / r - 1);
    // спереди поля опущены, сзади и с боков подняты
    v.y += k * r * (v.z > 0 ? -0.24 * (v.z / d) ** 2 : 0.2 * (v.z / d) ** 2) + k * r * 0.3 * (v.x / Math.max(d, 1e-4)) ** 2;
    v.z *= 1.08;
  };
  const crown = (v: THREE.Vector3) => {
    const k = Math.max(0, v.y / (r * 1.1));
    // продольный залом и щипки спереди
    v.y -= k ** 3 * r * 0.36 * Math.exp(-((v.x / (r * 0.26)) ** 2));
    const front = Math.max(0, v.z / r);
    v.x *= 1 - 0.3 * k * front;
    v.z *= 1.06;
  };
  const o = { rz: tilt, ry: turn };
  s.lathe("cloth", felt, [[r * 0.8, 0], [r * 1.1, -0.004], [r * 1.5, 0], [r * 1.78, r * 0.06], [r * 1.84, r * 0.12], [r * 1.78, r * 0.15], [r * 1.5, r * 0.09], [r * 1.1, r * 0.07], [r * 0.96, r * 0.13]], at, { ...o, seg: 40, warp: brim, to: shadeOf(felt, 0.7) });
  const top: [number, number][] = [[r * 1.0, r * 0.05], [r * 0.99, r * 0.3], [r * 0.93, r * 0.62], [r * 0.86, r * 0.92], [r * 0.7, r * 1.12], [r * 0.4, r * 1.18], [0, r * 1.18]];
  s.lathe("cloth", felt, top, at, { ...o, seg: 32, warp: crown });
  s.band("cloth", band, top, r * 0.1, r * 0.4, r * 0.05, at, { ...o, warp: crown, round: [9, 1.2] });
  s.band("cloth", shadeOf(band, 0.6), top, r * 0.09, r * 0.14, r * 0.065, at, { ...o, warp: crown });
  // узел ленты и перо за ней
  const place = (x: number, y: number, z: number): V3 => {
    const v = new THREE.Vector3(x * r, y * r, z * r).applyEuler(new THREE.Euler(0, turn, tilt, "YXZ"));
    return [at[0] + v.x, at[1] + v.y, at[2] + v.z];
  };
  s.slab("cloth", shadeOf(band, 0.8), [[-r * 0.13, -r * 0.15], [r * 0.13, -r * 0.15], [r * 0.13, r * 0.15], [-r * 0.13, r * 0.15]], r * 0.09, place(1.04, 0.24, 0), { ry: Math.PI / 2 + turn, rz: tilt });
  s.feather("#f2ead8", r * 0.85, r * 0.24, place(1.08, 0.95, -0.12), { ry: Math.PI / 2 + turn, rz: 0.35, rx: 0.1 }, "#b8462e");
}

/** Бант: две мятые петли, узел и хвостики. */
export function bow(s: Sculpt, at: V3, w: number, color: string, tails = true, rz = 0) {
  const turn = (x: number, y: number, z: number): V3 => [at[0] + x * Math.cos(rz) - y * Math.sin(rz), at[1] + x * Math.sin(rz) + y * Math.cos(rz), at[2] + z];
  for (const side of [-1, 1]) {
    const pinch = (v: THREE.Vector3) => {
      const t = (v.x * side) / (w * 0.5) * 0.5 + 0.5;
      v.y *= 0.28 + t * 0.95;
      v.z *= 0.5 + t * 0.6;
      v.y += Math.sin(v.z * 26) * w * 0.018 * t;
    };
    s.pod("cloth", color, [w * 0.5, w * 0.36, w * 0.19], turn(side * w * 0.5, side * w * 0.03, 0), { rz: rz + side * 0.1, warp: pinch, to: shadeOf(color, 0.68) });
    s.pod("cloth", shadeOf(color, 0.45), [w * 0.2, w * 0.15, w * 0.05], turn(side * w * 0.68, side * w * 0.03, w * 0.17), { rz, seg: 14 });
    if (tails) s.slab("cloth", shadeOf(color, 0.86), [[-w * 0.1, 0], [w * 0.1, 0], [w * 0.19, -w * 0.6], [0, -w * 0.5], [-w * 0.19, -w * 0.64]], w * 0.07, turn(side * w * 0.2, -w * 0.08, -w * 0.02), { rz: rz + side * 0.45, sharp: true });
  }
  s.pod("cloth", shadeOf(color, 0.92), [w * 0.15, w * 0.19, w * 0.16], turn(0, 0, w * 0.05), { warp: rough(0.12, 9) });
}

/** Пряжка: рамка с язычком. */
export function buckle(s: Sculpt, at: V3, w: number, h: number, color = GOLD, turn: { rx?: number; ry?: number; rz?: number } = {}) {
  const box = (a: number, b: number): [number, number][] => [[-a, -b], [a, -b], [a, b], [-a, b]];
  s.slab("metal", color, box(w / 2, h / 2), 0.035, at, { ...turn, sharp: true, bevel: 0.012, hole: box(w / 2 - 0.028, h / 2 - 0.028).reverse() });
  s.slab("metal", shadeOf(color, 0.85), box(w / 2, 0.012), 0.03, [at[0], at[1], at[2] + 0.012], { ...turn, sharp: true, bevel: 0.006 });
}

export { lumps, mixed, rough };
