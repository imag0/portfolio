import type { Vector3 } from "three";
import type { V3 } from "../sculpt";
import { GOLD, INK, both, bow, fedora, mixed, rough, shadeOf, type Model } from "./common";

const { sin, cos, PI, max, min, abs, exp } = Math;

/** Гусь: шея вопросительным знаком, кепка, шарф и взгляд вышибалы. */
export const goose: Model = (b, color, limb) => {
  const white = "#f7f5ef";
  const cool = "#c9d0d8";
  const orange = "#f08c22";
  const r: V3 = [0.5, 0.47, 0.74];
  const c: V3 = [0, 0.8, -0.1];
  const hull = (v: Vector3) => {
    const z = (v.z + 0.1) / 0.74;
    // лодочкой: грудь полная, хвост вверх
    v.x *= z > 0 ? 1.04 : 1 - 0.42 * z * z;
    v.y += z < 0 ? 0.26 * z * z : 0.07 * z;
  };
  b.pod("fur", white, r, c, { wrap: mixed(hull, rough(0.018, 8)), seg: 40, rows: 28, to: cool });
  for (let row = 4; row >= 0; row--)
    for (let i = 0; i < 7 - (row % 2); i++) {
      const a = (i - (6 - (row % 2)) / 2) * 0.28;
      const y = 0.42 - row * 0.24;
      b.patch("fur", row % 2 ? "#e9ebee" : "#ffffff", r, [sin(a) * cos(y), sin(y), cos(a) * cos(y)], 0.17, 0.2, c, { wrap: hull, lift: 1.035 - row * 0.002, seg: 16, rows: 5, to: "#cfd6de" });
    }
  for (let i = 0; i < 7; i++) b.feather(i % 2 ? "#e4e8ed" : "#ffffff", 0.52 - abs(i - 3) * 0.045, 0.19, [(i - 3) * 0.055, 1.02 - abs(i - 3) * 0.02, -0.66], { rx: 2.05 + (i % 2) * 0.05, ry: (i - 3) * -0.2 }, "#b9c2cc");
  for (let i = 0; i < 7; i++) b.tuft("#ffffff", [(i - 3) * 0.08, 0.42, 0.05 - abs(i - 3) * 0.04], [(i - 3) * 0.1, 0.28, 0.12], 0.075);

  limb("head", 0, 1.02, 0.36, (h) => {
    const neck: V3[] = [[0, -0.18, -0.12], [0, 0.04, 0.06], [0.02, 0.3, 0.12], [0.03, 0.55, 0.02], [0.02, 0.78, 0.0], [0, 0.95, 0.09]];
    h.cord("fur", white, neck, (t) => 0.27 - 0.135 * min(1, t * 1.7) + 0.02 * t, { rows: 34, seg: 26, wrap: rough(0.02, 10), to: cool });
    const hr: V3 = [0.225, 0.225, 0.29];
    const hc: V3 = [0, 1.0, 0.13];
    const skull = (v: Vector3) => void (v.x *= 1 + 0.1 * exp(-(((v.y - 0.95) / 0.12) ** 2)));
    h.pod("fur", white, hr, hc, { wrap: skull, to: "#dbe0e6" });
    // клюв: шишка, ноготь, пилочка по краю
    h.loft("hide", orange, [{ z: 0.32, y: 1.0, w: 0.125, up: 0.13, down: 0.03 }, { z: 0.42, y: 0.985, w: 0.115, up: 0.095, down: 0.025 }, { z: 0.54, y: 0.965, w: 0.11, up: 0.06, down: 0.02 }, { z: 0.66, y: 0.95, w: 0.09, up: 0.045, down: 0.02 }, { z: 0.74, y: 0.935, w: 0.04, up: 0.03, down: 0.02 }], [0, 0, 0], { seg: 26, to: "#cf6a10" });
    h.loft("hide", "#d5700f", [{ z: 0.32, y: 0.93, w: 0.1, up: 0.03, down: 0.045 }, { z: 0.48, y: 0.905, w: 0.095, up: 0.018, down: 0.035 }, { z: 0.63, y: 0.885, w: 0.075, up: 0.012, down: 0.025 }, { z: 0.7, y: 0.885, w: 0.03, up: 0.01, down: 0.014 }], [0.012, 0, 0], { seg: 22 });
    h.pod("hide", "#ffd9a6", [0.036, 0.02, 0.034], [0, 0.955, 0.725]);
    for (const s of [-1, 1]) {
      h.pod("hide", "#7a3b08", [0.012, 0.014, 0.035], [s * 0.068, 1.02, 0.5], { rz: s * 0.4, seg: 10, rows: 7 });
      for (let i = 0; i < 6; i++) h.claw("#fff6e6", [s * (0.108 - i * 0.004), 0.955 - i * 0.004, 0.42 + i * 0.042], [s * (0.106 - i * 0.004), 0.925 - i * 0.004, 0.425 + i * 0.042], 0.011, 0);
      h.eye([s * 0.15, 1.075, 0.27], 0.088, { look: [s * 0.18 + 0.06, -0.12, 1], iris: "#3d7fb8", skin: "#e3e7ec", lid: s > 0 ? 0.42 : 0.56, low: -0.6, tilt: s * 0.5, kind: "fur", rim: "#e39a4a" });
      // брови домиком наоборот
      h.cord("fur", "#3a3530", [[s * 0.05, 1.105 - (s > 0 ? 0.01 : 0), 0.395], [s * 0.14, 1.155, 0.365], [s * 0.24, 1.18 + (s > 0 ? 0.015 : 0), 0.26]], (t) => 0.034 * (1 - t * 0.65), { rows: 12 });
      for (let i = 0; i < 3; i++) h.tuft(white, [s * 0.2, 0.93 - i * 0.05, 0.1], [s * (0.285 - i * 0.02), 0.875 - i * 0.055, 0.03], 0.045);
    }
    // шрам крест-накрест
    h.cord("hide", "#d58a80", [[-0.19, 0.99, 0.3], [-0.2, 0.93, 0.29], [-0.19, 0.87, 0.27]], 0.011, { rows: 8, seg: 6 });
    for (const y of [0.965, 0.93, 0.895]) h.cord("hide", "#b9655b", [[-0.165, y, 0.325], [-0.205, y - 0.004, 0.29], [-0.228, y, 0.25]], 0.0065, { rows: 5, seg: 5 });
    // кепка-восьмиклинка
    const cap: V3 = [0, 1.185, 0.05];
    const o = { rx: 0.12, rz: -0.1 };
    const tweed = "#6d6256";
    h.lathe("cloth", tweed, [[0.2, 0], [0.25, 0.01], [0.33, 0.05], [0.35, 0.1], [0.31, 0.155], [0.18, 0.2], [0, 0.21]], cap, { ...o, seg: 48, to: "#443c33", warp: (v) => { const a = Math.atan2(v.z, v.x); const k = 1 + 0.035 * abs(cos(a * 4)); v.x *= k; v.z *= k * 1.08; v.y += 0.012 * sin(a * 5) - max(0, v.z) * 0.16; } });
    for (let i = 0; i < 4; i++) { const a = (i / 8) * PI * 2 + 0.39; h.cord("cloth", "#3f372f", [-0.29, -0.16, 0, 0.16, 0.29].map((q): V3 => [cap[0] + cos(a) * q, cap[1] + 0.217 - q * q * 1.05 - sin(a) * q * 0.2, cap[2] + sin(a) * q * 1.05]), 0.009, { rows: 16, seg: 6 }); }
    h.pod("cloth", "#3f372f", [0.034, 0.02, 0.034], [cap[0] + 0.015, cap[1] + 0.225, cap[2] + 0.0], { seg: 14, rows: 8 });
    h.slab("cloth", tweed, [[-0.23, 0.04], [-0.2, -0.09], [-0.08, -0.17], [0.08, -0.17], [0.2, -0.09], [0.23, 0.04], [0, 0.0]], 0.045, [0.01, 1.215, 0.3], { rx: -1.36, rz: -0.08, to: "#4c443a" });
    // шарф цвета игрока: два витка, хвост с бахромой
    const loop = (y: number, q: number, tilt: number): V3[] => Array.from({ length: 12 }, (_, i): V3 => { const a = (i / 12) * PI * 2; return [cos(a) * q + 0.02, y + sin(a) * tilt, sin(a) * q + 0.1]; });
    const wool = { closed: true, rows: 64, seg: 16, to: shadeOf(color, 0.6) };
    h.cord("cloth", color, loop(0.24, 0.225, -0.05), (t) => 0.088 + 0.008 * sin(t * PI * 26), wool);
    h.cord("cloth", shadeOf(color, 0.92), loop(0.36, 0.195, 0.045), (t) => 0.078 + 0.008 * sin(t * PI * 22), wool);
    h.pod("cloth", color, [0.1, 0.105, 0.085], [0.14, 0.26, 0.31], { warp: rough(0.1, 12), to: shadeOf(color, 0.6) });
    for (const [x, len, a] of [[0.13, 0.52, 0.06], [0.22, 0.36, 0.3]]) {
      const end: V3 = [x + sin(a) * len, 0.24 - len * 0.92, 0.42];
      const slope = (v: Vector3) => void (v.z += 0.018 * sin(v.y * 15 + x * 20));
      h.slab("cloth", color, [[-0.085, 0], [0.085, 0], [0.105, -len * 0.5], [0.1, -len], [-0.1, -len], [-0.105, -len * 0.5]], 0.055, [x, 0.22, 0.4], { rz: a, rx: -0.03, warp: slope, sharp: true, to: shadeOf(color, 0.8) });
      for (const y of [0.72, 0.84]) h.slab("cloth", "#ffffff", [[-0.107, -0.016], [0.107, -0.016], [0.107, 0.016], [-0.107, 0.016]], 0.064, [x + sin(a) * len * y, 0.22 - len * y * 0.955, 0.412], { rz: a, rx: -0.03, sharp: true, bevel: 0.01 });
      for (let i = 0; i < 6; i++) h.cord("cloth", i % 2 ? "#ffffff" : color, [[end[0] + (i - 2.5) * 0.033, end[1] - 0.005, end[2] + 0.01], [end[0] + (i - 2.5) * 0.038, end[1] - 0.05, end[2] + 0.02], [end[0] + (i - 2.5) * 0.04, end[1] - 0.1 - (i % 2) * 0.015, end[2] + 0.01]], 0.0125, { rows: 6, seg: 6 });
    }
  });
  both(limb, "arm", 0.44, 0.98, 0.02, (a, s) => {
    a.pod("fur", "#ffffff", [0.1, 0.27, 0.42], [s * 0.06, -0.12, -0.12], { rx: 0.28, wrap: rough(0.02, 9), to: "#d9dfe6" });
    for (let i = 0; i < 6; i++) a.feather(i % 2 ? "#d4dbe3" : "#e9edf1", 0.6 - i * 0.03, 0.16, [s * (0.1 + i * 0.006), -0.13 + i * 0.03, -0.2 - i * 0.07], { ry: s * PI / 2, rz: s * (0.88 + i * 0.09) }, "#a9b4c0");
    for (let i = 0; i < 6; i++) a.feather("#f6f7f8", 0.36, 0.15, [s * (0.145 + i * 0.003), 0.0 + i * 0.012, 0.1 - i * 0.08], { ry: s * PI / 2, rz: s * (0.52 + i * 0.07) }, "#c3ccd6");
    for (let i = 0; i < 5; i++) a.feather("#ffffff", 0.23, 0.13, [s * 0.168, 0.09, 0.15 - i * 0.085], { ry: s * PI / 2, rz: s * (0.36 + i * 0.07) }, "#d7dee5");
  });
  webbed(limb, 0.2, 0.42, 0.02, 0.36, orange, "#b9560a", white);
};

type LimbMaker = Parameters<Model>[2];
/** Перепончатые лапы: штанишки, голень с кольцами, три пальца и перепонка. */
function webbed(limb: LimbMaker, x: number, y: number, z: number, drop: number, color: string, dark: string, fluff: string) {
  both(limb, "leg", x, y, z, (l, s) => {
    l.pod("fur", fluff, [0.13, 0.14, 0.15], [0, 0.02, 0], { warp: rough(0.05, 9), to: shadeOf(fluff, 0.82) });
    l.cord("hide", color, [[0, 0, 0], [0, -drop * 0.5, 0.015], [0, -drop, 0]], (t) => 0.05 + 0.012 * exp(-(((t - 0.5) / 0.12) ** 2)) + 0.004 * sin(t * 60), { rows: 24, seg: 14, to: dark });
    const turn = s * 0.22;
    const at = (a: number, q: number): V3 => [sin(a + turn) * q, -drop - 0.02, cos(a + turn) * q - 0.03];
    const rim: [number, number][] = [];
    for (const [a, q] of [[-0.62, 0.36], [-0.32, 0.29], [0, 0.4], [0.32, 0.29], [0.62, 0.36]]) rim.push([sin(a + turn) * q, cos(a + turn) * q - 0.03]);
    l.slab("hide", color, [[-0.045, -0.05], ...rim.map(([a, c]): [number, number] => [a, c]), [0.045, -0.05]], 0.035, [0, -drop - 0.032, 0], { rx: PI / 2, sharp: true, bevel: 0.012, to: dark });
    for (const a of [-0.62, 0, 0.62]) {
      const q = a ? 0.35 : 0.39;
      l.cord("hide", color, [[0, -drop + 0.01, -0.02], at(a, q * 0.5), at(a, q)], (t) => 0.042 - 0.014 * t + 0.004 * sin(t * 24), { rows: 16, seg: 10 });
      const tip = at(a, q);
      l.claw(INK, tip, [tip[0] * 1.17, tip[1] - 0.012, tip[2] * 1.17], 0.018, 0.014);
    }
    l.cord("hide", color, [[0, -drop + 0.03, -0.02], [0, -drop + 0.02, -0.08], [0, -drop - 0.02, -0.13]], (t) => 0.028 - t * 0.01, { rows: 7, seg: 8 });
  });
}

/** Утка: шёлковый бант, шляпа набекрень, золотая цепь. */
export const duck: Model = (b, color, limb) => {
  const yellow = "#ffc928";
  const amber = "#e39a0c";
  const orange = "#f2701c";
  const r: V3 = [0.6, 0.5, 0.74];
  const c: V3 = [0, 0.64, -0.06];
  const hull = (v: Vector3) => {
    const z = (v.z + 0.06) / 0.74;
    v.x *= z > 0 ? 1.05 : 1 - 0.36 * z * z;
    v.y += z < 0 ? 0.3 * z * z : 0.05 * z;
    if (v.y < 0.2) v.y = 0.2 + (v.y - 0.2) * 0.5;
  };
  b.pod("fur", yellow, r, c, { wrap: mixed(hull, rough(0.02, 7)), seg: 40, rows: 28, to: "#e8930f" });
  for (let row = 3; row >= 0; row--)
    for (let i = 0; i < 6 - (row % 2); i++) {
      const a = (i - (5 - (row % 2)) / 2) * 0.34;
      const y = 0.32 - row * 0.28;
      b.patch("fur", row % 2 ? "#ffd348" : "#ffc322", r, [sin(a) * cos(y), sin(y), cos(a) * cos(y)], 0.2, 0.22, c, { wrap: hull, lift: 1.034 - row * 0.002, seg: 16, rows: 5, to: "#f0a516" });
    }
  // хвост крючками: гордость
  for (let i = 0; i < 5; i++) b.feather(i % 2 ? "#ffd348" : "#f7b91c", 0.4 - abs(i - 2) * 0.04, 0.18, [(i - 2) * 0.07, 0.96, -0.68], { rx: 2.25, ry: (i - 2) * -0.24 }, amber);
  for (const s of [-1, 1]) b.cord("fur", "#ffd348", [[s * 0.05, 1.0, -0.72], [s * 0.08, 1.2, -0.84], [s * 0.1, 1.29, -0.74], [s * 0.1, 1.22, -0.66], [s * 0.09, 1.17, -0.7]], (t) => 0.055 * (1 - t * 0.75), { rows: 22, seg: 10 });

  limb("head", 0, 1.06, 0.2, (h) => {
    h.cord("fur", yellow, [[0, -0.2, -0.06], [0, 0, 0], [0, 0.16, 0.03]], (t) => 0.36 - 0.08 * sin(t * PI), { rows: 14, seg: 26, to: "#e8a012" });
    const hr: V3 = [0.42, 0.4, 0.42];
    const hc: V3 = [0, 0.3, 0.04];
    const cheeks = (v: Vector3) => {
      const y = (v.y - 0.3) / 0.4;
      v.x *= 1 + 0.12 * exp(-(((y + 0.35) / 0.35) ** 2)) - 0.05 * max(0, y);
      v.z *= 1 + 0.06 * exp(-(((y + 0.35) / 0.35) ** 2));
    };
    h.pod("fur", yellow, hr, hc, { wrap: mixed(cheeks, rough(0.015, 9)), seg: 38, rows: 26, to: "#f0a516" });
    // клюв лопатой, с ухмылкой набок
    const smirk = (v: Vector3) => {
      const k = max(0, (v.z - 0.42) / 0.4);
      v.x += k * 0.03;
      v.y += abs(v.x) * 0.22 * k + (v.x > 0 ? v.x * 0.16 * k : 0);
    };
    h.loft("hide", orange, [{ z: 0.36, y: 0.27, w: 0.19, up: 0.12, down: 0.035 }, { z: 0.48, y: 0.24, w: 0.2, up: 0.085, down: 0.03 }, { z: 0.6, y: 0.215, w: 0.22, up: 0.05, down: 0.026 }, { z: 0.71, y: 0.215, w: 0.21, up: 0.036, down: 0.024 }, { z: 0.79, y: 0.225, w: 0.12, up: 0.026, down: 0.02 }], [0, 0, 0], { seg: 32, wrap: smirk, to: "#c94f0c" });
    h.loft("hide", "#d4550f", [{ z: 0.36, y: 0.2, w: 0.16, up: 0.03, down: 0.05 }, { z: 0.52, y: 0.165, w: 0.175, up: 0.02, down: 0.042 }, { z: 0.66, y: 0.15, w: 0.17, up: 0.014, down: 0.03 }, { z: 0.73, y: 0.155, w: 0.09, up: 0.012, down: 0.02 }], [0, 0, 0], { seg: 28, wrap: smirk, to: "#9f3a06" });
    h.loft("hide", "#8b2f1c", [{ z: 0.4, y: 0.195, w: 0.15, up: 0.014, down: 0.014 }, { z: 0.6, y: 0.178, w: 0.165, up: 0.012, down: 0.012 }, { z: 0.72, y: 0.182, w: 0.07, up: 0.008, down: 0.008 }], [0, 0, 0], { seg: 20, wrap: smirk });
    // зубочистка
    h.cord("hide", "#ead3a4", [[0.12, 0.2, 0.64], [0.2, 0.215, 0.76], [0.29, 0.235, 0.9]], (t) => 0.013 * (1.2 - t), { rows: 8, seg: 7 });
    for (const s of [-1, 1]) {
      h.pod("hide", "#7a2a06", [0.014, 0.011, 0.034], [s * 0.06, 0.345, 0.475], { ry: s * 0.2, seg: 10, rows: 7 });
      h.eye([s * 0.17, 0.44, 0.33], 0.125, { look: [0.16, -0.1, 1], iris: "#2e7c5b", skin: "#f3b016", lid: s > 0 ? 0.3 : 0.62, low: -0.7, tilt: s * 0.34, kind: "fur", size: 1.05 });
      h.cord("fur", "#5a3410", [[s * 0.05, 0.5, 0.465], [s * 0.17, 0.565 + (s > 0 ? -0.01 : 0.015), 0.44], [s * 0.31, 0.585 + (s > 0 ? 0 : 0.025), 0.3]], (t) => 0.036 * (1 - t * 0.6), { rows: 12 });
      h.patch("fur", "#ffab4a", hr, [s * 0.82, -0.3, 0.6], 0.24, 0.17, hc, { wrap: cheeks, lift: 1.02, seg: 22 });
      for (let i = 0; i < 3; i++) h.tuft(i % 2 ? "#ffd348" : yellow, [s * 0.36, 0.2 - i * 0.06, -0.04], [s * (0.53 - i * 0.03), 0.14 - i * 0.08, -0.13], 0.06);
    }
    fedora(h, [0.0, 0.655, 0.0], 0.29, "#2d3038", color, 0.16, 0.12);
    // бабочка под самым клювом
    bow(h, [0, -0.02, 0.43], 0.2, color, false, -0.06);
    for (const s of [-1, 1]) for (const [x, y] of [[0.06, 0.03], [0.13, -0.02], [0.16, 0.05]]) h.pod("cloth", "#ffffff", [0.013, 0.013, 0.008], [s * x, y - 0.02, 0.475], { seg: 8, rows: 6 });
  });
  // цепь с монетой
  for (let i = 0; i < 21; i++) {
    const a = (i / 20 - 0.5) * 2.9;
    const p: V3 = [sin(a) * 0.48, 0.96 - 0.17 * cos(a) ** 2, cos(a) * 0.52 + 0.17];
    b.cord("metal", GOLD, Array.from({ length: 6 }, (_, j): V3 => { const q = (j / 6) * PI * 2; const [u, v] = [cos(q) * 0.036, sin(q) * 0.024]; return [p[0] + cos(a) * u, p[1] + (i % 2 ? v : 0) - u * sin(a) * 0.3, p[2] - sin(a) * u + (i % 2 ? 0 : v)]; }), 0.0125, { closed: true, rows: 14, seg: 6 });
  }
  b.lathe("metal", GOLD, [[0, -0.02], [0.09, -0.02], [0.105, -0.006], [0.105, 0.012], [0.09, 0.024], [0.075, 0.014], [0, 0.014]], [0, 0.68, 0.745], { aim: [0, 0.2, 1], seg: 28, rows: 22 });
  // «С» значит «Семья»
  b.cord("metal", shadeOf(GOLD, 0.75), Array.from({ length: 9 }, (_, i): V3 => { const a = 0.85 + (i / 8) * 4.6; return [cos(a) * 0.042, 0.683 + sin(a) * 0.05, 0.767 - sin(a) * 0.012]; }), 0.011, { rows: 24, seg: 8 });

  both(limb, "arm", 0.54, 0.8, 0.0, (a, s) => {
    a.pod("fur", "#ffd038", [0.1, 0.24, 0.38], [s * 0.05, -0.08, -0.1], { rx: 0.3, wrap: rough(0.02, 9), to: amber });
    for (let i = 0; i < 5; i++) a.feather(i % 2 ? "#eba818" : "#f5b820", 0.46 - i * 0.03, 0.16, [s * (0.09 + i * 0.007), -0.09 + i * 0.03, -0.14 - i * 0.075], { ry: s * PI / 2, rz: s * (0.9 + i * 0.1) }, "#c47c08");
    for (let i = 0; i < 5; i++) a.feather("#ffcb2e", 0.3, 0.15, [s * (0.135 + i * 0.003), 0.03, 0.08 - i * 0.085], { ry: s * PI / 2, rz: s * (0.52 + i * 0.08) }, "#e39a0c");
    for (let i = 0; i < 4; i++) a.feather("#ffd95c", 0.2, 0.13, [s * 0.155, 0.1, 0.12 - i * 0.09], { ry: s * PI / 2, rz: s * (0.34 + i * 0.08) }, "#f3b31c");
  });
  webbed(limb, 0.25, 0.3, 0.06, 0.24, orange, "#b5470a", "#f7b41a");
};
