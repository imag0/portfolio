import * as THREE from "three";
import type { PieceId } from "../content";
import { Build, paint, shiny } from "./kit";

/** Фигурки ростом около двух единиц, стоят на земле, смотрят на камеру (+z). color — цвет игрока. */

function hat(b: Build, x: number, y: number, z: number, r: number, band: string, tilt = 0.12) {
  b.cyl(r * 1.75, r * 1.75, r * 0.16, x, y, z, "#33363d", 24, { rz: tilt });
  b.cyl(r * 0.86, r, r * 0.95, x - tilt * r * 0.5, y + r * 0.1, z, "#33363d", 20, { rz: tilt });
  b.cyl(r * 1.03, r * 1.04, r * 0.26, x - tilt * r * 0.2, y + r * 0.12, z, band, 20, { rz: tilt });
}

const eyes = (b: Build, x: number, y: number, z: number, gap: number, r: number) => {
  for (const side of [-1, 1]) {
    b.ball(r, x + side * gap, y, z, "#ffffff");
    b.ball(r * 0.6, x + side * gap, y, z + r * 0.62, "#16181c");
  }
};

const MODELS: Record<PieceId, (b: Build, color: string) => void> = {
  cadillac(b, color) {
    b.box(0.95, 0.34, 2.3, 0, 0.26, 0, color);
    b.box(0.99, 0.09, 2.34, 0, 0.36, 0, "#f2f2ee");
    b.box(0.82, 0.32, 0.95, 0, 0.6, -0.1, "#bfe2ef");
    b.box(0.86, 0.1, 0.85, 0, 0.9, -0.12, "#fbfaf4");
    for (const s of [-1, 1]) {
      b.box(0.1, 0.3, 0.7, s * 0.43, 0.56, -0.82, color, { rx: -0.16 });
      b.ball(0.09, s * 0.43, 0.66, -1.17, "#e0261c");
      b.ball(0.12, s * 0.32, 0.47, 1.16, "#fff6c9");
      for (const z of [-0.72, 0.72]) {
        b.cyl(0.25, 0.25, 0.18, s * 0.46, 0.16, z, "#25272b", 18, { rz: Math.PI / 2 });
        b.cyl(0.13, 0.13, 0.2, s * 0.47, 0.15, z, "#f4f4f4", 14, { rz: Math.PI / 2 });
      }
    }
    b.box(0.9, 0.12, 0.1, 0, 0.24, 1.18, "#dfe4e8");
    b.box(0.9, 0.12, 0.1, 0, 0.24, -1.18, "#dfe4e8");
  },
  goose(b, color) {
    b.ball(0.55, 0, 0.78, -0.12, "#ffffff", { s: [0.88, 0.85, 1.25] });
    b.add(new THREE.ConeGeometry(0.26, 0.6, 14), 0, 1.0, -0.86, "#ffffff", { rx: -1.15 });
    b.pill(0.17, 0.75, 0, 1.4, 0.4, "#ffffff", { rx: 0.1 });
    b.ball(0.25, 0, 1.94, 0.48, "#ffffff");
    b.add(new THREE.ConeGeometry(0.13, 0.42, 12), 0, 1.9, 0.82, "#f08a18", { rx: Math.PI / 2 });
    eyes(b, 0, 2.02, 0.65, 0.14, 0.07);
    b.ring(0.2, 0.09, 0, 1.12, 0.36, color, { rx: Math.PI / 2 - 0.1 });
    b.box(0.14, 0.42, 0.08, 0.12, 0.68, 0.55, color, { rx: -0.2 });
    for (const s of [-1, 1]) {
      b.ball(0.4, s * 0.45, 0.82, -0.2, "#e9edf0", { s: [0.28, 0.7, 1.25] });
      b.cyl(0.05, 0.05, 0.3, s * 0.2, 0.05, 0, "#f08a18", 8);
      b.box(0.24, 0.06, 0.34, s * 0.2, 0, 0.1, "#f08a18");
    }
  },
  suitcase(b, color) {
    b.box(1.55, 1.1, 0.52, 0, 0.08, 0, "#8a4f27");
    b.box(1.6, 0.1, 0.56, 0, 0.58, 0, "#5c3014");
    for (const s of [-1, 1]) {
      b.box(0.16, 1.14, 0.58, s * 0.46, 0.06, 0, color);
      b.box(0.2, 0.16, 0.1, s * 0.46, 0.55, 0.28, "#f0c23c");
      for (const y of [0.1, 1.05]) b.ball(0.13, s * 0.72, y + 0.05, 0.2, "#f0c23c");
    }
    b.ring(0.24, 0.06, 0, 1.18, 0, "#3a1d0a", {}, Math.PI);
    b.box(0.5, 0.05, 0.26, -0.18, 1.17, 0.1, "#7cbf6b", { rz: 0.35, ry: 0.2 });
    b.box(0.5, 0.05, 0.26, 0.42, 1.18, -0.06, "#8fd07c", { rz: -0.4 });
  },
  shoe(b, color) {
    b.box(1.35, 0.62, 1.75, 0, 0, 0, "#a9adb0");
    b.box(1.2, 0.08, 1.6, 0, 0.6, 0, "#bcc0c3");
    b.ball(0.4, 0, 0.82, 0.38, "#5b2b16", { s: [0.95, 0.75, 1.3] });
    b.box(0.68, 0.5, 0.72, 0, 0.62, -0.3, "#5b2b16");
    b.cyl(0.35, 0.36, 0.3, 0, 1.05, -0.34, "#5b2b16", 18);
    b.cyl(0.29, 0.3, 0.75, 0, 1.2, -0.34, color, 18);
    for (const y of [1.36, 1.6]) b.cyl(0.31, 0.31, 0.09, 0, y, -0.34, "#ffffff", 18);
    for (const z of [0.1, 0.28]) b.box(0.5, 0.05, 0.07, 0, 1.1 - z * 0.2, z - 0.05, "#fff3d6", { rx: 0.35 });
  },
  boots(b, color) {
    b.cyl(0.74, 0.56, 0.95, 0, 0, 0, color, 24);
    for (const y of [0.18, 0.62]) b.cyl(0.62 + y * 0.19, 0.6 + y * 0.18, 0.08, 0, y, 0, "#f4f4f0", 24);
    b.cyl(0.68, 0.68, 0.06, 0, 0.9, 0, "#a9adb0", 24);
    b.ring(0.74, 0.05, 0, 0.95, 0, "#dfe4e8", { rx: Math.PI / 2 });
    b.ring(0.72, 0.04, 0, 0.92, 0, "#7b838a", { rx: 0.5 }, Math.PI);
    for (const s of [-1, 1]) {
      const lean = s * -0.12;
      b.cyl(0.24, 0.22, 0.95, s * 0.29, 0.9, 0, "#2d5a3a", 18, { rz: lean });
      b.cyl(0.26, 0.26, 0.12, s * 0.29 + s * 0.05, 1.76, 0, "#1c3c26", 18, { rz: lean });
      b.cyl(0.2, 0.2, 0.06, s * 0.29 + s * 0.05, 1.86, 0, "#e8c79c", 14, { rz: lean });
    }
  },
  dumpling(b, color) {
    b.ball(0.72, 0, 0.6, 0, "#f6e8cc", { s: [1.12, 0.82, 0.78] });
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.12 + (0.76 * i) / 8);
      b.ball(0.15, Math.cos(a) * 0.82, 0.62 + Math.sin(a) * 0.55, -0.02, "#fdf3de", { rz: a, s: [0.7, 1.25, 0.8] });
    }
    eyes(b, 0, 0.74, 0.53, 0.2, 0.1);
    b.box(0.34, 0.05, 0.06, 0, 0.45, 0.55, "#7c3b2a", { rz: 0.12 });
    hat(b, 0.08, 1.28, 0, 0.32, color, -0.14);
    for (const s of [-1, 1]) b.ball(0.17, s * 0.32, 0.1, 0.16, "#2b2d32", { s: [0.9, 0.7, 1.4] });
  },
  duck(b, color) {
    b.ball(0.62, 0, 0.58, -0.06, "#ffcf24", { s: [0.95, 0.78, 1.2] });
    b.add(new THREE.ConeGeometry(0.25, 0.45, 12), 0, 0.88, -0.78, "#ffcf24", { rx: -0.8 });
    b.ball(0.4, 0, 1.28, 0.26, "#ffcf24");
    b.ball(0.2, 0, 1.2, 0.66, "#f0711a", { s: [1.05, 0.42, 1.1] });
    eyes(b, 0, 1.4, 0.56, 0.16, 0.085);
    for (const s of [-1, 1]) b.ball(0.36, s * 0.52, 0.64, -0.1, "#f2b90c", { s: [0.3, 0.62, 1.1] });
    b.ring(0.3, 0.08, 0, 0.96, 0.18, color, { rx: Math.PI / 2 });
    hat(b, 0, 1.6, 0.2, 0.26, color, 0.16);
    b.box(0.9, 0.08, 0.9, 0, 0, 0, "#f0711a", { s: [0.7, 1, 0.8] });
  },
};

export function makePiece(id: PieceId, color: string): THREE.Group {
  const b = new Build();
  MODELS[id](b, color);
  const group = new THREE.Group();
  group.add(b.mesh(id === "cadillac" || id === "suitcase" ? shiny : paint));
  return group;
}

/** Подставка цвета игрока: по ней фигурку видно через весь стол. */
export function makeStand(color: string): THREE.Mesh {
  return new Build().cyl(0.98, 1.08, 0.16, 0, 0, 0, color, 32).cyl(0.82, 0.82, 0.05, 0, 0.14, 0, "#ffffff", 32).mesh();
}

/** Житель города: дон, крупье, агент, ростовщик. */
export function makePerson(look: { suit: string; tie?: string; hat?: string; skin?: string; back?: string; moustache?: boolean; hair?: string }): THREE.Group {
  const { suit, tie = "#b3202a", skin = "#eab98f" } = look;
  const b = new Build();
  b.cyl(0.42, 0.56, 1.15, 0, 0.6, 0, suit, 18);
  b.ball(0.43, 0, 1.72, 0, suit, { s: [1.15, 0.55, 0.9] });
  b.add(new THREE.ConeGeometry(0.2, 0.55, 3), 0, 1.52, 0.4, "#ffffff", { rx: Math.PI, s: [1, 1, 0.4] });
  b.box(0.11, 0.5, 0.05, 0, 1.2, 0.5, tie, { rx: -0.1 });
  b.ball(0.36, 0, 2.2, 0, skin);
  b.ball(0.09, 0, 2.16, 0.36, skin);
  eyes(b, 0, 2.28, 0.28, 0.13, 0.065);
  if (look.moustache) b.box(0.34, 0.08, 0.1, 0, 2.06, 0.34, "#2b2320");
  if (look.hat) hat(b, 0, 2.48, 0, 0.36, look.hat, 0.08);
  else b.ball(0.37, 0, 2.28, -0.06, look.hair ?? "#3a2b22", { s: [1.02, 0.95, 0.98] });
  for (const s of [-1, 1]) {
    b.pill(0.14, 0.75, s * 0.55, 1.25, 0.08, suit, { rz: s * 0.18, rx: -0.15 });
    b.ball(0.14, s * 0.64, 0.8, 0.16, skin);
    b.cyl(0.19, 0.17, 0.62, s * 0.22, 0.06, 0, "#23262b", 12);
    b.box(0.26, 0.12, 0.44, s * 0.22, 0, 0.08, "#16181b");
  }
  const group = new THREE.Group();
  group.add(b.mesh());
  return group;
}
