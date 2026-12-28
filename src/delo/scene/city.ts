import * as THREE from "three";
import { ALLEYS, ALLEY_PATHS, TOWN_CELLS as CELLS, DISTRICTS, RING_PATH, RING_SIZE, SPOTS, behind, isAsset, type XZ } from "../board";
import { building, car, house } from "./buildings";
import { grow } from "./motion";
import { Build, canvas, dispose, line, mix, noise, paint, signboard } from "./kit";
import type { AssetLook, Town } from "./town";

/** Город: суша, река, мосты, дома, деревья, машины. Меняется только то, что куплено. */

const WATER = -0.55;
/** Русло: z → x. Пересекает дорогу дважды, там мосты. */
const RIVER: [number, number][] = [[-52, 6], [-30, 3], [-20, 1.4], [-13, 1.0], [-6, -2.6], [2, -4.6], [11, -5.1], [18, -7], [26, -8]];
export function riverX(z: number): number {
  let i = 1;
  while (i < RIVER.length - 1 && RIVER[i][0] < z) i++;
  const [z0, x0] = RIVER[i - 1];
  const [z1, x1] = RIVER[i];
  const t = Math.min(1, Math.max(0, (z - z0) / (z1 - z0)));
  return mix(x0, x1, t * t * (3 - 2 * t));
}
const riverHalf = (z: number) => 1.35 + Math.max(0, z - 10) * 0.12 + Math.max(0, -z - 16) * 0.05;

const near = (path: XZ[], x: number, z: number) => Math.min(...path.map(([a, b]) => Math.hypot(a - x, b - z)));
const ROADS = [RING_PATH, ...ALLEY_PATHS];
const HOMES = CELLS.filter((c) => c.id < RING_SIZE).map((c) => {
  const [x, z] = SPOTS[c.id];
  const [nx, nz] = behind(c.id);
  const far = c.kind === "transport" ? 3.3 : 2.75;
  return [x + nx * far, z + nz * far] as XZ;
});
const INSIDE = (x: number, z: number) => {
  let inside = false;
  for (let i = 0, j = RING_PATH.length - 1; i < RING_PATH.length; j = i++) {
    const [xi, zi] = RING_PATH[i];
    const [xj, zj] = RING_PATH[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
const COAST = 17.6;
const EAST = 27;

/** Лента вдоль ломаной. */
function ribbon(path: XZ[], width: number, y: number, color: string, closed: boolean): THREE.Mesh {
  const n = path.length;
  const at = (i: number) => (closed ? path[(i + n) % n] : path[Math.min(n - 1, Math.max(0, i))]);
  const v: number[] = [];
  const index: number[] = [];
  const count = closed ? n + 1 : n;
  for (let i = 0; i < count; i++) {
    const [x, z] = at(i);
    const a = at(i - 1);
    const b = at(i + 1);
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / d;
    const nz = (b[0] - a[0]) / d;
    v.push(x + (nx * width) / 2, y, z + (nz * width) / 2, x - (nx * width) / 2, y, z - (nz * width) / 2);
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.95, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  return mesh;
}

const inkOn = (hex: string) => {
  const c = new THREE.Color(hex);
  return c.r * 0.3 + c.g * 0.59 + c.b * 0.11 > 0.32 ? "#14161a" : "#ffffff";
};

const LABELS: Record<string, [string, string, string]> = {
  start: ["СТАРТ", "#14161a", "#ffd23e"],
  event: ["?", "#ffffff", "#2f7fd0"],
  transport: ["ПАРОМ", "#ffffff", "#3d4650"],
  shark: ["ДОЛГ", "#ffffff", "#2c6b3c"],
  fbi: ["ФБР", "#ffffff", "#1d2f45"],
  casino: ["КАЗИНО", "#14161a", "#ffd23e"],
  races: ["СКАЧКИ", "#ffffff", "#b8433a"],
  job: ["ДЕЛО", "#14161a", "#ff9d3c"],
  alley: ["!", "#ffffff", "#5a5f66"],
};

/** Кружок клетки: цвет района, цена или дань. Купленный целиком окрашен в цвет хозяина. */
function tileTexture(id: number, look: AssetLook | null) {
  const cell = CELLS[id];
  return canvas(256, 256, (c) => {
    const disc = (r: number, color: string) => {
      c.beginPath();
      c.arc(128, 128, r, 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill();
    };
    if (cell.kind === "point" && look) {
      const district = DISTRICTS[cell.district];
      disc(128, district.dark);
      disc(124, district.color);
      disc(96, look.owner ?? "#ffffff");
      const ink = look.owner ? inkOn(look.owner) : "#14161a";
      if (look.shut) return line(c, "ЗАКРЫТО", 128, 130, 70, 172, ink);
      // до начала партии цены ещё не розданы
      if (!look.owner && !look.price) return line(c, "$", 128, 134, 150, 150, ink);
      line(c, look.owner ? "ДАНЬ" : "ЦЕНА", 128, 82, 42, 120, ink, 800);
      line(c, String(look.owner ? look.rent : look.price), 128, 142, 104, 172, ink);
      return;
    }
    const [text, ink, back] = LABELS[cell.kind];
    disc(128, "#ffffff");
    disc(116, back);
    line(c, text, 128, 130, text.length === 1 ? 190 : 100, 206, ink);
  });
}

type Lot = { group: THREE.Group; body: THREE.Object3D; tile: THREE.Mesh; key: string; hop: number };

export class City implements Town {
  readonly root = new THREE.Group();
  readonly level = true;
  readonly frame: Town["frame"];
  private lots = new Map<number, Lot>();
  private cars: { mesh: THREE.Object3D; path: XZ[]; lengths: number[]; total: number; speed: number; from: number }[] = [];
  private boats: { mesh: THREE.Object3D; phase: number; base: THREE.Vector3; way: number }[] = [];
  private waves: THREE.Texture;
  private clouds: THREE.Object3D[] = [];
  /** тень города запечена: её пора перерисовать */
  stale = true;

  constructor() {
    this.waves = this.water();
    this.land();
    this.roads();
    this.blocks();
    this.trees();
    this.traffic();
    this.skyline();
    for (const cell of CELLS) this.lot(cell.id);
    const rims = new Build();
    for (const cell of CELLS) {
      const [x, z] = SPOTS[cell.id];
      const r = cell.id < RING_SIZE ? 1.3 : 1;
      rims.cyl(r, r + 0.06, 0.15, x, 0.04, z, "#ffffff", 32);
    }
    this.root.add(rims.mesh());
    const points = CELLS.slice(0, RING_SIZE).flatMap((c) => {
      const [x, z] = SPOTS[c.id];
      const home = this.home(c.id);
      return [new THREE.Vector3(x, 0, z + 1.4), new THREE.Vector3(home.x - 1.4, 2.6, home.z), new THREE.Vector3(home.x + 1.4, 2.6, home.z)];
    });
    // сначала пробуем смотреть круче: так город занимает больше высоты; на низком экране положе
    this.frame = { points, tilts: [0.96, 0.9, 0.84, 0.76, 0.68] };
  }

  spot(cell: number) {
    return new THREE.Vector3(SPOTS[cell][0], 0, SPOTS[cell][1]);
  }
  sail(from: number, to: number, q: number) {
    const z = mix(SPOTS[from][1], SPOTS[to][1], q);
    // у берегов съезжаем с причала на воду и обратно
    const wet = Math.min(1, q * 7, (1 - q) * 7);
    return new THREE.Vector3(mix(SPOTS[q < 0.5 ? from : to][0], riverX(z), wet), 0.2, z);
  }
  way() {
    return null;
  }
  carry() {}
  readonly glides = false;
  readonly peak = null;
  world() {}
  erupt() {}

  /** Где стоит фигурка: до четырёх на клетке, чтобы не слипались. */
  stand(cell: number, slot: number, of: number): THREE.Vector3 {
    const [x, z] = SPOTS[cell];
    if (of < 2) return new THREE.Vector3(x, 0.2, z);
    const a = (slot / of) * Math.PI * 2 + 0.6;
    return new THREE.Vector3(x + Math.cos(a) * 0.78, 0.2, z + Math.sin(a) * 0.62);
  }
  home(cell: number): THREE.Vector3 {
    const [x, z] = cell < RING_SIZE ? HOMES[cell] : SPOTS[cell];
    return new THREE.Vector3(x, 0, z);
  }

  private lot(id: number) {
    const group = new THREE.Group();
    const [x, z] = SPOTS[id];
    const tile = new THREE.Mesh(new THREE.CircleGeometry(id < RING_SIZE ? 1.3 : 1, 40), new THREE.MeshBasicMaterial({ toneMapped: false }));
    tile.rotation.x = -Math.PI / 2;
    tile.position.set(x, 0.235, z);
    this.root.add(tile);
    const home = this.home(id);
    group.position.copy(home);
    this.root.add(group);
    const lot: Lot = { group, body: new THREE.Group(), tile, key: "", hop: 0 };
    this.lots.set(id, lot);
    this.dress(id, null);
  }

  /** Перерисовывает дом и клетку, если изменились хозяин, уровень или дань. */
  dress(id: number, look: AssetLook | null, hop = false) {
    const lot = this.lots.get(id)!;
    const cell = CELLS[id];
    const full: AssetLook | null = isAsset(id) ? (look ?? { owner: null, level: 0, rent: 0, price: 0 }) : null;
    const key = JSON.stringify(full);
    if (hop) lot.hop = 1;
    if (key === lot.key) return;
    lot.key = key;
    this.stale = true;
    const face = lot.tile.material as THREE.MeshBasicMaterial;
    face.map?.dispose();
    face.map = tileTexture(id, full);
    face.needsUpdate = true;
    if (id >= RING_SIZE) return;
    dispose(lot.body);
    const owned = !!full?.owner;
    const ghost = cell.kind === "point" && !owned;
    const { mesh, top } = building(cell.sign, { fade: ghost ? 0.38 : 0, owner: full?.owner ?? null, level: full?.level ?? 0 });
    const body = new THREE.Group();
    body.add(mesh);
    if (cell.district >= 0) {
      const pad = new Build().box(2.9, 0.1, 2.7, 0, -0.01, 0.1, DISTRICTS[cell.district].color).box(2.7, 0.1, 2.5, 0, 0.03, 0.1, "#efe9dc").mesh();
      pad.castShadow = false;
      body.add(pad);
    }
    if (full?.shut) {
      // лента крест-накрест
      const tape = new Build();
      for (const s of [-1, 1]) for (let i = 0; i < 9; i++) tape.box(0.34, 0.2, 0.04, (i - 4) * 0.29, 0.75 + s * (i - 4) * 0.13, 1.12 + s * 0.02, i % 2 ? "#ffffff" : "#d7263d", { rz: s * 0.42 });
      body.add(tape.mesh());
    }
    const w = Math.min(2.7, 0.7 + cell.sign.length * 0.25);
    const colors: [string, string, string] = cell.district >= 0 ? (owned ? [DISTRICTS[cell.district].dark, "#ffffff", "#ffd23e"] : ["#ffffff", "#14161a", DISTRICTS[cell.district].color]) : ["#14161a", "#ffffff", "#ffffff"];
    const sign = signboard(cell.sign, w, 0.62, ...colors);
    sign.position.set(0, top + 0.12, 1.02);
    sign.rotation.x = -0.42;
    body.add(sign);
    lot.group.add(body);
    lot.body = body;
  }

  // ---------- окружение ----------

  private water() {
    const waves = canvas(256, 256, (c) => {
      c.fillStyle = "#4db4d0";
      c.fillRect(0, 0, 256, 256);
      c.strokeStyle = "#7accdf";
      c.lineWidth = 4;
      c.lineCap = "round";
      for (let i = 0; i < 16; i++) {
        const x = noise(i) * 210;
        const y = 8 + i * 15.5;
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + 11, y - 7, x + 22, y);
        c.quadraticCurveTo(x + 33, y + 7, x + 44, y);
        c.stroke();
      }
    });
    waves.wrapS = waves.wrapT = THREE.RepeatWrapping;
    waves.repeat.set(34, 26);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(260, 200), new THREE.MeshStandardMaterial({ map: waves, roughness: 0.35 }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, WATER, -10);
    mesh.receiveShadow = true;
    this.root.add(mesh);
    return waves;
  }

  private land() {
    const steps = Array.from({ length: 60 }, (_, i) => -52 + (i * (COAST + 52)) / 59);
    const south = (x: number) => COAST + Math.sin(x * 0.35) * 0.7 + Math.sin(x * 0.9 + 1) * 0.3;
    const bank = (side: 1 | -1) => steps.map((z) => new THREE.Vector2(riverX(z) + side * riverHalf(z), -Math.min(z, south(riverX(z)))));
    const left = [...bank(-1), ...Array.from({ length: 30 }, (_, i) => { const x = -10 - i * 2; return new THREE.Vector2(x, -south(x)); }), new THREE.Vector2(-72, 52)];
    const coastX = Array.from({ length: 17 }, (_, i) => -4 + (i * (EAST + 3)) / 16);
    const right = [...bank(1), ...coastX.map((x) => new THREE.Vector2(x, -south(x))), ...Array.from({ length: 24 }, (_, i) => { const z = 16 - i * 2.9; return new THREE.Vector2(EAST + 1 + Math.sin(z * 0.4) * 0.8, -z); })];
    for (const points of [left, right]) {
      const shape = new THREE.Shape(points);
      const top = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.62, bevelEnabled: false }), [new THREE.MeshStandardMaterial({ color: "#a8cf7a", roughness: 1 }), new THREE.MeshStandardMaterial({ color: "#d8c79a", roughness: 1 })]);
      top.rotation.x = -Math.PI / 2;
      top.position.y = -0.64;
      top.receiveShadow = true;
      this.root.add(top);
    }
    // набережная
    this.root.add(ribbon(Array.from({ length: 40 }, (_, i) => { const x = -60 + i * 1.32; return [x, south(x) - 0.55] as XZ; }).filter(([x]) => x < -9.2), 0.9, 0.0, "#efe3c4", false));
    this.root.add(ribbon(Array.from({ length: 30 }, (_, i) => { const x = -3.4 + i; return [x, south(x) - 0.55] as XZ; }).filter(([x]) => x < EAST), 0.9, 0.0, "#efe3c4", false));
  }

  private roads() {
    // слои дороги разнесены по высоте, иначе они мерцают; порядок: обочина переулка, обочина кольца, переулок, кольцо
    this.root.add(ribbon(RING_PATH, 3.3, 0.03, "#e4dccb", true), ribbon(RING_PATH, 2.5, 0.07, "#6d747c", true));
    ALLEY_PATHS.forEach((path) => this.root.add(ribbon(path, 2.2, 0.01, "#cfc6b4", false), ribbon(path, 1.6, 0.05, "#8b7f74", false)));
    const b = new Build();
    // разметка кольца
    for (let i = 0; i < RING_PATH.length; i += 6) {
      const [x, z] = RING_PATH[i];
      const [nx, nz] = RING_PATH[(i + 1) % RING_PATH.length];
      b.box(0.1, 0.03, 0.5, x, 0.07, z, "#ffffff", { ry: Math.atan2(nx - x, nz - z) });
    }
    // мосты над рекой
    const crossings = RING_PATH.filter(([x, z]) => Math.abs(x - riverX(z)) < riverHalf(z) + 0.5);
    for (const zone of [crossings.filter(([, z]) => z > 0), crossings.filter(([, z]) => z < 0)]) {
      const z0 = zone.reduce((n, p) => n + p[1], 0) / zone.length;
      const x0 = zone.reduce((n, p) => n + p[0], 0) / zone.length;
      const span = riverHalf(z0) * 2 + 2;
      const slope = Math.atan2(zone.at(-1)![1] - zone[0][1], zone.at(-1)![0] - zone[0][0]);
      const ry = -(Math.abs(slope) > Math.PI / 2 ? slope - Math.PI * Math.sign(slope) : slope);
      const put = (dx: number, dz: number): XZ => [x0 + dx * Math.cos(ry) + dz * Math.sin(ry), z0 - dx * Math.sin(ry) + dz * Math.cos(ry)];
      b.box(span, 0.34, 3.3, x0, -0.42, z0, "#b9a98f", { ry });
      for (const side of [-1.62, 1.62]) {
        const [rx, rz] = put(0, side);
        b.box(span, 0.09, 0.1, rx, 0.42, rz, "#c23b30", { ry });
        for (let i = 0; i <= 8; i++) {
          const [px, pz] = put(-span / 2 + (span * i) / 8, side);
          b.box(0.08, 0.46, 0.08, px, 0, pz, "#c23b30", { ry });
        }
      }
    }
    // фонари вдоль кольца
    for (let i = 3; i < RING_PATH.length; i += 16) {
      const [x, z] = RING_PATH[i];
      const [nx, nz] = RING_PATH[(i + 1) % RING_PATH.length];
      const d = Math.hypot(nx - x, nz - z);
      const px = x - ((nz - z) / d) * 1.5;
      const pz = z + ((nx - x) / d) * 1.5;
      // перед дорогой фонарь закрывал бы клетки
      if (pz > z) continue;
      b.cyl(0.035, 0.05, 1.3, px, 0, pz, "#3b4249", 6).ball(0.12, px, 1.35, pz, "#fff4c4");
    }
    // шоссе за городом
    this.root.add(b.mesh());
    this.root.add(ribbon([[-72, -24], [-40, -23], [-20, -21.5], [0, -20.5], [16, -20], [27, -21], [60, -26], [100, -30]], 2.6, 0.09, "#6d747c", false));
    this.root.add(ribbon([[-72, -24], [-40, -23], [-20, -21.5], [0, -20.5], [16, -20], [27, -21], [60, -26], [100, -30]], 0.12, 0.13, "#ffd23e", false));
  }

  /** tall — насколько тело закрывает то, что севернее него. */
  private free(x: number, z: number, r: number, tall = 0) {
    if (tall && ROADS.some((path) => path.some(([a, b]) => Math.abs(a - x) < 1.3 && z - b > 0 && z - b < 1.5 + tall))) return false;
    if (Math.abs(x - riverX(z)) < riverHalf(z) + r) return false;
    if (z > COAST - 1.6 || x > EAST - 0.4) return false;
    if (z < -18.4 && z > -23.4 - Math.max(0, -x - 20) * 0.1) return false;
    if (HOMES.some(([a, b]) => Math.abs(a - x) < 1.55 + r && Math.abs(b - z) < 1.6 + r)) return false;
    return ROADS.every((path, i) => near(path, x, z) > (i ? 0.95 : 1.6) + r);
  }

  /** Жилые кварталы внутри кольца и за шоссе. */
  private blocks() {
    const b = new Build();
    const walls = ["#f3d9b1", "#e8b89a", "#d9e2e4", "#f6efe0", "#c9d8b6", "#e3c7d3", "#b9d3e0", "#efc88b"];
    const trims = ["#ffffff", "#8c5a3c", "#5a6b7a", "#ffffff"];
    let k = 0;
    const taken: [number, number][] = [];
    for (let z = -9; z <= 10; z += 0.6)
      for (let x = -17; x <= 18; x += 0.6) {
        k++;
        if (!INSIDE(x, z) || !this.free(x, z, 1.05) || taken.some(([a, c]) => Math.abs(a - x) < 2.35 && Math.abs(c - z) < 2.5)) continue;
        // в левой половине парк
        if (x < -7.4 && z > -1.8) continue;
        taken.push([x, z]);
        // чем ближе к северной дороге, тем ниже: высокие дома не должны её закрывать
        const room = Math.min(...RING_PATH.filter(([rx, rz]) => Math.abs(rx - x) < 2 && rz < z).map(([, rz]) => z - rz), ...ALLEY_PATHS.flat().filter(([rx, rz]) => Math.abs(rx - x) < 1.6 && rz < z).map(([, rz]) => z - rz + 0.8), 14);
        const floors = Math.max(1, Math.min(5, Math.floor((room - 1.6) / 1.05) - (noise(k + 5) > 0.6 ? 1 : 0)));
        const h = house(b, { x, z, w: 1.75, d: 1.5, floors, fh: 0.55, wall: walls[Math.floor(noise(k + 1) * walls.length)], trim: trims[Math.floor(noise(k + 2) * 4)], cols: 3 });
        if (noise(k + 3) > 0.6) {
          b.cyl(0.24, 0.24, 0.42, x + 0.35, h + 0.16, z - 0.2, "#a8713f", 12).add(new THREE.ConeGeometry(0.3, 0.2, 12), x + 0.35, h + 0.68, z - 0.2, "#6b4526");
        } else b.box(0.4, 0.22, 0.4, x - 0.4, h, z - 0.2, "#c6ccd0");
      }
    // пригород за шоссе
    const far: [number, number][] = [];
    for (let i = 0; i < 90; i++) {
      const x = -58 + noise(i) * 82;
      const z = -26 - noise(i + 90) * 20;
      if (Math.abs(x - riverX(z)) < 4 || far.some(([a, c]) => Math.abs(a - x) < 2.7 && Math.abs(c - z) < 2.4)) continue;
      far.push([x, z]);
      house(b, { x, z, w: 2.2, d: 1.8, floors: 1 + Math.floor(noise(i + 7) * 4), fh: 0.7, wall: walls[i % walls.length], trim: trims[i % 4], cols: 3 });
    }
    // парк с прудом и беседкой
    b.cyl(2, 2.1, 0.05, -11.6, 0, 4.4, "#e9dfc4", 36).cyl(1.75, 1.75, 0.06, -11.6, 0.01, 4.4, "#58bcd6", 36);
    b.cyl(0.2, 0.3, 0.5, -11.6, 0.05, 4.4, "#dfe4e8", 14).cyl(0.55, 0.3, 0.16, -11.6, 0.5, 4.4, "#dfe4e8", 18);
    // водонапорная башня с названием города
    for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) b.cyl(0.06, 0.08, 2.6, -14.2 + x, 0, 0.8 + z, "#8b98a3", 8);
    b.cyl(0.85, 0.85, 1.1, -14.2, 2.6, 0.8, "#ffffff", 24).add(new THREE.ConeGeometry(0.95, 0.5, 24), -14.2, 3.95, 0.8, "#c23b30");
    // беговая дорожка у ипподрома
    b.cyl(3.2, 3.2, 0.03, -13.2, 0.0, -19.4, "#d9b06c", 40, { s: [1.35, 1, 0.42] }).cyl(2.6, 2.6, 0.05, -13.2, 0.0, -19.4, "#8fc766", 40, { s: [1.3, 1, 0.34] });
    this.root.add(b.mesh());
    const name = signboard("НЬЮ-ДЖЕРСИ", 2, 0.5, "#c23b30", "#ffffff");
    name.position.set(-14.2, 3.15, 1.72);
    this.root.add(name);
  }

  private trees() {
    // деревьев три сотни: крона из икосаэдра вчетверо легче шара, а издалека не отличить
    const leaf = (r: number, detail = 1) => new THREE.IcosahedronGeometry(r, detail);
    const round = new Build().cyl(0.08, 0.12, 0.5, 0, 0, 0, "#7a5230", 5).add(leaf(0.45), 0, 0.85, 0, "#4f9d4a", { s: [1, 1.1, 1] }).add(leaf(0.31), 0.2, 1.12, 0.1, "#67b356").add(leaf(0.26), -0.24, 1.0, 0.12, "#5aa950").mesh();
    const pine = new Build().cyl(0.07, 0.1, 0.3, 0, 0, 0, "#7a5230", 6).add(new THREE.ConeGeometry(0.44, 0.9, 9), 0, 0.72, 0, "#2f7f4c").add(new THREE.ConeGeometry(0.32, 0.7, 9), 0, 1.18, 0, "#3c9159").mesh();
    const spots: [number, number, number][] = [];
    for (let i = 0; i < 2600 && spots.length < 300; i++) {
      const x = -34 + noise(i * 1.7) * 62;
      const z = -34 + noise(i * 2.3 + 9) * 52;
      if (!this.free(x, z, 0.35, 0.9)) continue;
      if (Math.hypot(x + 11.6, z - 4.4) < 2.4 || Math.hypot(x + 14.2, z - 0.8) < 1.2) continue;
      if (Math.abs(x + 13.2) < 4.6 && Math.abs(z + 19.4) < 1.7) continue;
      // внутри кольца между домами деревья редкие, в парке густые
      if (INSIDE(x, z) && !(x < -6.2 && z > -2) && noise(i + 40) < 0.72) continue;
      if (spots.some(([a, b]) => Math.hypot(a - x, b - z) < 0.9)) continue;
      spots.push([x, z, i]);
    }
    for (const [k, model] of [round, pine].entries()) {
      const mine = spots.filter(([, , i]) => (noise(i + 3) > 0.68 ? 1 : 0) === k);
      const forest = new THREE.InstancedMesh(model.geometry, paint, mine.length);
      const m = new THREE.Matrix4();
      mine.forEach(([x, z, i], n) => {
        const s = 0.75 + noise(i + 11) * 0.55;
        forest.setMatrixAt(n, m.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i), new THREE.Vector3(s, s, s)));
      });
      forest.castShadow = forest.receiveShadow = true;
      this.root.add(forest);
    }
  }

  private traffic() {
    const lane = (path: XZ[], shift: number): XZ[] =>
      path.map(([x, z], i) => {
        const a = path[Math.max(0, i - 1)];
        const b = path[Math.min(path.length - 1, i + 1)];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [x - ((b[1] - a[1]) / d) * shift, z + ((b[0] - a[0]) / d) * shift];
      });
    const highway: XZ[] = [[-72, -24], [-40, -23], [-20, -21.5], [0, -20.5], [16, -20], [27, -21], [60, -26], [100, -30]];
    const add = (path: XZ[], colors: string[], speed: number, long = 1.25) =>
      colors.forEach((color, i) => {
        const b = new Build();
        car(b, 0, 0, color, 0, long);
        const mesh = b.mesh();
        mesh.castShadow = false;
        mesh.scale.setScalar(1.35);
        this.root.add(mesh);
        const lengths = [0];
        for (let j = 1; j < path.length; j++) lengths.push(lengths[j - 1] + Math.hypot(path[j][0] - path[j - 1][0], path[j][1] - path[j - 1][1]));
        this.cars.push({ mesh, path, lengths, total: lengths.at(-1)!, speed: speed * (0.9 + noise(i + long) * 0.25), from: (i / colors.length) * lengths.at(-1)! });
      });
    add(lane(highway, 0.65), ["#d7263d", "#ffffff", "#f2b705", "#2f7fd0", "#333942", "#3f8f6b", "#ff8a5c"], 5);
    add(lane([...highway].reverse(), 0.65), ["#ffffff", "#7a1f3d", "#4aa7e0", "#ffd23e", "#8d949b", "#d7263d"], 4.4);
    // лодки
    for (const [i, [x, z, way, color]] of ([[-24, 23.5, 1, "#d7263d"], [10, 22, -1, "#ffffff"], [32, 6, 0, "#ffd23e"], [34, -8, 0, "#2f7fd0"], [16, 23.5, 1, "#ffffff"]] as [number, number, number, string][]).entries()) {
      const b = new Build().ball(0.6, 0, 0, 0, color, { s: [2.1, 0.7, 0.8] }).box(2, 0.1, 0.8, 0, 0.12, 0, "#fff3d6");
      if (i % 2) b.box(0.8, 0.5, 0.5, -0.2, 0.2, 0, "#ffffff").cyl(0.12, 0.12, 0.4, -0.3, 0.7, 0, "#d7263d", 10);
      else b.cyl(0.04, 0.04, 1.9, 0, 0.2, 0, "#7a5230", 6).add(new THREE.ConeGeometry(0.75, 1.5, 3), 0.1, 1.2, 0, "#ffffff", { s: [1, 1, 0.08] });
      const mesh = b.mesh();
      mesh.castShadow = false;
      mesh.scale.setScalar(i === 4 ? 0.62 : 1.2);
      this.root.add(mesh);
      this.boats.push({ mesh, phase: i * 1.7, base: new THREE.Vector3(x, WATER + 0.12, z), way });
    }
  }

  /** Большой мост и город за заливом. */
  private skyline() {
    const b = new Build();
    for (const x of [36, 60]) {
      const z = -21 - (x - 27) * 0.152;
      for (const s of [-1.4, 1.4]) b.box(0.7, 11, 0.7, x, -0.6, z + s, "#c9654a");
      for (const y of [3.4, 7, 9.8]) b.box(0.6, 0.5, 3.4, x, y, z, "#c9654a");
    }
    for (let i = 0; i <= 26; i++) {
      const x = 27 + i * 1.7;
      const z = -21 - (x - 27) * 0.152;
      const near36 = Math.min(Math.abs(x - 36), Math.abs(x - 60));
      const y = 1 + 9 * Math.max(0, 1 - near36 / 13) ** 1.6;
      for (const s of [-1.35, 1.35]) b.box(0.08, y, 0.08, x, 0, z + s, "#8c4433");
      b.box(1.72, 0.25, 2.9, x, -0.32, z, "#a5563f", { ry: 0.151 });
    }
    for (let i = 0; i < 46; i++) {
      const x = 48 + noise(i) * 70;
      const z = -48 - noise(i + 31) * 26;
      const h = 6 + noise(i + 60) ** 2 * 24;
      b.box(3 + noise(i + 8) * 3, h, 3.5, x, -1, z, ["#a9bccb", "#b9c9d4", "#9db2c4", "#c6d3dc"][i % 4]);
    }
    for (let i = 0; i < 26; i++) b.ball(7 + noise(i) * 7, -70 + i * 5, -4, -62 - noise(i + 4) * 8, "#9fc49a", { s: [1.5, 0.7, 1] });
    const far = b.mesh();
    far.castShadow = false;
    this.root.add(far);
    for (let i = 0; i < 7; i++) {
      const c = new Build();
      for (let j = 0; j < 5; j++) c.ball(1.6 + noise(i * 5 + j) * 1.3, j * 1.8 - 3.6, noise(i + j) * 0.8, 0, "#ffffff", { s: [1.2, 0.62, 0.9] });
      const cloud = c.mesh(new THREE.MeshBasicMaterial({ color: "#ffffff" }), false);
      cloud.position.set(-60 + i * 22, 15 + noise(i) * 5, -42 - noise(i + 2) * 12);
      this.root.add(cloud);
      this.clouds.push(cloud);
    }
  }

  tick(t: number, dt: number) {
    this.waves.offset.set(t * 0.012, t * 0.02);
    for (const c of this.cars) {
      const s = (c.from + t * c.speed) % c.total;
      let i = 1;
      while (c.lengths[i] < s) i++;
      const k = (s - c.lengths[i - 1]) / (c.lengths[i] - c.lengths[i - 1]);
      const [a, b] = [c.path[i - 1], c.path[i]];
      c.mesh.position.set(mix(a[0], b[0], k), 0.12, mix(a[1], b[1], k));
      c.mesh.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
    }
    for (const b of this.boats) {
      b.mesh.position.set(b.base.x + (b.way ? ((t * 0.7 * b.way + 200) % 60) - 30 : Math.sin(t * 0.2 + b.phase) * 0.6), b.base.y + Math.sin(t * 1.4 + b.phase) * 0.05, b.base.z);
      b.mesh.rotation.set(Math.sin(t + b.phase) * 0.04, b.way < 0 ? Math.PI : b.way ? 0 : Math.sin(t * 0.1 + b.phase) * 0.5, 0);
    }
    this.clouds.forEach((c, i) => (c.position.x = ((-60 + i * 22 + t * 0.35 + 75) % 160) - 75));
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

export { ALLEYS };
