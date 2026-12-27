import * as THREE from "three";
import type { Build } from "./kit";
import { house, type Recipe } from "./buildings";

/** Дома островов. Каждый узнаётся сверху по одной крупной вещи на крыше или во дворе. */

const palm = (b: Build, x: number, z: number, h = 1.1) => {
  b.cyl(0.05, 0.08, h, x, 0, z, "#9a7447", 6);
  for (let i = 0; i < 6; i++) b.pill(0.07, 0.42, x + Math.cos(i * 1.05) * 0.26, h + 0.02, z + Math.sin(i * 1.05) * 0.26, i % 2 ? "#3f9a4e" : "#57b35c", { rz: Math.PI / 2 - 0.35, ry: -i * 1.05, s: [1, 1, 0.5] });
};
const parasol = (b: Build, x: number, z: number, color: string, h = 1) => {
  b.cyl(0.035, 0.035, h, x, 0, z, "#ffffff", 6);
  b.add(new THREE.ConeGeometry(0.55, 0.3, 8), x, h + 0.08, z, color);
};
/** Соломенный навес на столбах. */
const hut = (b: Build, w: number, d: number, h: number, straw = "#e2bd6b") => {
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) b.cyl(0.06, 0.06, h, x, 0, z, "#8c6334", 6);
  b.add(new THREE.ConeGeometry(Math.max(w, d) * 0.82, 0.75, 4), 0, h + 0.32, 0, straw, { ry: Math.PI / 4, s: [1, 1, d / w + 0.15] });
};

export const RESORT: Record<string, Recipe> = {
  // Пристань
  "КАТАМАРАНЫ"(b, l) {
    b.box(2.3, 0.1, 1.7, 0, 0, 0, "#c99a5f");
    ["#d7263d", "#ffd23e", "#2f7fd0"].slice(0, 2 + Math.min(1, l)).forEach((c, i) => {
      const x = -0.75 + i * 0.75;
      for (const s of [-0.18, 0.18]) b.pill(0.12, 0.85, x + s, 0.22, 0.25, "#ffffff", { rx: Math.PI / 2 });
      b.box(0.5, 0.1, 0.7, x, 0.3, 0.25, c);
      for (const s of [-0.12, 0.12]) b.box(0.18, 0.26, 0.08, x + s, 0.38, 0.05, c);
    });
    b.box(1.5, 0.75 + l * 0.3, 0.6, 0, 0.1, -0.65, "#3f7fa8");
    b.box(1.7, 0.1, 0.8, 0, 0.85 + l * 0.3, -0.65, "#ffffff");
    return 1;
  },
  "СНАСТИ"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.8, wall: "#7fb0c9", trim: "#ffffff", w: 1.9 });
    b.ball(0.42, -0.1, h + 0.34, 0, "#ff8a3c", { s: [1.7, 0.75, 0.55] });
    b.add(new THREE.ConeGeometry(0.3, 0.42, 4), 0.86, h + 0.34, 0, "#e86a20", { rz: Math.PI / 2, s: [1, 1, 0.35] });
    b.ball(0.09, -0.62, h + 0.42, 0.2, "#ffffff");
    b.pill(0.03, 1.5, 1.05, 0.85, 0.7, "#8c6334", { rz: -0.35 });
    b.cyl(0.24, 0.2, 0.32, -0.9, 0, 1.1, "#3a6f8f", 12);
    return h;
  },
  "ЛЕДНИК"(b, l) {
    b.box(2.2, 1 + l * 0.35, 1.6, 0, 0, 0, "#dff1f7");
    b.box(2.3, 0.16, 1.7, 0, 1 + l * 0.35, 0, "#ffffff");
    b.box(0.9, 0.8, 0.08, 0.35, 0, 0.82, "#3f7fa8");
    for (const [x, z, s] of [[-0.6, 0, 0.5], [-0.15, -0.2, 0.36], [0.5, 0.1, 0.42]]) b.box(s, s, s, x, 1.14 + l * 0.35, z, "#a8def0", { ry: x * 2 });
    for (const x of [-0.95, -0.7, -0.45]) b.add(new THREE.ConeGeometry(0.07, 0.35, 6), x, 0.85, 0.86, "#a8def0", { rx: Math.PI });
    return 1.2;
  },
  // Базар
  "СУВЕНИРЫ"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.85, wall: "#ffd9a0", trim: "#d9822b", w: 2 });
    // магнит на холодильник, только большой
    b.ring(0.4, 0.15, 0, h + 0.22, 0, "#d7263d", { s: [1, 1.1, 1] }, Math.PI);
    for (const x of [-0.4, 0.4]) {
      b.cyl(0.15, 0.15, 0.2, x, h + 0.06, 0, "#d7263d", 12);
      b.cyl(0.16, 0.16, 0.12, x, h, 0, "#e9eef0", 12);
    }
    ["#2f7fd0", "#ffd23e", "#3f9a4e", "#c04f8a"].forEach((c, i) => b.box(0.3, 0.3, 0.06, -0.75 + i * 0.5, 0.3, 1.05, c, { rx: -0.3 }));
    return h;
  },
  "ФРУКТЫ"(b, l) {
    hut(b, 2, 1.4, 1.1 + l * 0.25);
    b.box(2.1, 0.4, 0.8, 0, 0, 0.75, "#a8703a");
    for (let i = 0; i < 12; i++) b.ball(0.16, -0.88 + (i % 6) * 0.35, 0.48 + (i > 5 ? 0.14 : 0), i > 5 ? 0.6 : 0.88, ["#ff8a3c", "#7bbf3a", "#d7263d", "#ffd23e"][i % 4]);
    b.ball(0.3, -0.5, 0.25, 0, "#3f9a4e", { s: [1.3, 1, 1] });
    b.ball(0.3, 0.45, 0.25, -0.1, "#3f9a4e", { s: [1.3, 1, 1] });
    return 1.1;
  },
  "ТАПКИ"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.8, wall: "#f7c6d6", trim: "#ffffff", w: 1.9 });
    // оба левые
    for (const x of [-0.45, 0.45]) {
      b.ball(0.5, x, h + 0.12, 0, "#2f7fd0", { s: [0.62, 0.2, 1.25] });
      for (const s of [-1, 1]) b.pill(0.05, 0.42, x + s * 0.12, h + 0.28, -0.1, "#ffd23e", { rx: 1.1, rz: s * 0.5 });
    }
    return h;
  },
  // Пляж
  "ШЕЗЛОНГИ"(b, l) {
    b.box(2.5, 0.06, 1.8, 0, 0, 0, "#f7e3b2");
    const colors = ["#d95f4b", "#ffffff", "#2f7fd0", "#ffd23e"];
    for (let i = 0; i < 2 + l; i++) {
      const [x, z] = [-0.75 + (i % 3) * 0.78, i < 3 ? 0.35 : -0.6];
      b.box(0.42, 0.1, 0.85, x, 0.16, z, colors[i % 4]);
      b.box(0.42, 0.1, 0.5, x, 0.34, z - 0.5, colors[i % 4], { rx: -0.9 });
      b.box(0.3, 0.05, 0.3, x, 0.27, z + 0.1, "#ffd9a0");
    }
    parasol(b, -0.35, -0.35, "#d7263d", 1.1);
    parasol(b, 0.85, -0.3, "#ffd23e", 1.1);
    return 0.9;
  },
  "МАССАЖ"(b, l) {
    hut(b, 1.9, 1.5, 1.15 + l * 0.25, "#d9a552");
    b.box(1.5, 0.4, 0.7, 0, 0, 0.25, "#ffffff");
    b.ball(0.17, -0.52, 0.52, 0.25, "#f1b98e");
    b.pill(0.2, 0.62, 0.12, 0.5, 0.25, "#f1b98e", { rz: Math.PI / 2 });
    for (const x of [-0.1, 0.2, 0.5]) b.ball(0.08, x, 0.72, 0.25, "#4b5158", { s: [1.2, 0.6, 1.2] });
    return 1.1;
  },
  "МОРОЖЕНОЕ"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.8, wall: "#bfeadf", trim: "#ffffff", w: 1.7, d: 1.4 });
    b.add(new THREE.ConeGeometry(0.34, 0.75, 14), 0, h + 0.36, 0, "#d9924a", { rx: Math.PI });
    b.ball(0.38, 0, h + 0.85, 0, "#ff9ec0");
    b.ball(0.29, 0.14, h + 1.2, 0.04, "#fff3d6");
    b.ball(0.1, 0.18, h + 1.48, 0.04, "#d7263d");
    // лужа: растаяло
    b.ball(0.45, 0.7, 0.02, 1.05, "#ff9ec0", { s: [1.3, 0.12, 0.8] });
    return h;
  },
  // Бульвар
  "ПИЦЦА"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.85, wall: "#f3d2a0", trim: "#3f8f5a" });
    b.cyl(0.85, 0.85, 0.12, 0, h + 0.02, 0, "#d9924a", 24);
    b.cyl(0.74, 0.74, 0.08, 0, h + 0.1, 0, "#ffd05a", 24);
    for (let i = 0; i < 7; i++) b.cyl(0.13, 0.13, 0.06, Math.cos(i * 0.9) * 0.45, h + 0.15, Math.sin(i * 0.9) * 0.45, "#c9302c", 12);
    b.cyl(0.15, 0.2, 0.6, 0.95, h, -0.6, "#a8503a");
    return h;
  },
  "КАРАОКЕ"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.85, wall: "#7a4fa8", trim: "#ffd23e", w: 1.9 });
    b.cyl(0.12, 0.2, 0.75, 0, h, 0, "#2a2d33", 14, { rz: 0.45 });
    b.ball(0.33, -0.42, h + 0.86, 0, "#c0c8cf");
    b.ring(0.3, 0.06, -0.36, h + 0.74, 0, "#ffd23e", { rz: 0.45, rx: Math.PI / 2 });
    for (const [x, c] of [[-0.75, "#d7263d"], [0, "#2f7fd0"], [0.75, "#3f9a4e"]] as const) b.box(0.4, 0.42, 0.3, x, 0, 1.05, c);
    return h;
  },
  "ПОПУГАЙ"(b, l) {
    b.box(2, 0.5 + l * 0.3, 1.5, 0, 0, 0, "#ffd23e");
    b.box(2.1, 0.1, 1.6, 0, 0.5 + l * 0.3, 0, "#ffffff");
    const y = 0.6 + l * 0.3;
    b.ball(0.42, 0, y + 0.45, 0, "#d7263d", { s: [0.85, 1.15, 0.85] });
    b.ball(0.31, 0, y + 1.02, 0.08, "#d7263d");
    b.add(new THREE.ConeGeometry(0.12, 0.28, 8), 0, y + 1.0, 0.4, "#2a2d33", { rx: Math.PI / 2 + 0.5 });
    for (const s of [-1, 1]) {
      b.ball(0.34, s * 0.36, y + 0.48, -0.05, "#2f7fd0", { s: [0.35, 1, 0.8] });
      b.ball(0.08, s * 0.16, y + 1.1, 0.3, "#ffffff");
      b.ball(0.045, s * 0.17, y + 1.1, 0.37, "#14161a");
    }
    b.box(0.3, 0.5, 0.08, 0, y - 0.1, -0.5, "#3f9a4e", { rx: 0.6 });
    return 0.8;
  },
  // Подножие
  "ТЕРМЫ"(b, l) {
    b.cyl(1.15, 1.2, 0.32, 0, 0, 0.1, "#cbb89b", 26);
    b.cyl(0.98, 0.98, 0.06, 0, 0.29, 0.1, "#5fc8d8", 26);
    for (const [x, z] of [[-0.4, 0.2], [0.35, -0.15], [0.2, 0.5]]) b.ball(0.2, x, 0.44, z, "#f1b98e");
    for (const [x, z] of [[-0.4, 0.2], [0.35, -0.15]]) b.box(0.24, 0.08, 0.24, x, 0.6, z, "#ffffff");
    for (let i = 0; i < 4 + l * 2; i++) b.ball(0.16 + (i % 3) * 0.05, -0.6 + i * 0.3, 0.85 + (i % 2) * 0.28, -0.4, "#ffffff", { s: [1.2, 0.9, 1] });
    return 0.7;
  },
  "ГРЯЗИ"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.8, wall: "#e8dcc6", trim: "#8f6b4a", w: 1.5, d: 1.1, z: -0.4, x: -0.3 });
    b.ball(0.85, 0.3, 0.05, 0.75, "#6b4a30", { s: [1.2, 0.2, 0.65] });
    b.ball(0.19, 0.15, 0.32, 0.75, "#6b4a30");
    b.ball(0.07, 0.09, 0.38, 0.92, "#ffffff");
    b.ball(0.07, 0.23, 0.38, 0.92, "#ffffff");
    b.ball(0.13, 0.8, 0.22, 0.8, "#8a6544");
    b.cyl(0.35, 0.28, 0.3, 0.9, 0, -0.2, "#8c6334", 14);
    return h;
  },
  "ЭКСКУРСИИ"(b, l) {
    // автобус с открытым верхом
    b.rbox(2.1, 0.62, 1, 0.1, 0, 0.5, 0.2, "#e2483a");
    b.box(2.12, 0.24, 0.84, 0, 0.62, 0.22, "#cfe6ef");
    for (const x of [-0.65, 0.65]) for (const z of [-0.3, 0.7]) b.cyl(0.2, 0.2, 0.12, x, 0.1, z, "#25272b", 14, { rx: Math.PI / 2 });
    for (let i = 0; i < 4 + l; i++) b.ball(0.15, -0.8 + (i % 4) * 0.5, 1.22, i > 3 ? 0.05 : 0.4, ["#f1b98e", "#ffd9a0", "#c98d5a"][i % 3]);
    for (let i = 0; i < 3; i++) b.cyl(0.2, 0.2, 0.05, -0.3 + i * 0.5, 1.33, 0.4, "#ffd23e", 12);
    b.box(0.08, 1.1, 0.08, 1.05, 0, -0.7, "#8c6334");
    b.box(0.9, 0.3, 0.08, 0.95, 0.95, -0.66, "#ffd23e", { rz: 0.12 });
    return 0.9;
  },
  // Кратер
  "ШАШЛЫК"(b, l) {
    hut(b, 2, 1.2, 1.15 + l * 0.2, "#b98a4a");
    b.box(1.7, 0.3, 0.45, 0, 0.25, 0.8, "#2a2d33");
    b.box(1.55, 0.05, 0.32, 0, 0.53, 0.8, "#ff6a1f");
    for (let i = 0; i < 4; i++) {
      const x = -0.6 + i * 0.4;
      b.cyl(0.02, 0.02, 0.95, x, 0.18, 0.8, "#dfe4e8", 6, { rx: Math.PI / 2 });
      for (let j = 0; j < 3; j++) b.box(0.15, 0.14, 0.15, x, 0.6, 0.62 + j * 0.18, j === 1 ? "#d7263d" : "#8f4a28");
    }
    return 1.1;
  },
  "ТЕЛЕСКОП"(b, l) {
    b.cyl(0.95, 1, 0.75 + l * 0.3, 0, 0, 0, "#eef1f3", 26);
    const y = 0.75 + l * 0.3;
    b.ball(0.95, 0, y, 0, "#c9d2d8", { s: [1, 0.85, 1] });
    b.box(0.34, 0.8, 1, 0.1, y + 0.05, 0.35, "#2a3a55");
    b.cyl(0.18, 0.24, 1.2, 0.1, y + 0.15, 0.55, "#f0b429", 14, { rx: 1.0 });
    b.box(0.5, 0.55, 0.1, 0, 0, 0.98, "#5a2d1c");
    return y;
  },
  "СТРАХОВКА"(b, l) {
    const h = house(b, { floors: 2 + l, fh: 0.68, wall: "#d9e2e4", trim: "#a63a2e", w: 1.9 });
    b.cyl(0.05, 0.05, 0.75, 0, h, 0, "#8c6334", 8);
    b.ball(0.85, 0, h + 0.55, 0, "#a63a2e", { s: [1, 0.55, 1] });
    for (let i = 0; i < 4; i++) b.ball(0.86, 0, h + 0.55, 0, "#ffffff", { s: [0.12, 0.555, 1.005], ry: (i * Math.PI) / 4 });
    return h;
  },
  // Марина
  "ЯХТЫ"(b, l) {
    b.box(2.4, 0.1, 0.6, 0, 0.05, -0.7, "#c99a5f");
    for (let i = 0; i < 2 + Math.min(1, l); i++) {
      const [x, z] = [-0.65 + i * 0.75, 0.2 + (i % 2) * 0.35];
      b.ball(0.5, x, 0.12, z, "#ffffff", { s: [0.5, 0.42, 1.25] });
      b.box(0.36, 0.06, 0.85, x, 0.28, z, "#c99a5f");
      b.cyl(0.03, 0.03, 1.5, x, 0.3, z, "#8b98a3", 6);
      b.add(new THREE.ConeGeometry(0.46, 1.25, 3), x + 0.02, 1.05, z + 0.12, ["#ffffff", "#ffd23e", "#ff8a5c"][i], { s: [0.12, 1, 1] });
    }
    return 0.6;
  },
  "ВОДОЛАЗЫ"(b, l) {
    b.box(1.9, 0.55 + l * 0.3, 1.5, 0, 0, 0, "#2ba084");
    b.box(2, 0.1, 1.6, 0, 0.55 + l * 0.3, 0, "#ffffff");
    const y = 0.65 + l * 0.3;
    // медный шлем
    b.ball(0.62, 0, y + 0.5, 0, "#d38a3a");
    b.cyl(0.7, 0.78, 0.18, 0, y, 0, "#b56f28", 22);
    b.cyl(0.32, 0.32, 0.2, 0, y + 0.42, 0.52, "#b56f28", 18, { rx: Math.PI / 2 });
    b.cyl(0.24, 0.24, 0.24, 0, y + 0.41, 0.54, "#9fdcec", 18, { rx: Math.PI / 2 });
    for (const s of [-1, 1]) b.cyl(0.17, 0.17, 0.16, s * 0.56, y + 0.44, 0.1, "#9fdcec", 14, { rz: Math.PI / 2 });
    return y;
  },
  "ГОЛЬФ"(b, l) {
    b.ball(1.25, 0, 0, 0, "#63bb4f", { s: [1, 0.24, 0.75] });
    b.ball(0.45, 0.62, 0.2, 0.45, "#f7e3b2", { s: [1, 0.2, 0.6] });
    b.cyl(0.03, 0.03, 1.4, -0.2, 0.25, -0.1, "#ffffff", 6);
    b.box(0.6, 0.36, 0.04, 0.12, 1.25, -0.1, "#d7263d");
    b.cyl(0.13, 0.13, 0.03, -0.2, 0.29, -0.1, "#14161a", 14);
    b.ball(0.12, 0.2, 0.38, 0.35, "#ffffff");
    // гольф-кар
    b.box(0.4, 0.2, 0.6, -0.9, 0.16, 0.55, "#ffffff");
    b.box(0.44, 0.05, 0.62, -0.9, 0.7, 0.55, "#ffd23e");
    for (const z of [0.3, 0.8]) for (const x of [-1.07, -0.73]) b.cyl(0.03, 0.03, 0.36, x, 0.36, z, "#8b98a3", 6);
    for (let i = 0; i < l; i++) palm(b, 0.95 - i * 0.35, -0.55, 0.9);
    return 0.9;
  },
  // Дворцы
  "ЮВЕЛИР"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.85, wall: "#2a3a55", trim: "#ffd23e", w: 1.9 });
    b.add(new THREE.CylinderGeometry(0.62, 0.42, 0.24, 8), 0, h + 0.78, 0, "#c9f2fb", { ry: 0.4 });
    b.add(new THREE.CylinderGeometry(0.42, 0.62, 0.1, 8), 0, h + 0.94, 0, "#e9fbff", { ry: 0.4 });
    b.add(new THREE.ConeGeometry(0.62, 0.66, 8), 0, h + 0.36, 0, "#8fdcf0", { rx: Math.PI, ry: 0.4 });
    return h;
  },
  "КУРОРТ"(b, l) {
    const h = house(b, { floors: 3 + l, fh: 0.5, wall: "#fff3d6", trim: "#d95f4b", w: 1.8, d: 1, z: -0.4, cols: 4 });
    b.box(1.9, 0.12, 0.8, 0, 0, 0.7, "#dfe4e8");
    b.box(1.6, 0.06, 0.55, 0, 0.1, 0.7, "#35b5e0");
    parasol(b, 0.95, 0.95, "#ffd23e", 0.6);
    palm(b, -1.02, 0.5, 0.95);
    return h;
  },
  "ДВОРЕЦ"(b, l) {
    b.box(2.4, 0.16, 1.6, 0, 0, 0, "#e9e4d4");
    const h = house(b, { floors: 1 + l, fh: 0.95, wall: "#fff8ec", trim: "#ffd23e", w: 1.7, d: 1.2, y: 0.16, cols: 3 }) + 0.16;
    b.ball(0.5, 0, h, 0, "#8447b0", { s: [1, 1.05, 1] });
    b.add(new THREE.ConeGeometry(0.08, 0.4, 8), 0, h + 0.65, 0, "#ffd23e");
    for (const s of [-1, 1]) {
      b.cyl(0.24, 0.24, 1.25 + l * 0.6, s * 1, 0.1, 0.2, "#fff8ec", 16);
      b.add(new THREE.ConeGeometry(0.33, 0.5, 14), s * 1, 1.6 + l * 0.6, 0.2, "#8447b0");
      b.cyl(0.08, 0.08, 0.95, s * 0.45, 0.16, 0.78, "#ffd23e", 10);
    }
    return h;
  },
};

export const RESORT_SPECIALS: Record<string, Recipe> = {
  "ПРИЧАЛ"(b) {
    // мачта, к которой швартуется дирижабль, и ящики контрабанды
    b.cyl(0.85, 0.95, 0.14, 0, 0, 0, "#c0c8cf", 22);
    b.cyl(0.05, 0.12, 1.15, 0, 0.1, 0, "#d7263d", 8);
    for (const y of [0.4, 0.75]) b.cyl(0.1, 0.12, 0.12, 0, y, 0, "#ffffff", 8);
    b.box(0.5, 0.4, 0.4, -0.95, 0, 0.45, "#a8703a", { ry: 0.3 });
    b.box(0.4, 0.34, 0.36, -0.85, 0.4, 0.4, "#c08a4a", { ry: -0.2 });
    b.box(0.45, 0.4, 0.4, 0.95, 0, 0.5, "#8c6334", { ry: -0.3 });
    return 0.8;
  },
  "ВУЛКАН"(b) {
    // сам вулкан стоит позади, здесь только лоток с горячими камнями
    b.box(0.8, 0.3, 0.4, 0, 0, 1.0, "#8c6334");
    for (const x of [-0.25, 0, 0.25]) b.add(new THREE.IcosahedronGeometry(0.13, 0), x, 0.36, 1.0, "#ff8a3c");
    return 0.4;
  },
};

export { palm, parasol };
