import { due, moodOf } from "./frames";
import * as THREE from "three";
import { boardOf } from "../board";
import { COLORS, type PieceId } from "../content";
import { STEP, type MapStyle } from "../hill";
import type { Log } from "../types";
import type { PublicView } from "../view";
import { City } from "./city";
import { Build, canvas, dispose, ease, fontOf, mix, part, setFont } from "./kit";
import { CROUCH, Glide, Spring, arrive, enter, squash } from "./motion";
import { GAITS, STILL, cryOf, strike, type Mood } from "./gaits";
import { makePiece, makeStand } from "./pieces";
import { closeStudio, lightStudio } from "./sculpt";
import { Puffs, makeFerry, makePig } from "./props";
import { Hill } from "./hill";
import { Isles } from "./isles";
import { finalShow, showFor, stillFor, type Cast, type Show } from "./shows";
import type { AssetLook, Town } from "./town";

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
  /** длинный перегон: едет по точкам, а не прыгает */
  way: THREE.Vector3[] | null;
  hop: number;
  /** сколько длится прыжок и как высоко */
  time: number;
  height: number;
  /** куда смотрит: по ходу движения, а стоя — на зрителя */
  yaw: number;
  landed: number;
  /** какой это шаг: на ходу, последний или одиночный — от этого зависит, как он тормозит */
  stride: "run" | "last" | "only";
  /** замах перед дорогой: присел и отклонился */
  brace: boolean;
  /** наклон по ходу, рост и вытянутость: пружины, поэтому после остановки фигурку ещё качает */
  bend: Spring;
  tall: Spring;
  smear: Spring;
  /** подскок на месте: 1 — только начался */
  leap: number;
  /** на какой высоте земля под ногами */
  ground: number;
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

const wayLength = (way: THREE.Vector3[]) => way.slice(1).reduce((n, p, i) => n + p.distanceTo(way[i]), 0);
/** Точка на ломаной: доля пути по длине. */
function track(way: THREE.Vector3[], q: number) {
  const lengths = way.slice(1).map((p, i) => p.distanceTo(way[i]));
  let left = q * wayLength(way);
  let i = 0;
  while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
  return way[i].clone().lerp(way[i + 1], Math.min(1, left / (lengths[i] || 1)));
}

/** Верх экрана, когда смотрим на склон: вдоль него складываются таблички с именами. */
const UP = new THREE.Vector3(0, 0.62, -0.78);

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
  private city: Town;
  private style: MapStyle;
  private tokens = new Map<number, Token>();
  private view: PublicView | null = null;
  private queue: { log: Log; due: number }[] = [];
  private seen = 0;
  private playing: { log: Log; start: number; length: number; show: Show | null; path: number[]; step: number; said: boolean; /** откуда идёт */ from?: number } | null = null;
  private still: { key: string; show: Show; start: number } | null = null;
  private pigs = new Map<number, THREE.Object3D>();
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
  /** паром: появляется, пока кого-то везёт */
  private boat: THREE.Object3D | null = null;
  /** куда едет фигурка: кольцо и стрелка над клеткой */
  private goal: THREE.Group | null = null;
  private trail: THREE.Group | null = null;
  private gone = false;
  private asleep = false;
  /** дома, которые вот-вот выскочат из земли */
  private rising: { cell: number; left: number }[] = [];
  private eyeGlide = new Glide();
  private lookGlide = new Glide();
  /** камера вздрагивает от удара */
  private jolt = new Spring(46, 0.16);
  private gentle = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** крупный план кончился, но ещё убегает со сцены */
  private leaving: { show: Show; age: number } | null = null;

  constructor(
    private host: HTMLElement,
    font: string,
    private events: StageEvents,
    private fixedQuality = false,
    style: MapStyle = "ring",
  ) {
    this.style = style;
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
    this.city = this.found(style);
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

  private found(style: MapStyle): Town {
    return style === "hill" ? new Hill() : style === "isles" ? new Isles() : new City();
  }
  /** Кольцо и склон меняются посреди партии: фигурки встают на те же клетки. Другая доска ждёт новых данных. */
  setStyle(style: MapStyle) {
    if (style === this.style) return;
    const same = boardOf({ style }) === boardOf({ style: this.style });
    this.style = style;
    if (this.playing) this.finish();
    this.queue = [];
    this.setGoal(null);
    for (const token of [...this.tokens]) this.drop(...token);
    for (const [cell, pig] of this.pigs) {
      dispose(pig);
      this.pigs.delete(cell);
    }
    dispose(this.city.root);
    this.city = this.found(style);
    this.scene.add(this.city.root);
    this.seek = null;
    this.resize();
    this.eye.copy(this.wide.eye);
    this.look.copy(this.wide.look);
    this.eyeGlide.stop();
    this.lookGlide.stop();
    if (!same) this.view = null;
    if (this.view) this.settle();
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
    const { points, tilts } = this.city.frame;
    const topEdge = 1 - (2 * this.margins.top) / h;
    const lowEdge = -1 + (2 * this.margins.bottom) / h;
    const p = new THREE.Vector3();
    for (let d = 36; d < 130; d += 1) {
      for (const tilt of tilts) {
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
    if (view.phase === "lobby") boardOf({ style: this.style }).points.forEach((c) => this.city.dress(c, null));
    else for (const id of Object.keys(view.assets)) this.city.dress(Number(id), this.look3(Number(id)));
    this.city.world(view.isles ?? null);
    this.city.erupt(0);
    const alive = new Set(view.players.map((p) => p.id));
    for (const [id, token] of this.tokens) if (!alive.has(id)) this.drop(id, token);
    for (const p of view.players) this.token(p.id, p.piece, COLORS[p.color], p.at, p.name);
    this.arrange();
    for (const [cell, pig] of this.pigs) if (!view.pigs.includes(cell)) {
      dispose(pig);
      this.pigs.delete(cell);
    }
    for (const cell of view.pigs) this.pig(cell);
    this.events.onSettled();
  }

  private pig(cell: number) {
    if (this.pigs.has(cell)) return;
    const pig = makePig();
    const at = this.city.stand(cell, 0, 1);
    // сбоку от клетки, чтобы не стоять под фигуркой
    pig.position.set(at.x + 0.75, at.y - 0.04, at.z + (this.city.level ? 0.55 : 0.3));
    pig.scale.setScalar(0.85);
    this.scene.add(pig);
    this.pigs.set(cell, pig);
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
    root.position.set(at.x, at.y + 0.04, at.z);
    if (!this.city.level) {
      ring.userData.k = 0.62;
      arrow.rotation.x = -0.75;
    }
    root.userData.key = key;
    root.userData.born = this.clock;
    this.scene.add(root);
    this.goal = root;
  }

  /** След из колец цвета игрока до самой цели: на серпантине сразу видно, куда он повернёт. */
  private setTrail(cells: number[], color: string) {
    const key = this.city.level || !cells.length ? "" : `${cells.join()}${color}`;
    if ((this.trail?.userData.key ?? "") === key) return;
    if (this.trail) dispose(this.trail);
    this.trail = null;
    if (!key) return;
    const root = new THREE.Group();
    const ring = new THREE.RingGeometry(0.5, 0.8, 32).rotateX(-Math.PI / 2);
    const rings = new THREE.InstancedMesh(ring, new THREE.MeshBasicMaterial({ color, toneMapped: false }), cells.length);
    cells.forEach((cell, i) => {
      const { x, y, z } = this.city.spot(cell);
      rings.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, y + 0.17, z));
    });
    root.add(rings);
    root.userData.key = key;
    this.scene.add(root);
    this.trail = root;
  }

  /** Паром идёт по реке от причала к причалу и везёт фигурку. */
  private sail(token: Token, from: number, to: number, k: number) {
    if (!this.boat) {
      this.boat = makeFerry();
      this.scene.add(this.boat);
    }
    const here = this.city.sail(from, to, k);
    const next = this.city.sail(from, to, Math.min(1, k + 0.02));
    token.way = null;
    token.from.copy(here);
    token.to.copy(here);
    token.hop = token.landed = 1;
    token.slot = 0;
    token.root.scale.setScalar(this.size());
    if (k < 0.98) token.yaw = Math.atan2(next.x - here.x, next.z - here.z);
    this.boat.position.set(here.x, here.y - 0.18 + Math.sin(this.clock * 3) * 0.05, here.z);
    this.boat.rotation.y = token.yaw;
    this.boat.visible = k > 0.01 && k < 0.99;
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
    // сначала поворот, потом наклон: клонится всегда туда, куда идёт
    body.rotation.order = "YXZ";
    const stand = makeStand(color);
    // фигурка ходит, а тень города запечена: ей хватает тёмного кружка под ногами
    const blob = new THREE.Mesh(new THREE.CircleGeometry(1.35, 28), new THREE.MeshBasicMaterial({ color: "#1c2a1a", transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }));
    blob.rotation.x = -Math.PI / 2;
    blob.position.set(0.22, 0.03, -0.12);
    const beam = new THREE.Group();
    const light = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 7, 28, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    light.position.y = 3.5;
    // луч не должен накрывать ценники верхней террасы
    if (!this.city.level) light.scale.set(0.9, (light.position.y = 1.5) / 3.5, 0.9);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.75, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    beam.add(light, ring);
    beam.visible = false;
    // со склона смотрим круче: фигурка отклоняется назад, чтобы было видно лицо, а не макушку
    const lean = new THREE.Group();
    if (!this.city.level) lean.rotation.x = -0.3;
    lean.add(body);
    root.add(blob, beam, stand, lean);
    root.traverse((o) => (o.castShadow = false));
    this.scene.add(root);
    const { tag, wide } = nameTag(name, color);
    this.scene.add(tag);
    const spot = this.city.stand(at, 0, 1);
    root.position.copy(spot);
    this.tokens.set(id, { root, body, figure, steps: 0, piece: piece as PieceId, name, at, from: spot.clone(), to: spot.clone(), way: null, hop: 1, time: 0.28, height: 0.75, yaw: 0, landed: 1, stride: "only", brace: false, bend: new Spring(15, 0.32), tall: new Spring(23, 0.34), smear: new Spring(26, 0.9), leap: 0, ground: spot.y, tag, wide, beam, slot: 0 });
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

  /** Едет по длинному перегону: вагончик под фигуркой. */
  private rideTo(token: Token, way: THREE.Vector3[], time: number) {
    this.hopTo(token, way[way.length - 1].clone().setY(way[way.length - 1].y + 0.2), time);
    token.way = way;
  }

  private hopTo(token: Token, to: THREE.Vector3, time = 0.28, height = 0.75) {
    token.from.copy(token.root.position);
    // подскок в расчёт не берём: высота земли у каждой клетки своя
    token.from.y = token.ground;
    token.to.copy(to);
    token.way = null;
    token.hop = 0;
    token.steps++;
    token.time = Math.max(0.05, time);
    token.stride = "only";
    token.brace = false;
    token.leap = 0;
    token.height = height;
    const [dx, dz] = [to.x - token.from.x, to.z - token.from.z];
    if (Math.hypot(dx, dz) > 0.3) token.yaw = Math.atan2(dx, dz);
  }

  /** На склоне фигурки чуть меньше: подставка не должна закрывать вывеску на ценнике. */
  private size(crowd = 1) {
    return this.city.level ? (crowd > 1 ? 0.78 : 1) : crowd > 1 ? 0.7 : 0.86;
  }
  /** Расставляет фигурки, стоящие на одной клетке, чтобы они не слипались. */
  private arrange() {
    const cells = new Map<number, Token[]>();
    for (const token of this.tokens.values()) cells.set(token.at, [...(cells.get(token.at) ?? []), token]);
    for (const [cell, list] of cells)
      list.forEach((token, i) => {
        token.slot = i;
        const to = this.city.stand(cell, i, list.length);
        token.root.scale.setScalar(this.size(list.length));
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
    const walker = log.pid === null ? undefined : this.tokens.get(log.pid);
    // чья очередь, тот подпрыгивает: глаз находит его раньше, чем прочитает имя
    if (walker && ["turn", "lap"].includes(log.kind)) this.leap(walker);
    this.playing = { log, start: this.clock, length, show, path: (log.data.path as number[]) ?? [], step: 0, said: false, from: log.pid === null ? undefined : this.tokens.get(log.pid)?.at };
    this.seek = null;
    const cell = log.data.cell as number | undefined;
    if (cell !== undefined && ["buy", "build", "sell", "steal", "card"].includes(log.kind) && this.view!.assets[cell]) this.raise(cell);
    if (log.kind === "swap")
      for (const [id, at] of Object.entries(log.data.places as Record<string, number>)) {
        const token = this.tokens.get(Number(id));
        if (!token) continue;
        token.at = at;
        this.hopTo(token, this.city.stand(at, 0, 1), 1.5, 9);
      }
    if (["gift", "news", "build"].includes(log.kind)) for (const c of (log.data.cells as number[]) ?? []) if (this.view!.assets[c]) this.raise(c);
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

  /** Дом вырастает: из-под него летит пыль, и земля чуть вздрагивает. */
  private raise(cell: number) {
    this.city.dress(cell, this.look3(cell), true);
    this.rising.push({ cell, left: CROUCH * 1.1 });
  }
  private sprout(dt: number) {
    for (const x of this.rising) if ((x.left -= dt) <= 0) {
      this.puffs.puff(this.city.home(x.cell), 7);
      this.shake(0.1);
    }
    this.rising = this.rising.filter((x) => x.left > 0);
  }
  private shake(power: number) {
    if (!this.gentle) this.jolt.kick(power);
  }
  private leap(token: Token) {
    if (token.hop < 1) return;
    token.leap = 1;
    token.tall.kick(-0.22);
  }

  private mount(show: Show) {
    this.clearLeaving();
    // выскакивает, только если до этого был виден город: внутри одной сцены прыжки лишние
    show.group.userData.fresh = this.veil.material.opacity < 0.3 && show.veil !== 1;
    // декорации тень не бросают: только то, что стоит перед ними
    const cast = (o: THREE.Object3D) => {
      if (o.userData.keep) return;
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) o.castShadow = true;
      o.children.forEach(cast);
    };
    cast(show.group);
    const holder = new THREE.Group();
    holder.add(show.group);
    this.front.add(holder);
  }
  private unmount(show: Show) {
    this.clearLeaving();
    if (show.veil === 1) return this.discard(show);
    this.leaving = { show, age: 0 };
  }
  private discard(show: Show) {
    const holder = show.group.parent;
    dispose(show.group);
    holder?.removeFromParent();
  }
  private clearLeaving() {
    if (this.leaving) this.discard(this.leaving.show);
    this.leaving = null;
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
    const mood = moodOf({ asleep: this.asleep, playing: !!this.playing, still: !!this.still, quiet: this.clock - Math.max(this.quietSince, this.still?.start ?? 0) });
    if (!due(mood, raw)) return;
    this.last = now;
    if (document.visibilityState === "hidden") return;
    this.adapt(raw, mood !== "busy");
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

  /** Партия спит под заставкой: рисовать почти незачем. */
  setAsleep(on: boolean) {
    this.asleep = on;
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
      for (const [at, power] of play.show?.hits ?? []) if (t >= at && t - dt < at) this.shake(power);
      if (play.show) this.present(play.show, t);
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
      if (this.still) {
        this.still.show.update(this.clock - this.still.start, 6);
        this.present(this.still.show, this.clock - this.still.start);
      }
      const scene = this.view.scene;
      if (scene.t === "auction") focus = this.shot(this.city.home(scene.cell), 14, 2.3);
      if (sought) focus = this.shot(sought.root.position, 17, 1.4);
    }
    const route = play?.path.length ? play.path : null;
    const walker = COLORS[this.view?.players.find((p) => p.id === play?.log.pid)?.color ?? 0];
    this.setGoal(route && play!.step < route.length ? route[route.length - 1] : null, walker);
    this.setTrail(route ? route.slice(play!.step, -1) : [], walker);
    if (this.goal) {
      const beat = Math.sin(this.clock * 6);
      // выскакивает, а стрелка скачет мячиком: внизу сплющилась, вверху зависла
      this.goal.scale.setScalar(enter(this.clock - this.goal.userData.born));
      const drop = Math.abs(Math.sin(this.clock * 3.4));
      this.goal.children[0].scale.setScalar((1 + beat * 0.08) * (this.goal.children[0].userData.k ?? 1));
      this.goal.children[1].position.y = 2.95 + drop * 0.75;
      squash(this.goal.children[1], 0.8 + Math.min(1, drop * 2.4) * 0.24);
    }
    if (this.boat && play?.log.kind !== "ride") this.boat.visible = false;

    const waiting = !play && this.view?.phase === "play" ? this.view.wait.ids : [];
    const acting = play ? play.log.pid : null;
    const far = this.eye.distanceTo(this.look);
    const tags: { at: THREE.Vector3; w: number; h: number }[] = [];
    for (const [id, token] of this.tokens) {
      const was = token.hop;
      token.hop = Math.min(1, token.hop + dt / token.time);
      const { root, body } = token;
      const gait = GAITS[token.piece];
      const flying = token.height > 2;
      const { x: x0, z: z0 } = root.position;
      const running = gait.flat && !flying && token.stride !== "only";
      root.position.lerpVectors(token.from, token.to, running ? (token.stride === "last" ? arrive(token.hop) : token.hop) : ease(token.hop));
      const air = Math.sin(token.hop * Math.PI);
      if (token.way) {
        const [here, next] = [track(token.way, ease(token.hop)), track(token.way, ease(Math.min(1, token.hop + 0.03)))];
        root.position.copy(here).setY(here.y + 0.2);
        if (token.hop < 0.97) token.yaw = Math.atan2(next.x - here.x, next.z - here.z);
        this.city.carry(token.hop < 1 ? root.position : null);
        if (token.hop >= 1) token.way = null;
      }
      token.ground = root.position.y;
      root.position.y = token.ground - 0.02 + (flying ? air * token.height : 0);
      if (was < 1 && token.hop >= 1) {
        token.landed = 0;
        const stops = token.stride !== "run";
        if (stops || !gait.flat) this.puffs.puff(root.position, flying ? 9 : gait.dust);
        // приземлился: сплющился, вытянулся, успокоился. На ходу — вполсилы, чтобы не сбить шаг
        token.tall.kick(-gait.splat * (stops ? 1 : gait.flat ? 0 : 0.5));
        if (flying) this.shake(0.14);
      }
      token.landed = Math.min(1, token.landed + dt / 0.22);
      // у каждой фигурки своя походка, а чья очередь, та дурачится на месте
      const mine = waiting.includes(id);
      const moving = token.hop < 1;
      strike(token.figure, moving && !(token.way && this.city.glides) ? (flying ? gait.glad(this.clock) : gait.step(token.hop, token.steps)) : mine ? gait.wait(this.clock + id) : STILL, moving ? 1 : 1 - Math.exp(-dt * 14));
      const riding = !!token.way && this.city.glides;
      const speed = moving && !flying && !riding ? Math.hypot(root.position.x - x0, root.position.z - z0) / Math.max(dt, 1e-3) : 0;
      // замах — назад, дорога — вперёд, остановка — по инерции клюнул носом и выпрямился
      const bend = token.bend.to(token.brace ? -0.2 : Math.min(0.2, speed * 0.017), dt);
      const tall = Math.max(-0.45, Math.min(0.35, token.tall.to(token.brace ? -0.2 : 0, dt)));
      const smear = token.smear.to(Math.min(0.13, speed * 0.011), dt);
      if (token.leap > 0) {
        token.leap = Math.max(0, token.leap - dt / 0.46);
        if (!token.leap) token.tall.kick(-Math.max(0.1, gait.splat * 0.6));
      }
      body.position.y = 0.16 + (token.leap ? Math.sin(Math.max(0, 1 - token.leap - 0.24) / 0.76 * Math.PI) * 0.7 : 0);
      body.rotation.x = bend;
      const thin = 1 / Math.sqrt((1 + tall) * (1 + smear));
      body.scale.set(1.3 * thin, 1.3 * (1 + tall) * (1 - smear * 0.3), 1.3 * thin * (1 + smear));
      if (token.hop >= 1 && token.landed >= 1 && !play) token.yaw = 0;
      const turn = Math.atan2(Math.sin(token.yaw - body.rotation.y), Math.cos(token.yaw - body.rotation.y));
      body.rotation.y += turn * (1 - Math.exp(-dt * 12));

      // когда ждут всех, лучи только мешали бы
      const lit = (mine && waiting.length === 1) || acting === id || (!!sought && this.seek!.id === id);
      token.beam.visible = lit;
      if (lit) token.beam.children[1].scale.setScalar(1 + Math.sin(this.clock * 5) * 0.12);
      // табличка одного размера на экране, как бы далеко ни стояла камера
      // на склоне табличка влезает между головой и ценником верхней террасы
      const size = far * (this.city.level ? (lit ? 0.022 : 0.017) : lit ? 0.0188 : 0.0156);
      token.tag.scale.set(size * token.wide, size, 1);
      if (!this.city.level) {
        // над головой, а если место занято соседней табличкой, то ещё выше
        const at = token.tag.position.set(root.position.x, root.position.y, root.position.z).addScaledVector(UP, (token.piece === "cadillac" ? 1.75 : 1.92) * root.scale.y + size * 0.5);
        for (let i = 0; i < 4; i++) {
          const near = tags.find((x) => Math.abs(x.at.x - at.x) < (x.w + size * token.wide) / 2 && Math.abs(x.at.dot(UP) - at.dot(UP)) < (x.h + size) / 2);
          if (!near) break;
          at.addScaledVector(UP, near.at.dot(UP) - at.dot(UP) + (near.h + size) * 0.52);
        }
        tags.push({ at, w: size * token.wide, h: size });
        continue;
      }
      token.tag.position.set(root.position.x, root.position.y + (token.piece === "cadillac" ? 2.2 : 3.35) * root.scale.y + size * (0.6 + token.slot * 1.02), root.position.z);
    }
    this.sprout(dt);
    this.puffs.tick(dt);

    this.city.tick(this.clock, dt);

    // камера
    const sway = Math.sin(this.clock * 0.13);
    const goalEye = focus?.eye ?? this.wide.eye.clone().add(new THREE.Vector3(sway * 1.4, 0, 0));
    const goalLook = focus?.look ?? this.wide.look;
    const speed = focus ? 8.5 : 5.5;
    if (!Number.isFinite(this.eye.x + this.eye.y + this.eye.z + this.look.x + this.look.z)) {
      // сбившаяся камера не должна гасить город
      this.eye.copy(this.wide.eye);
      this.look.copy(this.wide.look);
      this.eyeGlide.stop();
      this.lookGlide.stop();
    }
    this.eyeGlide.move(this.eye, goalEye, speed, dt);
    this.lookGlide.move(this.look, goalLook, speed, dt);
    const jolt = this.jolt.to(0, dt);
    this.camera.position.copy(this.eye);
    this.camera.position.y += jolt * 1.6;
    this.camera.lookAt(this.look);
    // ближняя граница почти у самых крыш: точность глубины уходит на город, а не на воздух, и ничего не мерцает
    this.camera.near = Math.max(2, (this.eye.y - 12) * 0.8);
    this.camera.far = 210;
    this.camera.updateProjectionMatrix();

    const show = play?.show ?? this.still?.show ?? null;
    if (this.leaving) {
      // уход накладывается на следующее действие и времени у него не отнимает
      const gone = (this.leaving.age += dt) / 0.2;
      if (show || gone >= 1) this.clearLeaving();
      else this.leaving.show.group.parent!.scale.setScalar(1 + gone * 0.25 - gone * gone * 1.2);
    }
    this.veil.material.opacity = mix(this.veil.material.opacity, show?.veil ?? 0, 1 - Math.exp(-dt * 11));
    if (show?.veil === 1 && this.veil.material.opacity > 0.98) this.veil.material.opacity = 1;
    // у казино и ипподрома своё небо и свои стены, у остальных сцен светлая вуаль
    if (show) this.veil.material.color.lerp(this.tint.set(show.back ?? "#fff6e0"), 1 - Math.exp(-dt * 13));
    if (show) {
      const [height, far, aim, wide] = show.eye ?? [4, 11, 1.4];
      // на узком экране отходим дальше
      const { aspect, fov } = this.frontCamera;
      const half = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect * Math.hypot(height, far);
      const k = wide ? Math.max(0.8, wide / half) : aspect > 1.9 ? 0.84 : Math.max(1, 1.45 / aspect);
      this.frontCamera.position.set(0, height * k + 0.4 + jolt, far * k);
      this.frontCamera.lookAt(0, aim, 0);
      this.table.visible = !!show.table;
    }
  }

  /** Крупный план выскакивает на сцену, а не появляется из ниоткуда. */
  private present(show: Show, t: number) {
    show.group.parent?.scale.setScalar(show.group.userData.fresh ? enter(t) : 1);
  }

  /** План на точку: d — насколько близко. */
  private shot(at: THREE.Vector3, d: number, aim = 0.9) {
    // на склоне смотрим круче: иначе нижняя терраса заслонила бы ценник
    if (!this.city.level) return { eye: new THREE.Vector3(at.x * 0.97, at.y + d * 0.96, at.z + d * 0.74), look: new THREE.Vector3(at.x, at.y + aim * 0.4, at.z + 0.4) };
    return { eye: new THREE.Vector3(at.x * 0.94, d * 0.72, at.z + d * 0.95), look: new THREE.Vector3(at.x, aim, at.z + 0.6) };
  }

  /** План, в который помещаются все эти клетки вместе с табличками над ними. Ближе, чем near, не подходит. */
  private span(cells: number[], near = 17) {
    const key = `${[...new Set(cells)].sort().join()}|${near}|${this.goalLow}`;
    if (this.framed?.key === key) return this.framed.shot;
    const h = this.host.clientHeight || 1;
    const cam = this.lens(this.goalLow);
    const spots = cells.map((c) => this.city.spot(c));
    const middle = (list: number[]) => (Math.min(...list) + Math.max(...list)) / 2;
    const mid = new THREE.Vector3(middle(spots.map((s) => s.x)), 1 + middle(spots.map((s) => s.y)), middle(spots.map((s) => s.z)));
    const points = spots.flatMap(({ x, y, z }) => [new THREE.Vector3(x - 1.6, y, z + 1.5), new THREE.Vector3(x + 1.6, y, z + 1.5), new THREE.Vector3(x - 1.2, y + 4.4, z), new THREE.Vector3(x + 1.2, y + 4.4, z)]);
    // заголовок с пояснением выше обычной строки
    const topEdge = 1 - (2 * (this.margins.top + h * 0.1)) / h;
    const lowEdge = -1 + (2 * (this.goalLow + 12)) / h;
    const p = new THREE.Vector3();
    let shot = this.wide;
    const { level } = this.city;
    const [high, back] = level ? [0.78, 0.86] : [0.94, 0.69];
    for (let d = near; d < 70; d += 1) {
      cam.position.set(mid.x, level ? d * high : mid.y + d * high, mid.z + d * back);
      cam.lookAt(mid);
      cam.updateMatrixWorld();
      const seen = points.map((q) => p.copy(q).project(cam).clone());
      const [y0, y1] = [Math.min(...seen.map((q) => q.y)), Math.max(...seen.map((q) => q.y))];
      if (seen.some((q) => Math.abs(q.x) > 0.95) || y1 - y0 > topEdge - lowEdge) continue;
      // по высоте ставим ровно посередине свободного места
      const off = (y0 + y1 - topEdge - lowEdge) / 2;
      const up = new THREE.Vector3(0, back, -high).normalize().multiplyScalar(off * d * 1.16 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
      shot = { eye: cam.position.clone().add(up), look: mid.clone().add(up) };
      break;
    }
    this.framed = { key, shot };
    return shot;
  }

  private act(play: NonNullable<Stage["playing"]>, t: number) {
    const { log, path } = play;
    const token = log.pid === null ? undefined : this.tokens.get(log.pid);
    if (log.kind === "ride" && token) {
      token.at = Number(log.data.to);
      this.sail(token, Number(log.data.from), token.at, ease(part(t, 0.3, play.length - 0.35)));
      return this.shot(token.root.position, 21, 1.6);
    }
    if (log.kind === "erupt" && this.city.peak) {
      this.city.erupt(part(t, 0.5, play.length - 0.2));
      // кто был на острове, того уносит на площадь
      if (t > 2.2 && !play.step) {
        play.step = 1;
        for (const [id, at] of Object.entries(log.data.places as Record<string, number>)) {
          const flyer = this.tokens.get(Number(id));
          if (!flyer) continue;
          flyer.at = at;
          this.hopTo(flyer, this.city.stand(at, 0, 1), 1.7, 8);
        }
      }
      const { x, y, z } = this.city.peak;
      const shake = t > 0.6 && t < 3 ? Math.sin(t * 47) * 0.16 : 0;
      return t < 2.6 ? { eye: new THREE.Vector3(x * 0.6 + shake, y + 19, z + 23), look: new THREE.Vector3(x + 4.6 + shake, y + 0.6, z + 3.4) } : { eye: this.wide.eye.clone(), look: this.wide.look.clone() };
    }
    if (log.kind === "guide" && this.view?.isles) {
      this.city.world({ ...this.view.isles, guide: Number(log.data.isle) });
      return this.shot(this.city.spot(boardOf({ style: this.style }).home), 17, 1.5);
    }
    if (path.length && token) {
      const start = 0.12;
      // длинный перегон занимает столько же времени, сколько несколько шагов
      const ways = path.map((cell, i) => this.city.way(i ? path[i - 1] : (play.from ?? cell), cell));
      const beats = ways.map((way) => (way ? Math.min(5, Math.max(1.5, wayLength(way) / STEP)) : 1));
      const pace = Math.max(0.03, Math.min(0.3, (play.length - start - 0.2) / beats.reduce((n, x) => n + x, 0)));
      const due = (step: number) => start + pace * beats.slice(0, step).reduce((n, x) => n + x, 0);
      token.brace = !play.step && !(ways[0] && this.city.glides);
      while (play.step < path.length && t > due(play.step)) {
        const way = ways[play.step];
        token.at = path[play.step++];
        token.slot = 0;
        if (way) this.rideTo(token, way, pace * beats[play.step - 1] * 0.94);
        // кто идёт ровно, тот не притормаживает на каждой клетке
        else this.hopTo(token, this.city.stand(token.at, 0, 1), GAITS[token.piece].flat ? pace : Math.min(0.28, pace * 0.94));
        const lastStep = play.step === path.length;
        token.stride = lastStep ? "last" : "run";
        if (GAITS[token.piece].flat && play.step > 1) this.puffs.puff(token.root.position, GAITS[token.piece].dust);
        token.root.scale.setScalar(this.size());
        this.events.onStep(token.piece);
        if (play.step === 1) this.events.onVoice(token.piece, "go");
      }
      // видно и фигурку, и клетку, куда она едет
      const here = play.step ? path[play.step - 1] : (play.from ?? path[0]);
      // пока едет фуникулёр, нужны оба его конца
      const trip = play.step && token.way ? [here, play.step > 1 ? path[play.step - 2] : (play.from ?? here)] : [here];
      return this.span([...trip, path[path.length - 1]], 18);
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
    const show = this.playing?.show ?? this.still?.show ?? this.leaving?.show;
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
