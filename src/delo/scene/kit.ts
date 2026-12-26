import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Конструктор: всё в городе собрано из простых тел с цветом в вершинах, поэтому дом целиком рисуется за один вызов. */

export const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
export const shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.25 });

const PALE = new THREE.Color("#d9d8d2");

type Place = { ry?: number; rx?: number; rz?: number; s?: [number, number, number] };

export class Build {
  private parts: THREE.BufferGeometry[] = [];
  /** 0 — сочный цвет, 1 — выцветший: так выглядят ничейные дома */
  constructor(private fade = 0) {}

  add(geometry: THREE.BufferGeometry, x: number, y: number, z: number, color: string, { rx = 0, ry = 0, rz = 0, s }: Place = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    if (s) g.scale(...s);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), new THREE.Vector3(1, 1, 1)));
    const c = new THREE.Color(color).lerp(PALE, this.fade);
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
    return this;
  }
  /** Каждая следующая деталь на волос толще предыдущей: грани разных деталей не попадают в одну плоскость и не мерцают. */
  private get hair() {
    return 0.001 + (this.parts.length % 17) * 0.0005;
  }
  /** x, z — центр, y — низ */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string, place?: Place) {
    const e = this.hair * 2;
    return this.add(new THREE.BoxGeometry(w + e, h + e, d + e), x, y + h / 2, z, color, place);
  }
  cyl(top: number, bottom: number, h: number, x: number, y: number, z: number, color: string, seg = 16, place?: Place) {
    const e = this.hair;
    return this.add(new THREE.CylinderGeometry(top + e, bottom + e, h + e * 2, seg), x, y + h / 2, z, color, place);
  }
  ball(r: number, x: number, y: number, z: number, color: string, place?: Place) {
    return this.add(new THREE.SphereGeometry(r, 20, 14), x, y, z, color, place);
  }
  ring(r: number, tube: number, x: number, y: number, z: number, color: string, place?: Place, arc = Math.PI * 2) {
    return this.add(new THREE.TorusGeometry(r, tube, 8, 24, arc), x, y, z, color, place);
  }
  pill(r: number, h: number, x: number, y: number, z: number, color: string, place?: Place) {
    return this.add(new THREE.CapsuleGeometry(r, h, 6, 12), x, y, z, color, place);
  }
  /** коробка со скруглёнными рёбрами: блик на ребре отличает предмет от заготовки */
  rbox(w: number, h: number, d: number, r: number, x: number, y: number, z: number, color: string, place?: Place) {
    const e = this.hair * 2;
    return this.add(new RoundedBoxGeometry(w + e, h + e, d + e, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), x, y + h / 2, z, color, place);
  }
  /** гнутая трубка через точки */
  tube(points: [number, number, number][], r: number, color: string, seg = 20) {
    return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), seg, r, 12), 0, 0, 0, color);
  }
  /** тело вращения: пары «радиус, высота» снизу вверх */
  spin(profile: [number, number][], x: number, y: number, z: number, color: string, place?: Place, seg = 28) {
    return this.add(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg), x, y, z, color, place);
  }
  /** двускатная крыша */
  gable(w: number, h: number, d: number, x: number, y: number, z: number, color: string, ry = 0) {
    const shape = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
    const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    g.translate(0, 0, -d / 2);
    return this.add(g, x, y, z, color, { ry });
  }
  mesh(material: THREE.Material = paint, shadow = true) {
    const mesh = new THREE.Mesh(mergeGeometries(this.parts), material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    return mesh;
  }
}

// ---------- надписи ----------

let family = "sans-serif";
export const setFont = (name: string) => (family = name);
export const fontOf = (size: number, weight = 900) => `${weight} ${size}px ${family}`;

export function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  draw(el.getContext("2d")!);
  const texture = new THREE.CanvasTexture(el);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Пишет строку по центру и сама ужимает её до ширины. */
export function line(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, max: number, color: string, weight = 900) {
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = fontOf(size, weight);
  const width = c.measureText(text).width;
  if (width > max) c.font = fontOf((size * max) / width, weight);
  c.fillStyle = color;
  c.fillText(text, x, y + size * 0.04);
}

/** Вывеска: щит с надписью, всегда развёрнут к камере. */
export function signboard(text: string, w: number, h: number, back: string, ink: string, frame = "#ffffff") {
  const texture = canvas(Math.round(w * 160), Math.round(h * 160), (c) => {
    const { width: W, height: H } = c.canvas;
    c.fillStyle = frame;
    c.fillRect(0, 0, W, H);
    c.fillStyle = back;
    c.fillRect(H * 0.07, H * 0.07, W - H * 0.14, H - H * 0.14);
    line(c, text, W / 2, H / 2, H * 0.78, W * 0.88, ink);
  });
  // щит и надпись отдельно: коробка с шестью материалами стоила шесть вызовов отрисовки
  const board = new Build().box(w, h, 0.12, 0, -h / 2, 0, "#3b3f45").mesh();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  // надпись отстоит от щита: вплотную она издалека мерцала бы
  face.position.z = 0.09;
  board.add(face);
  return board;
}

// ---------- уборка ----------

export function dispose(root: THREE.Object3D) {
  // общие декорации переживают сцену: их только вынимаем
  const kept: THREE.Object3D[] = [];
  root.traverse((o) => void (o.userData.keep && kept.push(o)));
  kept.forEach((o) => o.removeFromParent());
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (!o.geometry.userData.keep) o.geometry.dispose();
    for (const m of [o.material].flat() as THREE.Material[]) {
      if (m === paint || m === shiny || m.userData.keep) continue;
      (m as THREE.MeshBasicMaterial).map?.dispose();
      m.dispose();
    }
  });
  root.removeFromParent();
}

// ---------- время ----------

export const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** Доля отрезка [from, to], который уже прошёл. */
export const part = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
export const ease = (x: number) => x * x * (3 - 2 * x);
export const out = (x: number) => 1 - (1 - x) ** 3;
export const pop = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const noise = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
