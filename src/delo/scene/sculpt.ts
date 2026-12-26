import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Лепка фигурок: тела вращения и сечения по плавным кривым, выдавленные детали с фаской, шнуры вдоль кривых.
 * Поверх формы ложатся нарисованные кодом фактуры и затемнение в складках, посчитанное по самой фигурке.
 */

export type V3 = [number, number, number];
type V2 = [number, number];
const { sin, cos, abs, PI, min, max, sqrt, sign, floor } = Math;

// ---------- материалы ----------

export type Stuff = "fur" | "cloth" | "hide" | "stone" | "dough" | "metal" | "gloss";
type Look = { rough: number; metal?: number; bump: number; scale: number; env: number; coat?: number; draw: (c: CanvasRenderingContext2D, what: "color" | "rough" | "bump", rnd: () => number) => void };

const SIZE = 256;
const grey = (v: number, a = 1) => `rgba(${floor(v)},${floor(v)},${floor(v)},${a})`;
/** Мазок повторяется у краёв: текстура стыкуется сама с собой. */
const tile = (x: number, y: number, r: number, run: (x: number, y: number) => void) => {
  for (const dx of [0, x < r ? SIZE : x > SIZE - r ? -SIZE : 0]) for (const dy of [0, y < r ? SIZE : y > SIZE - r ? -SIZE : 0]) if ((dx || dy) || (dx === 0 && dy === 0)) run(x + dx, y + dy);
};
const specks = (c: CanvasRenderingContext2D, rnd: () => number, n: number, r: V2, tone: V2, alpha: number, stretch = 1) => {
  for (let i = 0; i < n; i++) {
    const size = r[0] + rnd() * (r[1] - r[0]);
    c.fillStyle = grey(tone[0] + rnd() * (tone[1] - tone[0]), alpha);
    tile(rnd() * SIZE, rnd() * SIZE, size * stretch, (x, y) => {
      c.beginPath();
      c.ellipse(x, y, size, size * stretch, 0, 0, PI * 2);
      c.fill();
    });
  }
};

const LOOKS: Record<Stuff, Look> = {
  // короткие волоски сверху вниз
  fur: {
    rough: 0.92, bump: 1.5, scale: 1.15, env: 0.35,
    draw(c, what, rnd) {
      const tone: V2 = what === "color" ? [205, 255] : what === "rough" ? [200, 255] : [60, 235];
      for (let i = 0; i < 2600; i++) {
        const h = 9 + rnd() * 17;
        c.strokeStyle = grey(tone[0] + rnd() * (tone[1] - tone[0]), 0.55);
        c.lineWidth = 0.8 + rnd() * 1.5;
        const lean = (rnd() - 0.5) * 7;
        tile(rnd() * SIZE, rnd() * SIZE, 28, (x, y) => {
          c.beginPath();
          c.moveTo(x, y);
          c.quadraticCurveTo(x + lean * 0.2, y + h * 0.6, x + lean, y + h);
          c.stroke();
        });
      }
    },
  },
  // вязка: петли ёлочкой
  cloth: {
    rough: 0.9, bump: 2, scale: 2.1, env: 0.3,
    draw(c, what, rnd) {
      const step = 16;
      for (let y = 0; y < SIZE; y += step)
        for (let x = 0; x < SIZE; x += step)
          for (const s of [-1, 1]) {
            const light = what === "color" ? 226 + rnd() * 29 : what === "rough" ? 215 + rnd() * 40 : 165 + rnd() * 90;
            c.strokeStyle = grey(light);
            c.lineWidth = 6.2;
            c.lineCap = "round";
            c.beginPath();
            c.moveTo(x + step / 2 + s * 5.6, y + 1);
            c.lineTo(x + step / 2 + s * 1.6, y + step - 3);
            c.stroke();
          }
    },
  },
  // кожа и резина: мелкая зернистая сетка с потёртостями
  hide: {
    rough: 0.52, bump: 0.7, scale: 1.5, env: 0.55,
    draw(c, what, rnd) {
      specks(c, rnd, 1500, [2.5, 6], what === "color" ? [225, 255] : what === "rough" ? [150, 245] : [130, 220], 0.35);
      for (let i = 0; i < (what === "bump" ? 900 : 260); i++) {
        c.strokeStyle = grey(what === "color" ? 205 : what === "rough" ? 120 : 70, 0.35);
        c.lineWidth = 0.9;
        const a = rnd() * PI * 2;
        tile(rnd() * SIZE, rnd() * SIZE, 12, (x, y) => {
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + cos(a) * 9, y + sin(a) * 9);
          c.stroke();
        });
      }
    },
  },
  stone: {
    rough: 0.95, bump: 2.6, scale: 0.9, env: 0.25,
    draw(c, what, rnd) {
      specks(c, rnd, 260, [10, 26], what === "color" ? [205, 250] : [150, 230], 0.22);
      specks(c, rnd, 2400, [0.7, 2.2], what === "color" ? [150, 255] : [40, 255], 0.6);
      specks(c, rnd, 60, [2, 5], what === "color" ? [150, 180] : [10, 50], 0.8);
    },
  },
  dough: {
    rough: 0.7, bump: 0.6, scale: 0.8, env: 0.4,
    draw(c, what, rnd) {
      specks(c, rnd, 420, [8, 24], what === "color" ? [228, 255] : [150, 230], 0.2);
      specks(c, rnd, 700, [0.6, 2], what === "color" ? [235, 255] : [190, 255], 0.7);
    },
  },
  metal: {
    rough: 0.24, metal: 0.92, bump: 0.25, scale: 0.9, env: 1.15,
    draw(c, what, rnd) {
      specks(c, rnd, 200, [10, 30], what === "color" ? [225, 255] : [150, 255], 0.15);
      for (let i = 0; i < 420; i++) {
        c.strokeStyle = grey(what === "color" ? 215 + rnd() * 40 : what === "rough" ? 120 + rnd() * 135 : 90 + rnd() * 130, 0.4);
        c.lineWidth = 0.6;
        const [w, lean] = [14 + rnd() * 50, (rnd() - 0.5) * 6];
        tile(rnd() * SIZE, rnd() * SIZE, 64, (x, y) => {
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + w, y + lean);
          c.stroke();
        });
      }
    },
  },
  // глаза, эмаль, фарфор, лак
  gloss: {
    rough: 0.42, bump: 0.05, scale: 0.7, env: 0.42, coat: 1,
    draw(c, what, rnd) {
      specks(c, rnd, 160, [14, 34], what === "color" ? [240, 255] : [185, 255], 0.16);
    },
  },
};

const made = new Map<Stuff, THREE.MeshStandardMaterial>();
let studio: THREE.WebGLRenderTarget | null = null;

/** Небольшой повторяемый случай: фактура каждый раз одна и та же. */
const seeded = (n: number) => () => {
  n = (n * 1664525 + 1013904223) >>> 0;
  return n / 4294967296;
};

function stuff(kind: Stuff) {
  const old = made.get(kind);
  if (old) return old;
  const look = LOOKS[kind];
  const map = (what: "color" | "rough" | "bump") => {
    const el = document.createElement("canvas");
    el.width = el.height = SIZE;
    const c = el.getContext("2d")!;
    c.fillStyle = grey(what === "color" ? 244 : what === "rough" ? 225 : 128);
    c.fillRect(0, 0, SIZE, SIZE);
    look.draw(c, what, seeded(kind.length * 977 + what.length));
    const texture = new THREE.CanvasTexture(el);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    if (what === "color") texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  };
  const base = { vertexColors: true, map: map("color"), roughnessMap: map("rough"), bumpMap: map("bump"), bumpScale: look.bump, roughness: look.rough, metalness: look.metal ?? 0, envMap: studio?.texture ?? null, envMapIntensity: look.env };
  const material = look.coat ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: look.coat, clearcoatRoughness: 0.05 }) : new THREE.MeshStandardMaterial(base);
  material.userData.keep = true;
  made.set(kind, material);
  return material;
}

/** Комната с лампами, которая отражается в металле и глазах. Своя у каждого рендерера. */
export function lightStudio(renderer: THREE.WebGLRenderer) {
  const maker = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  studio = maker.fromScene(room, 0.03);
  room.dispose();
  maker.dispose();
  for (const m of made.values()) {
    m.envMap = studio.texture;
    m.needsUpdate = true;
  }
}
export function closeStudio() {
  studio?.dispose();
  studio = null;
  for (const m of made.values()) {
    for (const t of [m.map, m.roughnessMap, m.bumpMap]) t?.dispose();
    m.dispose();
  }
  made.clear();
  for (const parts of ready.values()) for (const p of parts) for (const m of p.meshes) m.geometry.dispose();
  ready.clear();
}

// ---------- кривые и деформации ----------

const spline = (points: V2[], n: number): V2[] => {
  const curve = new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return Array.from({ length: n + 1 }, (_, i) => {
    const p = curve.getPoint(i / n);
    return [p.x, p.y] as V2;
  });
};
const hash = (x: number, y: number, z: number) => {
  const s = sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - floor(s);
};
/** Гладкий шум от −1 до 1. */
export function lumps(x: number, y: number, z: number) {
  const [i, j, k] = [floor(x), floor(y), floor(z)];
  const f = (t: number) => t * t * (3 - 2 * t);
  const [u, v, w] = [f(x - i), f(y - j), f(z - k)];
  let sum = 0;
  for (const a of [0, 1]) for (const b of [0, 1]) for (const c of [0, 1]) sum += hash(i + a, j + b, k + c) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
  return sum * 2 - 1;
}
export type Warp = (v: THREE.Vector3) => void;
/** Неровность: форма дышит, а не выточена на станке. */
export const rough = (amount: number, often: number, seed = 0): Warp => (v) => {
  const k = 1 + amount * lumps(v.x * often + seed, v.y * often, v.z * often);
  v.x *= k;
  v.z *= k;
};
export const mixed = (...list: (Warp | undefined)[]): Warp => (v) => list.forEach((w) => w?.(v));

type Opt = {
  rx?: number;
  ry?: number;
  rz?: number;
  s?: V3;
  /** куда смотрит верх детали */
  aim?: V3;
  /** цвет у нижнего края: градиент вместо ровной заливки */
  to?: string;
  /** деформация в собственных координатах, до поворота */
  warp?: Warp;
  /** деформация на месте, вместе с телом, на котором деталь лежит */
  wrap?: Warp;
  seg?: number;
  rows?: number;
  /** своя развёртка вместо проекции: петли и рёбра идут по кругу */
  round?: V2;
};

const UP = new THREE.Vector3(0, 1, 0);
const bend = (pos: THREE.BufferAttribute, warp: Warp) => {
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    warp(v);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
};

// ---------- лепка ----------

type Lump = { kind: Stuff; g: THREE.BufferGeometry };

export class Sculpt {
  readonly lumps: Lump[] = [];
  /** fine: подробно, для крупного плана. Иначе сетка вдвое реже и без мелочей: так фигурка ходит по доске */
  constructor(readonly fine = true) {}

  private few(n: number, least: number) {
    return this.fine ? n : max(least, Math.round(n * 0.5));
  }

  private put(kind: Stuff, g: THREE.BufferGeometry, color: string, at: V3, o: Opt, flat = false) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    if (o.warp) bend(pos, o.warp);
    if (o.s) g.scale(...o.s);
    const turn = o.aim ? new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(...o.aim).normalize()) : new THREE.Quaternion();
    turn.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, "YXZ")));
    // градиент считаем до поворота: он принадлежит детали, а не миру
    g.computeBoundingBox();
    const { min: low, max: high } = g.boundingBox!;
    const [a, b, c] = [new THREE.Color(o.to ?? color), new THREE.Color(color), new THREE.Color()];
    if (!o.to) a.multiplyScalar(0.86);
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = (pos.getY(i) - low.y) / max(1e-4, high.y - low.y);
      c.copy(a).lerp(b, min(1, k * 1.25));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), turn, new THREE.Vector3(1, 1, 1)));
    if (o.wrap) bend(pos, o.wrap);
    let done = g;
    if (flat) {
      done = toCreasedNormals(g.index ? g.toNonIndexed() : g, 0.7);
    } else {
      g.computeVertexNormals();
      weld(g);
      done = g.index ? g.toNonIndexed() : g;
    }
    unwrap(done, LOOKS[kind].scale, o.round);
    for (const name of Object.keys(done.attributes)) if (!["position", "normal", "uv", "color"].includes(name)) done.deleteAttribute(name);
    done.clearGroups();
    this.lumps.push({ kind, g: done });
    return this;
  }

  /** Тело вращения по плавному профилю «радиус, высота» снизу вверх. */
  lathe(kind: Stuff, color: string, profile: V2[], at: V3, o: Opt = {}) {
    const pts = spline(profile, this.few(o.rows ?? max(16, profile.length * 3), 8)).map(([r, y]) => new THREE.Vector2(max(0, r), y));
    return this.put(kind, new THREE.LatheGeometry(pts, this.few(o.seg ?? 28, 8)), color, at, o);
  }
  /** Полоса поверх тела вращения: лента, манжета, полоска на фуфайке. */
  band(kind: Stuff, color: string, profile: V2[], from: number, to: number, lift: number, at: V3, o: Opt = {}) {
    const all = spline(profile, 90);
    const edge = (y: number) => {
      const i = max(1, all.findIndex((p) => p[1] >= y));
      const [p, q] = [all[i - 1], all[i]];
      const k = min(1, max(0, (y - p[1]) / max(1e-5, q[1] - p[1])));
      return [p[0] + (q[0] - p[0]) * k, y] as V2;
    };
    const n = this.few(10, 4);
    const pts = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const [r, y] = edge(from + (to - from) * t);
      return new THREE.Vector2(r + (i === 0 || i === n ? -0.02 : lift * (0.55 + 0.45 * sin(t * PI))), y);
    });
    return this.put(kind, new THREE.LatheGeometry(pts, this.few(o.seg ?? 32, 12)), color, at, o);
  }
  /** Мягкий ком: овал, который дальше мнут. */
  pod(kind: Stuff, color: string, r: V3, at: V3, o: Opt = {}) {
    const big = max(...r);
    const rows = this.few(o.rows ?? (big > 0.3 ? 22 : big > 0.12 ? 16 : 10), 5);
    const pts = Array.from({ length: rows + 1 }, (_, i) => new THREE.Vector2(max(0, sin((i / rows) * PI)), -cos((i / rows) * PI)));
    const g = new THREE.LatheGeometry(pts, this.few(o.seg ?? (big > 0.3 ? 32 : big > 0.12 ? 24 : 12), 7));
    g.scale(...r);
    return this.put(kind, g, color, at, o);
  }
  /** Нашлёпка на овал radii: пятно меха, веко, зрачок. dir — куда смотрит, wide и tall — размер в радианах. */
  patch(kind: Stuff, color: string, radii: V3, dir: V3, wide: number, tall: number, at: V3, o: Opt & { lift?: number; roll?: number; rag?: number; shell?: boolean } = {}) {
    const { lift = 1.02, roll = 0, rag = 0, shell = false } = o;
    const [rows, seg] = [this.few(o.rows ?? 9, 4), this.few(o.seg ?? 28, 8)];
    const g = new THREE.LatheGeometry(Array.from({ length: rows + 1 }, (_, i) => new THREE.Vector2(1 - i / rows, i / rows)), seg);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const d = new THREE.Vector3(...dir).normalize();
    const side = new THREE.Vector3().crossVectors(abs(d.y) > 0.98 ? new THREE.Vector3(0, 0, 1) : UP, d).normalize();
    const over = new THREE.Vector3().crossVectors(d, side);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const [x, z] = [pos.getX(i), pos.getZ(i)];
      const k = min(1, sqrt(x * x + z * z));
      const phi = Math.atan2(z, x);
      const torn = 1 + rag * (sin(phi * 11) * 0.6 + sin(phi * 17 + 1) * 0.4);
      const [p, q] = [cos(phi + roll) * wide * k * torn, -sin(phi + roll) * tall * k * torn];
      const a = sqrt(p * p + q * q);
      const f = a ? sin(a) / a : 1;
      v.copy(d).multiplyScalar(cos(a)).addScaledVector(side, p * f).addScaledVector(over, q * f);
      // край чуть утоплен: пятно вырастает из тела, а не лежит сверху
      v.multiplyScalar(1 + (lift - 1) * (1 - k ** 8 * (shell ? 0.45 : 1.3)));
      pos.setXYZ(i, v.x * radii[0], v.y * radii[1], v.z * radii[2]);
    }
    return this.put(kind, g, color, at, o);
  }
  /** Выдавленная деталь с фаской. Контур обходят по кругу, лицом она к +z. */
  slab(kind: Stuff, color: string, outline: V2[], depth: number, at: V3, o: Opt & { sharp?: boolean; bevel?: number; hole?: V2[] } = {}) {
    const path = (list: V2[]) => (o.sharp ? list.map((p) => new THREE.Vector2(...p)) : new THREE.CatmullRomCurve3(list.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, "centripetal").getPoints(list.length * (this.fine ? 4 : 2)).slice(0, -1).map((p) => new THREE.Vector2(p.x, p.y)));
    const shape = new THREE.Shape(path(outline));
    if (o.hole) shape.holes.push(new THREE.Path(path(o.hole)));
    const bevel = o.bevel ?? min(0.03, depth * 0.45);
    const g = new THREE.ExtrudeGeometry(shape, { depth: max(0.002, depth - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: this.fine ? 2 : 1, curveSegments: 6 });
    g.translate(0, 0, -depth / 2 + bevel);
    return this.put(kind, g, color, at, o, true);
  }
  /** Шнур вдоль кривой: радиус может меняться по длине, концы закруглены. */
  cord(kind: Stuff, color: string, points: V3[], r: number | ((t: number) => number), o: Opt & { closed?: boolean; part?: V2; flat?: number } = {}) {
    const whole = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), !!o.closed, "centripetal");
    const [from, to] = o.part ?? [0, 1];
    const curve = o.part ? new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => whole.getPointAt(from + ((to - from) * i) / 8))) : whole;
    const rows = this.few(o.rows ?? max(10, points.length * 5), 5);
    const seg = this.few(o.seg ?? 10, 5);
    const g = new THREE.TubeGeometry(curve, rows, 1, seg, !!o.closed);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const [v, c] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      curve.getPointAt(t, c);
      const cap = o.closed ? 1 : sqrt(max(0, 1 - (1 - min(1, min(t, 1 - t) * rows * 0.5)) ** 2)) + (min(t, 1 - t) === 0 ? 0.02 : 0);
      const size = (typeof r === "number" ? r : r(from + (to - from) * t)) * cap;
      for (let j = 0; j <= seg; j++) {
        const at = i * (seg + 1) + j;
        v.fromBufferAttribute(pos, at).sub(c).multiplyScalar(size);
        if (o.flat) v.y *= o.flat;
        v.add(c);
        pos.setXYZ(at, v.x, v.y, v.z);
      }
    }
    return this.put(kind, g, color, [0, 0, 0], o);
  }
  /** Тело по сечениям вдоль z: ботинок, капот, морда. sq: 2 — овал, больше — квадратнее. */
  loft(kind: Stuff, color: string, cuts: { z: number; y: number; w: number; up: number; down: number; sq?: number; x?: number }[], at: V3, o: Opt = {}) {
    const [rows, seg] = [this.few(o.rows ?? cuts.length * 4, 6), this.few(o.seg ?? 28, 12)];
    const lane = (key: "z" | "y" | "w" | "up" | "down" | "sq" | "x", d = 0) => {
      const s = new THREE.SplineCurve(cuts.map((c, i) => new THREE.Vector2(i, c[key] ?? d)));
      return (t: number) => s.getPoint(t).y;
    };
    const [z, y, w, up, down, sq, x] = [lane("z"), lane("y"), lane("w"), lane("up"), lane("down"), lane("sq", 2.4), lane("x")];
    const pos: number[] = [];
    const index: number[] = [];
    const ring = (t: number, k: number) => {
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * PI * 2;
        const p = 2 / max(1.2, sq(t));
        const [c, s] = [cos(a), sin(a)];
        pos.push(x(t) + sign(c) * abs(c) ** p * w(t) * k, y(t) + sign(s) * abs(s) ** p * (s > 0 ? up(t) : down(t)) * k, z(t));
      }
    };
    ring(0, 0);
    for (let i = 0; i <= rows; i++) ring(i / rows, 1);
    ring(1, 0);
    for (let i = 0; i < rows + 2; i++)
      for (let j = 0; j < seg; j++) {
        const [a, b] = [i * (seg + 1) + j, (i + 1) * (seg + 1) + j];
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    return this.put(kind, g, color, at, o);
  }

  // ---------- готовые узлы ----------

  /** Строчка: короткие стежки вдоль кривой. */
  stitch(color: string, points: V3[], n: number, r = 0.011, closed = false) {
    if (!this.fine) return this;
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, "centripetal");
    for (let i = 0; i < n; i++) {
      const [a, b] = [curve.getPointAt((i + 0.2) / n), curve.getPointAt((i + 0.75) / n)];
      this.cord("cloth", color, [a.toArray(), a.clone().lerp(b, 0.5).toArray(), b.toArray()], r, { rows: 4, seg: 5 });
    }
    return this;
  }
  /** Заклёпка: шляпка с фаской. */
  rivet(at: V3, aim: V3, r = 0.03, color = "#e9c66a") {
    if (!this.fine) return this;
    return this.lathe("metal", color, [[r, -r * 0.4], [r, 0], [r * 0.86, r * 0.34], [r * 0.4, r * 0.6], [0, r * 0.66]], at, { aim, seg: 12, rows: 8 });
  }
  /** Глаз: белок, радужка, зрачок, два блика, веки. look — куда косит, lid — насколько открыт верх (радианы над серединой). */
  eye(at: V3, r: number, o: { look?: V3; iris?: string; skin: string; lid?: number; low?: number; tilt?: number; white?: string; rim?: string; kind?: Stuff; size?: number }) {
    const { look = [0, 0, 1], iris = "#6b3f1d", skin, lid = 0.75, low = -0.75, tilt = 0, white = "#ffffff", rim, kind = "hide", size = 1 } = o;
    const all: V3 = [r, r, r];
    if (rim) this.pod(kind, rim, [r * 1.14, r * 1.14, r * 0.95], [at[0], at[1], at[2] - r * 0.14]);
    this.pod("gloss", white, all, at, { seg: 24, rows: 18, to: "#dfe3ea" });
    this.patch("gloss", iris, all, look, 0.66 * size, 0.66 * size, at, { lift: 1.03, seg: 24, rows: 6 });
    this.patch("gloss", "#0d0e12", all, look, 0.42 * size, 0.42 * size, at, { lift: 1.055, seg: 20, rows: 5 });
    for (const [dx, dy, w] of [[0.24, 0.27, 0.17], [-0.2, -0.2, 0.08]]) this.patch("gloss", "#ffffff", all, [look[0] + dx * size, look[1] + dy * size, look[2]], w * size, w * size, at, { lift: 1.085, seg: 12, rows: 3 });
    const half = PI / 2;
    const over: V3 = [r * 1.02, r * 1.02, r * 1.02];
    this.patch(kind, skin, over, [sin(tilt) * cos(lid), cos(tilt) * cos(lid), -sin(lid)], half, half, at, { lift: 1.1, seg: 36, rows: 12, shell: true });
    if (low > -1.4) this.patch(kind, skin, over, [0, -cos(low), sin(low)], half, half, at, { lift: 1.08, seg: 36, rows: 12, shell: true });
    return this;
  }
  /** Коготь или клык: сужающийся крючок. */
  claw(color: string, from: V3, to: V3, r: number, bend = 0.03) {
    const mid: V3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + bend, (from[2] + to[2]) / 2];
    return this.cord("gloss", color, [from, mid, to], (t) => r * (1 - t * 0.85), { rows: 6, seg: 8 });
  }
  /** Клок меха. */
  tuft(color: string, from: V3, to: V3, r: number, bend: V3 = [0, 0, 0], kind: Stuff = "fur") {
    const mid: V3 = [(from[0] + to[0]) / 2 + bend[0], (from[1] + to[1]) / 2 + bend[1], (from[2] + to[2]) / 2 + bend[2]];
    return this.cord(kind, color, [from, mid, to], (t) => r * (0.75 + sin(min(1, t * 1.6) * PI * 0.5) * 0.4) * (1 - t ** 2.2 * 0.96), { rows: 9, seg: 8 });
  }
  /** Перо с фаской и стержнем: основание в нуле, растёт вниз по −y. */
  feather(color: string, length: number, wide: number, at: V3, o: Opt = {}, tip?: string) {
    this.slab("fur", color, [[0, 0.02], [wide * 0.42, -length * 0.18], [wide * 0.5, -length * 0.55], [wide * 0.3, -length * 0.88], [0, -length], [-wide * 0.3, -length * 0.88], [-wide * 0.5, -length * 0.55], [-wide * 0.42, -length * 0.18]], 0.05, at, { ...o, to: tip ?? o.to });
    return this;
  }
}

/** Общие нормали там, где края сетки сходятся: ни шва, ни складки на макушке. */
function weld(g: THREE.BufferGeometry) {
  const [pos, nor] = [g.attributes.position, g.attributes.normal];
  const seen = new Map<number, number[]>();
  for (let i = 0; i < pos.count; i++) {
    const key = Math.round(pos.getX(i) * 4000) * 73856093 + Math.round(pos.getY(i) * 4000) * 19349663 + Math.round(pos.getZ(i) * 4000) * 83492791;
    const list = seen.get(key);
    if (list) list.push(i);
    else seen.set(key, [i]);
  }
  const n = new THREE.Vector3();
  for (const list of seen.values()) {
    if (list.length < 2) continue;
    n.set(0, 0, 0);
    for (const i of list) n.set(n.x + nor.getX(i), n.y + nor.getY(i), n.z + nor.getZ(i));
    if (n.lengthSq() < 1e-9) continue;
    n.normalize();
    for (const i of list) nor.setXYZ(i, n.x, n.y, n.z);
  }
}

/** Фактура ложится проекцией с трёх сторон: одинаково крупная на пуговице и на животе. */
function unwrap(g: THREE.BufferGeometry, scale: number, round?: V2) {
  const [pos, nor] = [g.attributes.position, g.attributes.normal];
  const own = g.attributes.uv;
  if (round && own) {
    for (let i = 0; i < own.count; i++) own.setXY(i, own.getX(i) * round[0], own.getY(i) * round[1]);
    return;
  }
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 3) {
    const [x, y, z] = [nor.getX, nor.getY, nor.getZ].map((get) => abs(get.call(nor, i)) + abs(get.call(nor, i + 1)) + abs(get.call(nor, i + 2)));
    for (let j = i; j < i + 3; j++) {
      const [a, b] = y > x && y > z ? [pos.getX(j), pos.getZ(j)] : x > z ? [pos.getZ(j), pos.getY(j)] : [pos.getX(j), pos.getY(j)];
      uv.set([a * scale, b * scale], j * 2);
    }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

// ---------- сборка ----------

/** Для доски: один материал на всю фигурку, один вызов на каждую подвижную часть. */
const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05 });
plain.userData.keep = true;

type Part = { name: string; at: V3; meshes: { kind: Stuff | "plain"; geometry: THREE.BufferGeometry }[] };
const ready = new Map<string, Part[]>();

const CELL = 0.05;
const RAYS = Array.from({ length: 14 }, (_, i) => {
  const y = 1 - (i + 0.5) / 14;
  const [r, a] = [sqrt(1 - y * y), i * 2.39996];
  return new THREE.Vector3(cos(a) * r, y, sin(a) * r);
});

/** Затемнение в складках: фигурку раскладываем на кубики и смотрим, сколько неба видно из каждой точки. */
function shade(parts: { at: V3; lumps: Lump[] }[], strong: number) {
  const n = 72;
  const grid = new Uint8Array(n * n * n);
  const cell = (x: number, y: number, z: number) => {
    const [i, j, k] = [floor(x / CELL + n / 2), floor(y / CELL + 4), floor(z / CELL + n / 2)];
    return i < 0 || j < 0 || k < 0 || i >= n || j >= n || k >= n ? -1 : i + n * (j + n * k);
  };
  const [a, b, c, p] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const { at, lumps: list } of parts)
    for (const { g } of list) {
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i += 3) {
        a.fromBufferAttribute(pos, i);
        b.fromBufferAttribute(pos, i + 1).sub(a);
        c.fromBufferAttribute(pos, i + 2).sub(a);
        const steps = min(24, Math.ceil(max(b.length(), c.length()) / CELL));
        for (let u = 0; u <= steps; u++)
          for (let v = 0; v <= steps - u; v++) {
            p.copy(a).addScaledVector(b, u / steps).addScaledVector(c, v / steps);
            const id = cell(p.x + at[0], p.y + at[1], p.z + at[2]);
            if (id >= 0) grid[id] = 1;
          }
      }
    }
  const [normal, turn, ray] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
  for (const { at, lumps: list } of parts)
    for (const { kind, g } of list) {
      const [pos, nor, col] = [g.attributes.position, g.attributes.normal, g.attributes.color as THREE.BufferAttribute];
      const seen = new Map<number, number>();
      const depth = strong * (kind === "gloss" ? 0.35 : kind === "metal" ? 0.5 : 0.8);
      for (let i = 0; i < pos.count; i++) {
        const [x, y, z] = [pos.getX(i) + at[0], pos.getY(i) + at[1], pos.getZ(i) + at[2]];
        normal.fromBufferAttribute(nor, i);
        const key = (Math.round(x * 50) * 73856093 + Math.round(y * 50) * 19349663 + Math.round(z * 50) * 83492791) * 7 + Math.round(normal.x * 2) + Math.round(normal.y * 2) * 5 + Math.round(normal.z * 2) * 25;
        let light = seen.get(key);
        if (light === undefined) {
          turn.setFromUnitVectors(UP, normal);
          let dark = 0;
          for (const r of RAYS) {
            ray.copy(r).applyQuaternion(turn);
            for (let s = 2; s < 13; s++) {
              const d = s * CELL;
              const id = cell(x + normal.x * 0.05 + ray.x * d, y + normal.y * 0.05 + ray.y * d, z + normal.z * 0.05 + ray.z * d);
              if (id >= 0 && grid[id]) {
                dark += 1 - s / 14;
                break;
              }
            }
          }
          light = 1 - depth * min(1, (dark / RAYS.length) * 1.15);
          seen.set(key, light);
        }
        // в тени цвет не сереет, а густеет
        col.setXYZ(i, col.getX(i) * light, col.getY(i) * light ** 1.2, col.getZ(i) * light ** 1.12);
      }
    }
}

export type LimbMaker<N extends string> = (name: N, x: number, y: number, z: number, draw: (s: Sculpt) => void) => void;

/** Собирает фигурку из тела и подвижных частей. Второй раз такую же не лепит: берёт готовую. */
export function cast<N extends string>(key: string, model: (body: Sculpt, limb: LimbMaker<N>) => void, fine = true): { group: THREE.Group; limbs: Partial<Record<N, THREE.Group>> } {
  let parts = ready.get(key);
  if (!parts) {
    const raw: { name: string; at: V3; lumps: Lump[] }[] = [];
    const body = new Sculpt(fine);
    raw.push({ name: "", at: [0, 0, 0], lumps: body.lumps });
    model(body, (name, x, y, z, draw) => {
      const s = new Sculpt(fine);
      draw(s);
      raw.push({ name, at: [x, y, z], lumps: s.lumps });
    });
    shade(raw, fine ? 1 : 0.65);
    parts = raw.map(({ name, at, lumps: list }) => {
      const kinds: (Stuff | "plain")[] = fine ? [...new Set(list.map((l) => l.kind))] : ["plain"];
      return {
        name, at,
        meshes: kinds.map((kind) => {
          const geometry = mergeGeometries(list.filter((l) => kind === "plain" || l.kind === kind).map((l) => l.g));
          geometry.userData.keep = true;
          return { kind, geometry };
        }),
      };
    });
    ready.set(key, parts);
  }
  const group = new THREE.Group();
  const limbs: Partial<Record<N, THREE.Group>> = {};
  for (const { name, at, meshes } of parts) {
    const holder = name ? new THREE.Group() : group;
    for (const { kind, geometry } of meshes) {
      const mesh = new THREE.Mesh(geometry, kind === "plain" ? plain : stuff(kind));
      mesh.castShadow = mesh.receiveShadow = true;
      holder.add(mesh);
    }
    if (!name) continue;
    holder.position.set(...at);
    limbs[name as N] = holder;
    group.add(holder);
  }
  return { group, limbs };
}
