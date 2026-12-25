import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { PlayingCard } from "../types";
import { Build, canvas, fontOf, line, noise, shiny, signboard } from "./kit";

/** Реквизит крупных сцен. */

const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};
const SIDES = [3, 4, 1, 6, 2, 5];
const UP: Record<number, [number, number, number]> = { 1: [0, 0, 0], 6: [Math.PI, 0, 0], 2: [-Math.PI / 2, 0, 0], 5: [Math.PI / 2, 0, 0], 3: [0, 0, Math.PI / 2], 4: [0, 0, -Math.PI / 2] };

export function makeDie(color = "#ffffff", ink = "#14161a"): THREE.Mesh {
  const materials = SIDES.map(
    (n) =>
      new THREE.MeshStandardMaterial({
        roughness: 0.35,
        map: canvas(256, 256, (c) => {
          c.fillStyle = color;
          c.fillRect(0, 0, 256, 256);
          c.fillStyle = n === 1 ? "#d7263d" : ink;
          for (const [x, y] of PIPS[n]) {
            c.beginPath();
            c.arc(128 + x * 64, 128 + y * 64, n === 1 ? 40 : 27, 0, Math.PI * 2);
            c.fill();
          }
        }),
      }),
  );
  const die = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, 4, 0.13), materials);
  die.castShadow = die.receiveShadow = true;
  return die;
}

const spin = new THREE.Quaternion();
const rest = new THREE.Quaternion();
/** Полёт кубика: k от 0 до 1, в конце сверху выпавшее число. */
export function tumble(die: THREE.Object3D, value: number, k: number, seed: number, turn = 0) {
  rest.setFromEuler(new THREE.Euler(0, turn, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...UP[value])));
  const axis = new THREE.Vector3(noise(seed) - 0.5, noise(seed + 1) - 0.3, noise(seed + 2) - 0.5).normalize();
  const left = (1 - Math.min(1, k)) ** 1.6;
  die.quaternion.copy(spin.setFromAxisAngle(axis, left * 16)).multiply(rest);
}
/** Высота при отскоках. */
export const bounce = (k: number) => (k >= 1 ? 0 : Math.abs(Math.cos(k * Math.PI * 2.5)) * (1 - k) ** 1.7);

// ---------- карты ----------

export function makeCard(card: PlayingCard | null): THREE.Mesh {
  const back = canvas(180, 260, (c) => {
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, 180, 260);
    c.fillStyle = "#b8293a";
    c.fillRect(12, 12, 156, 236);
    c.strokeStyle = "#ffffff";
    c.lineWidth = 5;
    for (let i = -6; i < 14; i++) {
      c.beginPath();
      c.moveTo(i * 24, 12);
      c.lineTo(i * 24 + 120, 248);
      c.moveTo(i * 24 + 120, 12);
      c.lineTo(i * 24, 248);
      c.stroke();
    }
  });
  const face = card
    ? canvas(180, 260, (c) => {
        const ink = card.suit === "♥" || card.suit === "♦" ? "#cf1f35" : "#14161a";
        c.fillStyle = "#ffffff";
        c.fillRect(0, 0, 180, 260);
        c.strokeStyle = "#c9c4b4";
        c.lineWidth = 5;
        c.strokeRect(3, 3, 174, 254);
        line(c, card.rank, 90, 88, 150, 150, ink);
        c.font = `100px "Segoe UI Symbol", "Noto Sans Symbols 2", "DejaVu Sans", ${fontOf(100).split("px ")[1]}`;
        c.fillStyle = ink;
        c.fillText(`${card.suit}\uFE0E`, 90, 200);
      })
    : back;
  const edge = new THREE.MeshBasicMaterial({ color: "#eeeeee" });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.52, 0.03), [edge, edge, edge, edge, new THREE.MeshBasicMaterial({ map: face, toneMapped: false }), new THREE.MeshBasicMaterial({ map: back, toneMapped: false })]);
  mesh.castShadow = true;
  return mesh;
}

// ---------- деньги ----------

const billTexture = () =>
  canvas(256, 120, (c) => {
    c.fillStyle = "#8fcf86";
    c.fillRect(0, 0, 256, 120);
    c.strokeStyle = "#2f7a3c";
    c.lineWidth = 8;
    c.strokeRect(9, 9, 238, 102);
    c.beginPath();
    c.arc(128, 60, 38, 0, 7);
    c.fillStyle = "#e6f7df";
    c.fill();
    line(c, "$", 128, 62, 76, 80, "#1f6a30");
    line(c, "100", 45, 60, 44, 60, "#1f6a30");
    line(c, "100", 211, 60, 44, 60, "#1f6a30");
  });

/** Рой купюр. place(i, dummy) ставит каждую. */
export class Bills {
  readonly mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  constructor(readonly count: number, size = 1) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.15 * size, 0.54 * size), new THREE.MeshBasicMaterial({ map: billTexture(), side: THREE.DoubleSide, toneMapped: false }), count);
    this.mesh.frustumCulled = false;
  }
  place(set: (i: number, d: THREE.Object3D) => void) {
    for (let i = 0; i < this.count; i++) {
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(1);
      set(i, this.dummy);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  rain(t: number, width = 13, from = 9) {
    this.place((i, d) => {
      const speed = 2.6 + noise(i) * 2.2;
      const y = from - ((t * speed + noise(i + 5) * 3) - noise(i + 9) * 9);
      d.position.set((noise(i + 1) - 0.5) * width + Math.sin(t * 2 + i) * 0.4, y > from ? 99 : y, (noise(i + 2) - 0.5) * 7);
      d.rotation.set(t * (1 + noise(i) * 2) + i, i, t * noise(i + 3) * 2);
    });
  }
}

export const makeBag = (label = "$") => {
  const group = new THREE.Group();
  group.add(new Build().ball(0.75, 0, 0.66, 0, "#c8a06a", { s: [1.05, 0.95, 0.95] }).cyl(0.2, 0.34, 0.4, 0, 1.2, 0, "#b48a52", 14).cyl(0.42, 0.2, 0.24, 0, 1.5, 0, "#c8a06a", 14).ring(0.27, 0.07, 0, 1.42, 0, "#6b4526", { rx: Math.PI / 2 }).mesh());
  const mark = new THREE.Mesh(
    new THREE.PlaneGeometry(0.8, 0.8),
    new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: canvas(128, 128, (c) => line(c, label, 64, 66, 120, 118, "#3b2412")) }),
  );
  mark.position.set(0, 0.68, 0.76);
  group.add(mark);
  return group;
};

// ---------- рулетка ----------

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
/** порядок чисел на колесе с двумя зеро; 37 — это 00 */
const WHEEL = [0, 28, 9, 26, 30, 11, 7, 20, 32, 17, 5, 22, 34, 15, 3, 24, 36, 13, 1, 37, 27, 10, 25, 29, 12, 8, 19, 31, 18, 6, 21, 33, 16, 4, 23, 35, 14, 2];

export function makeWheel() {
  const group = new THREE.Group();
  const rotor = new THREE.Group();
  const face = canvas(1024, 1024, (c) => {
    c.translate(512, 512);
    WHEEL.forEach((n, i) => {
      const a = (i / 38) * Math.PI * 2;
      const step = (Math.PI * 2) / 38;
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 508, a - step / 2, a + step / 2);
      c.fillStyle = n === 0 || n === 37 ? "#138a4b" : RED.has(n) ? "#d3202f" : "#1a1c20";
      c.fill();
      c.strokeStyle = "#f3dfa3";
      c.lineWidth = 4;
      c.stroke();
      c.save();
      c.rotate(a + Math.PI / 2);
      line(c, n === 37 ? "00" : String(n), 0, -448, 76, 74, "#ffffff");
      c.restore();
    });
    c.beginPath();
    c.arc(0, 0, 300, 0, 7);
    c.fillStyle = "#9c6430";
    c.fill();
    c.beginPath();
    c.arc(0, 0, 286, 0, 7);
    c.fillStyle = "#bb7c40";
    c.fill();
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3.1, 76), new THREE.MeshBasicMaterial({ map: face, toneMapped: false }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.42;
  rotor.add(disc);
  // перегородки между лунками и золочёная головка с ручками
  const gold = new Build().spin([[1.72, 0], [1.6, 0.1], [1.2, 0.2], [0.75, 0.32], [0.42, 0.52], [0.26, 0.86], [0.3, 0.98], [0.2, 1.12], [0, 1.2]], 0, 0.42, 0, "#e0a92a", {}, 48);
  for (let i = 0; i < 38; i++) {
    const at = ((i + 0.5) / 38) * Math.PI * 2;
    gold.box(0.86, 0.1, 0.035, Math.cos(at) * 2.24, 0.42, Math.sin(at) * 2.24, "#f3dfa3", { ry: -at });
  }
  for (let i = 0; i < 4; i++) {
    const at = (i / 4) * Math.PI * 2;
    gold.cyl(0.05, 0.05, 0.75, Math.cos(at) * 0.55, 0.9, Math.sin(at) * 0.55, "#f3c84a", 12, { rz: Math.PI / 2, ry: -at }).ball(0.12, Math.cos(at) * 0.98, 1.28, Math.sin(at) * 0.98, "#fff1c0");
  }
  rotor.add(gold.mesh(shiny));
  const bowl = new Build().spin([[0, 0], [3.7, 0], [3.95, 0.12], [4.02, 0.34], [3.96, 0.6], [3.82, 0.68], [3.66, 0.62], [3.42, 0.46], [3.12, 0.4], [3.05, 0.3]], 0, 0, 0, "#8a4a22", {}, 80).spin([[3.98, 0.3], [4.05, 0.36], [3.98, 0.42]], 0, 0, 0, "#e0a92a", {}, 80);
  for (let i = 0; i < 12; i++) {
    const at = (i / 12) * Math.PI * 2;
    bowl.box(0.26, 0.05, 0.12, Math.cos(at) * 3.5, 0.52, Math.sin(at) * 3.5, "#f3c84a", { ry: i % 2 ? -at : -at + Math.PI / 2, rz: 0 });
  }
  group.add(bowl.mesh(shiny), rotor);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.2 }));
  ball.castShadow = true;
  group.add(ball);
  return {
    group,
    /** k — доля вращения; в конце шарик лежит в лунке n, а лунка стоит ближе к зрителю */
    spin(n: number | null, k: number, t: number) {
      if (n === null) {
        rotor.rotation.y = t * 0.5;
        ball.position.set(Math.cos(-t * 2.2) * 3.3, 0.75, Math.sin(-t * 2.2) * 3.3);
        return;
      }
      const pocket = (WHEEL.indexOf(n) / 38) * Math.PI * 2;
      const slow = 1 - (1 - k) ** 2.4;
      // лунка на диске под углом pocket; поворот ротора ставит её на +z
      const final = pocket - Math.PI / 2;
      rotor.rotation.y = final + (1 - slow) * 9;
      const drop = Math.min(1, Math.max(0, (k - 0.55) / 0.3));
      const r = 3.3 - (3.3 - 2.32) * drop;
      const a = Math.PI / 2 + (1 - Math.min(1, k / 0.86)) ** 1.5 * -30;
      ball.position.set(Math.cos(a) * r, 0.75 - drop * 0.17 + (k > 0.6 && k < 0.86 ? Math.abs(Math.sin(k * 60)) * 0.3 * (0.86 - k) * 4 : 0), Math.sin(a) * r);
    },
  };
}

// ---------- монета ----------

export function makeCoin() {
  const face = (text: string, back: string) =>
    new THREE.MeshStandardMaterial({
      roughness: 0.35, metalness: 0.2,
      map: canvas(256, 256, (c) => {
        c.fillStyle = back;
        c.fillRect(0, 0, 256, 256);
        c.beginPath();
        c.arc(128, 128, 108, 0, 7);
        c.lineWidth = 9;
        c.strokeStyle = "#8a6410";
        c.stroke();
        line(c, text, 128, 132, 92, 178, "#4a3305");
      }),
    });
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.2, 56), [new THREE.MeshStandardMaterial({ color: "#d9a521", roughness: 0.4, metalness: 0.3 }), face("ОРЁЛ", "#f3c84a"), face("РЕШКА", "#e7e2d2")]);
  coin.castShadow = true;
  const holder = new THREE.Group();
  holder.add(coin);
  // верх монеты смотрит на зрителя, надпись стоит прямо
  coin.rotation.set(Math.PI / 2, Math.PI / 2, 0, "XYZ");
  return holder;
}

// ---------- рука ----------

/** Кисть: камень, ножницы или бумага. Смотрит вдоль +x. */
export function makeHand(pose: "rock" | "scissors" | "paper", sleeve: string) {
  const skin = "#eab98f";
  const b = new Build();
  b.cyl(0.42, 0.5, 1.5, -1.9, -0.75, 0, sleeve, 20, { rz: -Math.PI / 2 });
  b.cyl(0.46, 0.46, 0.3, -1.05, -0.15, 0, "#ffffff", 20, { rz: -Math.PI / 2 });
  if (pose === "rock") {
    b.ball(0.62, -0.35, 0, 0, skin, { s: [1.05, 0.92, 0.85] });
    for (let i = 0; i < 4; i++) b.pill(0.17, 0.3, 0.12, 0.34 - i * 0.23, 0.3, skin, { rz: Math.PI / 2 });
    b.pill(0.17, 0.4, -0.2, 0.22, 0.52, skin, { rz: 1.2 });
  } else {
    b.ball(0.56, -0.4, 0, 0, skin, { s: [1.1, 0.95, 0.5] });
    const spread = pose === "paper" ? [0.36, 0.13, -0.12, -0.36] : [0.34, -0.3];
    spread.forEach((a, i) => b.pill(0.15, 1, 0.48, a * 1.35, 0, skin, { rz: Math.PI / 2 + a * (pose === "paper" ? 0.55 : 1.1) + i * 0 }));
    if (pose === "scissors") {
      b.pill(0.15, 0.3, -0.1, 0.0, 0.34, skin, { rz: 1.4 });
      b.pill(0.15, 0.3, -0.12, -0.26, 0.32, skin, { rz: 1.4 });
    } else b.pill(0.15, 0.5, -0.25, 0.62, 0.05, skin, { rz: -0.7 });
  }
  const group = new THREE.Group();
  group.add(b.mesh());
  return group;
}

// ---------- лошадь ----------

/** Скакун с жокеем и номером на вальтрапе. Бежит вправо, вдоль +x. */
export function makeHorse(coat: string, shirt: string, number = 1, dark = "#2b1c14") {
  const group = new THREE.Group();
  const lean = new THREE.Group();
  group.add(lean);
  const b = new Build();
  // круп, бочка и грудь: три шара, слитых в один силуэт
  b.ball(0.47, -0.52, 1.42, 0, coat, { s: [1.05, 1, 0.82] }).ball(0.46, 0.02, 1.36, 0, coat, { s: [1.35, 0.92, 0.8] }).ball(0.46, 0.56, 1.42, 0, coat, { s: [0.95, 1.04, 0.78] });
  // шея и голова
  b.tube([[0.62, 1.5, 0], [0.9, 1.84, 0], [1.1, 2.16, 0], [1.2, 2.34, 0]], 0.215, coat, 14);
  b.ball(0.235, 1.24, 2.36, 0, coat, { s: [1.05, 1, 0.8] });
  b.tube([[1.26, 2.36, 0], [1.5, 2.2, 0], [1.7, 2.06, 0]], 0.145, coat, 10);
  b.ball(0.15, 1.73, 2.04, 0, "#4a3a34", { s: [0.95, 0.9, 0.95] });
  for (const s of [-1, 1]) {
    b.add(new THREE.ConeGeometry(0.075, 0.26, 10), 1.17, 2.64, s * 0.1, coat, { rz: 0.15, rx: s * 0.12 });
    b.ball(0.052, 1.38, 2.42, s * 0.155, "#ffffff").ball(0.036, 1.4, 2.42, s * 0.185, "#14161a");
    // уздечка
    b.tube([[1.18, 2.55, s * 0.17], [1.34, 2.3, s * 0.2], [1.56, 2.2, s * 0.155]], 0.018, "#5b2d18", 8);
    b.tube([[1.6, 2.1, s * 0.15], [1.1, 1.98, s * 0.3], [0.62, 2.02, s * 0.2]], 0.016, "#5b2d18", 10);
  }
  for (let i = 0; i < 8; i++) b.ball(0.13, 0.56 + i * 0.082, 1.82 + i * 0.105, 0, dark, { s: [0.9, 1.15, 0.5] });
  b.ball(0.12, 1.3, 2.62, 0, dark, { s: [1.2, 0.7, 0.7] });
  // вальтрап, седло, жокей в посадке
  b.rbox(0.78, 0.5, 0.86, 0.08, -0.02, 1.36, 0, "#ffffff").rbox(0.8, 0.09, 0.88, 0.04, -0.02, 1.34, 0, shirt);
  b.rbox(0.5, 0.1, 0.34, 0.05, 0.0, 1.8, 0, "#5b2d18");
  b.pill(0.2, 0.36, 0.14, 2.24, 0, shirt, { rz: -0.95, s: [1, 1, 1.05] });
  b.ball(0.17, 0.46, 2.55, 0, "#eab98f").spin([[0.2, 0], [0.2, 0.05], [0.165, 0.15], [0.07, 0.2], [0, 0.2]], 0.44, 2.6, 0, shirt, { rz: -0.18 }).rbox(0.17, 0.03, 0.24, 0.012, 0.62, 2.58, 0, shirt, { rz: -0.25 });
  for (const s of [-1, 1]) {
    b.pill(0.085, 0.34, 0.12, 1.93, s * 0.3, "#ffffff", { rz: -1.0 }).pill(0.075, 0.3, 0.1, 1.68, s * 0.4, "#23262b", { rz: 0.55 });
    b.pill(0.065, 0.34, 0.48, 2.2, s * 0.24, shirt, { rz: -1.35 }).ball(0.07, 0.68, 2.12, s * 0.2, "#eab98f");
  }
  lean.add(b.mesh());
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: canvas(96, 96, (c) => line(c, String(number), 48, 50, 92, 90, "#14161a")) }));
  plate.position.set(-0.02, 1.66, 0.455);
  lean.add(plate);
  const tail = new THREE.Group();
  tail.position.set(-0.96, 1.6, 0);
  tail.add(new Build().tube([[0, 0, 0], [-0.3, 0.02, 0], [-0.52, -0.2, 0], [-0.62, -0.55, 0]], 0.095, dark, 14).ball(0.1, -0.62, -0.58, 0, dark, { s: [0.8, 1.5, 0.8] }).mesh());
  lean.add(tail);
  // нога из двух частей: бедро и голень с копытом
  const legs = [[0.58, 0.2], [0.58, -0.2], [-0.62, 0.21], [-0.62, -0.21]].map(([x, z], i) => {
    const back = i > 1;
    const leg = new THREE.Group();
    leg.position.set(x, 1.24, z);
    leg.add(new Build().spin([[0.075, -0.62], [0.1, -0.5], [0.15, -0.1], [0.17, 0.1], [0, 0.16]], 0, 0, 0, coat, {}, 14).mesh());
    const knee = new THREE.Group();
    knee.position.y = -0.6;
    knee.add(new Build().cyl(0.075, 0.055, 0.5, 0, -0.5, 0, i % 2 ? coat : "#fff8ec", 12).ball(0.082, 0, 0, 0, coat).cyl(0.075, 0.1, 0.13, 0, -0.62, 0, "#1c1714", 12).mesh());
    leg.add(knee);
    lean.add(leg);
    return { leg, knee, back };
  });
  return {
    group,
    /** phase — фаза галопа, amount — от шага на месте до карьера */
    run(phase: number, amount: number) {
      legs.forEach(({ leg, knee, back }, i) => {
        const p = phase + [0, 0.55, Math.PI * 0.95, Math.PI * 0.95 + 0.55][i];
        leg.rotation.z = Math.sin(p) * 0.85 * amount;
        knee.rotation.z = (back ? 1 : -1) * Math.max(0, Math.cos(p)) * 1.25 * amount * (back ? -0.8 : 1);
      });
      lean.rotation.z = Math.sin(phase + 0.6) * 0.07 * amount;
      lean.position.y = Math.abs(Math.sin(phase / 1)) * 0.16 * amount;
      tail.rotation.z = -0.45 * amount + Math.sin(phase * 0.5) * 0.18;
    },
  };
}

/** Стопка фишек: сотня две штуки, тысяча шесть. */
export function makeChips(color: string, stake: number) {
  const b = new Build();
  const n = stake >= 1000 ? 6 : stake >= 300 ? 4 : 2;
  for (let i = 0; i < n; i++) {
    const [x, z] = [(noise(i + stake) - 0.5) * 0.07, (noise(i + stake + 3) - 0.5) * 0.07];
    b.cyl(0.42, 0.42, 0.13, x, i * 0.145, z, color, 30).cyl(0.28, 0.28, 0.02, x, i * 0.145 + 0.125, z, "#ffffff", 24);
    for (let j = 0; j < 6; j++) {
      const a = (j / 6) * Math.PI * 2 + i * 0.4;
      b.box(0.05, 0.1, 0.16, x + Math.cos(a) * 0.41, i * 0.145 + 0.015, z + Math.sin(a) * 0.41, "#ffffff", { ry: -a });
    }
  }
  return b.mesh();
}

export function makeCarrot() {
  const b = new Build().spin([[0, 0], [0.05, 0.05], [0.2, 0.75], [0.17, 0.9], [0, 0.95]], 0, 0, 0, "#ff7a1a", {}, 20);
  for (let i = 0; i < 5; i++) b.pill(0.035, 0.34, Math.cos(i * 1.26) * 0.09, 1.1, Math.sin(i * 1.26) * 0.09, "#3c9a3f", { rz: Math.cos(i * 1.26) * -0.4, rx: Math.sin(i * 1.26) * 0.4 });
  const group = new THREE.Group();
  group.add(b.mesh());
  return group;
}
export function makeBanana() {
  const group = new THREE.Group();
  group.add(new Build().tube([[-0.55, 0.3, 0], [-0.3, 0.06, 0], [0.05, 0, 0], [0.4, 0.12, 0], [0.62, 0.4, 0]], 0.15, "#ffd42a", 20).ball(0.09, 0.66, 0.46, 0, "#6b4a1a").ball(0.1, -0.58, 0.33, 0, "#6b4a1a").mesh());
  return group;
}
export function makeEnvelope(color: string) {
  const b = new Build().rbox(1.5, 0.95, 0.12, 0.05, 0, 0, 0, "#fff8e8");
  for (const s of [-1, 1]) b.box(0.86, 0.035, 0.03, s * 0.36, 0.72, 0.06, "#cdbb92", { rz: s * 0.62 });
  b.cyl(0.17, 0.17, 0.07, 0, 0.47, 0.075, color, 22, { rx: Math.PI / 2 });
  const group = new THREE.Group();
  group.add(b.mesh());
  return group;
}

/** Инкассаторский фургон. Едет вдоль +z; doors раскрываются от 0 до 1. */
export function makeVan() {
  const group = new THREE.Group();
  const steel = "#3f6f5c";
  const b = new Build();
  b.rbox(1.5, 1.35, 2.1, 0.1, 0, 0.42, -0.35, steel).rbox(1.44, 0.95, 0.95, 0.16, 0, 0.42, 1.05, steel).rbox(1.56, 0.16, 3.2, 0.05, 0, 0.36, 0.1, "#23282b");
  b.rbox(1.54, 0.26, 2.14, 0.03, 0, 0.98, -0.35, "#ffd23e");
  b.rbox(1.24, 0.42, 0.1, 0.04, 0, 0.86, 1.52, "#bfe3f2", { rx: -0.12 });
  for (const s of [-1, 1]) {
    b.rbox(0.08, 0.36, 0.5, 0.03, s * 0.71, 0.88, 1.08, "#bfe3f2").ball(0.11, s * 0.5, 0.62, 1.53, "#fff6c8").rbox(0.2, 0.1, 0.08, 0.02, s * 0.28, 1.86, 0.55, s < 0 ? "#ff4a4a" : "#4a8cff");
    for (const z of [-0.95, 1.0]) b.cyl(0.33, 0.33, 0.24, s * 0.68, 0.18, z, "#1b1d20", 24, { rz: Math.PI / 2 }).cyl(0.17, 0.17, 0.27, s * 0.69, 0.17, z, "#c9d2d8", 18, { rz: Math.PI / 2 });
  }
  b.rbox(1.5, 0.2, 0.14, 0.05, 0, 0.36, 1.56, "#c9d2d8");
  group.add(b.mesh());
  for (const s of [-1, 1]) {
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.72), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: canvas(128, 128, (c) => { c.beginPath(); c.arc(64, 64, 60, 0, 7); c.fillStyle = "#ffffff"; c.fill(); line(c, "$", 64, 66, 108, 90, "#1f5a3c"); }) }));
    mark.position.set(s * 0.79, 1.12, -0.35);
    mark.rotation.y = (s * Math.PI) / 2;
    group.add(mark);
  }
  const doors = [-1, 1].map((s) => {
    const hinge = new THREE.Group();
    hinge.position.set(s * 0.72, 0.5, -1.41);
    hinge.add(new Build().rbox(0.7, 1.18, 0.09, 0.03, -s * 0.355, 0, 0, "#578a75").cyl(0.1, 0.1, 0.07, -s * 0.6, 0.55, -0.05, "#ffd23e", 16, { rx: Math.PI / 2 }).mesh());
    group.add(hinge);
    return { hinge, s };
  });
  return { group, open: (k: number) => doors.forEach(({ hinge, s }) => (hinge.rotation.y = s * k * -2)) };
}

// ---------- штаны ----------

export function makeTrousers() {
  const b = new Build();
  // без верхней крышки: видно, что штаны надеты, а не поставлены
  b.add(new THREE.CylinderGeometry(0.95, 0.98, 0.5, 28, 1, true), 0, 1.05, 0, "#3f5a8c");
  b.ring(0.95, 0.08, 0, 1.3, 0, "#5b3428", { rx: Math.PI / 2 });
  b.box(0.3, 0.24, 0.1, 0, 1.18, 0.98, "#f3c84a");
  for (const s of [-1, 1]) {
    b.add(new THREE.CylinderGeometry(0.52, 0.47, 0.9, 22, 1, true), s * 0.46, 0.47, 0, "#3f5a8c");
    b.ring(0.47, 0.04, s * 0.46, 0.05, 0, "#c9d3e6", { rx: Math.PI / 2 });
  }
  b.box(0.3, 0.3, 0.9, 0, 0.66, 0, "#3f5a8c");
  const group = new THREE.Group();
  group.add(b.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })));
  return group;
}
export function makeBoxers() {
  const b = new Build();
  b.cyl(0.8, 0.84, 0.36, 0, 0.62, 0, "#ffffff", 26);
  for (const s of [-1, 1]) b.cyl(0.42, 0.44, 0.34, s * 0.4, 0.32, 0, "#ffffff", 20);
  for (let i = 0; i < 9; i++) {
    const a = -1.3 + (i / 8) * 2.6;
    const y = 0.5 + (i % 2) * 0.32;
    for (const s of [-0.05, 0.05]) b.ball(0.075, Math.sin(a) * 0.84 + s, y, Math.cos(a) * 0.84, "#e2304a");
    b.add(new THREE.ConeGeometry(0.1, 0.13, 8), Math.sin(a) * 0.84, y - 0.08, Math.cos(a) * 0.84, "#e2304a", { rx: Math.PI });
  }
  const group = new THREE.Group();
  group.add(b.mesh());
  return group;
}

export function makePig() {
  const pink = "#ff9fb0";
  const b = new Build();
  b.ball(0.62, 0, 0.72, 0, pink, { s: [0.95, 0.86, 1.2] });
  b.ball(0.42, 0, 0.98, 0.72, pink);
  b.cyl(0.19, 0.21, 0.2, 0, 0.82, 1.16, "#f2788f", 18, { rx: Math.PI / 2 });
  for (const s of [-1, 1]) {
    b.ball(0.045, s * 0.08, 0.92, 1.28, "#8c2f45");
    b.ball(0.08, s * 0.17, 1.14, 1.03, "#ffffff");
    b.ball(0.05, s * 0.17, 1.14, 1.09, "#16181c");
    b.add(new THREE.ConeGeometry(0.16, 0.3, 4), s * 0.27, 1.38, 0.64, "#f2788f", { rz: s * -0.5, rx: 0.3 });
    for (const z of [-0.4, 0.4]) b.cyl(0.13, 0.12, 0.34, s * 0.32, 0, z, "#f2788f", 10);
  }
  b.ring(0.12, 0.045, 0, 0.9, -0.78, "#f2788f", { rx: 0.3 });
  // бантик: подарок же
  for (const s of [-1, 1]) b.ball(0.17, s * 0.17, 1.42, 0.5, "#d7263d", { s: [1.2, 0.75, 0.5] });
  b.ball(0.09, 0, 1.42, 0.54, "#a8142a");
  const group = new THREE.Group();
  group.add(b.mesh());
  return group;
}

export function makeGavel() {
  const group = new THREE.Group();
  group.add(new Build().cyl(0.1, 0.12, 2.2, 0, 0, 0, "#8f5528", 14, { rz: Math.PI / 2 }).cyl(0.42, 0.42, 1.3, 1.2, -0.65, 0, "#7a4520", 24).cyl(0.46, 0.46, 0.14, 1.2, 0.3, 0, "#f3c84a", 24).cyl(0.46, 0.46, 0.14, 1.2, -0.44, 0, "#f3c84a", 24).mesh());
  return group;
}

/** Большое поле 3×3 с крестами и нулями. */
export function makeGrid() {
  const group = new THREE.Group();
  group.add(new Build().box(4.4, 0.24, 4.4, 0, -0.24, 0, "#fff8e6").box(0.12, 0.08, 4.2, -0.7, 0, 0, "#14161a").box(0.12, 0.08, 4.2, 0.7, 0, 0, "#14161a").box(4.2, 0.08, 0.12, 0, 0, -0.7, "#14161a").box(4.2, 0.08, 0.12, 0, 0, 0.7, "#14161a").mesh());
  const marks: THREE.Object3D[] = [];
  let shown = ".........";
  return {
    group,
    set(board: string, colors: [string, string]) {
      if (board === shown) return;
      shown = board;
      marks.splice(0).forEach((m) => m.removeFromParent());
      [...board].forEach((mark, i) => {
        if (mark === ".") return;
        const b = new Build();
        if (mark === "X") b.box(1.15, 0.26, 0.26, 0, 0, 0, colors[0], { ry: Math.PI / 4 }).box(1.15, 0.26, 0.26, 0, 0, 0, colors[0], { ry: -Math.PI / 4 });
        else b.ring(0.4, 0.14, 0, 0.14, 0, colors[1], { rx: Math.PI / 2 });
        const m = b.mesh();
        m.position.set((i % 3) * 1.4 - 1.4, 0.02, Math.floor(i / 3) * 1.4 - 1.4);
        group.add(m);
        marks.push(m);
      });
    },
  };
}

export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  constructor(readonly count = 140) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.13), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), count);
    const colors = ["#d7263d", "#1f6fd1", "#ffd23e", "#16915c", "#ff8a5c", "#ffffff"];
    for (let i = 0; i < count; i++) this.mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
    this.mesh.frustumCulled = false;
  }
  burst(t: number, x = 0, y = 2) {
    for (let i = 0; i < this.count; i++) {
      const a = noise(i) * Math.PI * 2;
      const v = 2 + noise(i + 3) * 5;
      this.dummy.position.set(x + Math.cos(a) * v * Math.min(t, 1.4) * 0.8, t <= 0 ? -50 : y + (4 + noise(i + 7) * 4) * t - 3.6 * t * t, Math.sin(a) * v * Math.min(t, 1.4) * 0.45);
      this.dummy.rotation.set(t * 6 + i, i, t * 4);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Пыль из-под подставки: общий запас клубов на все фигурки. */
export class Puffs {
  readonly mesh: THREE.InstancedMesh;
  private list: { at: THREE.Vector3; age: number; seed: number }[] = [];
  private dummy = new THREE.Object3D();
  private next = 0;
  constructor(private count = 28) {
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.3, 1), new THREE.MeshBasicMaterial({ color: "#fffaf0", transparent: true, opacity: 0.75, depthWrite: false }), count);
    this.mesh.frustumCulled = false;
    this.list = Array.from({ length: count }, (_, seed) => ({ at: new THREE.Vector3(), age: 9, seed }));
    this.tick(0);
  }
  puff(at: THREE.Vector3, amount = 4) {
    for (let i = 0; i < amount; i++) {
      const p = this.list[this.next++ % this.count];
      p.at.copy(at);
      p.age = 0;
    }
  }
  /** true, пока есть что рисовать */
  tick(dt: number) {
    let busy = false;
    this.list.forEach((p, i) => {
      p.age += dt;
      const k = p.age / 0.45;
      if (k < 1) busy = true;
      const a = p.seed * 2.4;
      this.dummy.position.set(p.at.x + Math.cos(a) * (0.7 + k * 0.7), 0.25 + k * 0.3, p.at.z + Math.sin(a) * (0.5 + k * 0.5));
      this.dummy.scale.setScalar(k < 1 ? Math.sin(k * Math.PI) * 0.9 : 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.visible = busy;
    if (busy) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Кабина лифта в шахте: видно крышу, трос и пассажиров. */
export function makeLift() {
  const shaft = new Build().box(0.3, 14, 0.5, -3.1, -2, -1.2, "#7d8b99").box(0.3, 14, 0.5, 3.1, -2, -1.2, "#7d8b99").box(6.4, 14, 0.2, 0, -2, -1.6, "#d9e2e8");
  for (let i = 0; i < 9; i++) shaft.box(6, 0.1, 0.12, 0, -1.6 + i * 1.5, -1.45, "#b6c3cc");
  const cage = new Build()
    .rbox(5.4, 0.22, 2.4, 0.08, 0, -0.22, 0, "#7a4520").rbox(5.4, 0.24, 2.4, 0.1, 0, 3.5, 0, "#d9a521").box(5.2, 3.5, 0.08, 0, 0, -1.15, "#a5392f")
    .cyl(0.32, 0.32, 0.2, 0, 3.74, 0, "#3b4047", 20);
  for (const x of [-2.6, 2.6]) for (const z of [-1.1, 1.1]) cage.cyl(0.07, 0.07, 3.5, x, 0, z, "#f0c23c", 12);
  for (let i = 0; i < 6; i++) cage.box(0.04, 3.3, 0.03, -2.15 + i * 0.86, 0.1, -1.08, "#d9a521");
  const cabin = new THREE.Group();
  cabin.add(cage.mesh());
  const rope = new Build().cyl(0.05, 0.05, 9, 0, 0, 0, "#3b4047", 8).mesh();
  rope.position.y = 3.9;
  cabin.add(rope);
  const group = new THREE.Group();
  const back = shaft.mesh();
  group.add(back, cabin);
  return { group, cabin, rope, back };
}

export function makeTyre() {
  const group = new THREE.Group();
  group.add(new Build().ring(0.95, 0.36, 0, 0, 0, "#26282c").cyl(0.62, 0.62, 0.3, 0, -0.15, 0, "#e7ebee", 24, { rx: Math.PI / 2 }).cyl(0.2, 0.2, 0.36, 0, -0.18, 0, "#8a949c", 16, { rx: Math.PI / 2 }).mesh());
  return group;
}
export function makeNail() {
  const group = new THREE.Group();
  group.add(new Build().cyl(0.28, 0.28, 0.08, 0, 1.5, 0, "#aab4bb", 20).cyl(0.08, 0.08, 1.3, 0, 0.2, 0, "#c5ced4", 12).add(new THREE.ConeGeometry(0.08, 0.3, 12), 0, 0.06, 0, "#c5ced4", { rx: Math.PI }).mesh());
  return group;
}
export function makeUmbrella(color: string) {
  const b = new Build();
  for (let i = 0; i < 8; i++) b.add(new THREE.SphereGeometry(2.1, 4, 8, (i / 8) * Math.PI * 2, Math.PI / 4, 0, Math.PI / 2.5), 0, 0, 0, i % 2 ? "#ffffff" : color, { s: [1, 0.72, 1] });
  b.cyl(0.05, 0.05, 2.6, 0, -1, 0, "#7a4520", 10).ball(0.09, 0, 1.6, 0, "#7a4520");
  b.tube([[0, -1, 0], [0, -1.22, 0], [0.13, -1.34, 0], [0.26, -1.2, 0]], 0.06, "#7a4520", 12);
  const group = new THREE.Group();
  group.add(b.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })));
  return group;
}
/** Телефонная будка: из неё звонят в Бюро. */
export function makeBooth() {
  const b = new Build().rbox(1.7, 0.2, 1.7, 0.05, 0, 0, 0, "#8d1f2a").rbox(1.8, 0.34, 1.8, 0.1, 0, 3.3, 0, "#c3303d").box(1.5, 3.1, 0.08, 0, 0.2, -0.75, "#c3303d");
  for (const x of [-0.78, 0.78]) for (const z of [-0.78, 0.78]) b.box(0.13, 3.1, 0.13, x, 0.2, z, "#c3303d");
  b.rbox(0.6, 0.8, 0.25, 0.06, 0.2, 1.4, -0.6, "#23262b").cyl(0.17, 0.17, 0.06, 0.2, 1.75, -0.44, "#e7ebee", 18, { rx: Math.PI / 2 }).pill(0.07, 0.35, -0.2, 1.8, -0.4, "#14161a");
  const group = new THREE.Group();
  group.add(b.mesh());
  const sign = signboard("ТЕЛЕФОН", 1.5, 0.3, "#ffffff", "#8d1f2a", "#ffffff");
  sign.position.set(0, 3.47, 0.92);
  group.add(sign);
  return group;
}
