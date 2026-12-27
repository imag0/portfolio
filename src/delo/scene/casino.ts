import * as THREE from "three";
import { LIFT, diceBack, rouletteBack, total } from "../engine";
import type { BetResult, CasinoGame, PlayingCard } from "../types";
import { actor, closed, colorOf, gain, handProps, once, show, slab, sumBoard, winners, type Cast, type Show } from "./acts";
import { Build, canvas, ease, line, mix, out, part, pop, signboard } from "./kit";
import { makePerson } from "./pieces";
import { Bills, Confetti, bounce, makeChips, makeDie, makeLift, makeWheel, tumble } from "./props";

/** Казино «Мамин кошелёк»: зал с окнами, столы с разметкой и фишки игроков на их местах. */

const WALL = "#f7e8c8";

// ---------- зал ----------

const hall = once(() => {
  const root = new THREE.Group();
  const carpet = canvas(256, 256, (c) => {
    c.fillStyle = "#a8323f";
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = "#c9525a";
    c.lineWidth = 9;
    for (const [x, y] of [[0, 0], [256, 0], [0, 256], [256, 256], [128, 128]]) {
      c.beginPath();
      c.arc(x, y, 74, 0, 7);
      c.stroke();
      c.beginPath();
      c.arc(x, y, 26, 0, 7);
      c.fillStyle = "#e6b04a";
      c.fill();
    }
  });
  carpet.wrapS = carpet.wrapT = THREE.RepeatWrapping;
  carpet.repeat.set(12, 9);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(56, 42), new THREE.MeshStandardMaterial({ map: carpet, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -2.6, 6);
  floor.receiveShadow = true;
  root.add(floor);

  const z = -10.5;
  const b = new Build();
  b.box(56, 16, 0.4, 0, -2.7, z, WALL);
  b.box(56, 2.3, 0.2, 0, -2.7, z + 0.3, "#8f2633").box(56, 0.22, 0.34, 0, -0.45, z + 0.32, "#e0a92a").box(56, 0.3, 0.3, 0, -2.7, z + 0.42, "#e0a92a");
  // окна днём: светло и видно, что на улице хорошо
  for (const x of [-15.4, -7.7, 7.7, 15.4]) {
    b.box(4.4, 7.2, 0.14, x, 0.2, z + 0.24, "#ffffff").box(3.9, 6.7, 0.1, x, 0.45, z + 0.32, "#aadcf5");
    b.ball(0.9, x - 0.7, 1.4, z + 0.36, "#ffffff", { s: [1.3, 0.55, 0.05] }).ball(0.75, x + 0.8, 3.6, z + 0.36, "#ffffff", { s: [1.3, 0.55, 0.05] });
    b.box(0.14, 6.7, 0.12, x, 0.45, z + 0.42, "#ffffff").box(3.9, 0.14, 0.12, x, 3.6, z + 0.42, "#ffffff");
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) b.cyl(0.2, 0.26, 7.8, x + s * (1.65 + i * 0.32), -0.4, z + 0.62 + (i % 2) * 0.12, i % 2 ? "#b32c3c" : "#c93a49", 12);
      b.ring(0.62, 0.09, x + s * 2.1, 1.7, z + 0.75, "#e0a92a", { rx: Math.PI / 2, s: [1, 0.55, 1] });
    }
    b.box(5.6, 0.7, 0.7, x, 7.3, z + 0.6, "#8f2633").box(5.7, 0.14, 0.76, x, 7.2, z + 0.62, "#e0a92a");
  }
  // колонны
  for (const x of [-11.6, -3.9, 3.9, 11.6]) {
    b.spin([[0.72, 0], [0.72, 0.4], [0.54, 0.6], [0.46, 1], [0.42, 9.4], [0.52, 9.6], [0.7, 9.8], [0.7, 10.2]], x, -2.6, z + 0.9, "#fffaf0", {}, 24);
    for (const y of [-1.9, 6.7]) b.cyl(0.55, 0.55, 0.16, x, y, z + 0.9, "#e0a92a", 24);
  }
  // однорукие бандиты вдоль стены
  for (const [i, x] of [-9.7, -5.75, 5.75, 9.7, 13.4, -13.4].entries()) {
    const body = ["#d7263d", "#1f6fd1", "#16915c"][i % 3];
    b.rbox(1.35, 2.5, 1.1, 0.12, x, -2.6, z + 2, body).rbox(1.5, 0.9, 1.0, 0.2, x, -0.2, z + 1.95, "#ffd23e").rbox(1.1, 0.75, 0.1, 0.05, x, -1.15, z + 2.55, "#ffffff");
    for (const s of [-1, 0, 1]) b.ball(0.13, x + s * 0.33, -0.78, z + 2.62, ["#d7263d", "#16915c", "#e0a100"][(i + s + 3) % 3], { s: [1, 1, 0.4] });
    b.cyl(0.05, 0.05, 0.9, x + 0.82, -1.2, z + 2, "#c9d2d8", 10).ball(0.15, x + 0.82, -0.25, z + 2, "#d7263d");
  }
  // люстры
  for (const x of [-7.6, 7.6]) {
    b.cyl(0.05, 0.05, 5, x, 6.2, z + 4, "#e0a92a", 8).ring(1.5, 0.08, x, 6, z + 4, "#e0a92a", { rx: Math.PI / 2 }).ring(0.9, 0.07, x, 6.6, z + 4, "#e0a92a", { rx: Math.PI / 2 });
    for (let i = 0; i < 10; i++) b.ball(0.2, x + Math.cos(i * 0.628) * 1.5, 6.18, z + 4 + Math.sin(i * 0.628) * 1.5, "#fff3c4");
  }
  root.add(b.mesh());
  const name = signboard("МАМИН КОШЕЛЁК", 6.4, 1.15, "#8f2633", "#ffd23e", "#ffd23e");
  name.position.set(0, 5.4, z + 0.8);
  root.add(name);
  root.traverse((o) => (o.castShadow = false));
  return root;
});

const dealer = () => makePerson({ suit: "#7a1f3d", tie: "#ffd23e", moustache: true, hair: "#1f1a17" });

/** Табло джекпота на стене. */
function jackpotSign(sum: number, at: [number, number, number]) {
  const sign = signboard(`ДЖЕКПОТ $${sum}`, 5.4, 1.05, "#14161a", "#ffd23e", "#ffd23e");
  sign.position.set(...at);
  return sign;
}

const FELT = "#1f8a55";
/** Стол: сукно на высоте 0, вокруг деревянный борт с золотым кантом. */
function makeTable(w: number, d: number) {
  const b = new Build();
  slab(b, w + 1.5, d + 1.5, 0.5, 2.3, 0, -0.12, 0, "#6b3518");
  slab(b, w + 1.62, d + 1.62, 0.1, 2.36, 0, -0.28, 0, "#e0a92a");
  slab(b, w + 0.5, d + 0.5, 0.12, 1.9, 0, -0.06, 0, "#8a4a22");
  slab(b, w, d, 0.2, 1.7, 0, 0, 0, FELT);
  b.cyl(1.4, 2.2, 2.1, 0, -2.6, 0, "#6b3518", 28);
  return b.mesh();
}

// ---------- разметка ----------

type Spot = { x: number; z: number; w: number; d: number; text: string; back: string };
const WHEEL_X = -5;
const L = 3.6;
const ROULETTE: Record<string, Spot> = {
  zero: { x: L, z: -1.72, w: 8, d: 1.24, text: "ЗЕРО ×18", back: "#0f6b3f" },
  d1: { x: L - 2.68, z: -0.28, w: 2.62, d: 1.5, text: "1–12", back: "#176f45" },
  d2: { x: L, z: -0.28, w: 2.62, d: 1.5, text: "13–24", back: "#176f45" },
  d3: { x: L + 2.68, z: -0.28, w: 2.62, d: 1.5, text: "25–36", back: "#176f45" },
  red: { x: L - 2.02, z: 1.42, w: 3.94, d: 1.74, text: "КРАСНОЕ", back: "#cf2034" },
  black: { x: L + 2.02, z: 1.42, w: 3.94, d: 1.74, text: "ЧЁРНОЕ", back: "#1a1c20" },
};
const DICE: Record<string, Spot> = {
  low: { x: -4.95, z: 1.3, w: 3.2, d: 2.5, text: "МЕНЬШЕ 7", back: "#1f6fd1" },
  seven: { x: -1.65, z: 1.3, w: 3.2, d: 2.5, text: "РОВНО 7", back: "#cf2034" },
  double: { x: 1.65, z: 1.3, w: 3.2, d: 2.5, text: "ДУБЛЬ", back: "#b87a00" },
  high: { x: 4.95, z: 1.3, w: 3.2, d: 2.5, text: "БОЛЬШЕ 7", back: "#1f6fd1" },
};

/** Сукно с разметкой: одна картинка на все места. */
function layout(spots: Record<string, Spot>) {
  const list = Object.values(spots);
  const x0 = Math.min(...list.map((s) => s.x - s.w / 2)) - 0.06;
  const x1 = Math.max(...list.map((s) => s.x + s.w / 2)) + 0.06;
  const z0 = Math.min(...list.map((s) => s.z - s.d / 2)) - 0.06;
  const z1 = Math.max(...list.map((s) => s.z + s.d / 2)) + 0.06;
  const k = 110;
  const map = canvas(Math.round((x1 - x0) * k), Math.round((z1 - z0) * k), (c) => {
    c.fillStyle = "#fff3cf";
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    for (const s of list) {
      const [x, y] = [(s.x - s.w / 2 - x0) * k, (s.z - s.d / 2 - z0) * k];
      c.fillStyle = s.back;
      c.fillRect(x + 4, y + 4, s.w * k - 8, s.d * k - 8);
      // надпись у ближнего или левого края: фишки ложатся рядом и не закрывают её
      const tall = s.d > 2;
      line(c, s.text, x + s.w * k * (tall ? 0.5 : 0.28), y + s.d * k * (tall ? 0.8 : 0.52), Math.min(92, s.d * k * 0.6), s.w * k * (tall ? 0.86 : 0.5), "#ffffff");
    }
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshStandardMaterial({ map, roughness: 0.9 }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((x0 + x1) / 2, 0.03, (z0 + z1) / 2);
  mesh.receiveShadow = true;
  return mesh;
}

type Bet = { pid: number; stake: number; on: string };
/** Фишки на своих местах. Последняя ставка падает на сукно, остальные уже лежат. */
function chips(group: THREE.Group, cast: Cast, spots: Record<string, Spot>, bets: Bet[]) {
  const list = bets.flatMap((bet) => {
    const s = spots[bet.on];
    if (!s) return [];
    const same = bets.filter((x) => x.on === bet.on);
    const i = same.indexOf(bet);
    const mesh = makeChips(colorOf(cast, bet.pid), bet.stake);
    // на широком месте стопки встают по бокам от надписи, на высоком — над ней
    const x = s.d > 2 ? s.x + (i - (same.length - 1) / 2) * Math.min(1, (s.w - 1) / same.length) : s.x + s.w / 2 - 0.52 - i * Math.min(0.9, (s.w * 0.42) / same.length);
    const z = s.d > 2 ? s.z - s.d * 0.16 : s.z;
    group.add(mesh);
    return [{ mesh, x, z, bet }];
  });
  return (t: number) => list.forEach(({ mesh, x, z }, i) => mesh.position.set(x, 0.05 + i * 0.012 + (i < list.length - 1 ? 0 : 1 - out(part(t, 0, 0.32))) * 2.4, z));
}

/** Места, которые выиграли, загораются. */
function glow(group: THREE.Group, spots: Record<string, Spot>, won: string[]) {
  const list = won.flatMap((id) => {
    const s = spots[id];
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.d), new THREE.MeshBasicMaterial({ color: "#fff27a", transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(s.x, 0.06, s.z);
    group.add(mesh);
    return [mesh];
  });
  return (t: number, k: number) => list.forEach((m) => (m.material.opacity = k * (0.38 + Math.sin(t * 9) * 0.2)));
}

/** Сцена в зале: сам зал, стол и крупье. */
function room(w: number, d: number, jackpot: number, sign: [number, number, number] = [0, 3.95, -9.5]) {
  const group = new THREE.Group();
  group.add(hall(), makeTable(w, d));
  if (jackpot) group.add(jackpotSign(jackpot, sign));
  const man = dealer();
  man.scale.setScalar(1.5);
  group.add(man);
  return { group, man };
}

/** Джекпот сорван: дождь из купюр и табличка во весь зал. */
function jackpotFall(group: THREE.Group, results: BetResult[]) {
  const sum = results.reduce((n, r) => n + (r.jack ?? 0), 0);
  if (!sum) return null;
  const bills = new Bills(80, 1.1);
  const board = signboard("ДЖЕКПОТ!", 6, 1.7, "#d7263d", "#ffd23e", "#ffd23e");
  group.add(bills.mesh, board);
  return (t: number, k: number) => {
    bills.mesh.visible = board.visible = k > 0;
    bills.rain(t, 16, 10);
    board.scale.setScalar(Math.max(0.001, pop(k)) * (1 + Math.sin(t * 8) * 0.04));
    board.position.set(0, 6.5, -2.5);
  };
}

// ---------- рулетка ----------

type Eye = [number, number, number, number];
const CLOSE: Eye = [8.4, 6.6, 0.1, 5.4];
const FULL: Eye = [9.2, 11.4, 0.1, 9.7];

function rouletteTable(cast: Cast, bets: Bet[], jackpot: number) {
  const { group, man } = room(17.4, 7.4, jackpot, [5.2, 1.5, -5.6]);
  const world = new THREE.Group();
  world.add(group);
  const wheel = makeWheel();
  wheel.group.scale.setScalar(0.92);
  wheel.group.position.set(WHEEL_X, 0, 0.1);
  man.position.set(0.1, -1.5, -5.1);
  group.add(wheel.group, layout(ROULETTE));
  return { world, group, wheel, drop: chips(group, cast, ROULETTE, bets) };
}

export function rouletteStill(cast: Cast, bets: Bet[], jackpot: number): Show {
  const { world, wheel, drop } = rouletteTable(cast, bets, jackpot);
  return show(
    world,
    (t) => {
      wheel.spin(null, 0, t);
      drop(t + (bets.length ? 0 : 9));
    },
    { eye: FULL, veil: 1, back: WALL },
  );
}

export function rouletteShow(cast: Cast, data: Record<string, unknown>): Show {
  const n = Number(data.n);
  const results = (data.results as BetResult[]) ?? [];
  const { world, group, wheel, drop } = rouletteTable(cast, results, 0);
  const lit = glow(group, ROULETTE, Object.keys(ROULETTE).filter((on) => rouletteBack(on, n) > 0));
  const line3 = new THREE.Group();
  line3.position.set(L - 0.9, 0, 2.4);
  line3.scale.setScalar(0.66);
  line3.visible = false;
  group.add(line3);
  const cheer = winners(line3, cast, results, 1.4, 0.95, 2.9);
  const fall = jackpotFall(group, results);
  const eye: Eye = [...FULL];
  return show(
    world,
    (t, total) => {
      wheel.spin(n, part(t, 0, total * 0.66), t);
      drop(9);
      // камера ныряет к колесу, а когда шарик лёг, возвращается к столу
      const near = ease(part(t, 0.1, 0.9)) * (1 - ease(part(t, total * 0.68, total * 0.76)));
      eye.forEach((_, i) => (eye[i] = mix(FULL[i], CLOSE[i], near)));
      world.position.x = -WHEEL_X * near;
      const k = part(t, total * 0.74, total * 0.74 + 0.4);
      lit(t, k);
      line3.visible = k > 0;
      cheer(t, k);
      fall?.(t, k);
    },
    { eye, veil: 1, back: WALL },
  );
}

// ---------- кости и «очко» ----------

const LOW: Eye = [6.2, 12, 1.1, 8.8];

/** Стол ждёт: крупье за ним, фишки на сукне, у карт свои хозяева. */
export function tableStill(cast: Cast, game: CasinoGame | null, bets: Bet[], hands: Record<number, PlayingCard[]>, totals: Record<number, number>, jackpot: number): Show {
  const { group, man } = room(15, 7.6, jackpot);
  const moves: ((t: number) => void)[] = [];
  man.position.set(0, -1.5, -5.2);
  if (game === "dice") {
    group.add(layout(DICE));
    const drop = chips(group, cast, DICE, bets);
    const dice = [2, 5].map((value, i) => {
      const die = makeDie("#d7263d", "#ffffff");
      group.add(die);
      return { die, value, i };
    });
    moves.push((t) => {
      drop(t);
      dice.forEach(({ die, value, i }) => {
        tumble(die, value, 1, 0, 0.4 - i);
        die.position.set(i * 1.5 - 0.75, 0.52, -1.7);
      });
    });
  } else {
    const gap = Math.min(3.5, 13 / Math.max(1, bets.length));
    bets.forEach((bet, i) => {
      const x = (i - (bets.length - 1) / 2) * gap;
      const who = actor(cast.get(bet.pid), 0.95);
      who.group.position.set(x, 0, 0);
      const stack = makeChips(colorOf(cast, bet.pid), bet.stake);
      stack.position.set(x + 1.15, 0.02, 1.3);
      group.add(who.group, stack);
      const cards = hands[bet.pid] ?? [];
      if (cards.length) {
        // против крупье играют в открытую: весь стол видит, кто что вытянул
        const lay = handProps(group, x, "#ffffff", undefined, cards, 0.74);
        lay(9);
        group.add(sumBoard(x, totals[bet.pid]));
      }
      moves.push((t) => who.play("wait", t + i));
    });
    const high = new THREE.Group();
    high.position.set(0, 2.9, -4.5);
    group.add(high);
    const bank = hands[-1] ?? [];
    if (bank.length) {
      handProps(high, -0.55, "#ffffff", undefined, bank, 0.8)(9);
      closed(high, 0.55, 1, 0.8);
    }
  }
  return show(group, (t) => moves.forEach((m) => m(t)), { eye: LOW, veil: 1, back: WALL });
}

/** Развязка за общим столом: кости или «очко». */
export function casinoShow(cast: Cast, data: Record<string, unknown>): Show {
  const results = data.results as BetResult[];
  const { group, man } = room(15, 7.6, 0);
  man.position.set(0, -1.5, -5.2);
  const won = results.some((r) => gain(r) > 0);
  const bills = new Bills(34, 0.9);
  if (won) group.add(bills.mesh);
  const fall = jackpotFall(group, results);
  const moves: ((t: number, k: number) => void)[] = [];
  let open = 0.5;
  if (data.game === "dice") {
    const roll = data.dice as [number, number];
    const wild = 0.5 + Number(data.power ?? 0.6) * 0.9;
    group.add(layout(DICE));
    const drop = chips(group, cast, DICE, results);
    const lit = glow(group, DICE, Object.keys(DICE).filter((on) => diceBack(on, roll) > 0));
    // кости летят от зрителя через весь стол и отскакивают к середине
    const dice = roll.map((value, i) => {
      const die = makeDie("#d7263d", "#ffffff");
      die.scale.setScalar(1.35);
      group.add(die);
      return { die, value, i };
    });
    open = 0.46;
    const row = new THREE.Group();
    row.position.set(0, 0, 4.2);
    row.scale.setScalar(0.72);
    group.add(row);
    const cheer = winners(row, cast, results, 0, 0.95, 3.4);
    moves.push((t, k) => {
      drop(9);
      lit(t, k);
      row.visible = k > 0;
      cheer(t, k);
      dice.forEach(({ die, value, i }) => {
        const p = part(t, i * 0.1, 1.5 + i * 0.1);
        const go = out(p);
        die.position.set(mix(6.5 - i * 1.4, i * 1.9 - 0.95, go), 0.72 + bounce(p) * 3.4 * wild, mix(7.5, -1.9, go) - Math.sin(p * Math.PI) * 1.4 * wild);
        tumble(die, value, p, i * 9 + value, 0.35 - i * 0.5);
      });
    });
  } else {
    const hands = data.hands as Record<string, PlayingCard[]>;
    const gap = Math.min(3.5, 13 / Math.max(1, results.length));
    const cheer = winners(group, cast, results, 0, 0.92, gap);
    results.forEach((r, i) => {
      const x = (i - (results.length - 1) / 2) * gap;
      const hand = handProps(group, x, "#ffffff", undefined, hands[r.pid], 0.74, "open");
      const stack = makeChips(colorOf(cast, r.pid), r.stake);
      stack.position.set(x + 1.3, 0.02, 1.2);
      const sum = sumBoard(x, total(hands[r.pid]));
      group.add(stack, sum);
      moves.push((t, k) => {
        hand(t);
        sum.visible = t > 0.9;
        // проигранные фишки уезжают к крупье
        if (gain(r) < 0) stack.position.set(mix(x + 1.3, (i - 1.5) * 0.95, ease(k)), 0.02, mix(1.2, -4.4, ease(k)));
      });
    });
    const high = new THREE.Group();
    high.position.set(0, 3.1, -4.6);
    group.add(high);
    const bank = handProps(high, 0, "#ffffff", undefined, data.dealer as PlayingCard[], 1);
    const mark = sumBoard(0, total(data.dealer as PlayingCard[]), 3.3);
    mark.position.y = -0.1;
    high.add(mark);
    moves.push((t, k) => {
      mark.visible = t > 1.5;
      bank(t - 0.5);
      cheer(t, k);
    });
  }
  return show(
    group,
    (t, total) => {
      const k = part(t, total * open, total * open + 0.4);
      moves.forEach((m) => m(t, k));
      if (won) bills.rain(t - total * open);
      bills.mesh.visible = k > 0;
      man.position.y = -1.5 + (won ? 0 : Math.abs(Math.sin(t * 6)) * 0.15 * k);
      fall?.(t, k);
    },
    { eye: LOW, veil: 1, back: WALL },
  );
}

// ---------- лифт ----------

/** Лифт: на записи он едет или падает, между записями висит и ждёт решения. */
export function liftShow(cast: Cast, riders: number[], level: number, data?: Record<string, unknown>): Show {
  const group = new THREE.Group();
  const { group: shaft, cabin, rope, back } = makeLift();
  shaft.position.y = 0.4;
  group.add(hall(), shaft);
  const crash = !!data?.crash;
  const over = !!data?.over;
  const left = (data?.left as number[] | undefined) ?? [];
  const gap = Math.min(1.7, 4.4 / Math.max(1, riders.length));
  const people = riders.map((id, i) => {
    const who = actor(cast.get(id), 0.95);
    who.group.position.set((i - (riders.length - 1) / 2) * gap, 0, 0.1);
    cabin.add(who.group);
    return who;
  });
  const gone = left.map((id, i) => {
    const who = actor(cast.get(id), 0.95);
    group.add(who.group);
    return { who, i };
  });
  const floor = signboard(crash ? "ОЙ" : `×${String(LIFT[level]).replace(".", ",")}`, 2.6, 1.15, crash ? "#c01f33" : "#14161a", "#ffd23e", "#ffd23e");
  floor.position.set(-5, 3.6, 0);
  group.add(floor);
  const dust = new Confetti(90);
  if (crash) group.add(dust.mesh);
  return show(
    group,
    (t, total) => {
      const ride = data && !over ? ease(part(t, 0.15, 1.4)) : 1;
      const fall = crash ? part(t, total * 0.4, total * 0.4 + 0.42) ** 2 : 0;
      cabin.position.y = crash ? 0.9 + Math.sin(Math.min(t, total * 0.4) * 22) * 0.05 - fall * 3.2 : Math.sin(t * 1.4) * 0.05;
      cabin.rotation.z = crash ? fall * 0.16 : Math.sin(t * 1.1) * 0.012;
      rope.visible = !crash || fall <= 0;
      // едет не кабина, а стена за ней: камера всегда видит пассажиров
      back.position.y = data && !over ? -((1 - ride) * -4.5) % 1.5 : 0;
      people.forEach((who, i) => {
        const g = who.group;
        who.play(crash ? "sad" : over ? "glad" : "wait", t + i);
        g.position.y = crash ? fall * (1 - fall) * 5 : 0;
        g.rotation.z = crash ? Math.sin(t * 30 + i) * 0.08 * (fall < 1 ? 1 : 0) : 0;
        g.rotation.x = crash && fall >= 1 ? -1.1 : 0;
      });
      gone.forEach(({ who, i }) => {
        const k = out(part(t, 0.1, 0.9));
        who.group.position.set(mix(2.4, 5.1 + i * 1.5, k), 0, 1.2 + i * 0.4);
        who.group.rotation.y = k < 1 ? 1 : -0.3;
        who.play(k < 1 ? "run" : "glad", t + i);
      });
      floor.scale.setScalar(data && !crash ? 0.7 + 0.3 * pop(part(t, 1.1, 1.5)) : 1 + Math.sin(t * 5) * 0.02);
      dust.burst(t - total * 0.4 - 0.4, 0, -1);
    },
    { eye: [4.4, 13.5, 2.1, 7.6], veil: 1, back: WALL },
  );
}
