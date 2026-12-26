import * as THREE from "three";
import type { V3 } from "../sculpt";
import { BONE, GOLD, INK, STEEL, bow, both, buckle, fedora, lumps, mixOf, mixed, rough, shadeOf, type Model } from "./common";

const { sin, cos, PI, max, min, abs, exp, sign } = Math;
type V2 = [number, number];
const box = (w: number, h: number, r = 0): V2[] => {
  const [a, b] = [w / 2, h / 2];
  if (!r) return [[-a, -b], [a, -b], [a, b], [-a, b]];
  const out: V2[] = [];
  for (const [x, y, from] of [[a - r, -b + r, -PI / 2], [a - r, b - r, 0], [-a + r, b - r, PI / 2], [-a + r, -b + r, PI]]) for (let i = 0; i <= 4; i++) out.push([x + cos(from + (i / 4) * PI / 2) * r, y + sin(from + (i / 4) * PI / 2) * r]);
  return out;
};

/** Пельмень: тесто со складками, сигара, шляпа, лакированные туфли с гетрами. */
export const dumpling: Model = (b, color, limb) => {
  const dough = "#f6e5c4";
  const r: V3 = [0.84, 0.62, 0.62];
  const c: V3 = [0, 0.7, 0];
  const pleats = (v: THREE.Vector3) => {
    const y = (v.y - 0.7) / 0.62;
    const up = max(0, y);
    // складки сбегаются к гребню, низ осел под своим весом
    v.z *= 1 - 0.5 * up ** 1.6;
    v.z += 0.035 * up * sin(v.x * 21 + v.y * 5) * (v.z > 0 ? 1 : -1);
    v.x *= 1 + 0.08 * exp(-(((y + 0.45) / 0.35) ** 2));
    v.z *= 1 + 0.1 * exp(-(((y + 0.4) / 0.35) ** 2));
    if (v.y < 0.14) v.y = 0.14 + (v.y - 0.14) * 0.35;
  };
  b.pod("dough", dough, r, c, { wrap: mixed(pleats, rough(0.02, 6)), seg: 56, rows: 34, to: "#d3b483" });
  // защипы: каждый завёрнут за предыдущий
  for (let i = 0; i < 15; i++) {
    const a = PI * (0.05 + (0.9 * i) / 14);
    const [x, y] = [cos(a) * 0.86, 0.72 + sin(a) * 0.6];
    b.pod("dough", i % 2 ? "#fff1d6" : "#f0dcb4", [0.085, 0.15, 0.1], [x, y, i % 2 ? 0.022 : -0.022], { rz: a - PI / 2 + 0.38, warp: (v) => { v.x += 0.035 * sin(v.y * 16); v.z *= 1 - 0.35 * max(0, v.y / 0.15); }, seg: 20, rows: 14, to: "#d9bd8c" });
    b.cord("dough", "#d9be90", [[x * 0.97, y - 0.02, 0.09], [x * 0.88, 0.7 + (y - 0.7) * 0.8, 0.27], [x * 0.8, 0.7 + (y - 0.7) * 0.55, 0.42]], (t) => 0.017 * (1 - t), { rows: 9, seg: 7 });
  }
  // лицо
  for (const s of [-1, 1]) {
    b.eye([s * 0.23, 0.79, 0.47], 0.14, { look: [0.1, -0.08, 1], iris: "#5b3217", skin: "#ecd3a6", lid: s > 0 ? 0.34 : 0.6, low: -0.55, tilt: s * 0.36, kind: "dough", size: 1.05 });
    b.cord("fur", "#3a2417", [[s * 0.08, 0.875 - (s > 0 ? 0.015 : 0), 0.6], [s * 0.23, 0.96 + (s > 0 ? -0.01 : 0.035), 0.575], [s * 0.4, 0.955 + (s > 0 ? 0 : 0.05), 0.46]], (t) => 0.046 * (1 - t * 0.55) + 0.005 * sin(t * 40), { rows: 16, seg: 10 });
    b.patch("dough", "#eea58a", r, [s * 0.66, -0.08, 0.76], 0.2, 0.13, c, { wrap: pleats, lift: 1.022, seg: 24 });
    for (const [x, y] of [[0.5, 0.67], [0.55, 0.62], [0.47, 0.61]]) b.pod("dough", "#c98b62", [0.01, 0.01, 0.006], [s * x, y, 0.57 - (x - 0.47) * 0.75], { seg: 7, rows: 5 });
  }
  b.pod("dough", "#efd3a4", [0.075, 0.065, 0.075], [0.0, 0.69, 0.655], { warp: rough(0.08, 12), to: "#d9ab78" });
  b.cord("hide", "#7c3426", [[-0.19, 0.53, 0.63], [-0.1, 0.505, 0.665], [0.02, 0.52, 0.675], [0.14, 0.53, 0.655], [0.2, 0.565, 0.625]], (t) => 0.02 * (0.7 + sin(t * PI) * 0.5), { rows: 20, seg: 9 });
  b.cord("dough", "#e7c999", [[-0.1, 0.455, 0.65], [0, 0.44, 0.665], [0.1, 0.455, 0.655]], (t) => 0.024 * sin(t * PI), { rows: 10, seg: 9 });
  // сигара: лист, кольцо, пепел, уголёк
  const smoke: V3[] = [[0.13, 0.53, 0.64], [0.24, 0.545, 0.78], [0.38, 0.58, 0.95]];
  b.cord("hide", "#7a4a24", smoke, (t) => 0.05 + 0.008 * sin(t * PI) + 0.002 * sin(t * 50), { rows: 18, seg: 14, to: "#54300f" });
  b.cord("metal", "#c0392b", smoke, 0.061, { part: [0.24, 0.42], rows: 8, seg: 16 });
  for (const t of [0.235, 0.405]) b.cord("metal", GOLD, smoke, 0.064, { part: [t, t + 0.025], rows: 6, seg: 16 });
  b.pod("gloss", "#ff6a26", [0.046, 0.046, 0.03], [0.385, 0.581, 0.958], { ry: 0.65 });
  b.pod("stone", "#c9c6c0", [0.047, 0.047, 0.05], [0.41, 0.586, 0.986], { ry: 0.65, warp: rough(0.3, 24) });
  // пояс цвета игрока, бант и запонка
  b.lathe("cloth", color, [[0.62, 0], [0.7, 0.02], [0.72, 0.09], [0.71, 0.16], [0.63, 0.19]], [0, 0.23, 0], { s: [1.2, 1, 0.97], seg: 48, round: [16, 2], warp: (v) => { const k = 1 + 0.008 * sin(v.y * 130); v.x *= k; v.z *= k; }, to: shadeOf(color, 0.6) });
  bow(b, [-0.02, 0.4, 0.72], 0.17, color, false, 0.06);
  b.pod("gloss", "#ffffff", [0.026, 0.026, 0.016], [-0.02, 0.4, 0.768], { seg: 12, rows: 8 });
  fedora(b, [0.05, 1.27, 0.03], 0.4, "#2c2f37", color, -0.13, -0.15);
  both(limb, "arm", 0.84, 0.66, 0.12, (a, s) => {
    a.cord("dough", dough, [[-s * 0.06, 0.04, 0], [s * 0.1, -0.05, 0.05], [s * 0.13, -0.18, 0.16]], (t) => 0.115 - 0.025 * t, { rows: 14, seg: 18, to: "#d9bb8a" });
    a.lathe("cloth", "#ffffff", [[0.08, 0], [0.115, 0.01], [0.125, 0.045], [0.11, 0.075], [0.08, 0.075]], [s * 0.13, -0.17, 0.14], { aim: [s * 0.1, -0.7, 0.6], seg: 22, rows: 14 });
    a.rivet([s * 0.23, -0.2, 0.19], [s, 0, 0.4], 0.024, GOLD);
    a.pod("dough", "#fbecd0", [0.09, 0.085, 0.09], [s * 0.14, -0.24, 0.21], { warp: rough(0.08, 10) });
    a.cord("dough", "#fbecd0", [[s * 0.1, -0.2, 0.25], [s * 0.05, -0.17, 0.29], [s * 0.04, -0.12, 0.3]], (t) => 0.036 - t * 0.008, { rows: 8, seg: 10 });
    for (let i = 0; i < 3; i++) a.cord("dough", "#fbecd0", [[s * (0.1 + i * 0.045), -0.25, 0.27], [s * (0.1 + i * 0.045), -0.29, 0.31], [s * (0.1 + i * 0.045), -0.33, 0.29]], 0.034, { rows: 8, seg: 10 });
  });
  both(limb, "leg", 0.34, 0.24, 0.12, (l, s) => {
    l.cord("cloth", "#3a3d46", [[0, 0.04, -0.04], [0, -0.07, -0.02], [0, -0.13, 0]], (t) => 0.13 + 0.012 * sin(t * 20), { rows: 12, seg: 18 });
    shoe(l, [s * 0.02, -0.245, 0.06], 0.44, "gloss", "#1b1c21", "#f6f3ec", s * 0.2);
  });
};

/** Туфля с рантом, шнурками и строчкой. Носок к +z, длина l, подошва на высоте at. */
function shoe(s: Parameters<Model>[0], at: V3, l: number, kind: "gloss" | "hide", leather: string, spat: string | null, turn = 0) {
  const on = (x: number, y: number, z: number): V3 => [at[0] + x * cos(turn) + z * sin(turn), at[1] + y, at[2] - x * sin(turn) + z * cos(turn)];
  const sole: V2[] = [[-0.2, -0.4], [0, -0.46], [0.2, -0.4], [0.2, -0.15], [0.17, 0.04], [0.25, 0.32], [0.2, 0.54], [0, 0.63], [-0.2, 0.54], [-0.25, 0.32], [-0.17, 0.04], [-0.2, -0.15]].map(([x, z]): V2 => [x * l, z * l]);
  s.slab("hide", "#3b2418", sole, 0.07 * l, on(0, 0.075 * l, 0), { rx: PI / 2, ry: turn, bevel: 0.022 * l });
  s.slab("hide", "#24150d", sole.filter((_, i) => i < 4 || i > 10), 0.11 * l, on(0, 0.03 * l, 0), { rx: PI / 2, ry: turn, bevel: 0.02 * l });
  s.loft(kind, leather, [{ z: -0.4, y: 0.2, w: 0.1, up: 0.2, down: 0.09 }, { z: -0.3, y: 0.24, w: 0.18, up: 0.36, down: 0.13 }, { z: -0.05, y: 0.22, w: 0.18, up: 0.34, down: 0.11 }, { z: 0.15, y: 0.18, w: 0.2, up: 0.2, down: 0.08 }, { z: 0.36, y: 0.16, w: 0.235, up: 0.15, down: 0.06 }, { z: 0.52, y: 0.15, w: 0.18, up: 0.12, down: 0.05 }, { z: 0.6, y: 0.14, w: 0.08, up: 0.06, down: 0.03 }].map((q) => ({ z: q.z * l, y: q.y * l, w: q.w * l, up: q.up * l, down: q.down * l })), on(0, 0, 0), { ry: turn, seg: 28, rows: 26 });
  if (spat) {
    s.loft("cloth", spat, [{ z: -0.4, y: 0.24, w: 0.13, up: 0.22, down: 0.08 }, { z: -0.28, y: 0.27, w: 0.2, up: 0.4, down: 0.1 }, { z: -0.06, y: 0.25, w: 0.2, up: 0.38, down: 0.09 }, { z: 0.12, y: 0.22, w: 0.2, up: 0.2, down: 0.06 }, { z: 0.2, y: 0.2, w: 0.14, up: 0.12, down: 0.03 }].map((q) => ({ z: q.z * l, y: q.y * l, w: q.w * l, up: q.up * l, down: q.down * l })), on(0, 0, 0), { ry: turn, seg: 24, rows: 18, to: shadeOf(spat, 0.75) });
    for (let i = 0; i < 3; i++) s.rivet(on(sign(turn || 1) * 0.205 * l, (0.24 + i * 0.12) * l, (-0.03 - i * 0.05) * l), [sign(turn || 1), 0.1, 0.2], 0.018, INK);
  } else s.stitch(BONE, [on(-0.21 * l, 0.17 * l, 0.36 * l), on(-0.12 * l, 0.27 * l, 0.36 * l), on(0, 0.32 * l, 0.36 * l), on(0.12 * l, 0.27 * l, 0.36 * l), on(0.21 * l, 0.17 * l, 0.36 * l)], 12, 0.008);
  s.stitch(BONE, sole.map(([x, z]) => on(x * 0.93, 0.118 * l, z * 0.95)), 34, 0.006, true);
}

/** Чемодан: объездил полмира, набит купюрами, замок не держит. */
export const suitcase: Model = (b, color) => {
  const hide = "#9a5a2c";
  const [w, h, d] = [1.62, 1.06, 0.56];
  const cy = 0.63;
  // толстая кожа: бока выперло, углы сбиты
  const packed = (v: THREE.Vector3) => {
    const bulge = max(0, 1 - (v.x / (w / 2)) ** 2) * max(0, 1 - ((v.y - cy) / (h / 2)) ** 2);
    v.z += sign(v.z) * bulge * 0.085 * min(1, abs(v.z) / 0.15);
    v.y += 0.018 * sin(v.x * 3.4 + 0.6) * ((v.y - cy) / h);
    v.x += 0.012 * lumps(v.y * 4, v.z * 4, 1);
  };
  const body = (z0: number, z1: number, tone: string, grow = 0) => {
    const at = (z: number, k: number) => ({ z, y: cy, w: (w / 2) * k + grow, up: (h / 2) * k + grow, down: (h / 2) * k + grow, sq: 7 });
    b.loft("hide", tone, [at(z0, 0.93), at(z0 + 0.02, 0.985), at(z0 + 0.06, 1), at((z0 + z1) / 2, 1), at(z1 - 0.06, 1), at(z1 - 0.02, 0.985), at(z1, 0.93)], [0, 0, 0], { seg: 72, rows: 34, wrap: packed, to: shadeOf(tone, 0.6) });
  };
  body(-d / 2, -0.015, hide);
  body(0.03, d / 2, hide);
  b.loft("hide", "#2f180b", [-0.03, 0, 0.045].map((z) => ({ z, y: cy, w: w / 2 - 0.05, up: h / 2 - 0.05, down: h / 2 - 0.05, sq: 7 })), [0, 0, 0], { seg: 60, rows: 6, wrap: packed });
  const ring = (k: number, z: number): V3[] => Array.from({ length: 44 }, (_, i): V3 => { const a = (i / 44) * PI * 2; const p = 2 / 7; return [sign(cos(a)) * abs(cos(a)) ** p * (w / 2 - k), cy + sign(sin(a)) * abs(sin(a)) ** p * (h / 2 - k), z]; });
  // окантовка и двойная строчка
  for (const z of [-0.012, 0.032]) b.cord("metal", GOLD, ring(-0.004, z), 0.017, { closed: true, rows: 120, seg: 8 });
  for (const s of [-1, 1]) {
    b.cord("hide", "#6d3b18", ring(0.02, s * (d / 2 - 0.012)), 0.03, { closed: true, rows: 120, seg: 9 });
    b.stitch("#f3dcae", ring(0.075, s * (d / 2 + 0.022)), 74, 0.0085, true);
  }
  // ремни цвета игрока идут вокруг, пряжки с язычком и шлёвкой
  const lens = (x: number, y: number) => 0.085 * max(0, 1 - (x / (w / 2)) ** 2) * max(0, 1 - ((y - cy) / (h / 2)) ** 2);
  for (const s of [-1, 1]) {
    const x = s * 0.45;
    const front = (y: number) => d / 2 + lens(x, y) + 0.012;
    const path: V3[] = [];
    for (let i = 0; i <= 8; i++) { const y = cy - h / 2 + 0.05 + (i / 8) * (h - 0.1); path.push([x, y, front(y)]); }
    path.push([x, cy + h / 2 + 0.02, d / 2 - 0.05], [x, cy + h / 2 + 0.026, 0], [x, cy + h / 2 + 0.02, -d / 2 + 0.05]);
    for (let i = 8; i >= 0; i--) { const y = cy - h / 2 + 0.05 + (i / 8) * (h - 0.1); path.push([x, y, -front(y)]); }
    path.push([x, cy - h / 2 - 0.02, -d / 2 + 0.05], [x, cy - h / 2 - 0.02, d / 2 - 0.05]);
    const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)), true, "centripetal");
    strap(b, color, curve, 0.17, 0.034);
    for (const e of [-1, 1]) b.stitch("#ffffff", Array.from({ length: 9 }, (_, i): V3 => { const y = cy - h / 2 + 0.07 + (i / 8) * (h - 0.14); return [x + e * 0.066, y, front(y) + 0.02]; }), 20, 0.0075);
    buckle(b, [x, cy + 0.16, front(cy + 0.16) + 0.03], 0.25, 0.2, GOLD);
    b.slab("hide", shadeOf(color, 0.75), box(0.22, 0.05), 0.05, [x, cy - 0.02, front(cy) + 0.02], { sharp: true });
    for (let i = 0; i < 4; i++) b.lathe("metal", GOLD, [[0.011, 0], [0.02, 0.004], [0.018, 0.012], [0.01, 0.012]], [x, cy - 0.12 - i * 0.075, front(cy - 0.12 - i * 0.075) + 0.014], { aim: [0, 0, 1], seg: 12, rows: 8 });
    // замки: пластина, защёлка, скважина; один открыт
    const lx = s * 0.68;
    b.slab("metal", GOLD, box(0.16, 0.2, 0.03), 0.03, [lx, cy + 0.12, d / 2 + lens(lx, cy + 0.12) + 0.012], { sharp: true, bevel: 0.01 });
    b.slab("metal", STEEL, box(0.09, 0.1, 0.025), 0.03, [lx, cy + (s > 0 ? 0.23 : 0.15), d / 2 + (s > 0 ? 0.09 : 0.05)], { sharp: true, bevel: 0.01, rx: s > 0 ? -0.9 : 0 });
    b.slab("hide", INK, [[-0.01, 0.02], [0.01, 0.02], [0.007, -0.025], [-0.007, -0.025]], 0.012, [lx, cy + 0.065, d / 2 + lens(lx, cy) + 0.03], { sharp: true, bevel: 0.002 });
    // уголки: накладка в три лепестка с заклёпками
    for (const y of [-1, 1]) for (const z of [-1, 1]) {
      const at: V3 = [s * (w / 2 - 0.068), cy + y * (h / 2 - 0.068), z * (d / 2 - 0.068)];
      b.pod("metal", GOLD, [0.1, 0.1, 0.1], at, { warp: (v) => { const p = (t: number, m: number) => sign(t) * (abs(t) / m) ** 0.75 * m; v.set(p(v.x, 0.1), p(v.y, 0.1), p(v.z, 0.1)); }, seg: 24, rows: 18, to: "#a87716" });
      b.rivet([at[0] - s * 0.03, at[1] + y * 0.005, at[2] + z * 0.1], [0, 0, z], 0.02, STEEL);
      b.rivet([at[0] + s * 0.02, at[1] - y * 0.035, at[2] + z * 0.098], [0, 0, z], 0.02, STEEL);
      if (y < 0) b.lathe("hide", INK, [[0, 0], [0.05, 0], [0.06, 0.02], [0.045, 0.06], [0, 0.06]], [s * 0.56, 0.05, z * 0.17], { seg: 16, rows: 12 });
    }
    b.lathe("metal", GOLD, [[0, 0], [0.085, 0], [0.09, 0.02], [0.06, 0.035], [0.05, 0.06], [0, 0.065]], [s * 0.27, cy + h / 2 - 0.002, 0], { seg: 22, rows: 14 });
    b.cord("metal", GOLD, Array.from({ length: 10 }, (_, i): V3 => [s * 0.27 + cos((i / 10) * PI * 2) * 0.052, cy + h / 2 + 0.095 + sin((i / 10) * PI * 2) * 0.052, 0]), 0.015, { closed: true, seg: 8 });
  }
  // ручка в обмотке, багажная бирка
  const grip: V3[] = [[-0.27, 1.27, 0], [-0.24, 1.38, 0.01], [-0.1, 1.45, 0.012], [0.1, 1.445, -0.01], [0.24, 1.38, -0.008], [0.27, 1.27, 0]];
  b.cord("hide", "#4a240e", grip, (t) => 0.036 + 0.03 * sin(t * PI) ** 0.5, { rows: 30, seg: 16 });
  b.cord("hide", "#7c4320", grip, (t) => 0.071 + 0.005 * sin(t * 170), { part: [0.32, 0.7], rows: 60, seg: 16 });
  b.cord("cloth", "#e8dcc0", [[0.27, 1.25, 0.03], [0.36, 1.15, 0.24], [0.4, 0.98, 0.37]], 0.011, { rows: 14, seg: 6 });
  b.slab("cloth", "#f2e3bd", [[-0.055, 0.1], [0.055, 0.1], [0.08, 0.06], [0.08, -0.14], [-0.08, -0.14], [-0.08, 0.06]], 0.022, [0.41, 0.88, 0.405], { rz: 0.16, sharp: true, bevel: 0.006 });
  for (let i = 0; i < 3; i++) b.slab("cloth", i ? "#9b7f56" : "#b3322b", box(0.1 - i * 0.02, 0.013), 0.01, [0.415 + i * 0.005, 0.89 - i * 0.035, 0.42], { rz: 0.16, sharp: true, bevel: 0.002 });
  // наклейки: солнце над морем, пальма, печать
  const paste = (x: number, y: number) => d / 2 + lens(x, y) + 0.008;
  b.slab("cloth", "#2d74b8", Array.from({ length: 16 }, (_, i): V2 => [cos((i / 16) * PI * 2) * 0.17, sin((i / 16) * PI * 2) * 0.17]), 0.016, [-0.02, 0.36, paste(-0.02, 0.36)], { bevel: 0.004 });
  b.slab("cloth", "#ffd23e", Array.from({ length: 12 }, (_, i): V2 => [cos((i / 12) * PI * 2) * 0.075, sin((i / 12) * PI * 2) * 0.075]), 0.014, [0.01, 0.4, paste(0, 0.4) + 0.008], { bevel: 0.003 });
  for (const y of [0.33, 0.29]) b.cord("cloth", "#ffffff", [-0.12, -0.06, 0, 0.06, 0.11].map((x, i): V3 => [x - 0.02, y + (i % 2) * 0.018, paste(x, y) + 0.012]), 0.008, { rows: 16, seg: 6 });
  b.slab("cloth", "#e8505b", box(0.34, 0.22), 0.016, [-0.05, 0.86, paste(-0.05, 0.86)], { rz: 0.16, rx: -0.12, sharp: true, bevel: 0.004 });
  b.slab("cloth", "#fff3d6", box(0.29, 0.17), 0.016, [-0.05, 0.86, paste(-0.05, 0.86) + 0.006], { rz: 0.16, rx: -0.12, sharp: true, bevel: 0.004 });
  b.cord("cloth", "#8a5a2a", [[-0.09, 0.8, paste(0, 0.8) + 0.016], [-0.085, 0.86, paste(0, 0.86) + 0.018], [-0.06, 0.9, paste(0, 0.9) + 0.018]], 0.009, { rows: 8, seg: 6 });
  for (let i = 0; i < 5; i++) { const a = -0.3 + i * 0.95; b.tuft("#3c9c4a", [-0.06, 0.9, paste(0, 0.9) + 0.018], [-0.06 + cos(a) * 0.075, 0.9 + sin(a) * 0.05, paste(0, 0.9) + 0.02], 0.014, [0, 0.015, 0], "cloth"); }
  // купюры, которые не влезли: согнуты каждая по-своему
  for (const [x, y, a, k] of [[-0.83, 0.86, 0.5, 0], [-0.82, 0.5, -0.35, 1], [0.84, 0.62, -0.42, 2], [0.83, 0.92, 0.3, 3], [0.18, 1.19, 1.35, 4], [-0.48, 1.18, 1.75, 5]] as const) {
    const bend = (v: THREE.Vector3) => void (v.z += 0.05 * sin(v.x * 9 + k) + 0.02 * sin(v.y * 14));
    b.slab("cloth", k % 2 ? "#86c678" : "#6cb560", box(0.4, 0.2), 0.012, [x, y, 0.01], { rz: a, ry: 0.35 * (k % 2 ? 1 : -1), warp: bend, bevel: 0.003, sharp: true });
    b.slab("cloth", "#e7f3d4", box(0.1, 0.1, 0.045), 0.018, [x + cos(a) * 0.1 * sign(x), y + sin(a) * 0.1 * sign(x), 0.02], { rz: a, ry: 0.35 * (k % 2 ? 1 : -1), bevel: 0.003 });
  }
};

/** Ремень вдоль кривой: плоское сечение, фаски по краям. */
function strap(s: Parameters<Model>[0], color: string, curve: THREE.CatmullRomCurve3, wide: number, thick: number) {
  const pts = curve.getSpacedPoints(96).slice(0, -1);
  const cx = pts[0].x;
  const outline = pts.map((p): V2 => [p.z, p.y]);
  const mid = outline.reduce((m, p) => [m[0] + p[0] / outline.length, m[1] + p[1] / outline.length], [0, 0]);
  const inner = outline.map(([z, y]): V2 => { const n = Math.hypot(z - mid[0], y - mid[1]); return [z - ((z - mid[0]) / n) * thick, y - ((y - mid[1]) / n) * thick]; });
  s.slab("hide", color, outline, wide, [cx, 0, 0], { ry: -PI / 2, s: [1, 1, 1], sharp: true, bevel: 0.014, hole: inner.reverse(), to: shadeOf(color, 0.65) });
}

/** Туфля в цементе: таз, застывший раствор, ботинок с дырочками, носок на подвязке. */
export const cement: Model = (b, color) => {
  const zinc = "#a4b0ba";
  const oval = (v: THREE.Vector3) => {
    v.x *= 0.93;
    v.z *= 1.12;
    // вмятина сбоку: роняли
    const hit = exp(-((((v.x - 0.8) / 0.3) ** 2 + ((v.z - 0.3) / 0.35) ** 2 + ((v.y - 0.3) / 0.2) ** 2)));
    v.x -= hit * 0.12;
  };
  const wall: V2[] = [[0, 0.02], [0.4, 0.015], [0.66, 0], [0.71, 0.03], [0.76, 0.16], [0.83, 0.34], [0.9, 0.52], [0.945, 0.6], [1.0, 0.605], [1.015, 0.635], [0.99, 0.665], [0.95, 0.655], [0.915, 0.62], [0.86, 0.5], [0.83, 0.42]];
  b.lathe("metal", zinc, wall, [0, 0, 0], { warp: oval, seg: 56, rows: 52, to: "#59636d" });
  for (const y of [0.17, 0.4]) b.band("metal", "#c3ccd4", wall.slice(3, 7), y, y + 0.055, 0.022, [0, 0, 0], { warp: oval, seg: 56 });
  for (const s of [-1, 1]) {
    // ручки таза
    b.slab("metal", zinc, box(0.24, 0.12, 0.03), 0.03, [s * 0.865, 0.46, 0], { ry: s * PI / 2, rx: -0.2, sharp: true, bevel: 0.008 });
    b.cord("metal", STEEL, [[s * 0.88, 0.46, -0.11], [s * 0.96, 0.44, -0.13], [s * 1.0, 0.33, -0.1], [s * 1.0, 0.33, 0.1], [s * 0.96, 0.44, 0.13], [s * 0.88, 0.46, 0.11]], 0.024, { rows: 30, seg: 10 });
    for (const z of [-0.09, 0.09]) b.rivet([s * 0.885, 0.5, z], [s, 0.2, 0], 0.022, STEEL);
  }
  // раствор: волна застыла, края подтекли
  const set = (v: THREE.Vector3) => {
    const d = Math.hypot(v.x, v.z);
    v.y += 0.05 * lumps(v.x * 3.4, 1, v.z * 3.4) + 0.018 * lumps(v.x * 11, 3, v.z * 11) + 0.05 * exp(-(((d - 0.45) / 0.13) ** 2));
    oval(v);
  };
  b.lathe("stone", "#b9bab6", [[0, 0.575], [0.25, 0.575], [0.45, 0.58], [0.65, 0.572], [0.8, 0.578], [0.875, 0.59], [0.9, 0.56]].reverse() as V2[], [0, 0, 0], { warp: set, seg: 56, rows: 30, to: "#8d8e8b" });
  for (const [a, len, q] of [[0.5, 0.26, 0.055], [1.15, 0.4, 0.07], [2.5, 0.2, 0.05], [3.9, 0.3, 0.06], [5.2, 0.24, 0.055]]) {
    const at = (r: number, y: number): V3 => [cos(a) * r * 0.93, y, sin(a) * r * 1.12];
    b.cord("stone", "#c2c3bf", [at(0.93, 0.66), at(1.02, 0.67), at(1.03, 0.6), at(0.98 - len * 0.3, 0.64 - len)], (t) => q * (0.9 - t * 0.35) + (t > 0.85 ? 0.014 : 0), { rows: 18, seg: 12, warp: rough(0.02, 9) });
  }
  for (const [x, z, q] of [[-0.5, 0.62, 0.075], [0.58, -0.42, 0.09], [0.52, 0.6, 0.055], [-0.62, -0.35, 0.06], [-0.35, 0.78, 0.04]]) b.pod("stone", "#a3a4a0", [q, q * 0.7, q * 0.9], [x, 0.61, z], { warp: rough(0.35, 13, x), seg: 16, rows: 10 });
  // ботинок: союзка, накладной носок с дырочками, берцы, язычок
  const tan = "#7a3f1e";
  const dark = "#4a2411";
  b.loft("hide", "#2a150b", [{ z: -0.62, y: 0.66, w: 0.2, up: 0.05, down: 0.06, sq: 3 }, { z: -0.3, y: 0.66, w: 0.3, up: 0.05, down: 0.06, sq: 3 }, { z: 0.05, y: 0.66, w: 0.27, up: 0.05, down: 0.06, sq: 3 }, { z: 0.5, y: 0.67, w: 0.39, up: 0.05, down: 0.06, sq: 3 }, { z: 0.82, y: 0.68, w: 0.3, up: 0.05, down: 0.06, sq: 3 }, { z: 0.96, y: 0.69, w: 0.1, up: 0.04, down: 0.05, sq: 3 }], [0, 0, 0], { rows: 26 });
  b.stitch("#f0d6a4", Array.from({ length: 13 }, (_, i): V3 => { const a = (i / 12 - 0.5) * 3.6; return [sin(a) * 0.355, 0.725, 0.45 + cos(a) * 0.44]; }), 30, 0.011);
  const vamp = [{ z: -0.58, y: 0.92, w: 0.16, up: 0.28, down: 0.2 }, { z: -0.46, y: 0.95, w: 0.27, up: 0.42, down: 0.25 }, { z: -0.15, y: 0.95, w: 0.27, up: 0.42, down: 0.25 }, { z: 0.12, y: 0.88, w: 0.28, up: 0.28, down: 0.18 }, { z: 0.4, y: 0.82, w: 0.345, up: 0.2, down: 0.12 }, { z: 0.68, y: 0.79, w: 0.31, up: 0.17, down: 0.1 }, { z: 0.84, y: 0.78, w: 0.2, up: 0.11, down: 0.07 }, { z: 0.9, y: 0.77, w: 0.08, up: 0.05, down: 0.03 }];
  const crease = (v: THREE.Vector3) => void (v.y -= 0.016 * exp(-(((v.z - 0.3) / 0.1) ** 2)) * (1 + sin(v.z * 90)) * max(0, v.y - 0.85) * 5);
  b.loft("hide", tan, vamp, [0, 0, 0], { rows: 44, seg: 36, wrap: crease, to: dark });
  const cap = [{ z: 0.44, y: 0.81, w: 0.36, up: 0.205, down: 0.11 }, { z: 0.56, y: 0.8, w: 0.355, up: 0.2, down: 0.11 }, { z: 0.72, y: 0.79, w: 0.31, up: 0.175, down: 0.1 }, { z: 0.86, y: 0.78, w: 0.21, up: 0.12, down: 0.08 }, { z: 0.935, y: 0.77, w: 0.08, up: 0.05, down: 0.03 }];
  b.loft("hide", "#944f28", cap, [0, 0, 0], { rows: 26, seg: 36, wrap: (v) => void (v.z += 0.05 * cos(v.x * 9) * max(0, 0.55 - v.z) * 6), to: "#5b2c14" });
  for (let i = 0; i < 11; i++) { const a = (i / 10) * PI; b.pod("hide", "#2a1208", [0.013, 0.013, 0.01], [cos(a) * 0.345, 0.82 + sin(a) * 0.195, 0.53 + 0.05 * abs(cos(a))], { seg: 8, rows: 6 }); }
  for (const s of [-1, 1]) {
    // берец с люверсами
    b.loft("hide", "#8a4722", [{ z: -0.4, y: 1.02, w: 0.06, up: 0.31, down: 0.22, x: s * 0.23 }, { z: -0.15, y: 1.0, w: 0.06, up: 0.32, down: 0.2, x: s * 0.235 }, { z: 0.08, y: 0.95, w: 0.06, up: 0.24, down: 0.16, x: s * 0.23 }, { z: 0.24, y: 0.9, w: 0.045, up: 0.14, down: 0.1, x: s * 0.21 }].map((q) => ({ ...q, sq: 3.2 })), [0, 0, 0], { rows: 18, seg: 20, to: dark });
    b.stitch("#f0d6a4", [[s * 0.298, 1.27, -0.36], [s * 0.3, 1.25, -0.12], [s * 0.292, 1.13, 0.09], [s * 0.255, 0.97, 0.25]], 13, 0.009);
    for (let i = 0; i < 4; i++) b.lathe("metal", GOLD, [[0.013, 0], [0.026, 0.004], [0.024, 0.014], [0.013, 0.014]], [s * (0.17 + i * 0.004), 1.02 + i * 0.075, 0.2 - i * 0.085], { aim: [s * 0.45, 0.8, 0.5], seg: 14, rows: 8 });
  }
  b.loft("hide", dark, [{ z: -0.22, y: 1.33, w: 0.13, up: 0.03, down: 0.03 }, { z: -0.1, y: 1.24, w: 0.16, up: 0.03, down: 0.03 }, { z: 0.08, y: 1.09, w: 0.15, up: 0.03, down: 0.03 }, { z: 0.24, y: 0.99, w: 0.12, up: 0.025, down: 0.025 }], [0, 0, 0], { rows: 14, seg: 18 });
  // шнурки крест-накрест и бант
  const lace = "#f7edd6";
  for (let i = 0; i < 4; i++) {
    const [y, z] = [1.035 + i * 0.075, 0.215 - i * 0.085];
    for (const s of [-1, 1]) b.cord("cloth", lace, [[s * 0.18, y, z], [s * 0.06, y + 0.055, z + 0.012], [-s * 0.18, y + (i < 3 ? 0.075 : 0.02), z - (i < 3 ? 0.085 : 0.02)]], 0.022, { rows: 14, seg: 9, flat: 1 });
  }
  for (const s of [-1, 1]) {
    b.cord("cloth", lace, [[0, 1.33, 0.0], [s * 0.14, 1.41, 0.06], [s * 0.29, 1.36, 0.12], [s * 0.25, 1.26, 0.15], [s * 0.1, 1.29, 0.08], [0, 1.33, 0.02]], 0.021, { rows: 28, seg: 9 });
    b.cord("cloth", lace, [[0, 1.33, 0.02], [s * 0.1, 1.24, 0.16], [s * 0.2, 1.1, 0.24 - s * 0.03]], 0.019, { rows: 14, seg: 8 });
    b.cord("metal", STEEL, [[s * 0.185, 1.125, 0.23 - s * 0.03], [s * 0.2, 1.1, 0.243 - s * 0.03], [s * 0.21, 1.065, 0.25 - s * 0.03]], 0.023, { rows: 6, seg: 8 });
  }
  b.pod("cloth", lace, [0.045, 0.04, 0.045], [0, 1.335, 0.03]);
  // носок цвета игрока: сполз гармошкой, резинка, подвязка
  const sock: V2[] = [[0.24, 0], [0.265, 0.06], [0.245, 0.12], [0.275, 0.17], [0.25, 0.23], [0.275, 0.29], [0.255, 0.35], [0.26, 0.5], [0.27, 0.66], [0.262, 0.7]];
  const calf: V3 = [0, 1.22, -0.26];
  const lean = { rz: 0.05, rx: -0.04 };
  b.lathe("cloth", color, sock, calf, { ...lean, seg: 36, rows: 44, round: [7, 5], to: shadeOf(color, 0.65), warp: rough(0.03, 6) });
  for (const y of [0.37, 0.5]) b.band("cloth", "#ffffff", sock, y, y + 0.07, 0.014, calf, { ...lean, seg: 36, round: [7, 0.7] });
  b.lathe("cloth", shadeOf(color, 0.85), [[0.23, 0.62], [0.29, 0.63], [0.3, 0.68], [0.3, 0.75], [0.27, 0.79], [0.22, 0.78]], calf, { ...lean, seg: 60, rows: 20, round: [8, 1], warp: (v) => { const k = 1 + 0.02 * cos(Math.atan2(v.z, v.x) * 30); v.x *= k; v.z *= k; } });
  b.lathe("hide", "#26282e", [[0.235, 0.735], [0.22, 0.75], [0.12, 0.752], [0, 0.75]], calf, { ...lean, seg: 28, rows: 12 });
  b.slab("cloth", "#26282e", box(0.05, 0.3), 0.024, [0.205, 1.75, -0.13], { ry: 1.0, rz: 0.03, sharp: true });
  buckle(b, [0.222, 1.62, -0.12], 0.08, 0.07, GOLD, { ry: 1.0 });
};

/** Сапоги в ведре: вода плещется, из голенища торчит рыбий хвост. */
export const boots: Model = (b, color) => {
  const wall: V2[] = [[0, 0.02], [0.35, 0.015], [0.51, 0], [0.55, 0.03], [0.57, 0.12], [0.62, 0.36], [0.68, 0.64], [0.74, 0.88], [0.775, 0.93], [0.82, 0.935], [0.835, 0.965], [0.81, 0.995], [0.77, 0.985], [0.735, 0.95], [0.71, 0.85]];
  const dent = (v: THREE.Vector3) => {
    const hit = exp(-((((v.x + 0.55) / 0.22) ** 2 + ((v.z - 0.4) / 0.25) ** 2 + ((v.y - 0.4) / 0.2) ** 2)));
    v.x += hit * 0.07;
    v.z -= hit * 0.06;
  };
  b.lathe("gloss", color, wall, [0, 0, 0], { seg: 56, rows: 54, warp: dent, to: shadeOf(color, 0.45) });
  for (const [y0, y1] of [[0.16, 0.24], [0.6, 0.7]]) b.band("gloss", "#f6f3ea", wall.slice(3, 9), y0, y1, 0.014, [0, 0, 0], { seg: 56, warp: dent });
  for (const y of [0.3, 0.5]) b.band("gloss", shadeOf(color, 0.85), wall.slice(3, 9), y, y + 0.05, 0.024, [0, 0, 0], { seg: 56, warp: dent });
  b.lathe("metal", STEEL, [[0.8, 0.945], [0.845, 0.95], [0.852, 0.975], [0.835, 1.004], [0.8, 1.0]], [0, 0, 0], { seg: 56, rows: 12 });
  // вода: рябь кольцами от сапог
  b.lathe("gloss", "#5fa9c4", [[0.745, 0.86], [0.55, 0.885], [0.3, 0.885], [0, 0.885]], [0, 0, 0], { seg: 60, rows: 40, warp: (v) => void (v.y += 0.011 * sin(Math.hypot(v.x - 0.27, v.z) * 34) + 0.011 * sin(Math.hypot(v.x + 0.27, v.z) * 34)), to: "#3f86a3" });
  for (const [x, y, z, q] of [[0.05, 0.93, 0.5, 0.035], [-0.5, 0.93, 0.35, 0.03], [0.55, 0.94, 0.3, 0.026], [0.62, 0.75, 0.48, 0.026], [-0.36, 0.6, 0.63, 0.022], [0.12, 0.42, 0.665, 0.02]]) b.pod("gloss", "#bfe6f2", [q, q * 1.25, q], [x, y, z], { warp: (v) => { const k = 1 - 0.5 * max(0, v.y / (q * 1.25)); v.x *= k; v.z *= k; }, seg: 14, rows: 10 });
  // дужка с деревянной ручкой
  b.cord("metal", "#9aa5ae", [[-0.83, 0.88, 0], [-0.87, 0.94, 0.12], [-0.78, 1.0, 0.46], [-0.42, 1.04, 0.76], [0, 1.05, 0.87], [0.42, 1.04, 0.76], [0.78, 1.0, 0.46], [0.87, 0.94, 0.12], [0.83, 0.88, 0]], 0.024, { rows: 60, seg: 10 });
  b.lathe("hide", "#c38546", [[0, 0], [0.045, 0.01], [0.07, 0.06], [0.078, 0.17], [0.07, 0.28], [0.045, 0.33], [0, 0.34]], [-0.17, 1.05, 0.865], { aim: [1, 0, 0], seg: 22, warp: rough(0.04, 14), to: "#8a5527" });
  for (const s of [-1, 1]) {
    b.slab("metal", STEEL, box(0.17, 0.2, 0.05), 0.035, [s * 0.765, 0.84, 0], { ry: s * PI / 2, rx: -0.22, sharp: true, bevel: 0.01 });
    b.cord("metal", STEEL, Array.from({ length: 10 }, (_, i): V3 => [s * 0.83, 0.88 + sin((i / 10) * PI * 2) * 0.05, cos((i / 10) * PI * 2) * 0.05]), 0.02, { closed: true, seg: 9 });
    for (const y of [0.78, 0.9]) b.rivet([s * (0.755 + (y - 0.78) * 0.2), y, 0.055], [s, 0.2, 0], 0.02, GOLD);
    // голенище: гармошка, раструб, штрипка, пряжка, у каждого свой наклон
    const rubber = "#2f6b45";
    const at: V3 = [s * 0.28, 0.82, -0.04];
    const o = { rz: s * -0.13 + 0.03, rx: s > 0 ? -0.05 : 0.08 };
    const tall = s > 0 ? 1.06 : 0.92;
    const leg: V2[] = [[0.2, 0], [0.225, 0.08], [0.215, 0.16], [0.24, 0.24], [0.22, 0.33], [0.24, 0.42], [0.23, 0.6], [0.245, tall - 0.12], [0.262, tall - 0.02], [0.265, tall], [0.235, tall - 0.015], [0.22, tall - 0.14]];
    const sagging = (v: THREE.Vector3) => {
      const a = Math.atan2(v.z, v.x);
      const k = 1 + 0.03 * sin(a * 2 + v.y * 16 + s) * max(0, 0.6 - v.y);
      v.x *= k;
      v.z *= k * 1.06;
      v.z += v.y ** 2 * 0.05 * -s;
    };
    b.lathe("hide", rubber, leg, at, { ...o, seg: 40, rows: 56, warp: sagging, to: "#173a25" });
    b.band("hide", "#1b3d28", leg.slice(0, 9), tall - 0.19, tall - 0.05, 0.02, at, { ...o, seg: 40, warp: sagging });
    b.lathe("hide", "#0f1d14", [[0.225, tall - 0.1], [0.12, tall - 0.12], [0, tall - 0.12]], at, { ...o, seg: 24, rows: 10, warp: sagging });
    const top = (x: number, y: number, z: number): V3 => { const v = new THREE.Vector3(x, y, z); sagging(v); v.applyEuler(new THREE.Euler(o.rx, 0, o.rz, "YXZ")); return [at[0] + v.x, at[1] + v.y, at[2] + v.z]; };
    b.cord("hide", "#1b3d28", [top(-0.1, tall - 0.3, 0.235), top(0, tall - 0.29, 0.25), top(0.12, tall - 0.3, 0.22), top(0.22, tall - 0.32, 0.1)], 0.034, { rows: 16, seg: 9 });
    buckle(b, top(0.01, tall - 0.29, 0.268), 0.13, 0.11, GOLD, { rz: o.rz, rx: o.rx });
    for (const q of [-1, 1]) b.cord("hide", rubber, [top(q * 0.25, tall - 0.12, 0.05), top(q * 0.285, tall + 0.05, 0.03), top(q * 0.285, tall + 0.06, -0.03), top(q * 0.25, tall - 0.12, -0.05)], 0.022, { rows: 18, seg: 8 });
    // блик-заплатка на колене
    b.slab("hide", "#d5552e", box(0.14, 0.11, 0.03), 0.02, top(s * 0.04, 0.42, 0.268), { rz: s * 0.3, rx: -0.02 });
    if (s < 0) continue;
    // рыбий хвост
    const fish = "#7fa9bd";
    b.cord("gloss", fish, [top(0, tall - 0.2, 0), top(0.02, tall + 0.06, 0.02), top(0.06, tall + 0.24, 0.03), top(0.09, tall + 0.34, 0.03)], (t) => 0.16 - 0.11 * t, { rows: 20, seg: 18, to: "#dfeaf0" });
    for (let r = 0; r < 4; r++) for (let i = 0; i < 5 - (r % 2); i++) { const a = (i - (4 - (r % 2)) / 2) * 0.5; const q = 0.118 - r * 0.016; b.slab("gloss", r % 2 ? "#97bfd0" : "#6d9ab0", [[-0.03, 0.03], [0.03, 0.03], [0.027, -0.012], [0, -0.034], [-0.027, -0.012]], 0.014, top(0.02 + r * 0.013 + sin(a) * q, tall + 0.03 + r * 0.055, 0.02 + cos(a) * q), { ry: a, bevel: 0.004 }); }
    const f = top(0.09, tall + 0.32, 0.03);
    b.slab("gloss", "#5e8ba1", [[-0.04, 0], [0.04, 0], [0.12, 0.09], [0.24, 0.24], [0.1, 0.2], [0, 0.14], [-0.1, 0.22], [-0.24, 0.28], [-0.13, 0.1]], 0.035, f, { rz: -0.2, ry: 0.2, sharp: true, to: "#8db7c9" });
    for (let i = 0; i < 6; i++) { const a = (i - 2.5) * 0.3 - 0.2; b.cord("gloss", "#cfe3ec", [[f[0], f[1] + 0.03, f[2] + 0.022], [f[0] + sin(a) * 0.1, f[1] + 0.1, f[2] + 0.024], [f[0] + sin(a) * 0.23, f[1] + 0.2 - abs(a) * 0.02, f[2] + 0.018]], 0.0065, { rows: 7, seg: 5 }); }
  }
};

/** Кабриолет: плавники, хром, водитель за рулём. */
export const cabrio: Model = (b, color) => {
  const chrome = "#e9eef3";
  const cream = "#f5ead2";
  const night = shadeOf(color, 0.55);
  const cut = (z: number, y: number, w: number, up: number, down: number, sq = 4) => ({ z, y, w, up, down, sq });
  // кузов одной линией: нос опущен, корма вытянута
  b.loft("gloss", color, [cut(-1.4, 0.44, 0.4, 0.1, 0.12), cut(-1.34, 0.44, 0.52, 0.15, 0.17), cut(-1.05, 0.44, 0.57, 0.19, 0.2), cut(-0.6, 0.44, 0.585, 0.19, 0.21), cut(0, 0.42, 0.57, 0.17, 0.2), cut(0.5, 0.42, 0.58, 0.19, 0.2), cut(1.0, 0.42, 0.57, 0.19, 0.2), cut(1.28, 0.42, 0.53, 0.15, 0.18), cut(1.36, 0.42, 0.42, 0.1, 0.12)], [0, 0, 0], { seg: 56, rows: 60, to: night });
  b.loft("gloss", color, [cut(0.32, 0.56, 0.4, 0.07, 0.06, 3), cut(0.6, 0.56, 0.43, 0.115, 0.06, 3), cut(1.0, 0.55, 0.4, 0.09, 0.06, 3), cut(1.27, 0.5, 0.3, 0.04, 0.04, 3)], [0, 0, 0], { seg: 40, rows: 26 });
  b.loft("gloss", color, [cut(-0.62, 0.58, 0.4, 0.08, 0.06, 3), cut(-0.9, 0.57, 0.4, 0.09, 0.06, 3), cut(-1.3, 0.52, 0.33, 0.04, 0.04, 3)].reverse(), [0, 0, 0], { seg: 40, rows: 20 });
  b.cord("metal", chrome, [[0, 0.675, 0.55], [0, 0.65, 0.85], [0, 0.595, 1.18]], (t) => 0.018 - t * 0.006, { rows: 14, seg: 8 });
  // птица на капоте, своя
  b.slab("metal", chrome, [[0, 0.02], [0.13, 0.07], [0.05, -0.02], [0, -0.05], [-0.05, -0.02], [-0.13, 0.07]], 0.03, [0, 0.64, 1.16], { rx: -0.9, sharp: true });
  // салон: борта с кантом, стёганый диван, пол, приборная доска
  b.loft("hide", "#4b2a1a", [cut(-0.58, 0.57, 0.42, 0.045, 0.1, 5), cut(-0.1, 0.57, 0.45, 0.045, 0.1, 5), cut(0.3, 0.57, 0.42, 0.045, 0.1, 5)], [0, 0, 0], { seg: 32 });
  b.cord("hide", cream, Array.from({ length: 24 }, (_, i): V3 => { const a = (i / 24) * PI * 2; return [sign(cos(a)) * abs(cos(a)) ** 0.4 * 0.46, 0.625, -0.14 + sign(sin(a)) * abs(sin(a)) ** 0.4 * 0.46]; }), 0.035, { closed: true, rows: 80, seg: 12, to: "#c9b68f" });
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.133;
    b.pod("hide", i % 2 ? cream : color, [0.072, 0.2, 0.085], [x, 0.75, -0.47], { rx: -0.16, seg: 18, rows: 16, to: shadeOf(i % 2 ? cream : color, 0.6) });
    b.pod("hide", i % 2 ? cream : color, [0.072, 0.06, 0.18], [x, 0.64, -0.27], { seg: 18, rows: 14 });
    b.rivet([x, 0.8, -0.385], [0, 0.1, 1], 0.012, GOLD);
  }
  b.cord("hide", cream, [[-0.41, 0.9, -0.5], [-0.2, 0.945, -0.51], [0.2, 0.945, -0.51], [0.41, 0.9, -0.5]], 0.034, { rows: 22, seg: 10 });
  b.loft("gloss", night, [cut(0.18, 0.66, 0.41, 0.03, 0.05, 4), cut(0.26, 0.67, 0.42, 0.05, 0.06, 4), cut(0.35, 0.66, 0.4, 0.03, 0.05, 4)], [0, 0, 0], { seg: 28 });
  for (const x of [-0.28, -0.13, 0.2]) b.lathe("gloss", "#fffbe8", [[0, 0], [0.045, 0], [0.052, 0.008], [0.045, 0.016], [0, 0.014]], [x, 0.685, 0.178], { aim: [0, 0.25, -1], seg: 18, rows: 10 });
  // лобовое стекло в раме, зеркальце
  const glass: V2[] = [[-0.42, 0], [0.42, 0], [0.4, 0.2], [0.34, 0.27], [-0.34, 0.27], [-0.4, 0.2]];
  b.slab("gloss", "#b9e2ee", glass, 0.02, [0, 0.665, 0.4], { rx: -0.52, bevel: 0.006, to: "#8fc6d8" });
  b.cord("metal", chrome, [[-0.445, 0.64, 0.42], [-0.435, 0.82, 0.32], [-0.36, 0.91, 0.265], [0, 0.93, 0.255], [0.36, 0.91, 0.265], [0.435, 0.82, 0.32], [0.445, 0.64, 0.42]], 0.022, { rows: 40, seg: 9 });
  b.pod("metal", chrome, [0.075, 0.03, 0.018], [0.02, 0.87, 0.23], {});
  // руль
  b.cord("gloss", "#fff6e0", Array.from({ length: 14 }, (_, i): V3 => { const a = (i / 14) * PI * 2; return [-0.2 + cos(a) * 0.115, 0.815 + sin(a) * 0.105, 0.075 - sin(a) * 0.05]; }), 0.017, { closed: true, rows: 40, seg: 9 });
  for (const a of [0.4, 2.74, 4.71]) b.cord("metal", chrome, [[-0.2, 0.81, 0.09], [-0.2 + cos(a) * 0.055, 0.81 + sin(a) * 0.05, 0.085 - sin(a) * 0.025], [-0.2 + cos(a) * 0.11, 0.815 + sin(a) * 0.1, 0.075 - sin(a) * 0.05]], 0.011, { rows: 6, seg: 6 });
  b.cord("metal", chrome, [[-0.2, 0.81, 0.1], [-0.2, 0.75, 0.18], [-0.2, 0.7, 0.25]], 0.02, { rows: 6, seg: 8 });
  // водитель: локоть на борту, очки, усы, шляпа
  b.lathe("cloth", "#2a2d35", [[0.12, 0], [0.19, 0.06], [0.2, 0.17], [0.17, 0.25], [0.08, 0.3], [0, 0.31]], [-0.2, 0.66, -0.24], { s: [1.05, 1, 0.8], seg: 26 });
  b.slab("cloth", "#ffffff", [[-0.05, 0.08], [0.05, 0.08], [0, -0.09]], 0.03, [-0.2, 0.88, -0.09], { rx: -0.3, sharp: true });
  b.slab("cloth", color, [[-0.018, 0.05], [0.018, 0.05], [0.025, -0.05], [0, -0.075], [-0.025, -0.05]], 0.025, [-0.2, 0.855, -0.07], { rx: -0.3, sharp: true });
  b.cord("cloth", "#2a2d35", [[-0.36, 0.88, -0.24], [-0.47, 0.76, -0.16], [-0.5, 0.7, -0.02]], 0.06, { rows: 14, seg: 12 });
  b.cord("cloth", "#2a2d35", [[-0.05, 0.88, -0.2], [-0.02, 0.8, -0.08], [-0.11, 0.84, 0.03]], 0.055, { rows: 14, seg: 12 });
  for (const at of [[-0.5, 0.69, 0.03], [-0.115, 0.85, 0.06]] as V3[]) b.pod("dough", "#e5b18a", [0.045, 0.042, 0.052], at, { warp: rough(0.12, 20) });
  b.pod("dough", "#e5b18a", [0.135, 0.15, 0.14], [-0.2, 1.08, -0.2], { warp: (v) => void (v.x *= 1 + 0.14 * exp(-(((v.y + 0.06) / 0.05) ** 2))), to: "#b97f58" });
  b.pod("dough", "#dfa37b", [0.032, 0.036, 0.045], [-0.2, 1.065, -0.055]);
  for (const s of [-1, 1]) {
    b.slab("gloss", "#101218", [[-0.045, 0.026], [0.045, 0.026], [0.04, -0.018], [0.012, -0.034], [-0.03, -0.028]], 0.02, [-0.2 + s * 0.056, 1.11, -0.065], { ry: s * 0.25 });
    b.cord("fur", "#2b1c14", [[-0.2, 1.03, -0.05], [-0.2 + s * 0.045, 1.022, -0.055], [-0.2 + s * 0.085, 1.045, -0.085]], (t) => 0.017 * (1.1 - t), { rows: 8, seg: 7 });
    b.pod("dough", "#dfa37b", [0.02, 0.04, 0.03], [-0.2 + s * 0.145, 1.08, -0.2], { seg: 12, rows: 8 });
  }
  b.cord("hide", "#8a3b2c", [[-0.235, 0.995, -0.07], [-0.2, 0.988, -0.062], [-0.15, 1.002, -0.075]], 0.008, { rows: 8, seg: 6 });
  fedora(b, [-0.2, 1.18, -0.2], 0.115, "#2c2f37", color, 0.12, 0.1);

  for (const s of [-1, 1]) {
    // плавник: острый, с хромом по кромке, ракетные огни
    b.slab("gloss", color, [[-1.42, 0.5], [-1.42, 0.9], [-1.3, 0.87], [-0.85, 0.68], [-0.35, 0.6], [-0.35, 0.5]], 0.09, [s * 0.5, 0, 0], { ry: -PI / 2, sharp: true, bevel: 0.032, to: night });
    b.cord("metal", chrome, [[s * 0.5, 0.905, -1.425], [s * 0.5, 0.875, -1.29], [s * 0.5, 0.685, -0.84], [s * 0.505, 0.61, -0.36]], (t) => 0.021 - t * 0.008, { rows: 24, seg: 8 });
    for (const y of [0.66, 0.78]) {
      b.lathe("metal", chrome, [[0.03, 0], [0.056, 0.005], [0.062, 0.03], [0.052, 0.05], [0.03, 0.05]], [s * 0.5, y, -1.39], { aim: [0, 0, -1], seg: 18, rows: 10 });
      b.lathe("gloss", "#ff2f1f", [[0, 0], [0.046, 0.0], [0.047, 0.04], [0.03, 0.11], [0, 0.15]], [s * 0.5, y, -1.42], { aim: [0, 0, -1], seg: 18, rows: 14 });
    }
    // молдинг, дверь, ручка, крыло спереди с порталами
    b.cord("metal", chrome, [[s * 0.545, 0.44, 1.26], [s * 0.6, 0.46, 0.9], [s * 0.605, 0.44, 0.2], [s * 0.61, 0.47, -0.5], [s * 0.6, 0.55, -1.2]], (t) => 0.014 + 0.012 * t, { rows: 40, seg: 8 });
    b.cord("hide", night, [[s * 0.57, 0.62, 0.26], [s * 0.597, 0.5, 0.25], [s * 0.585, 0.27, 0.22]], 0.007, { rows: 10, seg: 5 });
    b.cord("hide", night, [[s * 0.575, 0.62, -0.42], [s * 0.605, 0.5, -0.43], [s * 0.59, 0.27, -0.4]], 0.007, { rows: 10, seg: 5 });
    b.cord("metal", chrome, [[s * 0.605, 0.54, -0.36], [s * 0.635, 0.545, -0.31], [s * 0.605, 0.54, -0.24]], 0.016, { rows: 9, seg: 8 });
    for (let i = 0; i < 3; i++) b.lathe("metal", chrome, [[0.016, 0], [0.033, 0.004], [0.03, 0.016], [0.018, 0.012]], [s * 0.587, 0.54, 0.62 + i * 0.09], { aim: [s, 0.1, 0], seg: 14, rows: 8 });
    b.lathe("metal", chrome, [[0, 0], [0.03, 0.01], [0.055, 0.04], [0.05, 0.075], [0, 0.085]], [s * 0.6, 0.72, 0.36], { aim: [s * 0.3, 0.25, -1], seg: 18, rows: 14 });
    b.cord("metal", chrome, [[s * 0.55, 0.62, 0.38], [s * 0.59, 0.67, 0.38], [s * 0.6, 0.71, 0.37]], 0.012, { rows: 6, seg: 6 });
    // фары: козырёк, ободок, рифлёное стекло
    for (const dx of [0.265, 0.425]) {
      b.lathe("metal", chrome, [[0.07, -0.04], [0.095, 0], [0.1, 0.03], [0.088, 0.05], [0.072, 0.035]], [s * dx, 0.47, 1.31], { aim: [0, 0, 1], seg: 24, rows: 14 });
      b.lathe("gloss", "#fff2b4", [[0, 0.075], [0.04, 0.066], [0.072, 0.03], [0.074, 0.0]].reverse() as V2[], [s * dx, 0.47, 1.31], { aim: [0, 0, 1], seg: 24, rows: 12, warp: (v) => void (v.y += 0.004 * sin(v.x * 110)) });
    }
    // «клыки» бампера, подфарник
    for (const z of [1, -1]) b.lathe("metal", chrome, [[0.065, 0], [0.066, 0.03], [0.045, 0.09], [0.018, 0.125], [0, 0.13]], [s * 0.24, 0.265, z * 1.44], { aim: [0, 0, z], seg: 18, rows: 14 });
    b.pod("gloss", "#ffa52e", [0.05, 0.026, 0.02], [s * 0.45, 0.33, 1.385], {});
    for (const z of [-0.82, 0.82]) {
      // колёсная арка, шина с протектором, белый борт, колпак со спицами
      b.cord("gloss", color, Array.from({ length: 11 }, (_, i): V3 => { const a = (i / 10) * PI; return [s * 0.575, 0.27 + sin(a) * 0.3, z + cos(a) * 0.325]; }), 0.04, { rows: 30, seg: 10 });
      const hub: V3 = [s * 0.5, 0.265, z];
      const out: V3 = [s, 0, 0];
      b.lathe("hide", "#23252a", [[0.13, -0.1], [0.22, -0.1], [0.258, -0.07], [0.268, 0], [0.258, 0.07], [0.225, 0.1], [0.13, 0.1]], hub, { aim: out, seg: 44, rows: 22, warp: (v) => { const a = Math.atan2(v.z, v.x); const d = Math.hypot(v.x, v.z); if (d > 0.25) { const k = 1 - 0.018 * (sin(a * 26 + v.y * 20) > 0 ? 1 : 0); v.x *= k; v.z *= k; } } });
      b.lathe("hide", "#fdfbf4", [[0.15, 0.1], [0.165, 0.112], [0.2, 0.113], [0.215, 0.1]].reverse() as V2[], hub, { aim: out, seg: 36, rows: 10 });
      b.lathe("metal", chrome, [[0.152, 0.092], [0.155, 0.12], [0.135, 0.13], [0.115, 0.1], [0.07, 0.115], [0.05, 0.15], [0.02, 0.165], [0, 0.166]], hub, { aim: out, seg: 30, rows: 30 });
      for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; b.cord("metal", chrome, [[hub[0] + s * 0.125, hub[1] + sin(a) * 0.055, z + cos(a) * 0.055], [hub[0] + s * 0.118, hub[1] + sin(a) * 0.09, z + cos(a) * 0.09], [hub[0] + s * 0.128, hub[1] + sin(a) * 0.125, z + cos(a) * 0.125]], 0.013, { rows: 6, seg: 6 }); }
      b.pod("gloss", color, [0.024, 0.024, 0.024], [hub[0] + s * 0.163, hub[1], z], { seg: 12, rows: 8 });
    }
  }
  // решётка: рама, планки, ромбики
  b.slab("hide", "#1a1c21", box(0.86, 0.17, 0.05), 0.05, [0, 0.345, 1.35], { sharp: true });
  b.cord("metal", chrome, [[-0.44, 0.35, 1.36], [-0.4, 0.42, 1.38], [0, 0.435, 1.395], [0.4, 0.42, 1.38], [0.44, 0.35, 1.36], [0.4, 0.27, 1.38], [0, 0.26, 1.395], [-0.4, 0.27, 1.38]], 0.018, { closed: true, rows: 60, seg: 8 });
  for (let i = 0; i < 11; i++) b.slab("metal", chrome, box(0.018, 0.15), 0.02, [(i - 5) * 0.076, 0.345, 1.385], { sharp: true, bevel: 0.005 });
  for (const y of [0.31, 0.38]) b.slab("metal", chrome, box(0.82, 0.016), 0.02, [0, y, 1.392], { sharp: true, bevel: 0.005 });
  // бамперы и номера
  for (const z of [1, -1]) {
    b.cord("metal", chrome, [[-0.6, 0.24, z * 1.18], [-0.57, 0.225, z * 1.36], [-0.3, 0.215, z * 1.45], [0, 0.213, z * 1.465], [0.3, 0.215, z * 1.45], [0.57, 0.225, z * 1.36], [0.6, 0.24, z * 1.18]], (t) => 0.056 - 0.012 * abs(t - 0.5), { rows: 48, seg: 14, to: "#8b969f" });
    b.slab("cloth", "#fdf6df", box(0.27, 0.12, 0.02), 0.025, [0, 0.24, z * 1.53], { ry: z < 0 ? PI : 0, sharp: true, bevel: 0.006 });
    for (let i = 0; i < 4; i++) b.slab("cloth", "#1d3b7a", box(0.034, 0.066), 0.012, [(i - 1.5) * 0.056, 0.24, z * 1.545], { ry: z < 0 ? PI : 0, sharp: true, bevel: 0.002 });
  }
  // антенна с хвостиком и кости на зеркальце
  b.cord("metal", chrome, [[0.46, 0.6, 0.62], [0.47, 0.95, 0.56], [0.5, 1.28, 0.44]], (t) => 0.011 * (1.2 - t * 0.6), { rows: 16, seg: 6 });
  b.tuft("#b9653a", [0.5, 1.28, 0.44], [0.6, 1.12, 0.3], 0.05, [0.04, 0.03, -0.02]);
  for (const [x, y, k] of [[-0.01, 0.76, 0], [0.06, 0.73, 1]]) {
    b.cord("cloth", "#ffffff", [[0.02, 0.85, 0.225], [x + 0.01, 0.82, 0.215], [x, y + 0.03, 0.21]], 0.005, { rows: 5, seg: 5 });
    b.slab("fur", mixOf(color, "#ffffff", 0.75), box(0.06, 0.06, 0.012), 0.06, [x, y, 0.205], { ry: 0.4 + k, rz: 0.2, bevel: 0.012 });
    for (const q of [-0.014, 0.014]) b.pod("gloss", INK, [0.007, 0.007, 0.004], [x + q - 0.012, y + q, 0.24], { seg: 6, rows: 5 });
  }
};
