import * as THREE from "three";
import { CELLS, DISTRICTS } from "../board";
import { COLORS, type PieceId } from "../content";
import { NOTES } from "../tones";
import { building } from "./buildings";
import { Cloth } from "./cloth";
import { due } from "./frames";
import { GAITS, strike } from "./gaits";
import { Build, canvas, clamp, dispose, line, noise, setFont, signboard } from "./kit";
import { enter, ring, Spring, squash } from "./motion";
import { makePerson, makePiece, makeStand } from "./pieces";
import { makeDie, makeWheel } from "./props";
import { closeStudio, lightStudio } from "./sculpt";

/**
 * Кусочек города в телефоне: своя фигурка, дом, о котором спрашивают, кубики в руке.
 * Холст один на весь экран и лежит поверх страницы, но нажатий не ловит. Рисуем там, где на странице оставлено место,
 * поэтому кубики и купюры могут улететь за его край и за край телефона.
 */

export type Hero = { piece: PieceId; color: number };
export type Look = { hero: Hero } & (
  | { t: "town" }
  /** одна, во весь рост */
  | { t: "hero" }
  /** стоит на своей клетке */
  | { t: "me"; cell: number; owner: number | null; level: number }
  /** смотрит на точку, о которой спрашивают */
  | { t: "lot"; cell: number; owner: number | null; level: number; sale: boolean }
  | { t: "dice"; count: number }
  | { t: "wheel" }
  | { t: "foe"; foe: Hero }
  | { t: "don" }
  | { t: "end"; place: number }
);
type Box = { x: number; y: number; w: number; h: number };
type Feel = "glad" | "sad";
type Set = {
  key: string;
  root: THREE.Group;
  actors: { figure: THREE.Group; piece: PieceId; feel: Feel | null; from: number; lasts: number }[];
  /** ширина и глубина плиты, высота того, что на ней стоит */
  wide: number;
  deep: number;
  top: number;
  /** наклон камеры */
  tilt: number;
  born: number;
  tick?: (t: number, dt: number) => void;
};

/** Ниже этого места для сцены нет: лучше ничего, чем муравейник. */
const LOWEST = 92;
const FOV = 24;
/** Столько секунд без событий — и картинка замирает, чтобы телефон не грелся. */
const DOZE = 25;

const noteFace = ([back, edge, moon, ink]: readonly string[]) =>
  canvas(512, 240, (c) => {
    c.scale(2, 2);
    c.fillStyle = back;
    c.fillRect(0, 0, 256, 120);
    c.strokeStyle = edge;
    c.lineWidth = 8;
    c.strokeRect(9, 9, 238, 102);
    c.beginPath();
    c.arc(128, 60, 38, 0, 7);
    c.fillStyle = moon;
    c.fill();
    line(c, "$", 128, 62, 76, 80, ink);
    line(c, "100", 45, 60, 44, 60, ink);
    line(c, "100", 211, 60, 44, 60, ink);
  });

type Bit = { x: number; y: number; vx: number; vy: number; age: number; size: number; seed: number; g: number };
/** Бумажки в воздухе: координаты в точках экрана, y вниз. */
class Paper {
  readonly mesh: THREE.InstancedMesh;
  private bits: Bit[] = [];
  private dummy = new THREE.Object3D();
  constructor(private max: number, geometry: THREE.BufferGeometry, material: THREE.MeshBasicMaterial, colors?: string[]) {
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    if (colors) for (let i = 0; i < max; i++) this.mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
  }
  get busy() {
    return this.bits.length > 0;
  }
  add(bit: Omit<Bit, "age" | "seed">) {
    if (this.bits.length < this.max) this.bits.push({ ...bit, age: 0, seed: Math.random() * 100 });
  }
  clear() {
    this.bits = [];
    this.mesh.count = 0;
  }
  tick(dt: number, height: number) {
    this.bits = this.bits.filter((b) => (b.y < height + 60 || b.vy < 0) && b.y > -height && b.age < 6);
    this.mesh.count = this.bits.length;
    this.bits.forEach((b, i) => {
      b.age += dt;
      b.vy += b.g * dt;
      // бумага тормозит о воздух и покачивается
      b.vx *= Math.exp(-1.6 * dt);
      b.vy *= Math.exp(-0.9 * dt);
      b.x += (b.vx + Math.sin(b.age * 5 + b.seed) * 38) * dt;
      b.y += b.vy * dt;
      const d = this.dummy;
      d.position.set(b.x, -b.y, 0);
      d.rotation.set(b.age * 5 + b.seed, Math.sin(b.age * 3 + b.seed) * 0.8, b.seed + b.age * 1.4);
      d.scale.setScalar(b.age <= 0 ? 0.001 : b.size);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Pocket {
  readonly el: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 80);
  private air = new THREE.Scene();
  private flat = new THREE.OrthographicCamera(0, 1, 0, -1, -400, 400);
  private green: Paper;
  private brown: Paper;
  private bits: Paper;
  private bill: Cloth;
  private faces: Record<"green" | "brown", THREE.Texture>;
  private slot: HTMLElement | null = null;
  private box: Box | null = null;
  private set: Set | null = null;
  private old: { set: Set; at: number }[] = [];
  private frame = 0;
  private last = 0;
  private drawn = 0;
  private t = 0;
  private awake = 0;
  private leaving = 0;
  private hold = 0;
  private thrown: { at: number; power: number } | null = null;
  private spin = new Spring(7, 0.45);
  private turn = 0;
  private lean = 0;
  private party = 0;
  private slow = 0;
  private frames = 0;
  private gone = false;
  /** просили поменьше движения: бумажки не летают */
  private calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** ?hq: рисуем, даже если медленно, — для снимков без видеокарты */
  private sure = new URLSearchParams(location.search).has("hq");

  constructor(font: string, private onSlow: () => void) {
    setFont(font);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    this.renderer.setClearColor(0, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.autoClear = false;
    lightStudio(this.renderer);
    this.el = this.renderer.domElement;
    this.el.className = "pocket";
    this.el.setAttribute("aria-hidden", "true");
    document.body.append(this.el);

    this.scene.add(new THREE.HemisphereLight("#ffffff", "#c9cdb0", 2));
    const sun = new THREE.DirectionalLight("#fff3d8", 2.6);
    sun.position.set(-6, 13, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 6, bottom: -6, near: 1, far: 40 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    const note = () => new THREE.PlaneGeometry(1.15, 0.54);
    const paper = (map: THREE.Texture) => new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, toneMapped: false });
    this.faces = { green: noteFace(NOTES.clean), brown: noteFace(NOTES.dirty) };
    this.green = new Paper(60, note(), paper(this.faces.green));
    this.brown = new Paper(60, note(), paper(this.faces.brown));
    this.bill = new Cloth(this.faces.green);
    this.bits = new Paper(160, new THREE.PlaneGeometry(1, 0.62), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), ["#96293b", "#2c4f78", "#e6b752", "#1e6b54", "#e29a6c", "#ffffff"]);
    const lamp = new THREE.DirectionalLight("#ffffff", 3.3);
    lamp.position.set(-1.1, 0.8, 0.75);
    this.air.add(this.green.mesh, this.brown.mesh, this.bits.mesh, this.bill.mesh, new THREE.AmbientLight("#ffffff", 1.35), lamp);

    this.resize();
    window.addEventListener("resize", this.resize);
    window.addEventListener("deviceorientation", this.sway);
    document.addEventListener("visibilitychange", this.wake);
    this.el.addEventListener("webglcontextlost", this.lost);
  }

  private lost = () => this.onSlow();
  private resize = () => {
    const { clientWidth: w, clientHeight: h } = this.el;
    this.renderer.setSize(w || innerWidth, h || innerHeight, false);
    this.wake();
  };
  /** Телефон наклонили: сцена чуть поворачивается вслед. Там, где нужен отдельный запрос, событие просто не придёт. */
  private sway = (e: DeviceOrientationEvent) => {
    if (e.gamma === null) return;
    const lean = Math.max(-0.35, Math.min(0.35, (e.gamma / 90) * 0.7));
    if (Math.abs(lean - this.lean) < 0.012) return;
    this.lean = lean;
    // сам по себе наклон не будит: рука дрожит всегда
    if (this.t - this.awake < DOZE) this.start();
  };

  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("deviceorientation", this.sway);
    document.removeEventListener("visibilitychange", this.wake);
    this.el.removeEventListener("webglcontextlost", this.lost);
    for (const s of [this.scene, this.air]) [...s.children].forEach((c) => dispose(c));
    closeStudio();
    this.renderer.dispose();
    this.el.remove();
  }

  /** Поставить сцену в это место страницы. Та же сцена на новом месте просто переезжает. */
  show(slot: HTMLElement, look: Look) {
    this.slot = slot;
    this.leaving = 0;
    const key = JSON.stringify(look);
    // после броска кубики улетели: для нового хода нужны новые
    if (this.set?.key !== key || this.thrown) {
      this.drop();
      this.set = this.build(look, key);
      this.scene.add(this.set.root);
      this.hold = 0;
      this.thrown = null;
      this.party = look.t === "end" && look.place === 0 && !this.calm ? this.t + 0.4 : 0;
    }
    this.wake();
  }
  hide(slot: HTMLElement) {
    if (this.slot !== slot) return;
    // следующий вопрос обычно приходит сразу: даём ему подхватить сцену
    this.leaving = this.t + 0.12;
    this.wake();
  }
  private drop() {
    if (!this.set) return;
    this.old.push({ set: this.set, at: this.t });
    this.set = null;
  }

  // ---------- что случилось ----------

  feel(mood: Feel, who = 0) {
    const a = this.set?.actors[who];
    if (a) Object.assign(a, { feel: mood, from: this.t, lasts: a.lasts > 9 ? a.lasts : 1.8 });
    this.wake();
  }
  /** Сколько уже зажато: 0 — отпустили без броска. */
  grip(k: number) {
    this.hold = k;
    // ответ не дошёл, и бросают ещё раз
    if (k > 0) this.thrown = null;
    this.wake();
  }
  toss(power: number) {
    if (this.thrown) return;
    this.thrown = { at: this.t, power };
    this.hold = 0;
    this.feel("glad");
  }
  /** Деньги пришли: сыплются сверху по краям, середину экрана не закрывают. */
  rain(dirty: boolean, sum: number) {
    if (this.calm) return;
    const w = this.el.clientWidth;
    const n = Math.round(10 + Math.min(26, sum / 25));
    for (let i = 0; i < n; i++) {
      const edge = Math.random() * 0.24;
      (dirty ? this.brown : this.green).add({ x: w * (i % 2 ? edge : 1 - edge), y: -40 - Math.random() * 420, vx: 0, vy: 260 + Math.random() * 160, g: 620, size: 44 + Math.random() * 22 });
    }
    this.wake();
  }
  /** Деньги ушли из-под пальца вверх. */
  spray(from: DOMRect, dirty: boolean, both: boolean) {
    if (this.calm) return;
    for (let i = 0; i < 26; i++)
      (dirty !== (both && i % 2 === 0) ? this.brown : this.green).add({ x: from.left + from.width * Math.random(), y: from.top + from.height * Math.random(), vx: (Math.random() - 0.5) * 460, vy: -900 - Math.random() * 1500, g: -500, size: 52 + Math.random() * 20 });
    this.wake();
  }
  /** Верхнюю купюру пачки взяли пальцем. */
  grab(box: DOMRect, dirty: boolean, x: number, y: number) {
    if (this.calm) return false;
    this.bill.mesh.material.map = dirty ? this.faces.brown : this.faces.green;
    this.bill.grab(box, x, y);
    this.wake();
    return true;
  }
  pull(x: number, y: number) {
    this.bill.pull(x, y);
    this.wake();
  }
  leave(pay: boolean) {
    this.bill.release(pay);
    this.wake();
  }
  drag(by: number) {
    this.turn = Math.max(-1.3, Math.min(1.3, this.turn + by / 130));
    this.wake();
  }
  release() {
    this.turn = 0;
    this.wake();
  }

  // ---------- сцены ----------

  private actor({ piece, color }: Hero, x: number, z: number, ry: number, set: Pick<Set, "root" | "actors">, size = 1) {
    const at = new THREE.Group();
    at.position.set(x, 0, z);
    at.rotation.y = ry;
    at.scale.setScalar(size);
    const figure = makePiece(piece, COLORS[color]);
    figure.traverse((o) => void (o.castShadow = true));
    const lift = new THREE.Group();
    lift.position.y = 0.18;
    lift.add(figure);
    at.add(makeStand(COLORS[color]), lift);
    set.root.add(at);
    set.actors.push({ figure, piece, feel: null, from: 0, lasts: 0 });
  }
  private slab(w: number, d: number, edge: string, top = "#dfe5e8") {
    return new Build().rbox(w, 0.5, d, 0.22, 0, -0.62, 0, edge).rbox(w - 0.3, 0.2, d - 0.3, 0.1, 0, -0.2, 0, top);
  }
  /** Дом с клетки. На пустых клетках домов нет. */
  private house(cell: number, owner: number | null, level: number) {
    const { sign } = CELLS[cell];
    if (!sign) return null;
    try {
      return building(sign, { fade: 0, owner: owner === null ? null : COLORS[owner], level });
    } catch {
      return null;
    }
  }

  private build(look: Look, key: string): Set {
    const root = new THREE.Group();
    const set: Set = { key, root, actors: [], wide: 6, deep: 3, top: 2.6, tilt: 0.2, born: this.t };
    switch (look.t) {
      case "town": {
        root.add(this.slab(9, 4.2, "#7d9f86").mesh());
        ["ТЁТЯ МУСЯ", "КАЗИНО", "БАТОН"].forEach((sign, i) => {
          const { mesh } = building(sign, { fade: 0, owner: COLORS[[1, 0, 3][i]], level: 1, bare: true });
          mesh.position.set((i - 1) * 2.9, 0, i === 1 ? -0.5 : -0.1);
          mesh.scale.setScalar(i === 1 ? 0.92 : 0.8);
          mesh.rotation.y = (1 - i) * 0.35;
          root.add(mesh);
        });
        return { ...set, wide: 9, deep: 4.2, top: 3, tilt: 0.26 };
      }
      case "me":
      case "lot": {
        const { district } = CELLS[look.cell];
        const house = this.house(look.cell, look.owner, look.level);
        const slab = this.slab(6.6, 4.2, district >= 0 ? DISTRICTS[district].color : "#8b98a3");
        // проезжая часть перед тротуаром
        slab.box(6.3, 0.05, 1, 0, -0.02, 1.45, "#59616b");
        for (let i = -2; i <= 2; i++) slab.box(0.62, 0.03, 0.09, i * 1.25, 0.03, 1.45, "#ffffff");
        root.add(slab.mesh());
        if (house) {
          house.mesh.position.set(1.05, 0, -0.5);
          house.mesh.scale.setScalar(1.12);
          house.mesh.rotation.y = -0.18;
          root.add(house.mesh);
        }
        const top = Math.max(2.9, house ? new THREE.Box3().setFromObject(house.mesh).max.y : 0);
        this.actor(look.hero, house ? -2 : 0, 0.2, look.t === "lot" ? 0.75 : 0.22, set, house ? 0.98 : 1.15);
        if (look.t === "lot" && look.sale) {
          const post = new THREE.Group();
          const sign = signboard("ПРОДАЁТСЯ", 1.75, 0.5, "#96293b", "#ffffff");
          sign.position.y = 1.05;
          post.add(sign, new Build().cyl(0.05, 0.05, 0.85, 0, 0, -0.04, "#7a5230", 8).mesh());
          post.position.set(2.15, 0, 0.98);
          post.rotation.y = -0.2;
          root.add(post);
          // табличку вколачивают, и она ещё дрожит
          set.tick = () => (post.rotation.z = ring(this.t - set.born - 0.3, 24, 5) * 0.22);
        }
        return { ...set, wide: 6.6, deep: 4.2, top, tilt: 0.2 };
      }
      case "hero": {
        root.add(this.slab(4.4, 3.4, "#7d9f86", "#cfdccf").mesh());
        this.actor(look.hero, 0, 0, 0, set, 1.25);
        return { ...set, wide: 4.4, deep: 3.4, top: 3.2, tilt: 0.16 };
      }
      case "foe": {
        root.add(this.slab(6.2, 3, "#96293b").mesh());
        this.actor(look.hero, -1.55, 0, 0.75, set, 1.05);
        this.actor(look.foe, 1.55, 0, -0.75, set, 1.05);
        return { ...set, wide: 6.2, deep: 3, top: 2.8 };
      }
      case "don": {
        root.add(this.slab(6.2, 3, "#25323f").mesh());
        this.actor(look.hero, -1.5, 0, 0.75, set);
        const don = makePerson({ suit: "#25323f", hat: "#96293b", moustache: true });
        don.position.set(1.5, 0, 0);
        don.scale.setScalar(1.08);
        root.add(don);
        // говорит негромко и чуть покачивает головой
        set.tick = (t) => {
          don.rotation.set(Math.sin(t * 1.7) * 0.03, -0.45 + Math.sin(t * 0.7) * 0.12, 0);
          squash(don, 1 + Math.sin(t * 3.4) * 0.012, 1.08);
        };
        return { ...set, wide: 6.2, deep: 3, top: 3.4 };
      }
      case "wheel": {
        const wheel = makeWheel();
        wheel.group.scale.setScalar(0.62);
        wheel.group.position.z = 0.9;
        root.add(wheel.group);
        this.actor(look.hero, 0, -2.4, 0, set, 0.95);
        let angle = 0;
        set.tick = (t, dt) => {
          const speed = this.thrown ? 16 * Math.exp(-(this.t - this.thrown.at) * 0.35) : 0.6 + this.hold * 6;
          angle += dt * speed;
          wheel.spin(null, 0, angle * 2);
        };
        return { ...set, wide: 5.4, deep: 6.6, top: 2.2, tilt: 0.42 };
      }
      case "dice": {
        root.add(this.slab(6, 4.6, "#5b3b28", "#1e6b54").mesh());
        this.actor(look.hero, 0, -1.15, 0, set, 0.95);
        const dice = Array.from({ length: look.count }, (_, i) => {
          const die = makeDie(i ? "#ffffff" : "#f0cc7a");
          die.scale.setScalar(1.3);
          root.add(die);
          return { die, face: i ? -Math.PI / 2 : Math.PI, x: look.count === 1 ? 0 : i ? 1.15 : -1.15, turn: i ? -0.35 : 0.42 };
        });
        set.tick = (t) => {
          const flight = this.thrown ? this.t - this.thrown.at : -1;
          const k = this.hold;
          dice.forEach(({ die, face, x, turn }, i) => {
            const j = i * 2.3;
            die.visible = flight < 1.1;
            if (flight >= 0) {
              // присели, рванули и улетели за край телефона, к планшету
              const go = Math.max(0, flight - i * 0.05);
              const way = go * (16 + this.thrown!.power * 14) + go * go * 26;
              die.position.set(x * (1 - go * 0.6), 0.66 + way, 1.35 - go * 1.5);
              die.rotation.set(face + go * 19, turn + go * 13, go * 9);
              squash(die, 1 + Math.min(0.35, go * 2), 1.3);
              return;
            }
            const jump = k > 0 ? 0.35 + k * 0.75 : 0;
            die.position.set(x * (1 - k * 0.34) + Math.sin(t * 47 + j) * 0.13 * k, 0.66 + jump + Math.abs(Math.sin(t * 31 + j)) * 0.42 * k, 1.35 + Math.cos(t * 39 + j) * 0.12 * k);
            die.rotation.set(face + (k > 0 ? t * (7 + k * 14) + j : 0), turn + (k > 0 ? t * (5 + k * 9) : 0), k > 0 ? Math.sin(t * 27 + j) * 0.5 : 0);
            squash(die, 1, 1.3 * (k > 0 ? 1 : enter(this.t - set.born - 0.06 * i)));
          });
        };
        return { ...set, wide: 6, deep: 4.6, top: 2.5, tilt: 0.34 };
      }
      case "end": {
        const step = look.place === 0 ? 1.1 : look.place < 3 ? 0.55 : 0.12;
        const color = ["#e6b752", "#c9d1d8", "#c98f63"][look.place] ?? "#dfe5e8";
        const stand = this.slab(5.4, 4, "#7d9f86", "#cfdccf");
        stand.cyl(1.55, 1.75, step, 0, 0, 0, color, 48);
        root.add(stand.mesh());
        this.actor(look.hero, 0, 0, 0, set, 1.25);
        set.root.children[1].position.y = step;
        // победитель радуется, пока не надоест, остальные горюют недолго
        Object.assign(set.actors[0], { feel: look.place < 3 ? "glad" : "sad", from: this.t, lasts: look.place < 3 ? 1e9 : 4 });
        return { ...set, wide: 5.4, deep: 4, top: 3.3 + step, tilt: 0.16 };
      }
    }
  }

  // ---------- кадры ----------

  private wake = () => {
    this.awake = this.t;
    this.start();
  };
  private start() {
    if (this.frame || this.gone || document.hidden) return;
    this.last = performance.now() / 1000;
    this.frame = requestAnimationFrame(this.loop);
  }

  private loop = (ms: number) => {
    this.frame = 0;
    if (this.gone || document.hidden) return;
    const now = ms / 1000;
    const flying = this.green.busy || this.brown.busy || this.bits.busy || this.bill.busy;
    const quick = flying || this.hold > 0 || !!this.party || this.old.length > 0 || this.leaving > 0 || this.t - this.awake < 1.6 || (!!this.thrown && this.t - this.thrown.at < 1.2);
    if (due(quick ? "busy" : "calm", now - this.drawn)) {
      const dt = Math.max(0, Math.min(0.05, now - this.last));
      if (quick) this.judge(now - this.last);
      // не потянул: нас уже выключили
      if (this.gone) return;
      this.last = this.drawn = now;
      this.t += dt;
      this.draw(dt);
    }
    const nothing = !this.set && !this.old.length && !flying;
    if (nothing || (!quick && this.t - this.awake > DOZE)) return;
    this.frame = requestAnimationFrame(this.loop);
  };

  /**
   * Слабый телефон не мучаем: набежало несколько секунд медленных кадров, и дальше живём с картинками.
   * Считаем время, а не кадры: чем хуже дело, тем раньше надо сдаться. Первые кадры не в счёт, на них собираются материалы.
   */
  private judge(gap: number) {
    if (this.sure || ++this.frames < 4 || this.frames > 120) return;
    if (gap > 0.055) this.slow += gap;
    if (this.slow > 3) this.onSlow();
  }

  /** Где сейчас сцена. null — места не дали. */
  private place(dt: number): Box | null {
    const r = this.slot?.isConnected ? this.slot.getBoundingClientRect() : null;
    if (!r || r.height < LOWEST) return null;
    const goal = { x: r.left, y: r.top, w: r.width, h: r.height };
    if (!this.box || Math.abs(this.box.y - goal.y) > innerHeight * 0.6) this.box = goal;
    const k = 1 - Math.exp(-15 * dt);
    for (const side of ["x", "y", "w", "h"] as const) this.box[side] += (goal[side] - this.box[side]) * k;
    return this.box;
  }

  private draw(dt: number) {
    const { t } = this;
    if (this.leaving && t > this.leaving) {
      this.leaving = 0;
      this.slot = null;
      this.drop();
    }
    const [w, h] = [this.el.clientWidth, this.el.clientHeight];
    const box = this.slot ? this.place(dt) : this.box;
    this.renderer.clear();

    const turn = this.spin.to(this.turn + this.lean, dt);
    for (const gone of this.old) gone.set.root.scale.setScalar(Math.max(0.001, 1 - (t - gone.at) / 0.13));
    this.old = this.old.filter((gone) => {
      if (t - gone.at < 0.13) return true;
      dispose(gone.set.root);
      return false;
    });
    const set = this.set ?? this.old[0]?.set;
    if (set && box && w && h) {
      set.tick?.(t, dt);
      set.root.rotation.y = turn + Math.sin(t * 0.6) * 0.05;
      if (set === this.set) set.root.scale.setScalar(this.old.length ? 0.001 : enter(Math.max(0, t - set.born - 0.1)));
      set.actors.forEach((a, i) => {
        const gait = GAITS[a.piece];
        const on = t - a.from;
        if (a.feel && on > a.lasts) a.feel = null;
        strike(a.figure, a.feel ? gait[a.feel](on) : gait.wait(t * 0.8 + i * 1.7), clamp(dt * 14));
      });
      this.aim(set, box, w, h);
      this.renderer.render(this.scene, this.camera);
    }

    if (this.party && t > this.party) {
      this.party = t + 0.09;
      for (let i = 0; i < 3; i++) this.bits.add({ x: Math.random() * w, y: -20, vx: (Math.random() - 0.5) * 120, vy: 60 + Math.random() * 120, g: 170, size: 9 + noise(i + t) * 8 });
    }
    if (this.green.busy || this.brown.busy || this.bits.busy || this.bill.busy) {
      this.bill.tick(dt);
      this.green.tick(dt, h);
      this.brown.tick(dt, h);
      this.bits.tick(dt, h);
      Object.assign(this.flat, { left: 0, right: w, top: 0, bottom: -h });
      this.flat.updateProjectionMatrix();
      this.renderer.clearDepth();
      this.renderer.render(this.air, this.flat);
    }
  }

  private aim(set: Set, box: Box, w: number, h: number) {
    const cam = this.camera;
    const half = Math.tan((FOV * Math.PI) / 360);
    const aspect = box.w / box.h;
    // крайние точки кадра: крыша сверху и передний нижний край плиты
    const high = set.top * Math.cos(set.tilt);
    const low = -0.62 * Math.cos(set.tilt) - (set.deep / 2) * Math.sin(set.tilt);
    const middle = (high + low) / 2 / Math.cos(set.tilt);
    const far = Math.max((high - low) / 2 / half, set.wide / 2 / half / aspect) * 1.03 + set.deep / 2;
    cam.aspect = aspect;
    cam.position.set(0, middle + Math.sin(set.tilt) * far, Math.cos(set.tilt) * far);
    cam.lookAt(0, middle, 0);
    // место на странице — это окно в кадр побольше: всё, что вылетает за него, тоже видно
    cam.setViewOffset(box.w, box.h, -box.x, -box.y, w, h);
  }
}
