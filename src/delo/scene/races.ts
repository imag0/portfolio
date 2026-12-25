import * as THREE from "three";
import { COLORS, HORSES } from "../content";
import type { BetResult, Bets, RaceMove } from "../types";
import { once, show, winners, type Cast, type Show } from "./acts";
import { Build, canvas, clamp, ease, line, mix, noise, out, part, signboard } from "./kit";
import { Confetti, makeBanana, makeCarrot, makeHorse } from "./props";

/**
 * Ипподром «Подкова». Лошади бегут вдоль длинной дорожки, а мир едет им навстречу.
 * Всё вокруг повторяется каждые STEP единиц: пока за столом думают на повороте, гонка бежит по кругу без шва.
 */

const SKY = "#bfe6fa";
const STEP = 12;
const TURN = 44;
const FINISH = 97;
const LANE = 2.05;
const laneZ = (i: number) => (i - 1.5) * LANE;
const HORSE_LOOK: [string, string, string][] = [["#8f5228", "#d7263d", "#2b1c14"], ["#efe8d8", "#1f6fd1", "#b9ab92"], ["#4d3b34", "#e0a100", "#1d1512"], ["#c98a4c", "#16915c", "#6b4020"]];
/** На сколько лошадь впереди середины кадра, если бежит такой по счёту. */
const LEAD = [3.9, 1.9, -0.1, -2.1];

type Crowd = { group: THREE.Group; fans: THREE.Group[] };
let crowd: Crowd | null = null;

const track = once(() => {
  const root = new THREE.Group();
  const from = -3 * STEP;
  const to = 11 * STEP;
  const long = to - from;
  const mid = (from + to) / 2;
  const b = new Build();
  // земля: газон, дорожка, полосы, следы от граблей
  b.box(long, 0.2, 44, mid, -0.32, -6, "#8ccb5e").box(long, 0.2, 8.7, mid, -0.2, 0, "#e2b06a");
  for (let i = 0; i <= 4; i++) b.box(long, 0.04, 0.09, mid, 0.0, (i - 2) * LANE, "#fff6e2");
  for (const z of [-4.35, 4.35]) b.box(long, 0.05, 0.22, mid, 0, z, "#c98f48");
  for (let x = from; x < to; x += STEP) {
    for (let i = 0; i < 9; i++) b.box(0.9 + noise(i) * 0.8, 0.012, 0.05, x + noise(i + 3) * STEP, 0.004, (noise(i + 7) - 0.5) * 7.6, "#cf9a55");
    // поручень
    for (let i = 0; i < 4; i++) b.cyl(0.06, 0.07, 0.75, x + i * 3, 0, 4.85, "#ffffff", 10);
    // трибуна: ступени, задняя стенка, колонны, крыша
    for (let r = 0; r < 5; r++) b.box(STEP, 0.72 * (r + 1), 1.25, x + STEP / 2, -0.1, -8.4 - r * 1.25, r % 2 ? "#f4efe2" : "#ffffff");
    b.box(STEP, 7.2, 0.4, x + STEP / 2, -0.1, -15.1, "#c9414a").box(STEP, 0.7, 7.6, x + STEP / 2, 7.2, -11.4, "#ffffff", { rx: 0.09 }).box(STEP, 0.3, 7.9, x + STEP / 2, 7.85, -11.4, "#c9414a", { rx: 0.09 });
    for (const dx of [0, STEP / 2]) b.cyl(0.13, 0.16, 7.4, x + dx, 0, -8, "#ffffff", 12);
    // зубчатый флажный край крыши
    for (let i = 0; i < 12; i++) b.add(new THREE.ConeGeometry(0.42, 0.7, 3), x + i + 0.5, 6.95, -7.5, ["#d7263d", "#ffd23e", "#1f6fd1"][i % 3], { rx: Math.PI, s: [1, 1, 0.12] });
    // бортик с рекламой, кусты и цветы перед трибуной
    b.box(STEP, 0.95, 0.14, x + STEP / 2, 0, -5.6, "#1f8a55").box(STEP, 0.12, 0.2, x + STEP / 2, 0.92, -5.6, "#ffffff");
    for (let i = 0; i < 8; i++) b.ball(0.42 + noise(i) * 0.14, x + i * 1.5 + 0.7, 0.18, -6.55, "#4f9d4a", { s: [1.3, 1, 1] }).ball(0.12, x + i * 1.5 + 0.4, 0.62, -6.2, ["#ffd23e", "#ff7fa8", "#ffffff"][i % 3]);
    for (let i = 0; i < 5; i++) b.ball(0.4 + noise(i + 5) * 0.2, x + i * 2.4 + 1.2, 0.05, 7.4 + noise(i) * 1.6, "#5fae4c", { s: [1.3, 0.8, 1] });
  }
  b.box(long, 0.1, 0.14, mid, 0.72, 4.85, "#ffffff");
  // стойла на старте
  for (let i = 0; i <= 4; i++) b.rbox(2.9, 0.12, 0.12, 0.05, -0.4, 1.35, (i - 2) * LANE, "#16915c").cyl(0.08, 0.08, 2.9, 1, 0, (i - 2) * LANE, "#16915c", 10).cyl(0.08, 0.08, 1.4, -1.8, 0, (i - 2) * LANE, "#16915c", 10);
  b.rbox(0.16, 0.2, LANE * 4 + 0.3, 0.05, 1, 2.8, 0, "#ffffff");
  // финиш: клетчатая черта и арка
  for (let r = 0; r < 3; r++) for (let i = 0; i < 20; i++) b.box(0.42, 0.03, 0.42, FINISH + (r - 1) * 0.42, 0.012, -4 + i * 0.42, (r + i) % 2 ? "#14161a" : "#ffffff");
  for (const x of [-3.3, 3.3]) b.cyl(0.16, 0.2, 5.2, FINISH + x, 0, -5, "#d7263d", 16).ball(0.28, FINISH + x, 5.35, -5, "#ffd23e");
  root.add(b.mesh());
  const banner = signboard("ФИНИШ", 6.8, 1.35, "#d7263d", "#ffffff", "#ffd23e");
  banner.position.set(FINISH, 4.2, -4.8);
  root.add(banner);
  for (let x = from; x < to; x += STEP) {
    for (const [i, text] of ["РЫБА «ВЧЕРАШНЯЯ»", "ШИНЫ «У ЛЫСОГО»"].entries()) {
      const ad = signboard(text, 5, 0.86, i ? "#1f8a55" : "#ffffff", i ? "#ffffff" : "#14161a", "#ffffff");
      ad.position.set(x + 3 + i * 6, 0.5, -5.42);
      root.add(ad);
    }
  }
  // публика: шляпы, платья, три волны прыгают вразнобой
  const head = new THREE.IcosahedronGeometry(0.24, 1);
  const body = new THREE.CylinderGeometry(0.17, 0.34, 0.72, 9);
  const paints = ["#d7263d", "#1f6fd1", "#ffd23e", "#16915c", "#ff7fa8", "#ffffff", "#7a1f3d", "#ff9d3c", "#4aa7e0"].map((c) => new THREE.Color(c));
  const skins = ["#eab98f", "#d9a072", "#f3cba6", "#a8734a"].map((c) => new THREE.Color(c));
  const seats: [number, number, number, number][] = [];
  for (let m = from; m < to; m += STEP) for (let r = 0; r < 5; r++) for (let i = 0; i < 13; i++) if (noise(r * 31 + i) > 0.16) seats.push([m + i * 0.92 + 0.35 + noise(r * 7 + i) * 0.3, 0.72 * (r + 1) - 0.1, -8.3 - r * 1.25, r * 13 + i]);
  const fans = [0, 1, 2].map((wave) => {
    const mine = seats.filter(([, , , s]) => s % 3 === wave);
    const group = new THREE.Group();
    const heads = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ roughness: 0.8 }), mine.length);
    const bodies = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ roughness: 0.85 }), mine.length);
    const at = new THREE.Matrix4();
    mine.forEach(([x, y, z, s], n) => {
      bodies.setMatrixAt(n, at.makeTranslation(x, y + 0.36, z));
      heads.setMatrixAt(n, at.makeTranslation(x, y + 0.92, z));
      bodies.setColorAt(n, paints[Math.floor(noise(s + 2) * paints.length)]);
      heads.setColorAt(n, skins[Math.floor(noise(s + 5) * skins.length)]);
    });
    heads.frustumCulled = bodies.frustumCulled = false;
    group.add(heads, bodies);
    root.add(group);
    return group;
  });
  crowd = { group: root, fans };
  root.traverse((o) => (o.castShadow = false));
  return root;
});

/** Табличка скакуна на газоне перед дорожкой: номер, имя, шанс и те, кто на него поставил. */
function plate(horse: number, right: string, bets: Bets, cast: Cast) {
  const [w, h] = [3.25, 1.62];
  const color = HORSE_LOOK[horse][1];
  const fans = Object.entries(bets).filter(([, b]) => Number(b.on) === horse);
  const map = canvas(w * 170, h * 170, (c) => {
    const { width: W, height: H } = c.canvas;
    c.beginPath();
    c.roundRect(4, 4, W - 8, H - 8, 30);
    c.fillStyle = "#ffffff";
    c.fill();
    c.lineWidth = 10;
    c.strokeStyle = color;
    c.stroke();
    c.beginPath();
    c.arc(62, H * 0.27, 42, 0, 7);
    c.fillStyle = color;
    c.fill();
    line(c, String(horse + 1), 62, H * 0.28, 66, 60, color === COLORS[2] ? "#14161a" : "#ffffff");
    line(c, HORSES[horse].name.toUpperCase(), (W + 104) / 2, H * 0.28, 72, W - 140, "#14161a");
    const left = fans.length ? W * 0.32 : W;
    if (right) line(c, right, left / 2 + 6, H * 0.7, 104, left - 30, color === COLORS[2] ? "#8a6200" : color);
    const from = right ? left : 22;
    const cols = fans.length > 2 ? 2 : 1;
    const [cw, ch] = [(W - from - 20) / cols, (H * 0.48) / Math.max(1, Math.ceil(fans.length / cols))];
    fans.forEach(([id, bet], i) => {
      const p = cast.get(Number(id));
      const own = COLORS[p?.color ?? 0];
      const [x, y] = [from + (i % cols) * cw, H * 0.48 + Math.floor(i / cols) * ch];
      c.beginPath();
      c.roundRect(x, y, cw - 8, ch - 7, 14);
      c.fillStyle = own;
      c.fill();
      line(c, `${(p?.name ?? "").toUpperCase()} $${bet.stake}`, x + cw / 2 - 4, y + ch / 2 - 3, Math.min(62, ch * 0.72), cw - 30, own === COLORS[2] ? "#14161a" : "#ffffff");
    });
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
  mesh.rotation.x = -0.62;
  mesh.scale.setScalar(0.82);
  mesh.position.set((horse - 1.5) * 2.76, 0.55, 6);
  return mesh;
}

type Field = { group: THREE.Group; world: THREE.Group; horses: ReturnType<typeof makeHorse>[]; plates: THREE.Mesh[]; focus: (x: number) => void; cheer: (t: number, k: number) => void };
function field(cast: Cast, bets: Bets, right: (i: number) => string): Field {
  const group = new THREE.Group();
  const world = new THREE.Group();
  world.add(track());
  group.add(world);
  const horses = HORSE_LOOK.map(([coat, shirt, dark], i) => {
    const h = makeHorse(coat, shirt, i + 1, dark);
    h.group.position.z = laneZ(i);
    h.group.scale.setScalar(1.06);
    group.add(h.group);
    return h;
  });
  const plates = HORSES.map((_, i) => {
    const p = plate(i, right(i), bets, cast);
    group.add(p);
    return p;
  });
  return {
    group, world, horses, plates,
    focus: (x) => (world.position.x = -x),
    cheer: (t, k) => crowd?.fans.forEach((f, i) => (f.position.y = Math.abs(Math.sin(t * (3.2 + k * 4) + i * 1.3)) * (0.06 + k * 0.42))),
  };
}
const setHorse = (f: Field, i: number, x: number) => {
  f.horses[i].group.position.x = x;
};

const EYE: [number, number, number, number] = [7.6, 14.4, -0.5, 9];
const BASE = { veil: 1, back: SKY };

/** Ставки: лошади переминаются в стойлах, на табличках появляются имена. */
function gateShow(cast: Cast, bets: Bets): Show {
  const f = field(cast, bets, (i) => `×${String(HORSES[i].pays).replace(".", ",")}`);
  return show(
    f.group,
    (t) => {
      f.focus(-0.6);
      f.cheer(t, 0);
      f.horses.forEach((h, i) => {
        h.run(t * 2.2 + i * 1.9, 0.1);
        setHorse(f, i, 0.6);
      });
    },
    { eye: EYE, ...BASE },
  );
}

/** На повороте: гонка бежит на месте, пока решают. */
function halfStill(cast: Cast, bets: Bets, order: number[], chances: number[]): Show {
  const f = field(cast, bets, (i) => `${chances[i]}%`);
  return show(
    f.group,
    (t) => {
      const at = TURN + ((t * 9) % STEP);
      f.focus(at);
      f.cheer(t, 0.35);
      f.horses.forEach((h, i) => {
        h.run(t * 15 + i * 1.7, 1);
        setHorse(f, i, LEAD[order.indexOf(i)] + Math.sin(t * 1.1 + i * 2) * 0.22);
      });
    },
    { eye: EYE, ...BASE },
  );
}

/** Первая половина: ворота открываются, и до поворота. */
function startShow(cast: Cast, data: Record<string, unknown>): Show {
  const order = data.order as number[];
  const f = field(cast, data.bets as Bets, (i) => `×${String(HORSES[i].pays).replace(".", ",")}`);
  return show(
    f.group,
    (t, total) => {
      const run = part(t, 0.7, total);
      const at = mix(-0.6, TURN, run * run * (1.6 - 0.6 * run));
      f.focus(at);
      f.cheer(t, 0.25 + run * 0.3);
      f.horses.forEach((h, i) => {
        // к середине дистанции все перемешались, к повороту встали по местам
        const mess = Math.sin(run * 7 + i * 2.3) * 1.9 * Math.sin(run * Math.PI);
        setHorse(f, i, mix(0.6, LEAD[order.indexOf(i)], ease(run)) + mess);
        h.run(at * 1.7 + i * 1.7, clamp((t - 0.6) * 3) * 0.95 + 0.05);
      });
    },
    { eye: EYE, ...BASE },
  );
}

/** Вторая половина: морковки, бананы, рывок и фотофиниш. */
function finishShow(cast: Cast, data: Record<string, unknown>): Show {
  const order = data.order as number[];
  const from = data.from as number[];
  const results = data.results as BetResult[];
  const tricks = (data.tricks as { pid: number; kind: RaceMove; horse: number }[]) ?? [];
  const f = field(cast, data.bets as Bets, () => "");
  const bananas = tricks.filter((x) => x.kind === "banana").map((x, i) => ({ mesh: makeBanana(), horse: x.horse, i }));
  const carrots = tricks.filter((x) => x.kind === "whip").map((x) => ({ mesh: makeCarrot(), horse: x.horse }));
  for (const x of [...bananas, ...carrots]) f.group.add(x.mesh);
  const row = new THREE.Group();
  row.position.set(0, 0, 5.7);
  row.scale.setScalar(0.62);
  f.group.add(row);
  const tally = winners(row, cast, results, 0, 0.95, 3.4);
  const confetti = new Confetti(160);
  f.group.add(confetti.mesh);
  const eye: [number, number, number, number] = [...EYE];
  const cross = [3.4, 2.5, 1.1, -0.6];
  return show(
    f.group,
    (t, total) => {
      const end = total * 0.68;
      const u = part(t, 0, end);
      // последние метры замедлены: фотофиниш
      const run = u < 0.78 ? (u / 0.78) * 0.93 : 0.93 + ((u - 0.78) / 0.22) * 0.07;
      const after = ease(part(t, end, end + 1.5));
      // нос лошади на полтора корпуса впереди её середины
      const at = mix(TURN, FINISH - cross[0] - 1.9, run) + after * 6;
      f.focus(at);
      f.cheer(t, 0.4 + run * 0.6);
      f.horses.forEach((h, i) => {
        const place = order.indexOf(i);
        const mess = (Math.sin(run * 8 + i * 2.1) * 1.5 + Math.sin(run * 15 + i * 4) * 0.5) * Math.sin(Math.min(1, run * 1.03) * Math.PI) ** 0.8;
        let x = mix(LEAD[from.indexOf(i)], cross[place], ease(run)) + mess + after * (1.4 - place * 0.9);
        for (const b of bananas) if (b.horse === i) x -= Math.sin(part(run, 0.2, 0.55) * Math.PI) * 1.5;
        for (const c of carrots) if (c.horse === i) x += Math.sin(part(run, 0.25, 0.7) * Math.PI) * 1.1;
        setHorse(f, i, x);
        h.run(at * 1.7 + i * 1.7, 1 - after * 0.92);
        if (!place && after >= 1) h.group.position.y = Math.abs(Math.sin(t * 6)) * 0.5;
      });
      for (const { mesh, horse, i } of bananas) {
        const k = part(t, 0.5 + i * 0.2, 1.3 + i * 0.2);
        const slip = part(t, 1.3 + i * 0.2, 2.3 + i * 0.2);
        const x = f.horses[horse].group.position.x + 1.7;
        mesh.visible = k > 0 && slip < 1;
        mesh.position.set(mix(x + 5, x, k) - slip * 9, 0.2 + Math.sin(k * Math.PI) * 3.4 + slip * 1.6, mix(6, laneZ(horse), k));
        mesh.rotation.set(0, t * 7, slip * 6);
      }
      for (const { mesh, horse } of carrots) {
        const p = f.horses[horse].group.position;
        mesh.visible = u < 1;
        mesh.position.set(p.x + 2.45, 2.35 + Math.sin(t * 9) * 0.12, p.z);
        mesh.rotation.set(0, 0, -2.2 + Math.sin(t * 9) * 0.25);
      }
      const zoom = ease(part(u, 0.72, 1)) * (1 - after);
      eye[0] = mix(EYE[0], 6.4, zoom);
      eye[1] = mix(EYE[1], 12.6, zoom);
      eye[3] = mix(EYE[3], 7.9, zoom);
      confetti.burst(t - end, 3, 2);
      const k = part(t, total * 0.84, total * 0.84 + 0.35);
      row.visible = k > 0;
      // таблички уступают место тем, кто ставил
      f.plates.forEach((p) => (p.visible = zoom < 0.05 && !after));
      tally(t, out(k));
    },
    { eye, ...BASE },
  );
}

export const raceShow = (cast: Cast, data: Record<string, unknown>) => (data.stage === "half" ? startShow(cast, data) : finishShow(cast, data));
export function raceStill(cast: Cast, stage: "bet" | "half", bets: { pid: number; stake: number; on: string }[], order: number[], chances: number[]): Show {
  const map: Bets = Object.fromEntries(bets.map((b) => [b.pid, { stake: b.stake, on: b.on }]));
  return stage === "bet" ? gateShow(cast, map) : halfStill(cast, map, order, chances);
}
