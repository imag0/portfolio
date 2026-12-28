import * as THREE from "three";
import { CELLS, DISTRICTS, isAsset } from "../board";
import { HALF_ROAD, RISE, RUN, STEP, type XYZ } from "../hill";
import { building } from "./buildings";
import { grow } from "./motion";
import { Build, canvas, dispose, line, noise } from "./kit";
import type { AssetLook, Town, World } from "./town";

/**
 * Общее для склона и островов: перед дорогой наклонный ценник, на дороге фигурки, за дорогой дом.
 * Ценник ниже ног фигурки, поэтому виден всегда, а ничейный дом прозрачный.
 */

/** Глубина дома и двора за дорогой. */
export const LOT = 2.55;

export const v3 = ([x, y, z]: XYZ, up = 0) => new THREE.Vector3(x, y + up, z);
export const tint = (hex: string, with_: string, k: number) => `#${new THREE.Color(hex).lerp(new THREE.Color(with_), k).getHexString()}`;
const inkOn = (hex: string) => {
  const c = new THREE.Color(hex);
  return c.r * 0.3 + c.g * 0.59 + c.b * 0.11 > 0.32 ? "#14161a" : "#ffffff";
};

/** Ничейный дом прозрачный: купленное видно сразу. Сначала пишется глубина, поэтому нутро не просвечивает. */
const glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, transparent: true, opacity: 0.5, depthWrite: false });
const depth = new THREE.MeshBasicMaterial({ colorWrite: false });
glass.userData.keep = depth.userData.keep = true;

const SPECIAL: Record<string, [string, string, string]> = {
  start: ["СТАРТ", "#14161a", "#ffd23e"],
  event: ["СУДЬБА ?", "#ffffff", "#2f7fd0"],
  transport: ["ПАРОМ", "#ffffff", "#3d4650"],
  shark: ["ДОЛГ", "#ffffff", "#2c6b3c"],
  fbi: ["ФБР", "#ffffff", "#1d2f45"],
  casino: ["КАЗИНО", "#14161a", "#ffd23e"],
  races: ["СКАЧКИ", "#ffffff", "#b8433a"],
  job: ["ДЕЛО", "#14161a", "#ff9d3c"],
  alley: ["!", "#ffffff", "#5a5f66"],
  dock: ["ТЕМНО !", "#ffffff", "#5a5f66"],
  volcano: ["ВУЛКАН", "#ffffff", "#c8451f"],
};
/** Цвет клетки на дороге. */
export const colorOf = (id: number) => (CELLS[id].district >= 0 ? DISTRICTS[CELLS[id].district].color : SPECIAL[CELLS[id].kind][2]);

export const PLATE_W = STEP - 0.12;
export const PLATE_H = Math.hypot(RISE, RUN) - 0.06;
const LEAN = -Math.atan2(RUN, RISE);

/** Ценник: сверху район и вывеска, под ними цена или дань. Купленный залит цветом хозяина. */
function plateTexture(id: number, look: AssetLook | null, w: number, kind = CELLS[id].kind, heat = -1) {
  const cell = CELLS[id];
  const [W, H] = [Math.round(w * 160), Math.round(PLATE_H * 160)];
  return canvas(W, H, (c) => {
    const box = (x: number, y: number, bw: number, bh: number, color: string, r: number) => {
      c.beginPath();
      c.roundRect(x, y, bw, bh, r);
      c.fillStyle = color;
      c.fill();
    };
    if (kind !== "point" || !look) {
      const [text, ink, back] = SPECIAL[kind];
      box(0, 0, W, H, "#ffffff", 34);
      box(9, 9, W - 18, H - 18, back, 27);
      line(c, text, W / 2, heat < 0 ? H / 2 : H * 0.36, heat < 0 ? H * 0.62 : H * 0.46, W * 0.84, ink);
      // вулкан: сколько делений до извержения
      for (let i = 0; heat >= 0 && i < 6; i++) box(W / 2 + (i - 2.5) * W * 0.135 - W * 0.055, H * 0.64, W * 0.11, H * 0.2, i < Math.round(heat * 6) ? "#ffd23e" : "#7a2410", 10);
      return;
    }
    const { color, dark } = DISTRICTS[cell.district];
    const body = look.owner ?? "#ffffff";
    const ink = look.owner ? inkOn(look.owner) : "#14161a";
    const head = H * 0.39;
    box(0, 0, W, H, dark, 34);
    box(9, 9, W - 18, H - 18, body, 27);
    c.beginPath();
    c.roundRect(9, 9, W - 18, head - 9, [27, 27, 0, 0]);
    c.fillStyle = color;
    c.fill();
    line(c, cell.sign, W / 2, head * 0.53, head * 0.84, W - 46, inkOn(color));
    const y = (head + H - 9) / 2;
    if (look.shut) return line(c, "ЗАКРЫТО", W / 2, y, H * 0.42, W * 0.8, ink);
    if (!look.owner) return line(c, look.price ? `$${look.price}` : "$", W / 2, y, H * 0.6, W * 0.8, ink);
    line(c, String(look.rent), W * 0.655, y, H * 0.6, W * 0.56, ink);
    const small = look.level ? y - H * 0.13 : y;
    line(c, "ДАНЬ", W * 0.185, small, H * 0.25, W * 0.26, ink, 800);
    // звёзды: сколько раз достраивали
    for (let i = 0; i < look.level; i++) {
      const [sx, sy, r] = [W * 0.185 + (i - (look.level - 1) / 2) * H * 0.145, y + H * 0.13, H * 0.08];
      c.beginPath();
      for (let j = 0; j < 10; j++) c.lineTo(sx + Math.sin((j * Math.PI) / 5) * (j % 2 ? r * 0.45 : r), sy - Math.cos((j * Math.PI) / 5) * (j % 2 ? r * 0.45 : r));
      c.closePath();
      c.lineWidth = 7;
      c.strokeStyle = "#14161a";
      c.stroke();
      c.fillStyle = "#ffd23e";
      c.fill();
    }
  });
}

/** Лента по точкам с высотой. skirt — на сколько вниз спускаются её бока. */
export function band(path: XYZ[], width: number, up: number, color: string, skirt = 0, side = color): THREE.Mesh {
  const v: number[] = [];
  const c: number[] = [];
  const quad = (p: number[][], hex: string) => {
    const k = new THREE.Color(hex);
    for (const i of [0, 1, 2, 2, 1, 3]) {
      v.push(...p[i]);
      c.push(k.r, k.g, k.b);
    }
  };
  const edge = path.map(([x, y, z], i) => {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    const d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    const [nx, nz] = [(-(b[2] - a[2]) / d) * (width / 2), ((b[0] - a[0]) / d) * (width / 2)];
    return [[x + nx, y + up, z + nz], [x - nx, y + up, z - nz]];
  });
  for (let i = 1; i < edge.length; i++) {
    const [[a, b], [p, q]] = [edge[i - 1], edge[i]];
    quad([a, p, b, q], color);
    if (!skirt) continue;
    const low = (e: number[]) => [e[0], e[1] - skirt, e[2]];
    quad([low(a), low(p), a, p], side);
    quad([b, q, low(b), low(q)], side);
  }
  return raw(v, c, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }));
}

export function raw(v: number[], c: number[], material: THREE.Material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  return mesh;
}

type Lot = { group: THREE.Group; body: THREE.Object3D; plate: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null; wide: number; key: string; hop: number };

export abstract class PlateTown implements Town {
  readonly root = new THREE.Group();
  readonly level = false;
  readonly glides: boolean = false;
  abstract readonly frame: Town["frame"];
  stale = true;
  protected lots = new Map<number, Lot>();
  private flows: { map: THREE.Texture; speed: number }[] = [];

  abstract spot(cell: number): THREE.Vector3;
  abstract stand(cell: number, slot: number, of: number): THREE.Vector3;
  abstract home(cell: number): THREE.Vector3;
  abstract sail(from: number, to: number, q: number): THREE.Vector3;
  abstract way(from: number, to: number): THREE.Vector3[] | null;
  abstract carry(at: THREE.Vector3 | null): void;
  abstract tick(t: number, dt: number): void;
  readonly peak: THREE.Vector3 | null = null;
  abstract world(state: World): void;
  abstract erupt(k: number): void;

  /** Где участок клетки, как повёрнут, какой ширины ценник и какой высоты может быть дом. */
  protected abstract place(id: number): { at: XYZ; turn: number; wide: number; tall: number };
  /** Чем клетка занята сейчас: причал с дирижаблем — это казино. */
  protected kindOf(id: number) {
    return CELLS[id].kind;
  }
  /** Накал от 0 до 1 для ценника вулкана, у остальных -1. */
  protected abstract heat(id: number): number;

  protected lot(id: number) {
    const { at: [x, y, z], turn, wide } = this.place(id);
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = turn;
    this.root.add(group);
    const board = new Build().rbox(wide, PLATE_H, 0.12, 0.05, 0, -PLATE_H / 2, -0.07, "#3b3f45").mesh();
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(wide, PLATE_H), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false }));
    plate.position.z = 0.05;
    const tilt = new THREE.Group();
    tilt.position.set(0, -RISE / 2 + 0.1, HALF_ROAD + RUN / 2 + 0.1);
    tilt.rotation.x = LEAN;
    tilt.add(board, plate);
    group.add(tilt);
    this.lots.set(id, { group, body: new THREE.Group(), plate, wide, key: "", hop: 0 });
    this.dress(id, null);
  }

  dress(id: number, look: AssetLook | null, hop = false) {
    const lot = this.lots.get(id);
    if (!lot) return;
    const cell = CELLS[id];
    const full: AssetLook | null = isAsset(id) ? (look ?? { owner: null, level: 0, rent: 0, price: 0 }) : null;
    const kind = this.kindOf(id);
    const key = JSON.stringify([full, kind, this.heat(id)]);
    if (hop) lot.hop = 1;
    if (key === lot.key) return;
    lot.key = key;
    this.stale = true;
    const face = lot.plate!.material;
    face.map?.dispose();
    face.map = plateTexture(id, full, lot.wide, kind, this.heat(id));
    face.needsUpdate = true;
    dispose(lot.body);
    const ghost = cell.kind === "point" && !full?.owner;
    const { mesh } = building(cell.sign, { fade: ghost ? 0.55 : 0, owner: full?.owner ?? null, level: full?.level ?? 0, bare: true });
    mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox!;
    // дом вписан в свой участок: по ширине, глубине и высоте
    const high = this.place(id).tall * (cell.kind === "point" ? 0.86 + 0.07 * (full?.level ?? 0) : 1);
    const [sx, sy, sz] = [Math.min(0.94, (STEP - 0.36) / (max.x - min.x)), Math.min(0.9, high / max.y), Math.min(0.8, 1.72 / (max.z - min.z))];
    mesh.scale.set(sx, sy, sz);
    mesh.position.set((-(min.x + max.x) / 2) * sx, 0.04, -HALF_ROAD - 0.1 - max.z * sz);
    const body = new THREE.Group();
    body.add(mesh);
    if (ghost) {
      const mask = new THREE.Mesh(mesh.geometry, depth);
      mask.position.copy(mesh.position);
      mask.scale.copy(mesh.scale);
      mask.renderOrder = 1;
      mesh.renderOrder = 2;
      mesh.material = glass;
      mesh.castShadow = false;
      body.add(mask);
    }
    if (full?.owner) {
      // земля под домом цвета хозяина
      const pad = new Build().rbox(STEP - 0.14, 0.08, LOT - HALF_ROAD - 0.06, 0.03, 0, -0.03, -(LOT + HALF_ROAD) / 2, full.owner).mesh();
      pad.castShadow = false;
      body.add(pad);
    }
    lot.group.add(body);
    lot.body = body;
  }

  protected flow(w: number, h: number, back: string, ink: string, speed: number, steep: boolean) {
    const map = canvas(w, h, (c) => {
      c.fillStyle = back;
      c.fillRect(0, 0, w, h);
      c.strokeStyle = ink;
      c.lineCap = "round";
      for (let i = 0; i < 16; i++) {
        const [x, y] = [noise(i) * (w - 46), 8 + (i * h) / 16.5];
        c.lineWidth = steep ? 9 : 4;
        c.beginPath();
        if (steep) {
          c.moveTo(10 + noise(i) * (w - 20), y);
          c.lineTo(10 + noise(i) * (w - 20), y + 30 + noise(i + 9) * 40);
        } else {
          c.moveTo(x, y);
          c.quadraticCurveTo(x + 11, y - 7, x + 22, y);
          c.quadraticCurveTo(x + 33, y + 7, x + 44, y);
        }
        c.stroke();
      }
    });
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    this.flows.push({ map, speed });
    return map;
  }

  /** Вода течёт, новые дома подпрыгивают. */
  protected run(t: number, dt: number) {
    for (const { map, speed } of this.flows) map.offset.y = -t * speed;
    for (const lot of this.lots.values()) {
      if (lot.hop <= 0) continue;
      lot.hop = Math.max(0, lot.hop - dt / 1.1);
      this.stale = true;
      const k = 1 - lot.hop;
      const { tall, wide } = grow(k);
      lot.body.scale.set(wide, tall, wide);
      lot.body.position.y = 0;
    }
  }
}
