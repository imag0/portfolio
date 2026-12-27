import * as THREE from "three";
import { CELLS, DISTRICTS, ISLES, ISLE_NAMES, VOLCANO, cellsOf, dockOf, isleOf } from "../board";
import { HALF_ROAD, RISE, RUN, STEP, type XYZ } from "../hill";
import { CAPE, FERRY_Z, ISLE_BACK, ISLE_CAPES, ISLE_OUT, ISLE_SHAPES, ISLE_SPOTS, LAST_X, PLAZA, PLAZA_R, SEA } from "../isles";
import { house } from "./buildings";
import { Build, canvas, clamp, ease, fontOf, line, mix, noise, part, shiny, signboard } from "./kit";
import { LOT, PLATE_W, PlateTown, band, colorOf, tint, v3 } from "./plates";
import { palm } from "./resort";
import type { World } from "./town";

/** Четыре острова вокруг площади. Посреди площади золотой Дон: куда он показывает, туда и едут. */

type Theme = { ground: string; wall: string; shore: string; accent: string };
const THEMES: Theme[] = [
  { ground: "#e3cf9d", wall: "#b98a56", shore: "#f0dca6", accent: "#3f7fa8" },
  { ground: "#f6e2b3", wall: "#eba781", shore: "#fbeec4", accent: "#d95f4b" },
  { ground: "#97816f", wall: "#5d4b42", shore: "#6f5c50", accent: "#c8451f" },
  { ground: "#a4d47f", wall: "#f1e8d5", shore: "#d9cfae", accent: "#8447b0" },
];
/** Дома не выше этого: за ближними островами стоят ценники дальних. */
const TALL = 1.24;
const PEAK = new THREE.Vector3(-16.9, ISLE_SHAPES[VOLCANO].high.y, -11.55);
const PEAK_H = 2.35;
/** Конус приплюснут: спереди дорога. */
const FLAT = 0.74;
const LAVA_FULL = 6;

/** Плита с закруглёнными углами, край смотрит вниз до уровня bottom. */
function slab(b: Build, [x0, x1]: [number, number], [z0, z1]: [number, number], top: number, bottom: number, r: number, color: string) {
  const [w, d] = [x1 - x0, z1 - z0];
  const k = Math.min(r, w / 2, d / 2);
  const s = new THREE.Shape();
  s.moveTo(k, 0).lineTo(w - k, 0).quadraticCurveTo(w, 0, w, k).lineTo(w, d - k).quadraticCurveTo(w, d, w - k, d).lineTo(k, d).quadraticCurveTo(0, d, 0, d - k).lineTo(0, k).quadraticCurveTo(0, 0, k, 0);
  b.add(new THREE.ExtrudeGeometry(s, { depth: top - bottom, bevelEnabled: false, curveSegments: 8 }).rotateX(-Math.PI / 2), x0, bottom, z1, color);
}

const track = (way: THREE.Vector3[], q: number) => {
  const at = clamp(q) * (way.length - 1);
  const i = Math.min(way.length - 2, Math.floor(at));
  return way[i].clone().lerp(way[i + 1], at - i);
};

export class Isles extends PlateTown {
  readonly glides = false;
  readonly frame: PlateTown["frame"];
  readonly peak = PEAK;
  private state: NonNullable<World> = { guide: 0, ship: 0, lava: 0 };
  private boats: { mesh: THREE.Object3D; phase: number; base: THREE.Vector3; way: number }[] = [];
  private don = new THREE.Group();
  private label: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private arrows: THREE.InstancedMesh;
  private ship: THREE.Group;
  private sails = { from: 0, to: 0, k: 1 };
  private lava: THREE.MeshBasicMaterial;
  private smoke: THREE.InstancedMesh;
  private bombs: THREE.InstancedMesh;
  private boom = 0;
  private met = false;
  private first = this.state;
  private outs = ISLE_OUT.map((p) => p.map((x) => v3(x)));

  constructor() {
    super();
    this.sea();
    this.land();
    this.roads();
    this.marks();
    this.label = this.plaza();
    this.arrows = this.pointer();
    this.scenery();
    this.lava = this.volcano();
    this.smoke = this.puffs(26, 0.34, "#8d857f", 0.5);
    this.bombs = this.puffs(34, 0.2, "#ff6a1f", 1);
    this.ship = this.airship();
    for (const cell of ISLES.cells) if (cell !== ISLES.home) this.lot(cell);
    this.world(this.state);
    const points = ISLES.cells.flatMap((id) => {
      const [x, y, z] = ISLE_SPOTS[id];
      return [-1, 1].flatMap((s) => [new THREE.Vector3(x + s * 1.42, y - RISE, z + HALF_ROAD + RUN), new THREE.Vector3(x + s * 1.2, y + 1.9, z - 1.7)]);
    });
    for (const path of ISLE_CAPES) for (const [x, y, z] of path) points.push(new THREE.Vector3(x + Math.sign(x) * 0.95, y, z));
    this.frame = { points, tilts: [0.9] };
  }

  protected place(id: number) {
    return { at: ISLE_SPOTS[id], turn: 0, wide: PLATE_W, tall: CELLS[id].kind === "dock" ? 0.95 : isleOf(id) > 1 && ISLE_SPOTS[id][1] > 4 ? 1.9 : TALL };
  }
  protected kindOf(id: number) {
    return id === dockOf(this.state.ship) ? "casino" : CELLS[id].kind;
  }
  protected heat(id: number) {
    return CELLS[id].kind === "volcano" ? this.state.lava / LAVA_FULL : -1;
  }

  spot(cell: number) {
    return v3(ISLE_SPOTS[cell] ?? PLAZA);
  }
  stand(cell: number, slot: number, of: number) {
    const [x, y, z] = ISLE_SPOTS[cell];
    if (cell === ISLES.home) {
      // полукругом перед памятником
      const places = of < 2 ? [[0, 1.45]] : of === 2 ? [[-0.75, 1.35], [0.75, 1.35]] : of === 3 ? [[-1.45, 0.75], [0, 1.45], [1.45, 0.75]] : [[-1.75, 0.35], [-0.65, 1.4], [0.65, 1.4], [1.75, 0.35]];
      const [dx, dz] = places[slot % places.length];
      return new THREE.Vector3(x + dx, y + 0.32, z + dz);
    }
    if (of < 2) return new THREE.Vector3(x, y + 0.2, z - 0.16);
    const places = of === 2 ? [[-0.68, -0.14], [0.68, -0.14]] : of === 3 ? [[-0.95, -0.4], [0, 0], [0.95, -0.4]] : [[-0.98, -0.62], [0.34, -0.62], [-0.34, 0.02], [0.98, 0.02]];
    const [dx, dz] = places[slot % places.length];
    return new THREE.Vector3(x + dx, y + 0.2, z + dz);
  }
  home(cell: number) {
    const [x, y, z] = ISLE_SPOTS[cell];
    return new THREE.Vector3(x, y, z - (cell === ISLES.home ? 0 : 0.6));
  }
  sail(from: number, to: number, q: number) {
    const [a, b] = [ISLE_SPOTS[from], ISLE_SPOTS[to]];
    const wet = ease(Math.min(1, q * 6, (1 - q) * 6));
    const shore = q < 0.5 ? a : b;
    return new THREE.Vector3(mix(a[0], b[0], ease(clamp((q - 0.1) / 0.8))), mix(shore[1], SEA, wet) + 0.2, mix(shore[2], FERRY_Z, wet));
  }
  way(from: number, to: number) {
    const link = (a: number, b: number): XYZ[] | null => {
      if (a === ISLES.home) return isleOf(b) >= 0 && b === cellsOf(isleOf(b))[0] ? ISLE_OUT[isleOf(b)] : null;
      const list = cellsOf(isleOf(a));
      if (b === ISLES.home) return a === list.at(-1) ? ISLE_BACK[isleOf(a)] : null;
      return a === list[4] && b === list[5] ? ISLE_CAPES[isleOf(a)] : null;
    };
    const there = link(from, to);
    const back = there ? null : link(to, from);
    return (there ?? (back && [...back].reverse()))?.map((p) => v3(p)) ?? null;
  }
  carry() {}

  // ---------- что меняется ----------

  world(state: World) {
    if (!state) return;
    const { guide, ship, lava } = this.state;
    this.state = { ...state };
    // первый раз дирижабль уже на месте, дальше перелетает
    if (state.ship !== ship) this.sails = { from: ship, to: state.ship, k: this.met ? 0 : 1 };
    if (state !== this.first) this.met = true;
    if (state.ship !== ship || state.lava !== lava) for (const isle of ISLE_SHAPES.keys()) for (const c of cellsOf(isle)) if (["dock", "volcano"].includes(CELLS[c].kind)) this.dress(c, null);
    if (state.guide !== guide || !this.label.material.map) this.point();
  }
  erupt(k: number) {
    this.boom = k;
  }

  /** Табличка над Доном: какой остров следующий. */
  private point() {
    const { guide } = this.state;
    this.label.material.map?.dispose();
    this.label.material.map = canvas(640, 200, (c) => {
      c.beginPath();
      c.roundRect(6, 6, 628, 188, 44);
      c.fillStyle = THEMES[guide].accent;
      c.fill();
      c.lineWidth = 12;
      c.strokeStyle = "#ffffff";
      c.stroke();
      line(c, "ДАЛЬШЕ", 320, 54, 50, 560, "#ffffff", 800);
      line(c, ISLE_NAMES[guide].toUpperCase(), 320, 130, 104, 570, "#ffffff");
    });
    this.label.material.needsUpdate = true;
  }

  // ---------- земля и вода ----------

  private sea() {
    const map = this.flow(256, 256, "#43acd0", "#7accdf", 0.012, false);
    map.repeat.set(40, 30);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(260, 200), new THREE.MeshStandardMaterial({ map, roughness: 0.35 }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, SEA, -20);
    mesh.receiveShadow = true;
    this.root.add(mesh);
  }

  private land() {
    const b = new Build();
    const span = (side: number, from: number, to: number): [number, number] => (side > 0 ? [from, to] : [-to, -from]);
    ISLE_SHAPES.forEach(({ side, low, high }, i) => {
      const { ground, wall, shore } = THEMES[i];
      const foot = low.y - RISE;
      const isNear = i < 2;
      const wide = i === VOLCANO ? 1.35 : 0;
      const back = high.z - LOT;
      const front = low.z + HALF_ROAD + RUN;
      // мелководье, берег, две террасы
      slab(b, span(side, 2.2, CAPE + 2.3 + wide), [back - (isNear ? 0.5 : 6.4), front + (isNear ? 1.5 : 0.45)], SEA + 0.05, SEA - 0.5, 3, "#8fdbe4");
      slab(b, span(side, 2.6, CAPE + 1.7 + wide), [back - (isNear ? 0.15 : 5.8), front + (isNear ? 0.95 : 0.2)], foot, SEA - 0.5, 2.4, shore);
      slab(b, span(side, 2.85, CAPE + 1.25), [back - (isNear ? 0.05 : 5), low.z + HALF_ROAD + 0.12], low.y - 0.06, foot - 0.2, 1.6, wall);
      slab(b, span(side, 2.85, CAPE + 1.25), [back - (isNear ? 0.05 : 5), low.z + HALF_ROAD + 0.12], low.y, low.y - 0.07, 1.6, ground);
      slab(b, span(side, 2.85, CAPE + 0.4), [back - (isNear ? 0.05 : 4.4), high.z + HALF_ROAD + 0.12], high.y - 0.06, low.y - 0.2, 1.4, wall);
      slab(b, span(side, 2.85, CAPE + 0.4), [back - (isNear ? 0.05 : 4.4), high.z + HALF_ROAD + 0.12], high.y, high.y - 0.07, 1.4, ground);
    });
    // цветная земля под домами: район виден сразу
    for (const id of ISLES.points) {
      const [x, y, z] = ISLE_SPOTS[id];
      b.box(STEP - 0.06, 0.05, LOT - HALF_ROAD - 0.1, x, y - 0.02, z - (LOT + HALF_ROAD) / 2, tint(DISTRICTS[CELLS[id].district].color, "#fff6e2", 0.42));
    }
    // площадь: круглый островок
    const [px, py, pz] = PLAZA;
    b.cyl(PLAZA_R + 1.1, PLAZA_R + 1.5, 0.6, px, SEA - 0.5, pz, "#8fdbe4", 40).cyl(PLAZA_R + 0.35, PLAZA_R + 0.75, py - SEA, px, SEA, pz, "#d9c7a4", 40).cyl(PLAZA_R + 0.2, PLAZA_R + 0.2, 0.1, px, py, pz, "#f0e8d6", 44);
    const mesh = b.mesh();
    this.root.add(mesh);
  }

  private roads() {
    const streets = ISLE_SHAPES.flatMap(({ side, low, high }): XYZ[][] => [low, high].map(({ y, z }) => [[side * 4.35, y, z], [side * LAST_X, y, z]]));
    for (const path of [...streets, ...ISLE_CAPES]) this.root.add(band(path, HALF_ROAD * 2 + 0.34, 0.03, "#f0e8d6", 1.7, "#cdb994"), band(path, HALF_ROAD * 2, 0.07, "#6d747c"));
    // к площади ведут мосты
    const links = [...ISLE_OUT, ...ISLE_BACK];
    for (const path of links) this.root.add(band(path, HALF_ROAD * 2 + 0.4, 0.03, "#e9dcc0", 0.34, "#b9a98f"), band(path, HALF_ROAD * 2, 0.07, "#6d747c"));
    const b = new Build();
    const legs = new Set<string>();
    for (const path of links)
      path.forEach(([x, y, z], i) => {
        const key = `${Math.round(x)}:${Math.round(z / 1.6)}`;
        if (i % 4 || legs.has(key) || Math.abs(x) > 2.4 || Math.hypot(x, z - PLAZA[2]) < PLAZA_R + 0.6) return;
        legs.add(key);
        for (const s of [-0.55, 0.55]) b.cyl(0.1, 0.13, y - SEA, x + s, SEA, z, "#a8987c", 8);
      });
    this.root.add(b.mesh());
  }

  private marks() {
    const b = new Build();
    for (const id of ISLES.cells) {
      if (id === ISLES.home) continue;
      const [x, y, z] = ISLE_SPOTS[id];
      b.cyl(0.62, 0.62, 0.05, x, y + 0.07, z, "#ffffff", 32).cyl(0.52, 0.52, 0.05, x, y + 0.09, z, colorOf(id), 32);
    }
    const arrow = new THREE.Shape([[-0.3, -0.2], [0, 0.12], [0.3, -0.2], [0.3, 0.06], [0, 0.38], [-0.3, 0.06]].map(([x, y]) => new THREE.Vector2(x, y)));
    const point = (p: XYZ, q: XYZ) =>
      b.add(new THREE.ExtrudeGeometry(arrow, { depth: 0.02, bevelEnabled: false }), (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + 0.09, (p[2] + q[2]) / 2, "#ffd23e", { rx: -Math.PI / 2 + Math.atan2(q[1] - p[1], Math.hypot(q[0] - p[0], q[2] - p[2])), ry: Math.atan2(p[0] - q[0], p[2] - q[2]) });
    for (const isle of ISLE_SHAPES.keys()) {
      const list = cellsOf(isle);
      for (let i = 1; i < list.length; i++) if (i !== 5) point(ISLE_SPOTS[list[i - 1]], ISLE_SPOTS[list[i]]);
      for (const [path, at] of [[ISLE_CAPES[isle], [0.2, 0.5, 0.8]], [ISLE_BACK[isle], [0.3]]] as [XYZ[], number[]][])
        for (const k of at) {
          const i = Math.round(k * (path.length - 1));
          point(path[i - 1], path[i + 1]);
        }
    }
    const mesh = b.mesh();
    mesh.castShadow = false;
    this.root.add(mesh);
  }

  // ---------- площадь ----------

  private plaza() {
    const [x, y, z] = PLAZA;
    const face = canvas(1024, 1024, (c) => {
      const ring = (r: number, color: string) => {
        c.beginPath();
        c.arc(512, 512, r, 0, Math.PI * 2);
        c.fillStyle = color;
        c.fill();
      };
      ring(510, "#14161a");
      ring(490, "#ffd23e");
      ring(372, "#fff8e6");
      ring(352, "#f3dfa8");
      c.fillStyle = "#14161a";
      c.font = fontOf(104);
      c.textAlign = "center";
      c.textBaseline = "middle";
      // надпись вдоль нижнего края, читается с нашей стороны
      const text = "ПЛОЩАДЬ ДОНА";
      const wide = [...text].map((s) => c.measureText(s).width + 9);
      const total = wide.reduce((n, w) => n + w, 0);
      let run = 0;
      [...text].forEach((s, i) => {
        const a = Math.PI / 2 + (total / 2 - run - wide[i] / 2) / 432;
        run += wide[i];
        c.save();
        c.translate(512 + Math.cos(a) * 432, 512 + Math.sin(a) * 432);
        c.rotate(a - Math.PI / 2);
        c.fillText(s, 0, 4);
        c.restore();
      });
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(PLAZA_R, 56), new THREE.MeshStandardMaterial({ map: face, roughness: 0.8 }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, y + 0.125, z);
    disc.receiveShadow = true;
    this.root.add(disc);

    // золотой Дон: шляпа, живот, вытянутая рука
    const g = new Build();
    const gold = "#f2b51d";
    g.cyl(0.62, 0.72, 0.34, 0, 0, 0, "#8a6a2a", 28).cyl(0.55, 0.55, 0.08, 0, 0.34, 0, "#ffe08a", 28);
    g.spin([[0.36, 0], [0.5, 0.35], [0.56, 0.75], [0.44, 1.15], [0.2, 1.36], [0, 1.4]], 0, 0.42, 0, gold);
    g.ball(0.29, 0, 2.02, 0, "#ffce52").cyl(0.52, 0.52, 0.06, 0, 2.17, 0, "#c98f0c", 28).cyl(0.3, 0.34, 0.27, 0, 2.21, 0, "#c98f0c", 24).cyl(0.345, 0.35, 0.08, 0, 2.23, 0, "#7a1f1f", 24);
    g.ball(0.09, 0, 2.0, 0.28, "#ffce52").box(0.24, 0.05, 0.06, 0, 1.9, 0.26, "#8a5a0a");
    g.pill(0.14, 0.85, 0.12, 1.55, 0.62, gold, { rx: Math.PI / 2 }).ball(0.16, 0.12, 1.55, 1.18, "#ffce52").pill(0.055, 0.26, 0.12, 1.57, 1.42, "#ffce52", { rx: Math.PI / 2 });
    g.pill(0.13, 0.5, -0.46, 1.3, 0.1, gold, { rz: 0.35 });
    const body = g.mesh(shiny);
    // стрелка под ногами показывает туда же
    const shape = new THREE.Shape([[-0.24, 0.55], [-0.24, 1.35], [-0.55, 1.35], [0, 2.1], [0.55, 1.35], [0.24, 1.35], [0.24, 0.55]].map(([a, b]) => new THREE.Vector2(a, b)));
    const hand = new Build().add(new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }).rotateX(Math.PI / 2), 0, 0.08, 0, "#d7263d").mesh();
    body.scale.setScalar(1.18);
    this.don.add(body, hand);
    this.don.position.set(x, y + 0.12, z);
    this.root.add(this.don);

    const label = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 1.156), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false }));
    label.position.set(x, y + 3.9, z - 0.7);
    label.rotation.x = -0.75;
    this.root.add(label);
    return label;
  }

  /** Бегущие стрелки на дороге к следующему острову. */
  private pointer() {
    const arrow = new THREE.Shape([[-0.5, -0.35], [0, 0.2], [0.5, -0.35], [0.5, 0.1], [0, 0.65], [-0.5, 0.1]].map(([x, y]) => new THREE.Vector2(x, y)));
    const mesh = new THREE.InstancedMesh(new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ff3b30", toneMapped: false }), 5);
    mesh.frustumCulled = false;
    this.root.add(mesh);
    return mesh;
  }

  // ---------- дирижабль ----------

  private airship() {
    const b = new Build();
    b.ball(0.62, 0, 0, 0, "#ffd23e", { s: [2.05, 0.92, 0.92] });
    for (const x of [-0.78, 0.78]) b.ball(0.63, x * 0.4, 0, 0, "#d7263d", { s: [0.24, 0.93, 0.93] });
    b.box(0.95, 0.24, 0.42, 0, -0.84, 0, "#7a1f3d").box(0.97, 0.1, 0.44, 0, -0.74, 0, "#cfe6ef");
    for (const s of [-1, 1]) b.box(0.42, 0.05, 0.42, -1.12, 0.02, s * 0.36, "#d7263d");
    b.box(0.42, 0.44, 0.05, -1.12, 0.2, 0, "#d7263d");
    const group = new THREE.Group();
    const sign = signboard("КАЗИНО", 1.5, 0.48, "#7a1f3d", "#ffd23e", "#ffd23e");
    sign.position.set(0.05, 0.02, 0.62);
    sign.rotation.x = -0.4;
    group.add(b.mesh(), sign);
    this.root.add(group);
    return group;
  }
  private berth(isle: number) {
    const [x, y, z] = ISLE_SPOTS[dockOf(isle)];
    return new THREE.Vector3(x, y + 1.62, z - 1.55);
  }

  // ---------- вулкан ----------

  private puffs(n: number, r: number, color: string, opacity: number) {
    const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(r, 1), new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 }), n);
    mesh.frustumCulled = false;
    this.root.add(mesh);
    return mesh;
  }

  /** Вулкан стоит на углу острова, прямо за своей клеткой: жерло видно на общем плане. */
  private volcano() {
    const b = new Build();
    const cone: [number, number][] = [[2.9, 0], [2.3, 0.65], [1.7, 1.45], [1.3, 2.05], [1.12, PEAK_H], [0.95, PEAK_H - 0.08], [0.8, PEAK_H - 0.6]];
    b.spin(cone, PEAK.x, PEAK.y - 0.1, PEAK.z, "#6d574c", { s: [1, 1, FLAT] }, 13);
    for (let i = 0; i < 20; i++) {
      const a = noise(i) * Math.PI * 2;
      const r = 2 + noise(i + 7) * 1.1;
      b.add(new THREE.IcosahedronGeometry(0.13 + noise(i + 3) * 0.2, 0), PEAK.x + Math.cos(a) * r, PEAK.y + Math.max(0, (2.8 - r) * 0.9), PEAK.z + Math.sin(a) * r * FLAT, i % 3 ? "#58463d" : "#816a5d");
    }
    this.root.add(b.mesh());
    const lava = new THREE.MeshBasicMaterial({ color: "#7a2a14", toneMapped: false });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(0.93, 24).rotateX(-Math.PI / 2), lava);
    pool.position.set(PEAK.x, PEAK.y + PEAK_H - 0.3, PEAK.z);
    pool.scale.z = FLAT;
    this.root.add(pool);
    for (const a of [0.75, 1.6, 2.4]) {
      const at = (r: number, y: number) => new THREE.Vector3(PEAK.x + Math.cos(a + Math.sin(r * 3) * 0.14) * r, PEAK.y + y, PEAK.z + Math.sin(a + Math.sin(r * 3) * 0.14) * r * FLAT);
      const curve = new THREE.CatmullRomCurve3([at(0.98, PEAK_H - 0.04), at(1.32, 2.0), at(1.74, 1.38), at(2.3, 0.62)]);
      this.root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.12, 7), lava));
    }
    return lava;
  }

  // ---------- красота по краям ----------

  private scenery() {
    const b = new Build();
    const at = (isle: number, x: number, z: number): [number, number] => [ISLE_SHAPES[isle].side * x, z];
    // у воды, где ценников нет
    for (const [x, z] of [[-19.3, 7.6], [19.4, 7.9], [19.1, 9.4]]) {
      const g = new Build();
      palm(g, 0, 0, 1.25);
      const mesh = g.mesh();
      mesh.position.set(x, ISLE_SHAPES[0].low.y - RISE, z);
      this.root.add(mesh);
    }
    // рыбачий: маяк на мысу
    const [mx, mz] = at(0, CAPE + 1.0, 9.1);
    for (let i = 0; i < 4; i++) b.cyl(0.34 - i * 0.04, 0.38 - i * 0.04, 0.55, mx, SEA + 0.7 + i * 0.55, mz, i % 2 ? "#d7263d" : "#ffffff", 16);
    b.cyl(0.3, 0.3, 0.3, mx, SEA + 2.9, mz, "#ffe08a", 14).add(new THREE.ConeGeometry(0.36, 0.32, 14), mx, SEA + 3.35, mz, "#d7263d");
    // курортный: коврики на пляже лежат и ценников не закрывают
    for (let i = 0; i < 11; i++) {
      const x = 3.9 + i * 1.32;
      if (Math.abs(x - ISLE_SPOTS[ISLES.ferry[1]][0]) < 0.9 || (x > 5.4 && x < 9)) continue;
      b.box(0.42, 0.05, 0.72, x, ISLE_SHAPES[1].low.y - RISE, 9.62, ["#d7263d", "#2f7fd0", "#ffffff", "#2ba084"][i % 4], { ry: noise(i) * 0.5 - 0.25 });
    }
    // имена островов: у ближних на песке, у дальних на скале
    ISLE_SHAPES.forEach(({ side, low }, i) => {
      const text = ISLE_NAMES[i].toUpperCase();
      const face = canvas(1024, 160, (c) => line(c, text, 512, 84, 150, 1000, i < 2 ? "#8c6334" : i === VOLCANO ? "#ffffff" : "#6b5a3a"));
      const name = new THREE.Mesh(new THREE.PlaneGeometry(i < 2 ? 4.6 : 3.7, i < 2 ? 0.72 : 0.58), new THREE.MeshBasicMaterial({ map: face, transparent: true, toneMapped: false }));
      if (i < 2) {
        name.rotation.x = -Math.PI / 2;
        name.position.set(side * 7.2, low.y - RISE + 0.03, 9.66);
      } else name.position.set(side * 10, low.y - RISE - 0.34, low.z + HALF_ROAD + RUN + 0.22);
      this.root.add(name);
    });
    // причалы парома
    for (const id of ISLES.ferry) {
      const [x] = ISLE_SPOTS[id];
      b.box(1.1, 0.1, 1.3, x, SEA + 0.45, 10.2, "#c99a5f");
      for (const s of [-0.45, 0.45]) for (const z of [9.8, 10.7]) b.cyl(0.07, 0.07, 0.9, x + s, SEA - 0.1, z, "#8c6334", 6);
    }
    // золотой: вилла Дона с бассейном и садом позади улицы
    const y = ISLE_SHAPES[3].high.y;
    const h = house(b, { x: 11, z: -13.9, y, w: 5.2, d: 2.4, floors: 2, fh: 0.95, wall: "#fff8ec", trim: "#ffd23e", cols: 7 });
    b.gable(5.6, 0.9, 2.8, 11, y + h, -13.9, "#c8663a");
    b.box(3.4, 0.08, 1.2, 11, y, -12.1, "#ffffff").box(3.1, 0.06, 0.95, 11, y + 0.06, -12.1, "#35b5e0");
    for (let i = 0; i < 26; i++) {
      const x = 3.6 + noise(i * 1.3) * 15.4;
      const z = -11.7 - noise(i * 2.1 + 5) * 3.6;
      if (Math.abs(x - 11) < 3.6) continue;
      b.cyl(0.07, 0.1, 0.4, x, y, z, "#7a5230", 6).add(new THREE.IcosahedronGeometry(0.42 + noise(i) * 0.2, 1), x, y + 0.75, z, i % 3 ? "#5aa950" : "#3f8f4a");
    }
    // островки на горизонте
    for (const [x, z, r] of [[-27, 3, 1.6], [27, -4, 2], [25.5, 9.5, 1.2], [-26, -12, 1.8], [1, -17, 1.7]]) {
      b.ball(r, x, SEA - 0.1, z, "#f0dca6", { s: [1.3, 0.25, 0.9] }).ball(r * 0.7, x, SEA + 0.05, z, "#6fbf5c", { s: [1.2, 0.35, 0.9] });
      const g = new Build();
      palm(g, 0, 0, 1.4);
      const mesh = g.mesh();
      mesh.position.set(x + 0.2, SEA + 0.2, z);
      this.root.add(mesh);
    }
    this.root.add(b.mesh());
    for (const [i, [x, z, way, color]] of ([[-24, 13.5, 1, "#d7263d"], [22, 12.2, -1, "#ffffff"], [0, -20, 1, "#ffd23e"]] as [number, number, number, string][]).entries()) {
      const s = new Build().ball(0.6, 0, 0, 0, color, { s: [2.1, 0.7, 0.8] }).box(2, 0.1, 0.8, 0, 0.12, 0, "#fff3d6").cyl(0.04, 0.04, 1.9, 0, 0.2, 0, "#7a5230", 6).add(new THREE.ConeGeometry(0.75, 1.5, 3), 0.1, 1.2, 0, "#ffffff", { s: [1, 1, 0.08] });
      const mesh = s.mesh();
      mesh.castShadow = false;
      this.root.add(mesh);
      this.boats.push({ mesh, phase: i * 1.7, base: new THREE.Vector3(x, SEA + 0.12, z), way });
    }
  }

  tick(t: number, dt: number) {
    this.run(t, dt);
    for (const b of this.boats) {
      b.mesh.position.set(b.base.x + (((t * 0.6 * b.way + 200) % 60) - 30), b.base.y + Math.sin(t * 1.4 + b.phase) * 0.05, b.base.z);
      b.mesh.rotation.set(Math.sin(t + b.phase) * 0.04, b.way < 0 ? Math.PI : 0, 0);
    }
    // Дон поворачивается к следующему острову
    const { side, low } = ISLE_SHAPES[this.state.guide];
    const want = Math.atan2(side, low.z > PLAZA[2] ? 1.05 : -1.05);
    let turn = want - this.don.rotation.y;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    this.don.rotation.y += Math.abs(turn) < 0.01 ? turn : turn * Math.min(1, dt * 3.2);
    if (Math.abs(turn) > 0.01) this.stale = true;
    const m = new THREE.Matrix4();
    const way = this.outs[this.state.guide];
    for (let i = 0; i < this.arrows.count; i++) {
      const q = 0.2 + (((i / this.arrows.count + t * 0.16) % 1) * 0.72);
      const [p, n] = [track(way, q), track(way, q + 0.03)];
      m.compose(p.clone().setY(p.y + 0.13), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.atan2(n.y - p.y, Math.hypot(n.x - p.x, n.z - p.z)), Math.atan2(p.x - n.x, p.z - n.z), 0, "YXZ")), new THREE.Vector3(1, 1, 1));
      this.arrows.setMatrixAt(i, m);
    }
    this.arrows.instanceMatrix.needsUpdate = true;
    // дирижабль перелетает и покачивается у мачты
    if (this.sails.k < 1) this.sails.k = Math.min(1, this.sails.k + dt / 4.2);
    const k = ease(this.sails.k);
    const [a, b] = [this.berth(this.sails.from), this.berth(this.sails.to)];
    this.ship.position.lerpVectors(a, b, k);
    this.ship.position.y += Math.sin(k * Math.PI) * 3.2 + Math.sin(t * 1.3) * 0.06;
    this.ship.rotation.set(0, Math.sin(t * 0.5) * 0.07, Math.sin(t * 0.9) * 0.03);
    if (this.sails.k < 1) this.stale = true;
    this.crater(t);
  }

  /** Чем ближе извержение, тем ярче лава и гуще дым. */
  private crater(t: number) {
    const heat = this.boom > 0 ? 1 : this.state.lava / LAVA_FULL;
    this.lava.color.set("#5e2415").lerp(new THREE.Color("#ff7a1f"), clamp(heat * 1.05 + Math.sin(t * 2.2) * 0.05 * heat));
    const m = new THREE.Matrix4();
    const spin = new THREE.Quaternion();
    for (let i = 0; i < this.smoke.count; i++) {
      const life = (noise(i) + t * (0.1 + heat * 0.07)) % 1;
      const on = i / this.smoke.count < 0.12 + heat * 0.6 || this.boom > 0;
      const size = on ? (0.5 + life * 2) * (0.6 + heat * 0.8 + (this.boom > 0 ? 0.9 : 0)) * Math.min(1, (1 - life) * 3) : 0;
      m.compose(new THREE.Vector3(PEAK.x + (noise(i + 5) - 0.5) * (0.7 + life * 1.6) + life * 1.5, PEAK.y + PEAK_H + life * (2.6 + (this.boom > 0 ? 3 : 0)), PEAK.z + (noise(i + 9) - 0.5) * (0.6 + life)), spin, new THREE.Vector3(size, size, size));
      this.smoke.setMatrixAt(i, m);
    }
    this.smoke.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.bombs.count; i++) {
      // бомбы летят по дуге и падают на остров
      const q = part(this.boom, 0.08 + noise(i) * 0.45, 0.4 + noise(i) * 0.5);
      const to = new THREE.Vector3(-4 - noise(i + 21) * 14, ISLE_SHAPES[VOLCANO].low.y, -2.5 - noise(i + 31) * 9);
      const size = q > 0 && q < 1 ? 0.8 + noise(i + 2) * 1.1 : 0;
      const at = new THREE.Vector3(PEAK.x, PEAK.y + PEAK_H - 0.4, PEAK.z).lerp(to, q);
      at.y += Math.sin(q * Math.PI) * (3.5 + noise(i + 4) * 3.5);
      this.bombs.setMatrixAt(i, m.compose(at, spin, new THREE.Vector3(size, size, size)));
    }
    this.bombs.instanceMatrix.needsUpdate = true;
  }
}
