import * as THREE from "three";
import { Build } from "./kit";
import { RESORT, RESORT_SPECIALS } from "./resort";

/** Дома точек и особых клеток. Все смотрят на камеру (+z), след около 2,4 × 2. Возвращают высоту, на которой висит вывеска. */

type House = { y?: number; w?: number; d?: number; floors: number; fh?: number; wall: string; trim?: string; glass?: string; x?: number; z?: number; cols?: number; roof?: string; door?: string };

function house(b: Build, { w = 2.2, d = 1.7, floors, fh = 0.72, wall, trim = "#fbf7ec", glass = "#3d6f8f", x = 0, z = 0, cols = 3, roof, door = "#5a2d1c", y = 0 }: House): number {
  const h = floors * fh + 0.18;
  b.box(w, h, d, x, y, z, wall);
  b.box(w + 0.14, 0.12, d + 0.14, x, y + h, z, roof ?? trim);
  b.box(w + 0.06, 0.08, d + 0.06, x, y + fh, z, trim);
  const step = w / cols;
  for (let f = 0; f < floors; f++) {
    for (let i = 0; i < cols; i++) {
      const wx = x - w / 2 + step * (i + 0.5);
      if (f === 0 && i === Math.floor(cols / 2)) {
        b.box(step * 0.6, 0.6, 0.08, wx, y, z + d / 2, door);
        continue;
      }
      b.box(step * 0.62, 0.44, 0.05, wx, y + f * fh + 0.2, z + d / 2 + 0.005, trim);
      b.box(step * 0.5, 0.36, 0.08, wx, y + f * fh + 0.24, z + d / 2 + 0.005, glass);
    }
    for (const s of [-1, 1]) for (const wz of [-0.4, 0.35]) b.box(0.08, 0.36, 0.38, x + (s * w) / 2, y + f * fh + 0.24, z + wz, glass);
  }
  return h + 0.12;
}

/** Навес цвета хозяина. */
function awning(b: Build, color: string, w = 2.2, y = 0.66, z = 0.86) {
  const n = 7;
  for (let i = 0; i < n; i++) b.box(w / n, 0.05, 0.55, -w / 2 + (w / n) * (i + 0.5), y, z + 0.24, i % 2 ? "#ffffff" : color, { rx: 0.42 });
}

function car(b: Build, x: number, z: number, color: string, ry = 0, long = 0.9) {
  const at = (dx: number, dz: number): [number, number] => [x + dx * Math.cos(ry) + dz * Math.sin(ry), z - dx * Math.sin(ry) + dz * Math.cos(ry)];
  b.box(0.42, 0.18, long, x, 0.08, z, color, { ry });
  b.box(0.36, 0.17, long * 0.5, x, 0.26, z, "#cfe6ef", { ry });
  b.box(0.36, 0.03, long * 0.46, x, 0.42, z, color, { ry });
  for (const dx of [-0.2, 0.2]) for (const dz of [-0.3, 0.3]) {
    const [wx, wz] = at(dx, dz * (long / 0.9));
    b.cyl(0.09, 0.09, 0.07, wx, 0.05, wz, "#25272b", 10, { rz: Math.PI / 2, ry });
  }
}

const crate = (b: Build, x: number, y: number, z: number, color: string, w = 0.9) => {
  b.box(w, 0.36, 0.4, x, y, z, color);
  for (let i = 0; i < 5; i++) b.box(0.03, 0.34, 0.43, x - w / 2 + (w / 5) * (i + 0.5), y, z, "#2a2d33");
};

/** Здесь нет стены, на которую можно повесить навес. */
const OPEN = ["ФРУКТЫ", "ШЕЗЛОНГИ", "МАССАЖ", "ТЕРМЫ", "ЭКСКУРСИИ", "ШАШЛЫК", "ЯХТЫ", "ГОЛЬФ", "КАТАМАРАНЫ", "ГРЯЗИ"];

export type Look = { fade: number; owner: string | null; level: number; /** без флага и звёзд */ bare?: boolean };
export type Recipe = (b: Build, level: number) => number;

const POINTS: Record<string, Recipe> = {
  // Свалка
  "ШИНЫ"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.85, wall: "#d8a25e", cols: 3 });
    b.box(0.95, 0.68, 0.06, 0, 0, 0.87, "#8d949b");
    for (const [x, z, n] of [[-1.05, 1.1, 4], [1.1, 1.05, 3], [0.65, 1.25, 1]]) for (let i = 0; i < n; i++) b.ring(0.2, 0.09, x, 0.09 + i * 0.17, z, "#2a2c30", { rx: Math.PI / 2 });
    b.ring(0.42, 0.17, 0.72, h + 0.55, -0.1, "#2a2c30");
    return h;
  },
  "ХИМЧИСТКА"(b, l) {
    const h = house(b, { floors: 2 + l, wall: "#8fd0cf", w: 1.9 });
    for (const x of [-0.55, 0.6]) b.cyl(0.13, 0.13, 0.7, x, h, -0.4, "#c0c6ca");
    b.box(1.5, 0.03, 0.03, 0, 1.0, 1.35, "#333333");
    ["#ffffff", "#e8505b", "#ffffff", "#4c8bd6"].forEach((c, i) => b.box(0.26, 0.4, 0.04, -0.55 + i * 0.37, 0.6, 1.35, c));
    for (const x of [-0.78, 0.78]) b.cyl(0.03, 0.03, 1.05, x, 0, 1.35, "#555b61", 6);
    return h;
  },
  "МУСОР"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.8, wall: "#b58a5a", w: 1.5, x: 0.4, d: 1.4, z: -0.2 });
    b.box(0.62, 0.62, 1.2, -0.85, 0.14, 0.5, "#4b9b53");
    b.box(0.6, 0.5, 0.42, -0.85, 0.14, 1.3, "#ffffff");
    for (const z of [0.2, 0.9, 1.35]) for (const x of [-1.12, -0.58]) b.cyl(0.13, 0.13, 0.1, x, 0.06, z, "#25272b", 12, { rz: Math.PI / 2 });
    for (let i = 0; i < 7; i++) b.ball(0.2, 0.2 + (i % 4) * 0.28, 0.14 + (i > 3 ? 0.22 : 0), 1.1, i % 2 ? "#3a3f45" : "#585f66");
    return h;
  },
  // Порт
  "СКЛАД №13"(b, l) {
    const h = 1.15 + l * 0.5;
    b.box(2.3, h, 1.7, 0, 0, 0, "#4f9cc0");
    b.gable(2.5, 0.6, 1.8, 0, h, 0, "#e9eef0");
    b.box(1, 0.85, 0.06, 0, 0, 0.86, "#e7c14a");
    ["#d5533d", "#e7a83a", "#3f8f6b"].slice(0, 1 + Math.min(2, l)).forEach((c, i) => crate(b, 0.75, i * 0.37, 1.25, c));
    return h;
  },
  "РЫБА"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.82, wall: "#e6eef0", trim: "#2f8fb3", w: 2 });
    b.ball(0.5, 0.05, h + 0.42, 0, "#ff8a5c", { s: [1.7, 0.72, 0.5] });
    b.add(new THREE.ConeGeometry(0.36, 0.5, 4), -1.0, h + 0.42, 0, "#ff6d3a", { rz: -Math.PI / 2, s: [1, 1, 0.35] });
    b.ball(0.1, 0.62, h + 0.52, 0.22, "#ffffff");
    b.ball(0.06, 0.65, h + 0.52, 0.3, "#111111");
    for (let i = 0; i < 3; i++) b.box(0.5, 0.2, 0.34, -0.7 + i * 0.7, 0, 1.15, i % 2 ? "#a9d8e8" : "#c48a4a");
    return h;
  },
  "КРАН"(b, l) {
    const h = 2.5 + l * 0.45;
    for (const x of [-0.35, 0.35]) for (const z of [-0.35, 0.35]) b.box(0.1, h, 0.1, x, 0, z, "#f0b429");
    for (let i = 0; i < 5; i++) b.box(0.8, 0.07, 0.8, 0, (h / 5) * i + 0.3, 0, "#f0b429");
    b.box(0.7, 0.5, 0.7, 0, h, 0, "#ffffff");
    b.box(3, 0.16, 0.2, 0.55, h + 0.5, 0, "#f0b429");
    b.box(0.5, 0.36, 0.36, -0.85, h + 0.3, 0, "#7b838a");
    b.box(0.03, 1.1, 0.03, 1.5, h - 0.6, 0, "#333333");
    crate(b, 1.45, h - 0.98, 0, "#d5533d", 0.8);
    crate(b, -0.9, 0, 0.7, "#3f7fb5");
    crate(b, -0.9, 0.37, 0.7, "#3f8f6b");
    return 0.7;
  },
  // Рынок
  "МЯСО"(b, l) {
    const h = house(b, { floors: 2 + l, wall: "#f0c9a0", trim: "#c23b30" });
    b.ball(0.5, 0, h + 0.4, 0, "#c9473d", { s: [1.5, 0.8, 0.5] });
    b.ball(0.24, -0.15, h + 0.46, 0.2, "#ffe3d6", { s: [1.4, 0.8, 0.5] });
    b.pill(0.09, 0.4, 0.95, h + 0.55, 0, "#fff8ec", { rz: -0.9 });
    return h;
  },
  "БАТОН"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.85, wall: "#ffe3a8", trim: "#a85e1e" });
    b.pill(0.36, 1.25, 0, h + 0.36, 0, "#d9924a", { rz: Math.PI / 2 });
    for (let i = 0; i < 4; i++) b.box(0.07, 0.05, 0.5, -0.5 + i * 0.34, h + 0.68, 0.04, "#fff0cf", { ry: 0.5 });
    b.cyl(0.16, 0.2, 0.7, 0.85, h, -0.5, "#b1563a");
    return h;
  },
  "ЛОМБАРД"(b, l) {
    const h = house(b, { floors: 2 + l, wall: "#c9a7d8", trim: "#5b3a78" });
    for (const [y, s] of [[0.2, 1], [0.62, -1]]) {
      b.ring(0.52, 0.12, 0, h + y, 0, "#ee7f8f", { rx: Math.PI / 2, s: [1, 0.8, 1] }, Math.PI * 2);
      for (let i = 0; i < 6; i++) b.box(0.15, 0.17, 0.1, Math.cos((Math.PI * (i + 0.5)) / 6) * 0.5, h + y + (s > 0 ? 0.04 : -0.2), Math.sin((Math.PI * (i + 0.5)) / 6) * 0.42, "#ffffff");
    }
    return h;
  },
  // Автострада
  "АВТО"(b, l) {
    const h = 1.05 + l * 0.6;
    b.box(2.3, h, 1.5, 0, 0, -0.15, "#a9dbe9");
    for (let i = 0; i <= 4; i++) b.box(0.07, h, 1.54, -1.12 + i * 0.56, 0, -0.15, "#ffffff");
    b.box(2.5, 0.16, 1.7, 0, h, -0.15, "#e23f3f");
    car(b, -0.7, 1.1, "#e23f3f", 0.5);
    car(b, 0.6, 1.1, "#f2b705", 0.5);
    return h;
  },
  "МОЙКА"(b, l) {
    const h = 1.25 + l * 0.45;
    for (const x of [-1, 1]) b.box(0.3, h, 1.7, x, 0, 0, "#4aa7e0");
    b.box(2.4, 0.3, 1.8, 0, h, 0, "#ffffff");
    for (const x of [-0.62, 0.62]) b.cyl(0.22, 0.22, h, x, 0, 0.55, "#f2587a", 12);
    car(b, 0, 0.9, "#ffd23e");
    for (let i = 0; i < 9; i++) b.ball(0.12 + (i % 3) * 0.05, -0.6 + (i * 0.37) % 1.3, 0.12 + (i % 2) * 0.3, 1.0 + (i % 3) * 0.16, "#ffffff");
    return h;
  },
  "КАЧАЛКА"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.9, wall: "#70808f", trim: "#ffd23e", cols: 3 });
    b.cyl(0.07, 0.07, 1.6, 0, h - 0.35, 0, "#dfe4e8", 12, { rz: Math.PI / 2 });
    for (const s of [-1, 1]) {
      b.cyl(0.46, 0.46, 0.16, s * 0.6, h + 0.36, 0, "#25272b", 24, { rz: Math.PI / 2 });
      b.cyl(0.34, 0.34, 0.14, s * 0.78, h + 0.37, 0, "#d7263d", 24, { rz: Math.PI / 2 });
    }
    return h;
  },
  // Набережная
  "МОТЕЛЬ"(b, l) {
    const h = house(b, { floors: 2 + l, fh: 0.62, wall: "#ffb7a0", trim: "#1f9c86", w: 2.4, d: 1.3, z: -0.2, cols: 5, door: "#1f9c86" });
    for (let f = 1; f < 2 + l; f++) {
      b.box(2.4, 0.06, 0.34, 0, f * 0.62, 0.6, "#ffffff");
      for (let i = 0; i < 9; i++) b.box(0.03, 0.24, 0.03, -1.15 + i * 0.29, f * 0.62, 0.75, "#1f9c86");
    }
    car(b, 0.8, 1.15, "#4c8bd6", 1.3);
    return h;
  },
  "БАР"(b, l) {
    const h = house(b, { floors: 2 + l, wall: "#9c5a3c", trim: "#ffe9b8", w: 2 });
    b.cyl(0.4, 0.36, 0.75, 0, h, 0, "#f7b32b", 18);
    b.ring(0.24, 0.08, 0.48, h + 0.38, 0, "#fff0c2");
    for (let i = 0; i < 7; i++) b.ball(0.17, Math.cos(i) * 0.26, h + 0.82, Math.sin(i) * 0.26, "#ffffff");
    return h;
  },
  "ЛОДКИ"(b, l) {
    b.box(2.5, 0.12, 1.1, 0, 0.1, 0.75, "#c9975b");
    for (let i = 0; i < 6; i++) b.box(0.04, 0.02, 1.1, -1.05 + i * 0.42, 0.22, 0.75, "#8c6334");
    const h = house(b, { floors: 1 + l, wall: "#ffffff", trim: "#2ba084", w: 1.6, d: 1.1, z: -0.3 });
    for (const [x, c] of [[-0.8, "#d7263d"], [0.85, "#1f6fd1"]] as const) {
      b.ball(0.34, x, 0.3, 0.95, c, { s: [0.75, 0.6, 1.7] });
      b.box(0.36, 0.05, 0.8, x, 0.4, 0.95, "#fff3d6");
    }
    return h;
  },
  // Бетонка
  "ЦЕМЕНТ"(b, l) {
    const h = 1.7 + l * 0.4;
    for (const x of [-0.72, 0, 0.72]) {
      b.cyl(0.34, 0.34, h, x, 0.1, -0.35, "#d9dcdc", 20);
      b.add(new THREE.ConeGeometry(0.38, 0.34, 20), x, h + 0.26, -0.35, "#b34a3c");
    }
    b.box(2.2, 0.12, 0.3, 0, h - 0.35, 0, "#e7a83a");
    b.box(0.5, 0.4, 0.4, -0.75, 0.12, 0.95, "#b34a3c");
    b.cyl(0.2, 0.36, 0.85, 0.05, 0.3, 0.95, "#f0f0ea", 14, { rz: 1.25 });
    for (const x of [-0.75, -0.1, 0.4]) for (const z of [0.75, 1.15]) b.cyl(0.13, 0.13, 0.1, x, 0.05, z, "#25272b", 12, { rx: Math.PI / 2 });
    return h;
  },
  "СТРОЙКА"(b, l) {
    const n = 2 + l;
    for (let f = 0; f <= n; f++) b.box(2, 0.1, 1.5, 0, f * 0.7, 0, "#c3c7c8");
    for (const x of [-0.9, 0, 0.9]) for (const z of [-0.65, 0.65]) b.box(0.12, n * 0.7, 0.12, x, 0, z, "#b34a3c");
    for (const x of [-1.15, 1.15]) b.box(0.05, n * 0.7 + 0.3, 0.05, x, 0, 0.95, "#e7a83a");
    for (let f = 1; f <= n; f++) b.box(2.35, 0.05, 0.3, 0, f * 0.7 - 0.2, 0.92, "#e7a83a");
    b.box(0.6, 0.35, 0.4, -0.4, 0.1, 0.2, "#d9924a");
    return n * 0.7 - 0.1;
  },
  "ДО СВИДАНИЯ"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.85, wall: "#7d6f8c", trim: "#f4f0fa", d: 1.4, z: -0.15, w: 2.1 });
    for (const x of [-0.85, -0.4, 0.4, 0.85]) b.cyl(0.08, 0.08, 0.85, x, 0, 0.75, "#ffffff", 12);
    b.gable(2.3, 0.5, 1.8, 0, h, 0, "#4b3f5c");
    b.ring(0.24, 0.09, 0, h + 0.2, 0.95, "#3f8f4b");
    car(b, 0.65, 1.2, "#1f2126", Math.PI / 2, 1.2);
    return h;
  },
  // Променад
  "ТРИ ТУЗА"(b, l) {
    const h = house(b, { floors: 2 + l, wall: "#e6548f", trim: "#fff0f6" });
    [-0.5, 0, 0.5].forEach((x, i) => {
      b.box(0.62, 0.9, 0.06, x, h - 0.02, i * 0.08, "#ffffff", { rz: -x * 0.6 });
      b.ball(0.15, x, h + 0.42, i * 0.08 + 0.04, i === 1 ? "#1b1d22" : "#d7263d", { s: [1, 1.1, 0.25] });
    });
    return h;
  },
  "ТЁТЯ МУСЯ"(b, l) {
    const h = house(b, { floors: 2 + l, wall: "#f7d774", trim: "#2f8a4c", door: "#2f8a4c" });
    b.cyl(0.8, 0.5, 0.18, 0, h, 0, "#ffffff", 28);
    for (let i = 0; i < 8; i++) b.ring(0.2 + (i % 3) * 0.13, 0.05, Math.cos(i * 2) * 0.16, h + 0.24 + i * 0.045, Math.sin(i * 2) * 0.12, "#f4c542", { rx: Math.PI / 2 + Math.sin(i) * 0.4 });
    for (const [x, z] of [[-0.15, 0.1], [0.2, -0.05]]) b.ball(0.18, x, h + 0.62, z, "#a8432c");
    return h;
  },
  "ОТЕЛЬ"(b, l) {
    const h = house(b, { floors: 4 + l, fh: 0.58, wall: "#fbe6ef", trim: "#c04f8a", w: 1.9, d: 1.6, cols: 4, glass: "#5a86a8" });
    b.box(1.2, 0.3, 1, 0, h, 0, "#c04f8a");
    return h;
  },
  // Холм
  "ЗУБЫ"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.9, wall: "#ffffff", trim: "#4c5fc4" });
    b.ball(0.42, 0, h + 0.72, 0, "#ffc935", { s: [1.15, 0.72, 0.8] });
    for (const s of [-1, 1]) b.add(new THREE.ConeGeometry(0.19, 0.6, 12), s * 0.23, h + 0.32, 0, "#ffc935", { rx: Math.PI });
    return h;
  },
  "АДВОКАТЫ"(b, l) {
    const h = house(b, { floors: 2 + l, wall: "#eee6d2", trim: "#ffffff", d: 1.4, z: -0.15 });
    for (const x of [-0.95, -0.48, 0.48, 0.95]) b.cyl(0.1, 0.1, 1.45, x, 0, 0.72, "#ffffff", 12);
    b.box(2.4, 0.14, 1.9, 0, 1.45, 0, "#ffffff");
    b.cyl(0.05, 0.07, 0.75, 0, h, 0, "#d9a521", 10);
    b.box(1.1, 0.06, 0.06, 0, h + 0.7, 0, "#d9a521");
    for (const s of [-1, 1]) b.cyl(0.24, 0.1, 0.1, s * 0.52, h + 0.35, 0, "#d9a521", 16);
    return h;
  },
  "ВИЛЛА"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.85, wall: "#fff4dc", trim: "#c86f3a", w: 1.7, d: 1.3, x: -0.3, z: -0.25 });
    b.gable(1.9, 0.5, 1.5, -0.3, h, -0.25, "#d5633a");
    b.box(1.1, 0.05, 0.62, 0.35, 0.05, 1.0, "#ffffff");
    b.box(0.95, 0.06, 0.48, 0.35, 0.06, 1.0, "#35b5e0");
    for (const x of [-1.05, 0.95]) {
      b.cyl(0.05, 0.06, 0.3, x, 0, 0.6, "#7a5230", 8);
      b.add(new THREE.ConeGeometry(0.22, 1.2, 10), x, 0.85, 0.6, "#2f7a43");
    }
    return h;
  },
  // Окраина
  "ГАРАЖ"(b, l) {
    const h = 1.1 + l * 0.45;
    for (const [x, c] of [[-0.62, "#b34a3c"], [0.62, "#4f8f5a"]] as const) {
      b.box(1.2, h, 1.6, x, 0, -0.1, "#c9c3b4").box(0.96, 0.86, 0.06, x, 0, 0.72, c);
      for (let i = 0; i < 4; i++) b.box(0.96, 0.03, 0.08, x, 0.18 + i * 0.2, 0.73, "#ffffff");
    }
    b.box(2.6, 0.14, 1.8, 0, h, -0.1, "#7a838a");
    car(b, 0.62, 1.2, "#4c8bd6", 0.2);
    for (let i = 0; i < 3; i++) b.ring(0.18, 0.08, -0.95, 0.08 + i * 0.15, 1.1, "#2a2c30", { rx: Math.PI / 2 });
    return h + 0.1;
  },
  "ЛАРЁК"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.9, wall: "#93a820", trim: "#fff7d8", w: 1.7, d: 1.2, z: -0.1 });
    b.box(1.2, 0.42, 0.08, 0, 0.36, 0.54, "#3d6f8f").box(1.3, 0.08, 0.3, 0, 0.3, 0.62, "#ffffff");
    ["#d7263d", "#ffd23e", "#2f7fd0", "#ffffff", "#ff8a5c"].forEach((c, i) => b.box(0.14, 0.24, 0.06, -0.44 + i * 0.22, 0.44, 0.6, c));
    b.cyl(0.24, 0.17, 0.62, 0.5, h, 0, "#ffffff", 18).cyl(0.26, 0.26, 0.07, 0.5, h + 0.6, 0, "#7a4a2a", 18);
    b.box(0.5, 0.4, 0.4, 1.05, 0, 0.6, "#c48a4a");
    return h;
  },
  "ТИР"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.9, wall: "#e8d9a8", trim: "#d7263d", w: 2.1, d: 1.4 });
    for (const [r, c, z] of [[0.52, "#ffffff", 0], [0.4, "#d7263d", 0.03], [0.27, "#ffffff", 0.06], [0.13, "#d7263d", 0.09]] as const) b.cyl(r, r, 0.08, 0, h + 0.55, z, c, 30, { rx: Math.PI / 2 });
    for (const x of [-0.6, 0, 0.6]) b.ball(0.13, x, 0.72, 0.95, "#ffd23e").ball(0.08, x + 0.1, 0.86, 0.95, "#ffd23e");
    b.box(1.8, 0.1, 0.24, 0, 0.55, 0.9, "#8c6334");
    return h;
  },
  // Театральная
  "ТЕАТР"(b, l) {
    const h = house(b, { floors: 2 + l, wall: "#8447b0", trim: "#fff3d6", d: 1.4, z: -0.15, w: 2.3 });
    for (const x of [-0.9, -0.45, 0.45, 0.9]) b.cyl(0.09, 0.09, 1.4, x, 0, 0.74, "#fff3d6", 12);
    b.gable(2.5, 0.55, 1.8, 0, h, 0, "#ffd23e");
    for (const [x, c, y] of [[-0.35, "#ffffff", 0], [0.35, "#ffb7c8", 0.06]] as const) b.ball(0.26, x, h + 0.75 + y, 0.3, c, { s: [0.9, 1.1, 0.5] }).box(0.2, 0.04, 0.06, x, h + (x < 0 ? 0.62 : 0.7), 0.44, "#14161a").ball(0.04, x - 0.09, h + 0.84, 0.42, "#14161a").ball(0.04, x + 0.09, h + 0.84, 0.42, "#14161a");
    return h;
  },
  "МУЗЕЙ"(b, l) {
    const h = 1.35 + l * 0.45;
    for (let i = 0; i < 3; i++) b.box(2.5 - i * 0.12, 0.09, 2 - i * 0.16, 0, i * 0.09, 0, "#dcd3bd");
    b.box(1.9, h, 1.2, 0, 0.27, -0.2, "#efe6d0");
    for (const x of [-0.95, -0.57, -0.19, 0.19, 0.57, 0.95]) b.cyl(0.09, 0.1, h, x, 0.27, 0.66, "#ffffff", 14);
    b.box(2.4, 0.16, 1.9, 0, h + 0.27, 0, "#ffffff").ball(0.55, 0, h + 0.45, -0.1, "#8fb7a8", { s: [1, 0.85, 1] }).ball(0.08, 0, h + 0.98, -0.1, "#ffd23e");
    return h + 0.4;
  },
  "АНТИКВАР"(b, l) {
    const h = house(b, { floors: 1 + l, fh: 0.88, wall: "#a9713f", trim: "#f2d479", w: 1.9 });
    b.spin([[0.12, 0], [0.34, 0.24], [0.36, 0.44], [0.16, 0.7], [0.22, 0.84], [0.17, 0.84]], -0.45, h, 0, "#2f8fb3");
    b.box(0.42, 0.95, 0.32, 0.5, h, 0, "#6b4024").cyl(0.15, 0.15, 0.05, 0.5, h + 0.72, 0.17, "#ffffff", 20, { rx: Math.PI / 2 }).cyl(0.03, 0.03, 0.05, 0.5, h + 0.35, 0.18, "#ffd23e", 10, { rx: Math.PI / 2 });
    b.box(0.5, 0.42, 0.44, -0.75, 0, 1.12, "#7a4a2a").box(0.52, 0.06, 0.46, -0.75, 0.2, 1.12, "#f2d479");
    return h;
  },
};

const SPECIALS: Record<string, Recipe> = {
  "ПРИСТАНЬ"(b) {
    b.box(2.6, 0.14, 1.5, 0, 0.12, 0.5, "#c9975b");
    for (let i = 0; i < 6; i++) b.box(0.05, 0.02, 1.5, -1.1 + i * 0.44, 0.26, 0.5, "#8c6334");
    for (const x of [-1.2, 1.2]) for (const z of [-0.1, 1.1]) b.cyl(0.08, 0.08, 0.9, x, -0.5, z, "#7a5230", 10);
    const h = house(b, { floors: 1, fh: 0.9, wall: "#ffffff", trim: "#d7263d", w: 1.5, d: 0.9, z: -0.25 });
    b.ring(0.26, 0.09, 0, h + 0.36, 0.1, "#ffffff").ring(0.26, 0.093, 0, h + 0.36, 0.1, "#d7263d", {}, Math.PI / 2);
    return h;
  },
  "СЕМЬЯ"(b) {
    const h = house(b, { floors: 2, fh: 0.85, wall: "#b8433a", trim: "#fff4dc", w: 2.8, d: 1.7, cols: 5 });
    b.gable(3, 0.7, 1.9, 0, h, 0, "#5b3428");
    for (const x of [-0.55, 0.55]) b.cyl(0.09, 0.09, 0.95, x, 0, 1.0, "#ffffff", 12);
    b.box(1.5, 0.12, 0.5, 0, 0.95, 0.98, "#ffffff");
    b.cyl(0.42, 0.5, 0.2, -1.5, 0, 1.2, "#dfe4e8", 20);
    b.cyl(0.36, 0.36, 0.06, -1.5, 0.17, 1.2, "#35b5e0", 20);
    return h;
  },
  "СУДЬБА"(b) {
    b.box(1.5, 1.05, 0.95, 0, 0, 0, "#2f7fd0");
    b.box(1.2, 0.5, 0.06, 0, 0.42, 0.48, "#17395e");
    ["#ffffff", "#ffd23e", "#ffffff", "#ff8a5c"].forEach((c, i) => b.box(0.22, 0.3, 0.05, -0.42 + i * 0.28, 0.46, 0.52, c));
    awning(b, "#2f7fd0", 1.7, 1.0, 0.42);
    b.box(1.65, 0.12, 1.1, 0, 1.05, 0, "#ffffff");
    b.box(0.5, 0.26, 0.4, 0.95, 0, 0.5, "#e9e4d4");
    return 1.1;
  },
  "ПАРОМ"(b) {
    b.ball(1, 0, -0.25, 0.2, "#d7263d", { s: [0.8, 0.45, 1.6] });
    b.box(1.4, 0.12, 2.4, 0, 0.08, 0.2, "#fff3d6");
    b.box(1, 0.55, 1.2, 0, 0.2, 0, "#ffffff");
    for (let i = 0; i < 4; i++) b.box(1.04, 0.22, 0.2, 0, 0.38, -0.42 + i * 0.28, "#3d6f8f");
    b.cyl(0.2, 0.22, 0.6, 0, 0.75, -0.1, "#f0b429");
    b.cyl(0.21, 0.21, 0.14, 0, 1.2, -0.1, "#25272b");
    return 0.95;
  },
  "ДЯДЯ ПРОЦЕНТ"(b) {
    const h = house(b, { floors: 2, fh: 0.8, wall: "#4f7d58", trim: "#f2d479", w: 1.9 });
    for (const [x, y] of [[-0.32, 0.72], [0.32, 0.28]]) b.ring(0.18, 0.08, x, h + y, 0, "#d7263d");
    b.box(0.12, 1.05, 0.12, 0, h - 0.02, 0, "#d7263d", { rz: -0.6 });
    return h;
  },
  "ФБР"(b) {
    const h = house(b, { floors: 3, fh: 0.62, wall: "#8794a1", trim: "#dfe6ec", cols: 4, glass: "#22374d", door: "#1c2733" });
    b.cyl(0.03, 0.03, 1.1, 0.8, h, 0, "#555b61", 6);
    b.cyl(0.34, 0.1, 0.16, 0.8, h + 0.6, 0.1, "#ffffff", 16, { rx: 0.9 });
    b.box(0.6, 0.55, 1.1, -0.7, 0.1, 1.25, "#1f2329", { ry: 1.2 });
    b.box(0.5, 0.2, 0.2, -0.42, 0.42, 1.36, "#8fb4cc", { ry: 1.2 });
    return h;
  },
  "ДЕЛО"(b) {
    b.box(1.8, 1.4, 1.3, 0, 0, 0, "#5b6670");
    b.box(1.95, 0.14, 1.45, 0, 1.4, 0, "#ffd23e");
    b.cyl(0.5, 0.5, 0.16, 0, 0.62, 0.7, "#c7d0d6", 28, { rx: Math.PI / 2 });
    b.cyl(0.36, 0.36, 0.2, 0, 0.6, 0.72, "#eef2f4", 28, { rx: Math.PI / 2 });
    for (let i = 0; i < 3; i++) b.box(0.56, 0.05, 0.05, 0, 0.68, 0.86, "#7b838a", { rz: (i * Math.PI) / 3 });
    for (const [x, z] of [[0.95, 0.8], [0.7, 1.0], [-0.95, 0.85]]) {
      b.ball(0.24, x, 0.2, z, "#c8a46a", { s: [1, 0.95, 1] });
      b.cyl(0.06, 0.1, 0.12, x, 0.4, z, "#8c6334", 10);
    }
    return 1.54;
  },
  "КАЗИНО"(b) {
    b.box(3, 1.3, 2, 0, 0, 0, "#7a1f3d");
    b.box(3.2, 0.16, 2.2, 0, 1.3, 0, "#ffd23e");
    b.ball(0.95, 0, 1.45, -0.1, "#ffd23e", { s: [1.1, 0.85, 0.9] });
    for (let i = 0; i < 7; i++) b.cyl(0.08, 0.08, 1.3, -1.35 + i * 0.45, 0, 1.08, "#fff4dc", 10);
    b.box(0.8, 0.9, 0.1, 0, 0, 1.02, "#ffd23e");
    for (const x of [-1.4, 1.4]) {
      b.box(0.45, 0.45, 0.45, x, 1.46, 0.6, "#ffffff", { ry: 0.5, rx: 0.2 });
    }
    return 1.36;
  },
  "ИППОДРОМ"(b) {
    for (let i = 0; i < 4; i++) b.box(2.8, 0.35, 0.4, 0, 0.35 * i, 0.4 - i * 0.4, i % 2 ? "#e9eef0" : "#7fb069");
    b.box(3, 0.1, 1.8, 0, 2.1, -0.3, "#d7263d", { rx: 0.16 });
    for (const x of [-1.35, 1.35]) b.box(0.1, 2.1, 0.1, x, 0, -0.9, "#ffffff");
    return 2.2;
  },
};

export function building(sign: string, look: Look): { mesh: THREE.Mesh; top: number } {
  const b = new Build(look.fade);
  const recipe = POINTS[sign] ?? RESORT[sign] ?? SPECIALS[sign] ?? RESORT_SPECIALS[sign];
  const top = recipe(b, look.level);
  if (look.owner && (POINTS[sign] || RESORT[sign])) {
    // купленная точка: навес и флаг цвета хозяина, с каждым уровнем больше золота
    if (!["КРАН", "МОЙКА", "СТРОЙКА", "ЛОДКИ", ...OPEN].includes(sign)) awning(b, look.owner);
    if (look.bare) return { mesh: b.mesh(), top };
    const h = top + 1.5;
    b.cyl(0.045, 0.045, h, -1.32, 0, 0.75, "#4b5158", 8);
    b.box(0.85, 0.52, 0.05, -0.88, h - 0.56, 0.75, look.owner);
    b.ball(0.09, -1.32, h, 0.75, "#ffd23e");
    for (let i = 0; i < look.level; i++) {
      b.cyl(0.2, 0.2, 0.1, 1.28, 0.1 + i * 0.36, 1.05, "#ffc935", 5, { rx: Math.PI / 2 });
    }
  }
  return { mesh: b.mesh(), top };
}

export { awning, car, house };
