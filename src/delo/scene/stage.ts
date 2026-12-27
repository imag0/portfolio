import * as THREE from "three";
import { CELLS, RING_SIZE, SPOTS, behind, isAsset } from "../board";
import { COLORS, type PieceId } from "../content";
import type { Log } from "../types";
import type { PublicView } from "../view";
import { City, type AssetLook } from "./city";
import { Build, canvas, dispose, ease, fontOf, mix, part, setFont, signboard } from "./kit";
import { GAITS, STILL, cryOf, strike, type Mood } from "./gaits";
import { makePiece, makeStand } from "./pieces";
import { closeStudio, lightStudio } from "./sculpt";
import { Puffs, makePig, makeVan } from "./props";
import { finalShow, showFor, stillFor, type Cast, type Show } from "./shows";

/**
 * Режиссёр: город, фигурки, камера и крупные планы.
 * Партия присылает записи журнала, они разыгрываются по очереди; когда очередь пуста, сцена сверяется с партией целиком.
 */

export type StageEvents = {
  /** начался показ записи; null — показ закончился */
  onLog: (log: Log | null) => void;
  /** очередь пуста: можно показать новые балансы */
  onSettled: () => void;
  onStep: (piece: PieceId) => void;
  /** фигурка подаёт голос */
  onVoice: (piece: PieceId, mood: Mood) => void;
};

type Token = {
  root: THREE.Group;
  body: THREE.Object3D;
  /** сама фигурка внутри: её корёжит походка */
  figure: THREE.Group;
  steps: number;
  piece: PieceId;
  name: string;
  at: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  hop: number;
  /** сколько длится прыжок и как высоко */
  time: number;
  height: number;
  /** куда смотрит: по ходу движения, а стоя — на зрителя */
  yaw: number;
  landed: number;
  /** табличка с именем: всегда поверх домов */
  tag: THREE.Sprite;
  wide: number;
  /** луч и кольцо у того, чья очередь */
  beam: THREE.Object3D;
  slot: number;
};

/** Табличка с именем над фигуркой: белые буквы на цвете игрока. */
function nameTag(called: string, color: string) {
  // строчные «т» и «г» у этого шрифта на холсте болгарские, поэтому пишем прописными
  const name = called.toUpperCase();
  const probe = document.createElement("canvas").getContext("2d")!;
  probe.font = fontOf(84);
  const w = Math.ceil(Math.min(620, probe.measureText(name).width) + 72);
  const dark = color === COLORS[2];
  const map = canvas(w, 128, (c) => {
    c.beginPath();
    c.roundRect(5, 5, w - 10, 118, 34);
    c.fillStyle = color;
    c.fill();
    c.lineWidth = 9;
    c.strokeStyle = "#ffffff";
    c.stroke();
    c.font = fontOf(84);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = dark ? "#14161a" : "#ffffff";
    c.fillText(name, w / 2, 68, w - 50);
  });
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  tag.renderOrder = 20;
  return { tag, wide: w / 128 };
}

const SKY = "#bfe4f6";

export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(31, 1.6, 1, 260);
  private front = new THREE.Scene();
  private frontCamera = new THREE.PerspectiveCamera(33, 1.6, 1.5, 90);
  private veil: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private veilScene = new THREE.Scene();
  private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private table: THREE.Mesh;
  private city: City;
  private tokens = new Map<number, Token>();
  private view: PublicView | null = null;
  private queue: { log: Log; due: number }[] = [];
  private seen = 0;
  private playing: { log: Log; start: number; length: number; show: Show | null; path: number[]; step: number; said: boolean; /** откуда идёт */ from?: number } | null = null;
  private still: { key: string; show: Show; start: number } | null = null;
  private pigs = new Map<number, THREE.Object3D>();
  /** стрелки над клетками, куда может пойти игрок */
  private signs: { key: string; root: THREE.Group } | null = null;
  private frame = 0;
  private last = 0;
  private clock = 0;
  private quietSince = 0;
  private eye = new THREE.Vector3(0, 60, 60);
  private look = new THREE.Vector3(0, 0, 2);
  private wide = { eye: new THREE.Vector3(0, 48, 46), look: new THREE.Vector3(0, 0, 3) };
  /** камера ищет фигурку по просьбе игрока */
  private seek: { id: number; until: number } | null = null;
  private puffs = new Puffs();
  private citySun: THREE.DirectionalLight;
  /** пока идёт крупный план, город под вуалью почти не виден: рисуем его в маленькую картинку и не каждый кадр */
  private backdrop = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  private backdropMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private backdropScene = new THREE.Scene();
  private skip = 0;
  private tint = new THREE.Color();
  private slow = 0;
  private ratio: number;
  private margins = { top: 90, bottom: 170 };
  /** карточки убраны: кадр опускается до самого низа, но плавно */
  private clear = false;
  private low = 170;
  private framed: { key: string; shot: { eye: THREE.Vector3; look: THREE.Vector3 } } | null = null;
  /** фургон с деньгами на карте */
  private van: { root: THREE.Group; cash: number; sign: THREE.Mesh | null; at: number; path: number[]; k: number } | null = null;
  /** куда едет фигурка: кольцо и стрелка над клеткой */
  private goal: THREE.Group | null = null;
  private gone = false;

  constructor(
    private host: HTMLElement,
    font: string,
    private events: StageEvents,
    private fixedQuality = false,
  ) {
    setFont(font);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.ratio = Math.min(window.devicePixelRatio || 1, 1.75);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.autoClear = false;
    lightStudio(this.renderer);
    host.append(this.renderer.domElement);
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog("#cfe9f5", 75, 165);
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#b9c79a", 1.9));
    this.citySun = this.sun(34, 2048, new THREE.Vector3(-18, 34, 20));
    // дома стоят на месте: тень считаем один раз и обновляем, когда что-то построили
    this.citySun.shadow.autoUpdate = false;
    this.scene.add(this.citySun);
    this.city = new City();
    this.scene.add(this.city.root, this.puffs.mesh);

    this.front.add(new THREE.HemisphereLight("#ffffff", "#d9cdb8", 2));
    this.front.add(this.sun(11.5, 2048, new THREE.Vector3(-5, 12, 8)));
    // контровой: отрывает фигурки от фона
    const rim = new THREE.DirectionalLight("#e4f3ff", 1.7);
    rim.position.set(7, 7, -9);
    this.front.add(rim);
    this.table = new Build().cyl(9.4, 9.4, 0.3, 0, -0.45, 0, "#7a4520", 72).cyl(8.9, 8.9, 0.32, 0, -0.44, 0, "#3c9c66", 72).mesh();
    this.table.scale.set(1, 1, 0.62);
    this.table.position.y = 0.1;
    this.front.add(this.table);
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: "#fff6e0", transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
    this.veilScene.add(this.veil);
    this.backdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: this.backdrop.texture, depthTest: false, depthWrite: false, toneMapped: false }));
    this.backdropScene.add(this.backdropMesh);

    this.resize();
    window.addEventListener("resize", this.resize);
    this.frame = requestAnimationFrame(this.tick);
  }

  private sun(size: number, map: number, at: THREE.Vector3) {
    const sun = new THREE.DirectionalLight("#fff3d8", 2.6);
    sun.position.copy(at);
    sun.castShadow = true;
    sun.shadow.mapSize.set(map, map);
    Object.assign(sun.shadow.camera, { left: -size, right: size, top: size * 0.78, bottom: -size * 0.78, near: 1, far: 90 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    return sun;
  }

  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    window.removeEventListener("resize", this.resize);
    for (const token of [...this.tokens]) this.drop(...token);
    this.driveVan(null);
    for (const scene of [this.scene, this.front, this.veilScene]) [...scene.children].forEach((c) => dispose(c));
    closeStudio();
    this.backdrop.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /** Сколько места сверху и снизу занимают таблички. */
  setMargins(top: number, bottom: number) {
    if (this.margins.top === top && this.margins.bottom === bottom) return;
    this.margins = { top, bottom };
    this.resize();
  }

  /** Пока фигурка ходит, низ экрана свободен. */
  setClear(on: boolean) {
    this.clear = on;
  }
  private get goalLow() {
    return this.clear ? 14 : this.margins.bottom;
  }
  /** Сдвигает кадр в свободную часть экрана между заголовком и карточками. */
  private place() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    const { top } = this.margins;
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, 0, (this.low - top) / 2, w, h);
    // крупный план целиком помещается между заголовком и карточками
    const head = Math.min(h * 0.24, top + h * 0.12);
    const free = Math.max(120, h - this.low - head);
    this.frontCamera.aspect = w / free;
    this.frontCamera.setViewOffset(w, free, 0, -head, w, h);
  }

  private resize = () => {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h);
    this.backdrop.setSize(Math.max(2, Math.round(w * this.ratio * 0.5)), Math.max(2, Math.round(h * this.ratio * 0.5)));
    this.skip = 0;
    this.framed = null;
    this.low = this.goalLow;
    this.place();
    this.fit(h);
    // смена размера стирает холст: рисуем сразу, чтобы планшет не мигал
    if (this.view) this.render();
  };

  /** Копия камеры для примерки кадра, когда низ занят на столько точек. */
  private lens(low: number) {
    const cam = this.camera.clone();
    const [w, h] = [this.host.clientWidth || 1, this.host.clientHeight || 1];
    cam.near = 1;
    cam.far = 400;
    cam.setViewOffset(w, h, 0, (low - this.margins.top) / 2, w, h);
    return cam;
  }

  /** Подбирает общий план: всё кольцо с домами видно между табличками. */
  private fit(h: number) {
    const cam = this.lens(this.margins.bottom);
    const points = CELLS.filter((c) => c.id < 40).flatMap((c) => {
      const [x, z] = SPOTS[c.id];
      const home = this.city.home(c.id);
      return [new THREE.Vector3(x, 0, z + 1.4), new THREE.Vector3(home.x - 1.4, 2.6, home.z), new THREE.Vector3(home.x + 1.4, 2.6, home.z)];
    });
    const topEdge = 1 - (2 * this.margins.top) / h;
    const lowEdge = -1 + (2 * this.margins.bottom) / h;
    const p = new THREE.Vector3();
    for (let d = 36; d < 130; d += 1) {
      // сначала пробуем смотреть круче: так город занимает больше высоты; на низком экране положе
      for (const tilt of [0.96, 0.9, 0.84, 0.76, 0.68]) {
        const fits: number[] = [];
        for (let z = -6; z < 14; z += 0.5) {
          cam.position.set(0, d * Math.sin(tilt), z + d * Math.cos(tilt));
          cam.lookAt(0, 0, z);
          cam.updateMatrixWorld();
          const ok = points.every((q) => {
            p.copy(q).project(cam);
            return Math.abs(p.x) < 0.985 && p.y < topEdge && p.y > lowEdge;
          });
          if (ok) fits.push(z);
        }
        if (!fits.length) continue;
        const z = fits[fits.length >> 1];
        cam.position.set(0, d * Math.sin(tilt), z + d * Math.cos(tilt));
        cam.lookAt(0, 0, z);
        cam.updateMatrixWorld();
        // ширина уже упёрлась в края: сдвигаем камеру по вертикали, чтобы город встал посередине свободного места
        const ys = points.map((q) => p.copy(q).project(cam).y);
        const off = (Math.min(...ys) + Math.max(...ys) - topEdge - lowEdge) / 2;
        const up = new THREE.Vector3(0, Math.cos(tilt), -Math.sin(tilt)).multiplyScalar(off * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
        this.wide.eye.copy(cam.position).add(up);
        this.wide.look.set(0, 0, z).add(up);
        return;
      }
    }
  }

  // ---------- партия ----------

  setView(view: PublicView) {
    const first = !this.view;
    if (this.view && this.view.phase !== view.phase && view.phase === "lobby") this.queue = [];
    // цены раздали только что: показываем их сразу, а хозяева появятся по ходу рассказа о наследстве
    const dealt = view.phase === "play" && (first || this.view?.phase === "lobby");
    this.view = view;
    if (dealt) for (const id of Object.keys(view.assets)) this.city.dress(Number(id), { ...this.look3(Number(id)), owner: null, level: 0 });
    if (first) {
      // после обновления страницы старые анимации не повторяем
      this.seen = view.log.filter((l) => l.at + l.ms < view.now).at(-1)?.n ?? 0;
    }
    for (const log of view.log) {
      if (log.n <= this.seen) continue;
      this.seen = log.n;
      this.queue.push({ log, due: performance.now() + log.at + log.ms - view.now });
    }
    if (!this.playing && !this.queue.length) this.settle();
  }

  private cast(): Cast {
    return new Map(this.view!.players.map((p) => [p.id, p]));
  }

  private look3(id: number): AssetLook {
    const a = this.view!.assets[id];
    const owner = this.view!.players.find((p) => p.id === a.owner);
    return { owner: owner ? COLORS[owner.color] : null, level: a.level, rent: a.rent, price: a.price, shut: a.shut };
  }

  /** Сцена совпадает с партией. */
  private settle() {
    const view = this.view;
    if (!view) return;
    // в прихожей город снова ничейный
    if (view.phase === "lobby") CELLS.filter((c) => isAsset(c.id)).forEach((c) => this.city.dress(c.id, null));
    else for (const id of Object.keys(view.assets)) this.city.dress(Number(id), this.look3(Number(id)));
    const alive = new Set(view.players.map((p) => p.id));
    for (const [id, token] of this.tokens) if (!alive.has(id)) this.drop(id, token);
    for (const p of view.players) this.token(p.id, p.piece, COLORS[p.color], p.at, p.name);
    this.arrange();
    for (const [cell, pig] of this.pigs) if (!view.pigs.includes(cell)) {
      dispose(pig);
      this.pigs.delete(cell);
    }
    for (const cell of view.pigs) this.pig(cell);
    this.driveVan(view.van);
    this.events.onSettled();
  }

  private pig(cell: number) {
    if (this.pigs.has(cell)) return;
    const pig = makePig();
    const at = this.city.stand(cell, 0, 1);
    // сбоку от клетки, чтобы не стоять под фигуркой
    pig.position.set(at.x + 0.75, 0.16, at.z + 0.55);
    pig.scale.setScalar(0.85);
    this.scene.add(pig);
    this.pigs.set(cell, pig);
  }

  /** Место фургона: у дальнего края клетки, чтобы не стоять на фигурках. */
  private park(cell: number) {
    const [x, z] = SPOTS[cell];
    const [nx, nz] = behind(cell);
    return new THREE.Vector3(x + nx * 0.72, 0.24, z + nz * 0.72);
  }
  private driveVan(next: { at: number; cash: number } | null) {
    if (!next) {
      if (this.van) dispose(this.van.root);
      this.van = null;
      return;
    }
    if (!this.van) {
      const root = new THREE.Group();
      const body = makeVan().group;
      body.scale.setScalar(0.62);
      root.add(body);
      root.traverse((o) => (o.castShadow = false));
      root.position.copy(this.park(next.at));
      root.rotation.y = this.heading(next.at);
      this.scene.add(root);
      this.puffs.puff(root.position, 9);
      this.van = { root, cash: 0, sign: null, at: next.at, path: [], k: 1 };
    }
    const van = this.van;
    if (van.at !== next.at) {
      // едет навстречу фигуркам, клетка за клеткой
      for (let c = van.at; c !== next.at && van.path.length < RING_SIZE; ) van.path.push((c = (c + RING_SIZE - 1) % RING_SIZE));
      van.at = next.at;
    }
    if (van.cash === next.cash) return;
    van.cash = next.cash;
    if (van.sign) dispose(van.sign);
    van.sign = signboard(`$${next.cash}`, 2.1, 0.86, "#0b6b3a", "#ffffff", "#ffd23e");
    van.sign.castShadow = false;
    // табличка смотрит на зрителя, куда бы ни ехал фургон
    this.scene.add(van.sign);
  }
  private heading(cell: number) {
    const [x, z] = SPOTS[cell];
    const [a, b] = SPOTS[(cell + RING_SIZE - 1) % RING_SIZE];
    return Math.atan2(a - x, b - z);
  }
  private moveVan(dt: number) {
    const van = this.van;
    if (!van) return;
    if (van.path.length) {
      const to = this.park(van.path[0]);
      const step = 7.5 * dt;
      const left = to.clone().sub(van.root.position);
      const turn = Math.atan2(left.x, left.z) - van.root.rotation.y;
      van.root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 10));
      if (left.length() <= step) {
        van.root.position.copy(to);
        van.path.shift();
      } else van.root.position.add(left.setLength(step));
    }
    van.root.position.y = 0.24 + Math.abs(Math.sin(this.clock * (van.path.length ? 18 : 3))) * 0.05;
    van.sign?.position.set(van.root.position.x, 2.85, van.root.position.z);
    if (van.sign) van.sign.rotation.x = -0.5;
  }

  /** Отметка на клетке, куда едет фигурка. */
  private setGoal(cell: number | null, color = "") {
    const key = cell === null ? "" : `${cell}${color}`;
    if ((this.goal?.userData.key ?? "") === key) return;
    if (this.goal) dispose(this.goal);
    this.goal = null;
    if (cell === null) return;
    const root = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.95, 44), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    const arrow = new Build().add(new THREE.ConeGeometry(0.75, 1.15, 4), 0, 0, 0, color, { rx: Math.PI }).box(0.5, 0.9, 0.5, 0, 0.5, 0, color).mesh();
    root.add(ring, arrow);
    const at = this.city.stand(cell, 0, 1);
    root.position.set(at.x, 0.24, at.z);
    root.userData.key = key;
    this.scene.add(root);
    this.goal = root;
  }

  private setSigns(ways: { sum: number; cell: number; alley?: boolean }[], color: string) {
    const key = ways.length ? `${color}${JSON.stringify(ways)}` : "";
    if ((this.signs?.key ?? "") === key) return;
    if (this.signs) dispose(this.signs.root);
    this.signs = null;
    if (!key) return;
    const root = new THREE.Group();
    for (const { sum, cell, alley } of ways) {
      const paint = alley ? "#5a5f66" : color;
      const at = this.city.stand(cell, 0, 1);
      const sign = new THREE.Group();
      // на клетке уже кто-то стоит: цифру поднимаем над его табличкой
      sign.userData.up = this.view!.players.filter((p) => p.at === cell).length ? 3.4 : 0;
      const board = signboard(String(sum), sum > 9 ? 2.3 : 1.9, 1.9, paint, paint === COLORS[2] ? "#14161a" : "#ffffff");
      board.position.y = 2.5;
      board.rotation.x = -0.55;
      const arrow = new Build().add(new THREE.ConeGeometry(0.62, 1, 4), 0, 1.05, 0, paint, { rx: Math.PI }).mesh();
      sign.add(board, arrow);
      sign.position.set(at.x, 0, at.z);
      root.add(sign);
    }
    this.scene.add(root);
    this.signs = { key, root };
  }

  private drop(id: number, token: Token) {
    token.tag.material.map?.dispose();
    token.tag.material.dispose();
    token.tag.removeFromParent();
    dispose(token.root);
    this.tokens.delete(id);
  }

  private token(id: number, piece: string, color: string, at: number, name: string) {
    const old = this.tokens.get(id);
    if (old && old.piece === piece && old.name === name) {
      old.at = at;
      return;
    }
    if (old) this.drop(id, old);
    const root = new THREE.Group();
    const body = new THREE.Group();
    const figure = makePiece(piece as never, color, true);
    this.warm(piece as PieceId, color, id);
    body.add(figure);
    body.position.y = 0.16;
    body.scale.setScalar(1.3);
    const stand = makeStand(color);
    // фигурка ходит, а тень города запечена: ей хватает тёмного кружка под ногами
    const blob = new THREE.Mesh(new THREE.CircleGeometry(1.35, 28), new THREE.MeshBasicMaterial({ color: "#1c2a1a", transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }));
    blob.rotation.x = -Math.PI / 2;
    blob.position.set(0.22, 0.03, -0.12);
    const beam = new THREE.Group();
    const light = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 7, 28, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    light.position.y = 3.5;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.75, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    beam.add(light, ring);
    beam.visible = false;
    root.add(blob, beam, stand, body);
    root.traverse((o) => (o.castShadow = false));
    this.scene.add(root);
    const { tag, wide } = nameTag(name, color);
    this.scene.add(tag);
    const spot = this.city.stand(at, 0, 1);
    root.position.copy(spot);
    this.tokens.set(id, { root, body, figure, steps: 0, piece: piece as PieceId, name, at, from: spot.clone(), to: spot.clone(), hop: 1, time: 0.28, height: 0.75, yaw: 0, landed: 1, tag, wide, beam, slot: 0 });
  }

  /** Показать, где стоит игрок: его просят карточкой на планшете. */
  find(id: number) {
    this.seek = { id, until: this.clock + 4 };
    this.quietSince = this.clock;
  }

  /** Подробную фигурку лепим заранее, пока никто не ходит: крупный план откроется без заминки. */
  private warm(piece: PieceId, color: string, turn: number) {
    setTimeout(() => {
      if (!this.gone) this.renderer.compile(makePiece(piece, color), this.frontCamera, this.front);
    }, 600 + turn * 450);
  }

  private hopTo(token: Token, to: THREE.Vector3, time = 0.28, height = 0.75) {
    token.from.copy(token.root.position);
    token.to.copy(to);
    token.hop = 0;
    token.steps++;
    token.time = Math.max(0.05, time);
    token.height = height;
    const [dx, dz] = [to.x - token.from.x, to.z - token.from.z];
    if (Math.hypot(dx, dz) > 0.3) token.yaw = Math.atan2(dx, dz);
  }

  /** Расставляет фигурки, стоящие на одной клетке, чтобы они не слипались. */
  private arrange() {
    const cells = new Map<number, Token[]>();
    for (const token of this.tokens.values()) cells.set(token.at, [...(cells.get(token.at) ?? []), token]);
    for (const [cell, list] of cells)
      list.forEach((token, i) => {
        token.slot = i;
        const to = this.city.stand(cell, i, list.length);
        token.root.scale.setScalar(list.length > 1 ? 0.78 : 1);
        if (token.to.distanceTo(to) < 0.01) return;
        this.hopTo(token, to);
      });
  }

  // ---------- показ ----------

  private next() {
    // телефоны уже ждут ответа, а планшет отстал: старые сцены пропускаем, итог всё равно сверится с партией
    while (this.queue.length > 1 && performance.now() > this.queue[0].due + 3500) this.queue.shift();
    const { log } = this.queue.shift()!;
    const cast = this.cast();
    // отстали от телефонов: догоняем, но не мельтешим
    const lag = this.queue.reduce((n, l) => n + l.log.ms, 0);
    const length = (log.ms / 1000) * (lag > 9000 ? 0.7 : 1);
    this.setStill(null);
    let show: Show | null = null;
    try {
      show = showFor(log, cast);
    } catch (error) {
      // без крупного плана партия идёт дальше: текст и суммы всё равно на экране
      console.error("сцена", log.kind, error);
    }
    if (show) this.mount(show);
    this.playing = { log, start: this.clock, length, show, path: (log.data.path as number[]) ?? [], step: 0, said: false, from: log.pid === null ? undefined : this.tokens.get(log.pid)?.at };
    this.seek = null;
    const cell = log.data.cell as number | undefined;
    if (cell !== undefined && ["buy", "build", "sell", "steal", "card"].includes(log.kind) && this.view!.assets[cell]) this.city.dress(cell, this.look3(cell), true);
    if (log.kind === "swap")
      for (const [id, at] of Object.entries(log.data.places as Record<string, number>)) {
        const token = this.tokens.get(Number(id));
        if (!token) continue;
        token.at = at;
        this.hopTo(token, this.city.stand(at, 0, 1), 1.5, 9);
      }
    if (["gift", "news", "build"].includes(log.kind)) for (const c of (log.data.cells as number[]) ?? []) if (this.view!.assets[c]) this.city.dress(c, this.look3(c), true);
    if (log.kind === "pig" && log.data.put) this.pig(cell!);
    this.events.onLog(log);
  }

  private finish() {
    const { show, log } = this.playing!;
    if (show) this.unmount(show);
    this.playing = null;
    this.quietSince = this.clock;
    if (log.kind === "undo") this.settle();
    if (this.queue.length) return;
    this.events.onLog(null);
    this.settle();
  }

  private mount(show: Show) {
    // декорации тень не бросают: только то, что стоит перед ними
    const cast = (o: THREE.Object3D) => {
      if (o.userData.keep) return;
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) o.castShadow = true;
      o.children.forEach(cast);
    };
    cast(show.group);
    this.front.add(show.group);
  }
  private unmount(show: Show) {
    dispose(show.group);
  }
  private setStill(next: { key: string; make: () => Show } | null) {
    if (this.still?.key === next?.key) return;
    if (this.still) this.unmount(this.still.show);
    this.still = null;
    if (!next) return;
    const show = next.make();
    this.mount(show);
    this.still = { key: next.key, show, start: this.clock };
  }

  // ---------- кадр ----------

  private tick = (now: number) => {
    if (this.gone) return;
    this.frame = requestAnimationFrame(this.tick);
    const raw = (now - this.last) / 1000;
    // в покое хватает тридцати кадров: планшет меньше греется
    const calm = !this.playing && !this.still && this.clock - this.quietSince > 3;
    if (calm && raw < 0.03) return;
    this.last = now;
    if (document.visibilityState === "hidden") return;
    this.adapt(raw, calm);
    this.advance(Math.min(raw, 0.1));
    this.render();
  };

  /** Если планшет не тянет, снижаем чёткость, а не скорость. */
  private adapt(raw: number, calm: boolean) {
    if (this.fixedQuality || calm || raw > 0.5) return;
    this.slow = this.slow * 0.95 + (raw > 0.026 ? 1 : 0) * 0.05;
    if (this.slow < 0.7 || this.ratio <= 0.8) return;
    this.ratio = Math.max(0.8, this.ratio - 0.25);
    this.slow = 0;
    if (this.ratio <= 1) this.renderer.shadowMap.autoUpdate = true;
    this.resize();
  }

  /** Для проверок: прокрутить время вперёд и нарисовать кадр. */
  advanceFor(seconds: number) {
    for (let t = 0; t < seconds; t += 0.05) this.advance(0.05);
    this.render();
  }
  stop() {
    cancelAnimationFrame(this.frame);
  }

  private advance(dt: number) {
    this.clock += dt;
    if (!this.playing && this.queue.length) this.next();
    const play = this.playing;
    if (Math.abs(this.low - this.goalLow) > 0.5) {
      this.low = mix(this.low, this.goalLow, 1 - Math.exp(-dt * 7));
      this.place();
    }
    let focus: { eye: THREE.Vector3; look: THREE.Vector3 } | null = null;
    const sought = !play && this.seek && this.clock < this.seek.until ? this.tokens.get(this.seek.id) : undefined;
    if (play) {
      const t = this.clock - play.start;
      play.show?.update(t, play.length);
      focus = this.act(play, t);
      const cry = !play.said && t > play.length * 0.6 ? cryOf(play.log) : null;
      if (cry) {
        play.said = true;
        const who = this.view?.players.find((p) => p.id === cry.pid);
        if (who) this.events.onVoice(who.piece, cry.mood);
      }
      if (t >= play.length) this.finish();
    } else if (this.view) {
      this.setStill(this.view.phase === "final" ? { key: "final", make: () => finalShow(this.cast(), this.view!.result!.ranking.map((r) => r.pid)) } : stillFor(this.view.scene, this.cast(), this.view.jackpot));
      if (this.still) this.still.show.update(this.clock - this.still.start, 6);
      const scene = this.view.scene;
      if (scene.t === "auction") focus = this.shot(this.city.home(scene.cell), 14, 2.3);
      if (scene.t === "choose") focus = this.span([...scene.ways.map((w) => w.cell), this.view.players.find((p) => p.id === scene.pid)?.at ?? 0]);
      if (sought) focus = this.shot(sought.root.position, 17, 1.4);
    }
    const choosing = !play && this.view?.scene.t === "choose" ? this.view.scene : null;
    this.setSigns(choosing?.ways ?? [], choosing ? COLORS[this.view!.players.find((p) => p.id === choosing.pid)?.color ?? 0] : "");
    this.signs?.root.children.forEach((sign, i) => (sign.position.y = sign.userData.up + Math.abs(Math.sin(this.clock * 2.6 + i * 0.7)) * 0.5));

    const route = play?.path.length ? play.path : null;
    this.setGoal(route && play!.step < route.length ? route[route.length - 1] : null, COLORS[this.view?.players.find((p) => p.id === play?.log.pid)?.color ?? 0]);
    if (this.goal) {
      const beat = Math.sin(this.clock * 6);
      this.goal.children[0].scale.setScalar(1 + beat * 0.08);
      this.goal.children[1].position.y = 3.3 + beat * 0.35;
    }
    this.moveVan(dt);

    const waiting = !play && this.view?.phase === "play" ? this.view.wait.ids : [];
    const acting = play ? play.log.pid : null;
    const far = this.eye.distanceTo(this.look);
    for (const [id, token] of this.tokens) {
      const was = token.hop;
      token.hop = Math.min(1, token.hop + dt / token.time);
      const { root, body } = token;
      const gait = GAITS[token.piece];
      const flying = token.height > 2;
      root.position.lerpVectors(token.from, token.to, gait.flat && !flying ? token.hop : ease(token.hop));
      const air = Math.sin(token.hop * Math.PI);
      root.position.y = 0.18 + (flying ? air * token.height : 0);
      if (was < 1 && token.hop >= 1) {
        token.landed = 0;
        this.puffs.puff(root.position, flying ? 9 : gait.dust);
      }
      token.landed = Math.min(1, token.landed + dt / 0.22);
      // у каждой фигурки своя походка, а чья очередь, та дурачится на месте
      const mine = waiting.includes(id);
      const moving = token.hop < 1;
      strike(token.figure, moving ? (flying ? gait.glad(this.clock) : gait.step(token.hop, token.steps)) : mine ? gait.wait(this.clock + id) : STILL, moving ? 1 : 1 - Math.exp(-dt * 14));
      const squash = moving ? 0 : -Math.sin(token.landed * Math.PI) * gait.splat;
      body.scale.set(1.3 * (1 - squash * 0.5), 1.3 * (1 + squash), 1.3 * (1 - squash * 0.5));
      if (token.hop >= 1 && token.landed >= 1 && !play) token.yaw = 0;
      const turn = Math.atan2(Math.sin(token.yaw - body.rotation.y), Math.cos(token.yaw - body.rotation.y));
      body.rotation.y += turn * (1 - Math.exp(-dt * 12));

      // когда ждут всех, лучи только мешали бы
      const lit = (mine && waiting.length === 1) || acting === id || (!!sought && this.seek!.id === id);
      token.beam.visible = lit;
      if (lit) token.beam.children[1].scale.setScalar(1 + Math.sin(this.clock * 5) * 0.12);
      // табличка одного размера на экране, как бы далеко ни стояла камера
      const size = far * (lit ? 0.022 : 0.017);
      token.tag.scale.set(size * token.wide, size, 1);
      token.tag.position.set(root.position.x, root.position.y + (token.piece === "cadillac" ? 2.2 : 3.35) * root.scale.y + size * (0.6 + token.slot * 1.02), root.position.z);
    }
    this.puffs.tick(dt);

    this.city.tick(this.clock, dt);

    // камера
    const sway = Math.sin(this.clock * 0.13);
    const goalEye = focus?.eye ?? this.wide.eye.clone().add(new THREE.Vector3(sway * 1.4, 0, 0));
    const goalLook = focus?.look ?? this.wide.look;
    const speed = 1 - Math.exp(-dt * (focus ? 3.4 : 2.2));
    if (!Number.isFinite(this.eye.x + this.eye.y + this.eye.z + this.look.x + this.look.z)) {
      // сбившаяся камера не должна гасить город
      this.eye.copy(this.wide.eye);
      this.look.copy(this.wide.look);
    }
    this.eye.lerp(goalEye, speed);
    this.look.lerp(goalLook, speed);
    this.camera.position.copy(this.eye);
    this.camera.lookAt(this.look);
    // ближняя граница почти у самых крыш: точность глубины уходит на город, а не на воздух, и ничего не мерцает
    this.camera.near = Math.max(2, (this.eye.y - 12) * 0.8);
    this.camera.far = 210;
    this.camera.updateProjectionMatrix();

    const show = play?.show ?? this.still?.show ?? null;
    this.veil.material.opacity = mix(this.veil.material.opacity, show?.veil ?? 0, 1 - Math.exp(-dt * 7));
    if (show?.veil === 1 && this.veil.material.opacity > 0.98) this.veil.material.opacity = 1;
    // у казино и ипподрома своё небо и свои стены, у остальных сцен светлая вуаль
    if (show) this.veil.material.color.lerp(this.tint.set(show.back ?? "#fff6e0"), 1 - Math.exp(-dt * 9));
    if (show) {
      const [height, far, aim, wide] = show.eye ?? [4, 11, 1.4];
      // на узком экране отходим дальше
      const { aspect, fov } = this.frontCamera;
      const half = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect * Math.hypot(height, far);
      const k = wide ? Math.max(0.8, wide / half) : aspect > 1.9 ? 0.84 : Math.max(1, 1.45 / aspect);
      this.frontCamera.position.set(0, height * k + 0.4, far * k);
      this.frontCamera.lookAt(0, aim, 0);
      this.table.visible = !!show.table;
    }
  }

  /** План на точку: d — насколько близко. */
  private shot(at: THREE.Vector3, d: number, aim = 0.9) {
    return { eye: new THREE.Vector3(at.x * 0.94, d * 0.72, at.z + d * 0.95), look: new THREE.Vector3(at.x, aim, at.z + 0.6) };
  }

  /** План, в который помещаются все эти клетки вместе с табличками над ними. Ближе, чем near, не подходит. */
  private span(cells: number[], near = 17) {
    const key = `${[...new Set(cells)].sort().join()}|${near}|${this.goalLow}`;
    if (this.framed?.key === key) return this.framed.shot;
    const h = this.host.clientHeight || 1;
    const cam = this.lens(this.goalLow);
    const spots = cells.map((c) => SPOTS[c]);
    const xs = spots.map(([x]) => x);
    const zs = spots.map(([, z]) => z);
    const mid = new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2, 1, (Math.min(...zs) + Math.max(...zs)) / 2);
    const points = spots.flatMap(([x, z]) => [new THREE.Vector3(x - 1.6, 0, z + 1.5), new THREE.Vector3(x + 1.6, 0, z + 1.5), new THREE.Vector3(x - 1.2, 4.4, z), new THREE.Vector3(x + 1.2, 4.4, z)]);
    // заголовок с пояснением выше обычной строки
    const topEdge = 1 - (2 * (this.margins.top + h * 0.1)) / h;
    const lowEdge = -1 + (2 * (this.goalLow + 12)) / h;
    const p = new THREE.Vector3();
    let shot = this.wide;
    for (let d = near; d < 70; d += 1) {
      cam.position.set(mid.x, d * 0.78, mid.z + d * 0.86);
      cam.lookAt(mid);
      cam.updateMatrixWorld();
      const seen = points.map((q) => p.copy(q).project(cam).clone());
      const [y0, y1] = [Math.min(...seen.map((q) => q.y)), Math.max(...seen.map((q) => q.y))];
      if (seen.some((q) => Math.abs(q.x) > 0.95) || y1 - y0 > topEdge - lowEdge) continue;
      // по высоте ставим ровно посередине свободного места
      const off = (y0 + y1 - topEdge - lowEdge) / 2;
      const up = new THREE.Vector3(0, 0.86, -0.78).normalize().multiplyScalar(off * d * 1.16 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
      shot = { eye: cam.position.clone().add(up), look: mid.clone().add(up) };
      break;
    }
    this.framed = { key, shot };
    return shot;
  }

  private act(play: NonNullable<Stage["playing"]>, t: number) {
    const { log, path } = play;
    const token = log.pid === null ? undefined : this.tokens.get(log.pid);
    if (path.length && token) {
      const start = log.kind === "ride" ? 0.25 : 0.12;
      const pace = Math.max(0.03, Math.min(0.3, (play.length - start - 0.2) / path.length));
      while (play.step < path.length && t > start + play.step * pace) {
        token.at = path[play.step++];
        token.slot = 0;
        this.hopTo(token, this.city.stand(token.at, 0, 1), Math.min(0.28, pace * 0.94));
        token.root.scale.setScalar(1);
        this.events.onStep(token.piece);
        if (play.step === 1) this.events.onVoice(token.piece, "go");
      }
      // видно и фигурку, и клетку, куда она едет
      return this.span([play.step ? path[play.step - 1] : (play.from ?? path[0]), path[path.length - 1]], 18);
    }
    const cell = log.data.cell as number | undefined;
    const cells = log.data.cells as number[] | undefined;
    // стройка в нескольких местах: камера объезжает их по очереди
    if (cells && cells.length > 1 && log.kind === "build") return this.shot(this.city.home(cells[Math.min(cells.length - 1, Math.floor((t / play.length) * cells.length))]), 13.5, 2.3);
    if (log.kind === "swap") return this.span(Object.values(log.data.places as Record<string, number>));
    if (cell !== undefined && ["buy", "build", "sell", "steal", "card"].includes(log.kind)) return this.shot(this.city.home(cell), 13.5, 2.3);
    if (cell !== undefined && log.kind === "pig") return this.shot(this.city.stand(cell, 0, 1), 14, 2.6);
    if (cells?.length && log.kind === "gift") return this.shot(this.city.home(cells[Math.min(cells.length - 1, Math.floor((t / play.length) * cells.length))]), 13.5, 2.3);
    if (cells?.length && log.kind === "news") return this.span(cells);
    if (["event", "turn", "lap", "note", "card"].includes(log.kind) && token) return part(t, 0, 0.1) >= 0 ? this.shot(token.root.position, log.kind === "turn" ? 22 : 15) : null;
    return play.show ? { eye: this.eye, look: this.look } : null;
  }

  private render() {
    const r = this.renderer;
    if (this.city.stale) {
      this.citySun.shadow.needsUpdate = true;
      this.city.stale = false;
    }
    const show = this.playing?.show ?? this.still?.show;
    r.clear();
    if (show && this.veil.material.opacity === 1) {
      // город закрыт целиком: рисовать его незачем
    } else if (show && this.veil.material.opacity > 0.4) {
      if (this.skip++ % (this.playing ? 8 : 4) === 0) {
        r.setRenderTarget(this.backdrop);
        r.clear();
        r.render(this.scene, this.camera);
        r.setRenderTarget(null);
      }
      r.render(this.backdropScene, this.flat);
    } else {
      this.skip = 0;
      r.render(this.scene, this.camera);
    }
    if (this.veil.material.opacity > 0.01) r.render(this.veilScene, this.flat);
    if (show) {
      r.clearDepth();
      r.render(this.front, this.frontCamera);
    }
  }
}
