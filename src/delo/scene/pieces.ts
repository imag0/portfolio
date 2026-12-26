import * as THREE from "three";
import type { PieceId } from "../content";
import { FIGURES, type Limb } from "./figures";
import { Build } from "./kit";
import { cast } from "./sculpt";

export type { Limb } from "./figures";

/** Фигурки ростом около двух единиц, стоят на земле, смотрят на камеру (+z). color — цвет игрока. */

/** Шляпа: поля с загибом, тулья с заломом, лента цвета игрока. */
function hat(b: Build, x: number, y: number, z: number, r: number, band: string, tilt = 0.12) {
  const felt = "#2f3239";
  b.spin([[0, 0], [r * 1.5, 0], [r * 1.78, r * 0.13], [r * 1.82, r * 0.2], [r * 1.72, r * 0.17], [r * 1.02, r * 0.12], [r * 0.98, r * 0.34]], x, y, z, felt, { rz: tilt, s: [1, 1, 0.94] });
  b.spin([[r * 0.99, 0], [r * 0.9, r * 0.8], [r * 0.78, r * 1.04], [r * 0.45, r * 1.0], [0, r * 0.86]], x - tilt * r * 0.4, y + r * 0.12, z, felt, { rz: tilt, s: [1, 1, 0.9] });
  b.spin([[r * 1.0, 0], [r * 1.03, r * 0.04], [r * 1.0, r * 0.3], [r * 0.95, r * 0.32]], x - tilt * r * 0.2, y + r * 0.13, z, band, { rz: tilt, s: [1, 1, 0.92] });
}

const eyes = (b: Build, x: number, y: number, z: number, gap: number, r: number, brow = 0) => {
  for (const side of [-1, 1]) {
    b.ball(r, x + side * gap, y, z, "#ffffff");
    b.ball(r * 0.6, x + side * gap * 0.94, y - r * 0.05, z + r * 0.62, "#16181c");
    b.ball(r * 0.2, x + side * gap * 0.94 + r * 0.22, y + r * 0.2, z + r * 1.12, "#ffffff");
    if (brow) b.rbox(r * 2.3, r * 0.5, r * 0.5, r * 0.2, x + side * gap, y + r * 1.25, z + r * 0.35, "#2b2320", { rz: -side * brow });
  }
};

/** Сколько места фигурке на подставке. */
const SIZE: Partial<Record<PieceId, number>> = { cadillac: 0.84, shoe: 0.92, suitcase: 1.04, boots: 0.88, duck: 1.08, toad: 1.05, dumpling: 1.02 };

/** far: облегчённая, для доски. */
export function makePiece(id: PieceId, color: string, far = false): THREE.Group {
  const { group: figure, limbs } = cast<Limb>(`${id}${color}${far}`, (body, limb) => FIGURES[id](body, color, limb), !far);
  figure.scale.setScalar(SIZE[id] ?? 1);
  const group = new THREE.Group();
  group.userData.limbs = limbs;
  group.add(figure);
  return group;
}

/** Подставка цвета игрока: по ней фигурку видно через весь стол. */
export function makeStand(color: string): THREE.Mesh {
  return new Build().spin([[0, 0], [1.08, 0], [1.1, 0.06], [1.02, 0.16], [0.98, 0.18], [0.84, 0.18]], 0, 0, 0, color, {}, 36).cyl(0.84, 0.84, 0.05, 0, 0.14, 0, "#ffffff", 32).mesh();
}

/** Житель города: дон, крупье, агент, ростовщик. */
export function makePerson(look: { suit: string; tie?: string; hat?: string; skin?: string; back?: string; moustache?: boolean; hair?: string }): THREE.Group {
  const { suit, tie = "#b3202a", skin = "#eab98f" } = look;
  const hair = look.hair ?? "#3a2b22";
  const b = new Build();
  // пиджак с талией, плечами и лацканами
  b.spin([[0.5, 0], [0.56, 0.08], [0.45, 0.5], [0.52, 0.98], [0.5, 1.14], [0.3, 1.27], [0.14, 1.32]], 0, 0.6, 0, suit, { s: [1.06, 1, 0.82] });
  b.add(new THREE.ConeGeometry(0.21, 0.6, 3), 0, 1.5, 0.35, "#ffffff", { rx: Math.PI, s: [1, 1, 0.4] });
  for (const s of [-1, 1]) b.box(0.13, 0.52, 0.04, s * 0.17, 1.26, 0.41, suit, { rz: s * -0.34, rx: -0.12 });
  b.rbox(0.12, 0.46, 0.05, 0.03, 0, 1.2, 0.43, tie, { rx: -0.1 });
  b.rbox(0.13, 0.1, 0.09, 0.03, 0, 1.65, 0.36, tie);
  for (const y of [0.92, 1.1]) b.ball(0.03, 0.05, y, 0.47, "#f0c23c");
  b.box(0.13, 0.05, 0.03, -0.3, 1.42, 0.4, "#ffffff", { rz: 0.1 });
  // голова
  b.cyl(0.14, 0.15, 0.2, 0, 1.82, 0, skin, 14);
  b.ball(0.36, 0, 2.2, 0, skin, { s: [0.95, 1.05, 0.96] });
  b.ball(0.085, 0, 2.15, 0.36, skin, { s: [0.9, 1.1, 1] });
  eyes(b, 0, 2.27, 0.28, 0.13, 0.065, -0.28);
  for (const s of [-1, 1]) b.ball(0.08, s * 0.35, 2.18, 0, skin, { s: [0.5, 1, 0.8] });
  if (look.moustache) for (const s of [-1, 1]) b.pill(0.045, 0.13, s * 0.09, 2.05, 0.35, "#2b2320", { rz: s * (Math.PI / 2 - 0.35) });
  else b.tube([[-0.1, 2.02, 0.32], [0, 1.99, 0.34], [0.1, 2.03, 0.32]], 0.018, "#8a4a35", 8);
  if (look.hat) {
    hat(b, 0, 2.46, 0, 0.36, look.hat, 0.08);
    b.ball(0.35, 0, 2.24, -0.08, hair, { s: [1, 0.72, 0.95] });
  } else {
    b.ball(0.37, 0, 2.31, -0.07, hair, { s: [1.02, 0.86, 0.98] });
    b.ball(0.16, 0.12, 2.54, 0.17, hair, { s: [1.5, 0.6, 1] });
  }
  for (const s of [-1, 1]) {
    b.pill(0.135, 0.72, s * 0.57, 1.28, 0.08, suit, { rz: s * 0.18, rx: -0.15 });
    b.cyl(0.13, 0.13, 0.07, s * 0.64, 0.84, 0.14, "#ffffff", 14, { rz: s * 0.18 });
    b.ball(0.13, s * 0.66, 0.77, 0.16, skin);
    b.cyl(0.19, 0.16, 0.62, s * 0.22, 0.06, 0, "#23262b", 14);
    b.ball(0.17, s * 0.22, 0.08, 0.1, "#101214", { s: [0.85, 0.55, 1.5] });
  }
  const group = new THREE.Group();
  group.add(b.mesh());
  return group;
}
