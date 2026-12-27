import * as THREE from "three";
import { CELLS, DISTRICTS, RING_SIZE, isAsset } from "../board";
import { FUNICULAR_X, HALF_ROAD, HILL_ALLEYS, HILL_RETURN, HILL_ROAD, HILL_SPOTS, RISE, RIVER_WIDTH, RIVER_X, RUN, STEP, TERRACES, dense, terraceOf, turnAt, wave, type XYZ } from "../hill";
import { building, house } from "./buildings";
import { Build, canvas, dispose, line, mix, noise, paint, pop, signboard } from "./kit";
import type { AssetLook, Town } from "./town";

/**
 * Город на склоне (бета). Каждая терраса сложена спереди назад так, чтобы ничто ничего не закрывало:
 * наклонный ценник на подпорной стене, дорога с фигурками, дом. Ценник ниже ног фигурки, поэтому виден всегда.
 */

const WATER = -2;
const SAND = -RISE;
/** Глубина дома и двора за дорогой. */
const LOT = 2.55;
/** Выше дома не бывают, иначе закрыли бы ценники верхней террасы. На самом верху закрывать нечего. */
const TALL = [1.26, 1.26, 1.26, 2.3];
const EDGE = 19.4;

const GRASS = "#a9cf7c";
const PAVING = "#f0e8d6";
const STONE = "#dccdab";

const v3 = ([x, y, z]: XYZ, up = 0) => new THREE.Vector3(x, y + up, z);
const tint = (hex: string, with_: string, k: number) => `#${new THREE.Color(hex).lerp(new THREE.Color(with_), k).getHexString()}`;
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
};
/** Цвет клетки на дороге. */
const colorOf = (id: number) => (CELLS[id].district >= 0 ? DISTRICTS[CELLS[id].district].color : SPECIAL[CELLS[id].kind][2]);

const PLATE_W = STEP - 0.12;
const PLATE_H = Math.hypot(RISE, RUN) - 0.06;
const LEAN = -Math.atan2(RUN, RISE);

/** Ценник: сверху район и вывеска, под ними цена или дань. Купленный залит цветом хозяина. */
function plateTexture(id: number, look: AssetLook | null, w: number) {
  const cell = CELLS[id];
  const [W, H] = [Math.round(w * 160), Math.round(PLATE_H * 160)];
  return canvas(W, H, (c) => {
    const box = (x: number, y: number, bw: number, bh: number, color: string, r: number) => {
      c.beginPath();
      c.roundRect(x, y, bw, bh, r);
      c.fillStyle = color;
      c.fill();
    };
    if (cell.kind !== "point" || !look) {
      const [text, ink, back] = SPECIAL[cell.kind];
      box(0, 0, W, H, "#ffffff", 34);
      box(9, 9, W - 18, H - 18, back, 27);
      line(c, text, W / 2, H / 2, H * 0.62, W * 0.84, ink);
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
function band(path: XYZ[], width: number, up: number, color: string, skirt = 0, side = color): THREE.Mesh {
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

function raw(v: number[], c: number[], material: THREE.Material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  return mesh;
}

/** Склон в разрезе, от моря вверх: где лежит каждая полоса и что на ней. */
type Strip = { from: [number, number]; to: [number, number]; kind: "sand" | "wall" | "curb" | "lot" | "back" | "hill"; k: number };
const PROFILE: Strip[] = (() => {
  const list: Strip[] = [];
  let here: [number, number] = [TERRACES[0].z + HALF_ROAD + RUN + 3.4, WATER - 0.35];
  const go = (z: number, y: number, kind: Strip["kind"], k: number) => {
    list.push({ from: here, to: [z, y], kind, k });
    here = [z, y];
  };
  go(TERRACES[0].z + HALF_ROAD + RUN + 2.3, SAND - 0.06, "sand", 0);
  TERRACES.forEach(({ z, y }, k) => {
    go(z + HALF_ROAD + RUN, y - RISE, k ? "back" : "sand", Math.max(0, k - 1));
    go(z + HALF_ROAD, y, "wall", k);
    go(z - HALF_ROAD, y, "curb", k);
    go(z - LOT, y, "lot", k);
  });
  const top = TERRACES[3];
  go(top.z - LOT - 1.2, top.y, "back", 3);
  go(top.z - 9, top.y + 2.4, "hill", 3);
  go(top.z - 40, top.y + 12, "hill", 3);
  return list;
})();

/** Высота склона на глубине z. */
const ground = (z: number) => {
  const s = PROFILE.find((p) => z <= p.from[0] && z > p.to[0])!;
  return mix(s.from[1], s.to[1], (s.from[0] - z) / (s.from[0] - s.to[0]));
};
/** Хутора вокруг города: x и глубина. */
const HOMESTEADS: [number, number][] = [[-24, 1.2], [23.6, 6.6], [24.4, -4], [-23.2, -9.2], [-11, -14.6], [-3.6, -13.4], [7.5, -14.2], [14.8, -13.6], [-17.5, -13.2], [20.5, -14.4], [-28, 6.6], [28.5, 1.4]];

type Lot = { group: THREE.Group; body: THREE.Object3D; plate: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null; wide: number; key: string; hop: number };

export class Hill implements Town {
  readonly root = new THREE.Group();
  readonly level = false;
  readonly frame: Town["frame"];
  stale = true;
  private lots = new Map<number, Lot>();
  private flows: { map: THREE.Texture; speed: number }[] = [];
  private boats: { mesh: THREE.Object3D; phase: number; base: THREE.Vector3; way: number }[] = [];
  private cart: THREE.Object3D;
  private rider: THREE.Vector3 | null = null;
  private rails = HILL_RETURN.map((p) => v3(p));

  constructor() {
    this.sea();
    this.land();
    this.river();
    this.roads();
    this.marks();
    this.outskirts();
    this.plants();
    this.shore();
    this.cart = this.funicular();
    for (const cell of CELLS) if (cell.id < RING_SIZE) this.lot(cell.id);
    const points = CELLS.slice(0, RING_SIZE).flatMap(({ id }) => {
      const [x, y, z] = HILL_SPOTS[id];
      const high = TALL[terraceOf(id)];
      return [-1, 1].flatMap((s) => [new THREE.Vector3(x + s * 1.42, y - RISE, z + HALF_ROAD + RUN), new THREE.Vector3(x + s * 1.2, y + high, z - 1.7)]);
    });
    const [low, high] = [TERRACES[0], TERRACES[3]];
    points.push(new THREE.Vector3(FUNICULAR_X - 0.7, low.y, low.z), new THREE.Vector3(FUNICULAR_X - 0.7, high.y, high.z));
    for (const [x, y, z] of HILL_ROAD) points.push(new THREE.Vector3(x + Math.sign(x) * 0.85, y, z));
    this.frame = { points, tilts: [0.9] };
  }

  spot(cell: number) {
    return v3(HILL_SPOTS[cell]);
  }
  stand(cell: number, slot: number, of: number) {
    const [x, y, z] = HILL_SPOTS[cell];
    // чуть глубже середины: подставка не заходит на ценник
    if (of < 2) return new THREE.Vector3(x, y + 0.2, z - 0.16);
    // у Дома Семьи слева пусто: там все встают в ряд
    if (!cell) return new THREE.Vector3(x + 0.7 - (of - 1 - slot) * 1.5, y + 0.2, z - 0.16);
    // вдоль дороги места больше, чем поперёк: встают в шеренгу, вчетвером в две
    const places = of === 2 ? [[-0.68, -0.14], [0.68, -0.14]] : of === 3 ? [[-0.95, -0.4], [0, 0], [0.95, -0.4]] : [[-0.98, -0.62], [0.34, -0.62], [-0.34, 0.02], [0.98, 0.02]];
    const [dx, dz] = places[slot % places.length];
    const k = cell < RING_SIZE ? 1 : 0.7;
    return new THREE.Vector3(x + dx * k, y + 0.2, z + dz * k);
  }
  home(cell: number) {
    const [x, y, z] = HILL_SPOTS[cell];
    return new THREE.Vector3(x, y, z - (cell < RING_SIZE ? 0.6 : 0));
  }

  sail(from: number, to: number, q: number) {
    const [a, b] = [HILL_SPOTS[from], HILL_SPOTS[to]];
    const z = mix(a[2], b[2], q);
    const wet = Math.min(1, q * 7, (1 - q) * 7);
    // «Авось» поднимается и по водопадам
    const y = this.water(z);
    return new THREE.Vector3(mix((q < 0.5 ? a : b)[0], RIVER_X, wet), mix((q < 0.5 ? a : b)[1], y, wet) + 0.2, z);
  }
  /** Высота реки: по террасам ровно, на стенах водопады. */
  private water(z: number) {
    const s = PROFILE.find((p) => z <= p.from[0] && z >= p.to[0]) ?? PROFILE[0];
    const t = (s.from[0] - z) / (s.from[0] - s.to[0] || 1);
    return mix(s.from[1], s.to[1], t) - 0.3;
  }

  way(from: number, to: number) {
    if (from === RING_SIZE - 1 && to === 0) return this.rails;
    return from === 0 && to === RING_SIZE - 1 ? [...this.rails].reverse() : null;
  }
  carry(at: THREE.Vector3 | null) {
    this.rider = at;
  }

  // ---------- дома и ценники ----------

  private lot(id: number) {
    const [x, y, z] = HILL_SPOTS[id];
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = turnAt(x);
    this.root.add(group);
    const wide = id ? PLATE_W : PLATE_W + 0.9;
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
    const key = JSON.stringify(full);
    if (hop) lot.hop = 1;
    if (key === lot.key) return;
    lot.key = key;
    this.stale = true;
    const face = lot.plate!.material;
    face.map?.dispose();
    face.map = plateTexture(id, full, lot.wide);
    face.needsUpdate = true;
    dispose(lot.body);
    const ghost = cell.kind === "point" && !full?.owner;
    const { mesh } = building(cell.sign, { fade: ghost ? 0.55 : 0, owner: full?.owner ?? null, level: full?.level ?? 0, bare: true });
    mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox!;
    // дом вписан в свой участок: по ширине, глубине и высоте
    const high = TALL[terraceOf(id)] * (cell.kind === "point" ? 0.86 + 0.07 * (full?.level ?? 0) : 1);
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

  // ---------- склон ----------

  private flow(w: number, h: number, back: string, ink: string, speed: number, steep: boolean) {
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

  private sea() {
    const map = this.flow(256, 256, "#4db4d0", "#7accdf", 0.02, false);
    map.repeat.set(34, 14);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(260, 110), new THREE.MeshStandardMaterial({ map, roughness: 0.35 }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, WATER, 58);
    mesh.receiveShadow = true;
    this.root.add(mesh);
  }

  private land() {
    const v: number[] = [];
    const c: number[] = [];
    const [r0, r1] = [RIVER_X - RIVER_WIDTH / 2, RIVER_X + RIVER_WIDTH / 2];
    const xs = [...new Set([...Array.from({ length: 181 }, (_, i) => -63 + i * 0.7), r0, r1, ...CELLS.slice(0, RING_SIZE).flatMap((cell) => [HILL_SPOTS[cell.id][0] - STEP / 2, HILL_SPOTS[cell.id][0] + STEP / 2])])].sort((a, b) => a - b);
    const quad = (p: XYZ[], hex: string) => {
      const k = new THREE.Color(hex);
      for (const i of [0, 1, 2, 2, 1, 3]) {
        v.push(...p[i]);
        c.push(k.r, k.g, k.b);
      }
    };
    const rows = TERRACES.map((_, k) => CELLS.slice(0, RING_SIZE).filter((cell) => terraceOf(cell.id) === k));
    const paintOf = (s: Strip, x: number): string => {
      if (s.kind === "sand") return "#f2dfb0";
      if (s.kind === "hill") return GRASS;
      const row = rows[s.k].map((cell) => ({ cell, x: HILL_SPOTS[cell.id][0] }));
      const ends = [Math.min(...row.map((r) => r.x)) - STEP / 2, Math.max(...row.map((r) => r.x)) + STEP / 2];
      const town = x > ends[0] && x < ends[1];
      if (s.kind === "wall") return town || Math.abs(x) < EDGE ? STONE : tint(STONE, GRASS, 0.55);
      if (!town) return Math.abs(x) < EDGE - 0.6 && s.kind === "curb" ? PAVING : GRASS;
      if (s.kind !== "lot") return PAVING;
      const near = row.find((r) => Math.abs(r.x - x) < STEP / 2 - 0.02);
      return near && near.cell.district >= 0 ? tint(DISTRICTS[near.cell.district].color, "#fff6e2", 0.42) : "#e3d9c4";
    };
    for (const s of PROFILE) {
      const wet = s.kind !== "hill" && !(s.k === 3 && s.kind !== "wall");
      for (let i = 1; i < xs.length; i++) {
        const [a, b] = [xs[i - 1], xs[i]];
        if (b - a < 1e-4) continue;
        if (wet && a >= r0 - 1e-4 && b <= r1 + 1e-4) continue;
        const p = (x: number, [z, y]: [number, number]): XYZ => [x, y, z + wave(x)];
        quad([p(a, s.from), p(b, s.from), p(a, s.to), p(b, s.to)], paintOf(s, (a + b) / 2));
      }
      if (!wet) continue;
      for (const [x, side] of [[r0, 1], [r1, -1]] as const) {
        const p = ([z, y]: [number, number], down: number): XYZ => [x, y - down, z + wave(x)];
        const q = [p(s.from, 0.7), p(s.to, 0.7), p(s.from, 0), p(s.to, 0)];
        quad(side > 0 ? q : [q[1], q[0], q[3], q[2]], "#c3b28d");
      }
    }
    this.root.add(raw(v, c, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })));
  }

  /** Река сбегает от трубы под верхней террасой к морю. */
  private river() {
    const calm = this.flow(128, 256, "#4db4d0", "#8ad6e6", 0.35, false);
    const fall = this.flow(128, 256, "#8fd9ea", "#ffffff", 1.1, true);
    const build = (kinds: (s: Strip) => boolean, map: THREE.Texture, out: number) => {
      const v: number[] = [];
      const uv: number[] = [];
      let run = 0;
      for (const s of PROFILE) {
        const long = Math.hypot(s.from[0] - s.to[0], s.from[1] - s.to[1]);
        if (kinds(s)) {
          const x = [RIVER_X - RIVER_WIDTH / 2, RIVER_X + RIVER_WIDTH / 2];
          const p = (i: number, [z, y]: [number, number]) => [x[i], y - 0.3 + out * 0.1, z + wave(x[i]) + out];
          const [a, b, c, d] = [p(0, s.from), p(1, s.from), p(0, s.to), p(1, s.to)];
          v.push(...a, ...b, ...c, ...c, ...b, ...d);
          const [t0, t1] = [run / 2, (run + long) / 2];
          uv.push(0, t0, 1, t0, 0, t1, 0, t1, 1, t0, 1, t1);
        }
        run += long;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.4 }));
      mesh.receiveShadow = true;
      this.root.add(mesh);
    };
    const wet = (s: Strip) => s.kind !== "hill" && (s.k < 3 || s.kind === "wall");
    build((s) => wet(s) && s.kind !== "wall", calm, 0);
    build((s) => wet(s) && s.kind === "wall", fall, 0.14);
    const b = new Build();
    // пена под водопадами
    TERRACES.forEach(({ z, y }) => {
      for (let i = 0; i < 6; i++) b.ball(0.24 + noise(i + z) * 0.14, RIVER_X - 0.85 + i * 0.34, y - RISE - 0.22, z + HALF_ROAD + RUN + 0.22 + wave(RIVER_X), "#ffffff", { s: [1, 0.6, 1] });
    });
    const top = TERRACES[3];
    b.ring(1.02, 0.14, RIVER_X, top.y - 0.95, top.z + HALF_ROAD + 0.55 + wave(RIVER_X), "#8d949b").cyl(0.98, 0.98, 0.1, RIVER_X, top.y - 1.0, top.z + HALF_ROAD + 0.5 + wave(RIVER_X), "#2c343b", 24, { rx: Math.PI / 2 });
    const mesh = b.mesh();
    mesh.castShadow = false;
    this.root.add(mesh);
  }

  private roads() {
    // обочина ниже асфальта: слои разнесены, чтобы не мерцали
    this.root.add(band(HILL_ROAD, HALF_ROAD * 2 + 0.34, 0.03, PAVING, 1.7, STONE), band(HILL_ROAD, HALF_ROAD * 2, 0.07, "#6d747c"));
    HILL_ALLEYS.forEach((path, i) => this.root.add(band(path, 1.24, 0.05, "#b9a68c", i < 2 ? 1.2 : 0.45, "#9c8a72")));
    const b = new Build();
    // ступени лестниц
    for (const path of HILL_ALLEYS)
      for (let i = 1; i < path.length; i++) {
        const [p, q] = [path[i - 1], path[i]];
        const rise = Math.abs(q[1] - p[1]);
        const n = Math.round(rise / 0.16);
        for (let j = 0; j < n; j++) {
          const t = (j + 0.5) / n;
          b.box(1.3, 0.05, 0.1, mix(p[0], q[0], t), mix(p[1], q[1], t) + 0.05, mix(p[2], q[2], t), "#f0e8d6", { ry: Math.atan2(q[0] - p[0], q[2] - p[2]) });
        }
      }
    // мостики: река проходит под каждой террасой
    for (const { z, y } of TERRACES.slice(0, 3)) {
      const at = z + wave(RIVER_X);
      b.box(RIVER_WIDTH + 0.5, 0.2, HALF_ROAD * 2 + 0.36, RIVER_X, y - 0.18, at, "#b9a98f");
      for (const s of [-1, 1]) {
        b.box(RIVER_WIDTH + 0.4, 0.08, 0.08, RIVER_X, y + 0.38, at + s * (HALF_ROAD + 0.12), "#c23b30");
        for (let i = 0; i <= 5; i++) b.box(0.07, 0.42, 0.07, RIVER_X - RIVER_WIDTH / 2 + (i * RIVER_WIDTH) / 5, y, at + s * (HALF_ROAD + 0.12), "#c23b30");
      }
    }
    this.root.add(b.mesh());
  }

  /** Клетки на дороге и стрелки между ними. */
  private marks() {
    const b = new Build();
    for (const { id } of CELLS) {
      const [x, y, z] = HILL_SPOTS[id];
      const r = id < RING_SIZE ? 0.62 : 0.56;
      b.cyl(r, r, 0.05, x, y + 0.07, z, "#ffffff", 32).cyl(r - 0.1, r - 0.1, 0.05, x, y + 0.09, z, colorOf(id), 32);
    }
    const arrow = new THREE.Shape([[-0.3, -0.2], [0, 0.12], [0.3, -0.2], [0.3, 0.06], [0, 0.38], [-0.3, 0.06]].map(([x, y]) => new THREE.Vector2(x, y)));
    const point = (p: XYZ, q: XYZ, k = 1) => {
      const g = new THREE.ExtrudeGeometry(arrow, { depth: 0.02, bevelEnabled: false });
      b.add(g, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + 0.09, (p[2] + q[2]) / 2, "#ffd23e", { rx: -Math.PI / 2, ry: Math.atan2(p[0] - q[0], p[2] - q[2]), s: [k, k, 1] });
    };
    for (let id = 0; id + 1 < RING_SIZE; id++) {
      if (terraceOf(id) === terraceOf(id + 1)) point(HILL_SPOTS[id], HILL_SPOTS[id + 1]);
      else {
        const find = (cell: number) => HILL_ROAD.reduce((best, p, i) => (Math.hypot(p[0] - HILL_SPOTS[cell][0], p[2] - HILL_SPOTS[cell][2]) < Math.hypot(HILL_ROAD[best][0] - HILL_SPOTS[cell][0], HILL_ROAD[best][2] - HILL_SPOTS[cell][2]) ? i : best), 0);
        const [from, to] = [find(id), find(id + 1)];
        for (const k of [0.17, 0.39, 0.61, 0.83]) {
          const i = Math.round(mix(from, to, k));
          point(HILL_ROAD[i - 1], HILL_ROAD[i + 1]);
        }
      }
    }
    const mesh = b.mesh();
    mesh.castShadow = false;
    this.root.add(mesh);
    // восклицательные знаки подворотен
    const face = canvas(128, 128, (c) => line(c, "!", 64, 68, 118, 100, "#ffffff"));
    const material = new THREE.MeshBasicMaterial({ map: face, transparent: true, toneMapped: false });
    for (const { id } of CELLS.slice(RING_SIZE)) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), material);
      sign.rotation.x = -Math.PI / 2;
      sign.position.copy(v3(HILL_SPOTS[id], 0.2));
      this.root.add(sign);
    }
  }

  /** Что вокруг: хутора и виноградники на террасах за городом, водонапорная башня у истока. */
  private outskirts() {
    const b = new Build();
    const walls = ["#f6efe0", "#f3d9b1", "#e8b89a", "#d9e2e4"];
    const cottage = (x: number, y: number, z: number, i: number) => {
      const h = house(b, { x, z, w: 1.7, d: 1.3, floors: 1 + (i % 2), fh: 0.62, wall: walls[i % 4], trim: "#ffffff", cols: 3, y });
      b.gable(1.95, 0.55, 1.55, x, y + h, z, i % 3 ? "#c8663a" : "#a8503a");
    };
    HOMESTEADS.forEach(([x, z], i) => cottage(x, ground(z), z + wave(x), i));
    // ряды лозы: колья и зелень
    for (const { z, y } of TERRACES)
      for (const side of [-1, 1])
        for (let x = 22.6; x < 34; x += 0.62)
          for (const dz of [0.3, -0.75]) {
            const at = z + dz + wave(side * x);
            if (HOMESTEADS.some(([a, c]) => Math.abs(a - side * x) < 1.5 && Math.abs(c - z) < 2)) continue;
            b.cyl(0.03, 0.03, 0.5, side * x, y, at, "#8c6334", 5).add(new THREE.IcosahedronGeometry(0.26, 0), side * x, y + 0.46, at, noise(x * 9 + dz) > 0.5 ? "#6fae4e" : "#86bd55", { s: [1.15, 0.85, 0.8] });
          }
    const [tx, ty, tz] = [RIVER_X, TERRACES[3].y, TERRACES[3].z - 1.7 + wave(RIVER_X)];
    for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) b.cyl(0.06, 0.08, 1.2, tx + x, ty, tz + z, "#8b98a3", 8);
    b.cyl(0.85, 0.85, 0.95, tx, ty + 1.2, tz, "#ffffff", 24).add(new THREE.ConeGeometry(0.95, 0.45, 24), tx, ty + 2.36, tz, "#c23b30");
    this.root.add(b.mesh());
    const name = signboard("НЬЮ-ДЖЕРСИ", 2, 0.5, "#c23b30", "#ffffff");
    name.position.set(tx, ty + 1.95, tz + 0.95);
    name.rotation.x = -0.35;
    this.root.add(name);
  }

  private plants() {
    const leaf = (r: number) => new THREE.IcosahedronGeometry(r, 1);
    const round = new Build().cyl(0.08, 0.12, 0.5, 0, 0, 0, "#7a5230", 5).add(leaf(0.45), 0, 0.85, 0, "#4f9d4a", { s: [1, 1.1, 1] }).add(leaf(0.31), 0.2, 1.12, 0.1, "#67b356").add(leaf(0.26), -0.24, 1.0, 0.12, "#5aa950").mesh();
    const pine = new Build().cyl(0.07, 0.1, 0.4, 0, 0, 0, "#7a5230", 6).add(new THREE.ConeGeometry(0.26, 1.7, 9), 0, 1.15, 0, "#2f7f4c").mesh();
    const bush = new Build().add(leaf(0.3), 0, 0.16, 0, "#5aa950", { s: [1.2, 0.8, 1] }).add(leaf(0.2), 0.26, 0.14, 0.08, "#74bd62").mesh();
    const spots: [XYZ, number, number][] = [];
    // лес за верхней террасой и по краям города
    for (let i = 0; i < 4200 && spots.length < 420; i++) {
      const x = -44 + noise(i * 1.7) * 88;
      const z = 9 - noise(i * 2.3 + 9) * 33;
      const behind = z < TERRACES[3].z - LOT - 1.6;
      if (!behind && Math.abs(x) < EDGE + 2.2) continue;
      if (spots.some(([p]) => Math.hypot(p[0] - x, p[2] - z) < 1.05)) continue;
      if (HOMESTEADS.some(([a, c]) => Math.hypot(a - x, c - z) < 2)) continue;
      if (!behind && TERRACES.some((t) => Math.abs(t.z - 0.2 - z) < 1.1)) continue;
      spots.push([[x, ground(z), z + wave(x)], noise(i + 3) > 0.55 ? 1 : 0, 0.8 + noise(i + 11) * 0.6]);
    }
    // кусты за домами, где их не заслонят и где они не мешают
    TERRACES.slice(0, 3).forEach((t, k) => {
      for (let x = -17.5; x < 17.6; x += 1.05) {
        if (Math.abs(x - RIVER_X) < RIVER_WIDTH / 2 + 0.4 || HILL_ALLEYS.some((path) => path.some((p) => Math.abs(p[0] - x) < 1 && Math.abs(p[2] - t.z + LOT + 0.45) < 1.3))) continue;
        if (noise(x * 7 + k) < 0.35) continue;
        spots.push([[x, t.y, t.z - LOT - 0.42 + wave(x)], 2, 0.8 + noise(x + k) * 0.4]);
      }
    });
    for (const [k, model] of [round, pine, bush].entries()) {
      const mine = spots.filter(([, kind]) => kind === k);
      const forest = new THREE.InstancedMesh(model.geometry, paint, mine.length);
      const m = new THREE.Matrix4();
      mine.forEach(([p, , s], n) => forest.setMatrixAt(n, m.compose(v3(p), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), n * 1.3), new THREE.Vector3(s, s, s))));
      forest.castShadow = forest.receiveShadow = true;
      this.root.add(forest);
    }
  }

  /** Пляж, зонтики, причал, маяк и лодки. */
  private shore() {
    const b = new Build();
    const beach = TERRACES[0].z + HALF_ROAD + RUN + 1.2;
    ["#d7263d", "#ffd23e", "#2f7fd0", "#ffffff", "#ff8a5c", "#2ba084"].forEach((color, i) => {
      const x = -15.5 + i * 5.9 + noise(i) * 1.4;
      if (Math.abs(x - RIVER_X) < 1.8) return;
      const z = beach + wave(x) + noise(i + 5) * 0.4;
      b.cyl(0.04, 0.04, 1.1, x, SAND, z, "#ffffff", 6).add(new THREE.ConeGeometry(0.72, 0.34, 8), x, SAND + 1.2, z, color);
      b.box(0.42, 0.08, 1.0, x + 0.75, SAND + 0.06, z + 0.1, "#ffffff", { ry: 0.3 });
    });
    this.root.add(b.mesh());
    for (const [i, [x, z, way, color]] of ([[-24, 17.5, 1, "#d7263d"], [10, 15.6, -1, "#ffffff"], [22, 19, 1, "#ffd23e"]] as [number, number, number, string][]).entries()) {
      const s = new Build().ball(0.6, 0, 0, 0, color, { s: [2.1, 0.7, 0.8] }).box(2, 0.1, 0.8, 0, 0.12, 0, "#fff3d6");
      if (i % 2) s.box(0.8, 0.5, 0.5, -0.2, 0.2, 0, "#ffffff").cyl(0.12, 0.12, 0.4, -0.3, 0.7, 0, "#d7263d", 10);
      else s.cyl(0.04, 0.04, 1.9, 0, 0.2, 0, "#7a5230", 6).add(new THREE.ConeGeometry(0.75, 1.5, 3), 0.1, 1.2, 0, "#ffffff", { s: [1, 1, 0.08] });
      const mesh = s.mesh();
      mesh.castShadow = false;
      this.root.add(mesh);
      this.boats.push({ mesh, phase: i * 1.7, base: new THREE.Vector3(x, WATER + 0.12, z), way });
    }
  }

  /** Рельсы с Холма к Дому Семьи и открытый вагончик. */
  private funicular() {
    const mine = dense(HILL_RETURN, 0.5).filter(([x]) => x < FUNICULAR_X + 2.6);
    this.root.add(band(mine, 1.15, 0.0, "#c9975b", 0.16, "#8c6334"));
    for (const s of [-0.36, 0.36]) {
      const rail = mine.map(([x, y, z], i): XYZ => {
        const [a, b] = [mine[Math.max(0, i - 1)], mine[Math.min(mine.length - 1, i + 1)]];
        const d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
        return [x - ((b[2] - a[2]) / d) * s, y, z + ((b[0] - a[0]) / d) * s];
      });
      this.root.add(band(rail, 0.1, 0.06, "#3b4249"));
    }
    const b = new Build();
    mine.forEach(([x, y, z], i) => i % 5 === 2 && b.box(0.9, 1.5, 0.14, x, y - 1.6, z, "#8c6334"));
    this.root.add(b.mesh());
    const cart = new Build().rbox(1.25, 0.16, 1.25, 0.05, 0, 0.1, 0, "#d7263d").box(1.25, 0.34, 0.08, 0, 0.2, -0.6, "#ffd23e").box(1.25, 0.34, 0.08, 0, 0.2, 0.6, "#ffd23e").box(0.08, 0.34, 1.25, -0.6, 0.2, 0, "#ffd23e").mesh();
    this.root.add(cart);
    return cart;
  }

  tick(t: number, dt: number) {
    for (const { map, speed } of this.flows) map.offset.y = -t * speed;
    for (const b of this.boats) {
      b.mesh.position.set(b.base.x + (((t * 0.7 * b.way + 200) % 60) - 30), b.base.y + Math.sin(t * 1.4 + b.phase) * 0.05, b.base.z);
      b.mesh.rotation.set(Math.sin(t + b.phase) * 0.04, b.way < 0 ? Math.PI : 0, 0);
    }
    if (this.rider) this.cart.position.set(this.rider.x, this.rider.y - 0.22, this.rider.z);
    else {
      // пустой вагончик не спеша ездит вверх и вниз
      const q = (1 - Math.cos(t * 0.16)) / 2;
      const [low, high] = [TERRACES[0], TERRACES[3]];
      const k = 0.1 + q * 0.8;
      this.cart.position.set(FUNICULAR_X, mix(low.y, high.y, k) + 1, mix(low.z, high.z, k));
    }
    for (const lot of this.lots.values()) {
      if (lot.hop <= 0) continue;
      lot.hop = Math.max(0, lot.hop - dt / 1.1);
      this.stale = true;
      const k = 1 - lot.hop;
      lot.body.scale.set(1, Math.max(0.05, pop(k)), 1);
      lot.body.position.y = Math.sin(k * Math.PI) * 0.8;
    }
  }
}
