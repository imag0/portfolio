import * as THREE from "three";
import { COLORS, type PieceId } from "../content";
import { scoreText } from "../engine";
import type { Log, PlayingCard } from "../types";
import type { PublicPlayer, Scene } from "../view";
import { Build, signboard, ease, mix, noise, out, part, pop } from "./kit";
import { makePerson, makePiece, makeStand } from "./pieces";
import { Bills, Confetti, bounce, makeBag, makeBoxers, makeCard, makeCoin, makeDie, makeGavel, makeGrid, makeHand, makeHorse, makeTrousers, makeWheel, tumble } from "./props";

/** Крупный план: сцена, которая разыгрывается поверх города. update получает время от начала в секундах. */
export type Show = {
  group: THREE.Group;
  update: (t: number, total: number) => void;
  /** камера: высота, отдаление, куда смотреть по высоте */
  eye?: [number, number, number];
  /** насколько приглушён город */
  veil?: number;
  table?: boolean;
};

export type Cast = Map<number, PublicPlayer>;

const actor = (p: PublicPlayer | undefined, scale = 1) => {
  const group = new THREE.Group();
  const color = COLORS[p?.color ?? 0];
  const body = makePiece((p?.piece ?? "duck") as PieceId, color);
  body.position.y = 0.18;
  group.add(makeStand(color), body);
  group.scale.setScalar(scale);
  return { group, body };
};

const show = (group: THREE.Group, update: Show["update"], more: Partial<Show> = {}): Show => ({ group, update, ...more });
const colorOf = (cast: Cast, id: number) => COLORS[cast.get(id)?.color ?? 0];

// ---------- кубики ----------

export function rollShow(dice: number[], power: number): Show {
  const group = new THREE.Group();
  const list = dice.map((value, i) => {
    const die = makeDie();
    die.scale.setScalar(2.3);
    group.add(die);
    return { die, value, side: i - (dice.length - 1) / 2, late: i * 0.07 };
  });
  return show(
    group,
    (t) => {
      for (const { die, value, side, late } of list) {
        const k = part(t, late, 1.2 + late);
        const from = side || 0.35;
        const wild = 0.6 + power * 0.9;
        die.position.set(side * 3 + (1 - out(k)) * (7 + 3 * wild) * from, 1.15 + bounce(k) * 5 * wild, 0.2 - (1 - out(k)) * 3 * wild + side * 0.15);
        tumble(die, value, k, side * 9 + value, side * 0.22);
      }
    },
    { eye: [10.5, 6.2, 0.4], veil: 0.55, table: true },
  );
}

// ---------- разборки ----------

type Players = { a: number; b: number };
const pair = (cast: Cast, group: THREE.Group, { a, b }: Players, x = 4.4) => {
  const left = actor(cast.get(a), 1.35);
  const right = actor(cast.get(b), 1.35);
  left.group.position.set(-x, 0, 0);
  right.group.position.set(x, 0, 0);
  left.group.rotation.y = 0.7;
  right.group.rotation.y = -0.7;
  group.add(left.group, right.group);
  return { left, right };
};

export function duelShow(cast: Cast, data: Players): Show {
  const group = new THREE.Group();
  const { left, right } = pair(cast, group, data);
  const spark = new Confetti(60);
  group.add(spark.mesh);
  return show(
    group,
    (t) => {
      const come = out(part(t, 0, 0.45));
      const hit = part(t, 0.5, 0.75);
      const back = ease(part(t, 0.75, 1.3));
      const x = mix(mix(9, 3.4, come), mix(1.15, 3, back), ease(hit));
      left.group.position.set(-x, Math.sin(hit * Math.PI) * 0.7, 0);
      right.group.position.set(x, Math.sin(hit * Math.PI) * 0.7, 0);
      left.group.rotation.set(0, 0.9, Math.sin(hit * Math.PI) * -0.25);
      right.group.rotation.set(0, -0.9, Math.sin(hit * Math.PI) * 0.25);
      spark.burst(t - 0.72, 0, 1.4);
    },
    { eye: [3.4, 11, 1.7], veil: 0.72, table: true },
  );
}

type Rolls = Record<string, [number, number]>;
type HandsOf = Record<string, PlayingCard[]>;

/** Реквизит одной руки: кубики или карты перед участником. */
function handProps(group: THREE.Group, x: number, color: string, rolls?: [number, number], cards?: PlayingCard[], scale = 1) {
  if (rolls) {
    const dice = rolls.map((value, i) => {
      const die = makeDie(color, color === COLORS[2] ? "#14161a" : "#ffffff");
      die.scale.setScalar(1.15 * scale);
      group.add(die);
      return { die, value, i };
    });
    return (t: number) => {
      for (const { die, value, i } of dice) {
        const k = part(t, i * 0.08, 1.1);
        die.position.set(x + (i - 0.5) * 1.42 * scale, 0.58 * scale + bounce(k) * 3, 1.9 + (1 - out(k)) * 3);
        tumble(die, value, k, i * 5 + x * 3 + value, i * 0.3);
      }
    };
  }
  if (cards) {
    const list = cards.map((card, i) => {
      const mesh = makeCard(card);
      mesh.scale.setScalar(1.1 * scale);
      group.add(mesh);
      return { mesh, i };
    });
    return (t: number) => {
      for (const { mesh, i } of list) {
        const k = out(part(t, i * 0.12, 0.5 + i * 0.12));
        const spread = Math.min(0.82, 2.6 / cards.length) * scale;
        mesh.position.set(x + (i - (cards.length - 1) / 2) * spread, 1.05 * scale + (1 - k) * 3, 2.1 + i * 0.05);
        mesh.rotation.set(-0.35, (1 - k) * Math.PI, (i - (cards.length - 1) / 2) * -0.06);
      }
    };
  }
  return () => {};
}

/** Табличка с результатом игры на скорость. */
function scoreProp(group: THREE.Group, x: number, color: string, text: string, scale = 1) {
  const board = signboard(text, 1.1 + text.length * 0.42, 1.5, "#ffffff", "#14161a", color);
  group.add(board);
  return (t: number) => {
    const k = pop(part(t, 0.25, 0.7));
    board.scale.setScalar(Math.max(0.01, k) * scale * 0.86);
    board.position.set(x, 1.1 * scale, 2.1);
    board.rotation.x = -0.3;
  };
}

export function winShow(cast: Cast, data: Record<string, unknown>, finish: boolean): Show {
  const group = new THREE.Group();
  const game = data.game as string;
  const rolls = data.rolls as Rolls | undefined;
  const hands = data.hands as HandsOf | undefined;
  const winner = finish ? (data.winner as number) : null;
  const confetti = new Confetti();
  const moves: ((t: number, total: number) => void)[] = [];
  if (finish) group.add(confetti.mesh);

  // общая заварушка: все в ряд
  if (data.brawl) {
    const picks = data.picks as Record<string, string> | undefined;
    const scores = data.scores as Record<string, number> | undefined;
    const ids = Object.keys(rolls ?? hands ?? picks ?? scores ?? {}).map(Number);
    if (winner !== null && !ids.includes(winner)) ids.push(winner);
    const gap = Math.min(3.6, 11 / ids.length);
    const scale = ids.length > 2 ? 0.74 : 0.95;
    ids.forEach((id, i) => {
      const x = (i - (ids.length - 1) / 2) * gap;
      const who = actor(cast.get(id), 1.05);
      group.add(who.group);
      moves.push(handProps(group, x, colorOf(cast, id), rolls?.[id], hands?.[id], scale));
      if (scores) moves.push(scoreProp(group, x, colorOf(cast, id), scoreText(game, scores[id]), scale));
      const left = data.left as number[] | undefined;
      moves.push((t, total) => {
        const end = part(t, total * 0.5, total * 0.5 + 0.5);
        const good = winner === null ? !!left?.includes(id) : id === winner;
        who.group.position.set(x, good ? Math.abs(Math.sin(end * Math.PI * 2)) * 0.9 : 0, -0.6);
        who.group.rotation.x = good ? 0 : -ease(end) * 1.35;
        if (id === winner) confetti.burst(t - total * 0.5, x);
      });
    });
    if (game === "coin") {
      const coin = makeCoin();
      group.add(coin);
      moves.push((t) => flip(coin, t, data.side === "heads", 0, 3.6));
    }
    return show(group, (t, total) => moves.forEach((m) => m(t, total)), { eye: [6, 12, 1.2], veil: 0.76, table: true });
  }

  const a = data.a as number;
  const b = data.b as number;
  const { left, right } = pair(cast, group, { a, b });
  if (game === "dice" || game === "ochko") {
    moves.push(handProps(group, -2.35, colorOf(cast, a), rolls?.[a], hands?.[a]), handProps(group, 2.35, colorOf(cast, b), rolls?.[b], hands?.[b]));
  } else if (game === "tap" || game === "quick") {
    const scores = data.scores as Record<string, number>;
    moves.push(scoreProp(group, -2.35, colorOf(cast, a), scoreText(game, scores[a])), scoreProp(group, 2.35, colorOf(cast, b), scoreText(game, scores[b])));
  } else if (game === "coin") {
    const coin = makeCoin();
    group.add(coin);
    moves.push((t) => flip(coin, t, data.side === "heads", 0, 1.9));
  } else if (game === "rps") {
    const picks = data.picks as Record<string, "rock" | "scissors" | "paper">;
    const l = makeHand(picks[a], colorOf(cast, a));
    const r = makeHand(picks[b], colorOf(cast, b));
    group.add(l, r);
    moves.push((t) => {
      const shake = t < 0.9 ? Math.abs(Math.sin(t * 7)) * 0.6 : 0;
      const k = out(part(t, 0.8, 1.1));
      l.position.set(mix(-2.6, -0.95, k), 2.1 + shake, 1.8);
      r.position.set(mix(2.6, 0.95, k), 2.1 + shake, 1.8);
      r.rotation.set(0, Math.PI, 0);
      l.scale.setScalar(1.05);
      r.scale.setScalar(1.05);
    });
  } else if (game === "ttt") {
    const grid = makeGrid();
    grid.group.rotation.x = 0.35;
    grid.group.position.set(0, 1.1, 0.8);
    grid.group.scale.setScalar(0.95);
    grid.set(String(data.board), [colorOf(cast, a), colorOf(cast, b)]);
    group.add(grid.group);
  } else {
    // армрестлинг: две руки сцеплены над столом
    const l = makeHand("rock", colorOf(cast, a));
    const r = makeHand("rock", colorOf(cast, b));
    group.add(l, r);
    moves.push((t, total) => {
      const fall = ease(part(t, total * 0.3, total * 0.5)) * (winner === a ? 1 : -1);
      const angle = Math.sin(t * 9) * 0.06 * (1 - Math.abs(fall)) + fall * 1.1;
      l.position.set(-0.25 + Math.sin(angle) * 1.6, 0.9 + Math.cos(angle) * 1.1, 1.8);
      r.position.set(0.25 + Math.sin(angle) * 1.6, 0.9 + Math.cos(angle) * 1.1, 1.95);
      l.rotation.z = 0.75 - angle * 0.6;
      r.rotation.set(0, Math.PI, 0.75 + angle * 0.6);
    });
  }
  moves.push((t, total) => {
    if (winner === null) return;
    const end = part(t, total * 0.55, total * 0.55 + 0.6);
    for (const [who, id, side] of [[left, a, -1], [right, b, 1]] as const) {
      const good = id === winner;
      who.group.position.y = good ? Math.abs(Math.sin(end * Math.PI * 2)) * 1 : 0;
      who.group.rotation.set(good ? 0 : -ease(end) * 1.4, -side * 0.7, 0);
    }
    confetti.burst(t - total * 0.55, winner === a ? -4.4 : 4.4);
  });
  return show(group, (t, total) => moves.forEach((m) => m(t, total)), { eye: [4.6, 12.2, 1.5], veil: 0.78, table: true });
}

function flip(coin: THREE.Object3D, t: number, heads: boolean, x: number, y: number) {
  const k = part(t, 0, 1.5);
  coin.position.set(x, y + Math.sin(k * Math.PI) * 3, 1.4);
  coin.rotation.x = (1 - out(k)) * -34 + (heads ? 0 : Math.PI);
}

export function brawlShow(cast: Cast): Show {
  const group = new THREE.Group();
  const all = [...cast.values()].map((p) => actor(p, 1.2));
  all.forEach((x) => group.add(x.group));
  const bag = makeBag();
  bag.scale.setScalar(1.5);
  group.add(bag);
  const dust = new Confetti(80);
  group.add(dust.mesh);
  return show(
    group,
    (t) => {
      bag.position.y = Math.abs(Math.sin(t * 5)) * 0.25;
      all.forEach(({ group: g }, i) => {
        const a = (i / all.length) * Math.PI * 2 + 0.5 + t * 1.4;
        const r = mix(8, 2.9, out(part(t, 0, 0.7)));
        g.position.set(Math.cos(a) * r, Math.abs(Math.sin(t * 7 + i)) * 0.5, Math.sin(a) * r * 0.6);
        g.rotation.y = -a - Math.PI / 2 + Math.PI;
      });
      dust.burst(t - 0.7, 0, 1);
    },
    { eye: [6.5, 11, 1.3], veil: 0.72, table: true },
  );
}

// ---------- казино ----------

const dealer = () => makePerson({ suit: "#7a1f3d", tie: "#ffd23e", moustache: true, hair: "#1f1a17" });

export function rouletteShow(n: number | null): Show {
  const group = new THREE.Group();
  const wheel = makeWheel();
  group.add(wheel.group);
  return show(group, (t, total) => wheel.spin(n, n === null ? 0 : part(t, 0, total * 0.72), t), { eye: [8.6, 6.6, 0.1], veil: 0.8 });
}

export function casinoShow(cast: Cast, pid: number, data: Record<string, unknown>): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(pid), 1.2);
  who.group.position.set(-4.3, 0, 0.4);
  who.group.rotation.y = 0.6;
  const man = dealer();
  man.scale.setScalar(1.3);
  man.position.set(4.3, 0, 0);
  man.rotation.y = -0.5;
  group.add(who.group, man);
  const won = Number(data.back) > Number(data.stake);
  const bills = new Bills(60, 0.9);
  if (won) group.add(bills.mesh);
  const moves = [
    data.game === "dice" ? handProps(group, 0, "#ffffff", data.dice as [number, number], undefined, 1.5) : handProps(group, -2.1, "#ffffff", undefined, data.mine as PlayingCard[]),
    data.game === "ochko" ? handProps(group, 2.1, "#ffffff", undefined, data.dealer as PlayingCard[]) : () => {},
  ];
  return show(
    group,
    (t, total) => {
      moves.forEach((m) => m(t));
      const k = part(t, total * 0.5, total * 0.5 + 0.5);
      who.group.rotation.x = won ? 0 : -ease(k) * 0.5;
      who.group.position.y = won ? Math.abs(Math.sin(k * Math.PI * 2)) * 0.8 : 0;
      if (won) bills.rain(t - total * 0.45);
    },
    { eye: [4.6, 12, 1.5], veil: 0.78, table: true },
  );
}

// ---------- ипподром ----------

const HORSE_LOOK: [string, string][] = [["#8a4f27", "#d7263d"], ["#e9e2d2", "#1f6fd1"], ["#4a3a34", "#ffd23e"], ["#c79055", "#16915c"]];

export function raceShow(order: number[] | null): Show {
  const group = new THREE.Group();
  const ground = new Build().box(60, 0.1, 9.4, 0, -0.1, 0, "#dcb274");
  for (let i = 0; i <= 4; i++) ground.box(60, 0.02, 0.08, 0, 0, -4.4 + i * 2.2, "#ffffff");
  ground.box(60, 0.9, 0.12, 0, 0, -4.9, "#ffffff").box(60, 0.5, 6, 0, -0.45, -8, "#8fc766");
  for (let i = 0; i < 30; i++) ground.ball(0.7 + noise(i) * 0.4, -29 + i * 2, 0.6, -7.4 - noise(i + 2) * 2, "#4f9d4a");
  const scenery = ground.mesh();
  const line = new Build().box(0.5, 0.03, 9, 0, 0, 0, "#ffffff");
  for (let i = 0; i < 12; i++) line.box(0.25, 0.04, 0.37, i % 2 ? 0.13 : -0.13, 0.01, -4.3 + i * 0.75, "#14161a");
  for (const z of [-4.7, 4.7]) line.cyl(0.08, 0.08, 3.4, 0, 0, z, "#d7263d", 10);
  const finish = line.mesh();
  group.add(scenery, finish);
  const horses = HORSE_LOOK.map(([coat, shirt], i) => {
    const h = makeHorse(coat, shirt);
    h.group.position.z = -3.3 + i * 2.2;
    group.add(h.group);
    return h;
  });
  return show(
    group,
    (t, total) => {
      const run = order ? part(t, 0.5, total * 0.8) : 0;
      scenery.position.x = -((run * 34) % 2) - (order ? 0 : 0);
      finish.position.x = order ? mix(40, 5.2, run) : 40;
      horses.forEach((h, i) => {
        const place = order ? order.indexOf(i) : 0;
        const end = 4.6 - place * 2.1;
        const wander = Math.sin(run * 9 + i * 2.1) * 2.1 * (1 - run) + Math.sin(run * 5 + i) * 1.1 * (1 - run);
        h.group.position.x = order ? mix(-5, end, ease(run)) + wander : -4;
        const gallop = order && run < 1 ? 1 : 0;
        h.run(t * 17 + i, gallop);
        h.group.position.y = gallop * Math.abs(Math.sin(t * 17 + i)) * 0.22 + (order && place === 0 && run >= 1 ? Math.abs(Math.sin(t * 6)) * 0.7 : 0);
        h.group.rotation.z = gallop * Math.sin(t * 17 + i) * 0.06;
      });
    },
    { eye: [8.4, 13, 0.9], veil: 0.9 },
  );
}

// ---------- беды и радости ----------

export function raidShow(cast: Cast, pid: number, amount: number): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(pid), 1.5);
  group.add(who.group);
  const agents = [-1, 1].map((side) => {
    const man = makePerson({ suit: "#1d2f45", tie: "#c9d3dc", hat: "#c9d3dc", back: "ФБР" });
    man.scale.setScalar(1.35);
    group.add(man);
    return { man, side };
  });
  const light = new Build().box(3.4, 1.6, 1.7, 0, 0.3, 0, "#1f2329").box(2.4, 1.0, 1.5, -0.2, 1.8, 0, "#2b323a").box(0.9, 0.7, 1.55, 0.7, 1.9, 0, "#9cc3d8").cyl(0.42, 0.42, 0.3, -1.1, 0.0, 0.8, "#111111", 18, { rx: Math.PI / 2 }).cyl(0.42, 0.42, 0.3, 1.1, 0.0, 0.8, "#111111", 18, { rx: Math.PI / 2 }).mesh();
  const lamps = ["#ff2a3d", "#2a6bff"].map((color, i) => {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.35, 0.5), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    lamp.position.set(-0.55 + i * 0.7, 3.0, 0);
    light.add(lamp);
    return lamp;
  });
  group.add(light);
  const bag = makeBag("ФБР");
  bag.scale.setScalar(1.25);
  group.add(bag);
  const bills = new Bills(amount ? Math.min(70, 18 + Math.round(amount / 20)) : 0 || 1, 0.85);
  if (amount) group.add(bills.mesh);
  return show(
    group,
    (t, total) => {
      const come = out(part(t, 0, 0.6));
      light.position.set(mix(16, 5.4, come), 0, -2.6);
      lamps.forEach((lamp, i) => (lamp.visible = Math.floor(t * 7) % 2 === i));
      for (const { man, side } of agents) {
        const k = out(part(t, 0.5, 1.0));
        man.position.set(side > 0 ? mix(6, 2.9, k) : mix(-9, -2.9, k), Math.abs(Math.sin(part(t, 0.5, 1) * Math.PI * 3)) * 0.25, 0.4);
        man.rotation.y = -side * 0.7;
      }
      bag.position.set(2.7, 0, 2.4);
      const scare = part(t, 0.9, 1.4);
      who.group.position.y = Math.sin(scare * Math.PI) * 0.8;
      who.group.rotation.z = Math.sin(t * 34) * 0.05 * (t > 0.9 && t < total * 0.75 ? 1 : 0);
      if (!amount) return;
      bills.place((i, d) => {
        const k = part(t, 1.1 + (i / bills.count) * 1.3, 1.7 + (i / bills.count) * 1.3);
        if (k <= 0 || k >= 1) return void d.position.set(0, -60, 0);
        d.position.set(mix((noise(i) - 0.5) * 1.2, 2.7, ease(k)), 1.6 + Math.sin(k * Math.PI) * (2 + noise(i + 2) * 1.6), mix(0, 2.4, k));
        d.rotation.set(k * 7 + i, i, k * 4);
      });
    },
    { eye: [4.2, 12, 1.7], veil: 0.76, table: true },
  );
}

export function brokeShow(cast: Cast, pid: number): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(pid), 1.7);
  const boxers = makeBoxers();
  const trousers = makeTrousers();
  who.body.position.y = 0.42;
  boxers.scale.setScalar(1.1);
  trousers.scale.setScalar(1.12);
  boxers.position.y = trousers.position.y = 0.16;
  who.group.add(boxers, trousers);
  group.add(who.group);
  return show(
    group,
    (t) => {
      const shake = t < 1.2 ? Math.sin(t * 40) * 0.05 * part(t, 0.3, 1) : 0;
      who.group.rotation.set(0, shake * 3, shake);
      const drop = part(t, 1.2, 1.6) ** 2;
      boxers.visible = drop > 0.15;
      const fly = part(t, 2.1, 3.9);
      trousers.position.set(fly * 5, 0.16 - drop * 0.62 + Math.sin(fly * Math.PI) * 2.6, 0.2 + fly);
      trousers.scale.set(1.12 + drop * 0.25, 1.12 * (1 - drop * 0.45) + fly * 0.4, 1.12 + drop * 0.25);
      trousers.rotation.set(0, fly * 6, fly * 5);
      who.group.position.y = Math.sin(part(t, 1.65, 2.1) * Math.PI) * 0.9;
    },
    { eye: [3.4, 9.5, 1.9], veil: 0.8, table: true },
  );
}

export function backShow(cast: Cast, pid: number): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(pid), 1.7);
  const trousers = makeTrousers();
  who.body.position.y = 0.42;
  trousers.scale.setScalar(1.12);
  who.group.add(trousers);
  const confetti = new Confetti();
  group.add(who.group, confetti.mesh);
  return show(
    group,
    (t) => {
      trousers.position.y = mix(5, 0.16, out(part(t, 0, 0.7)));
      who.group.position.y = Math.abs(Math.sin(part(t, 0.8, 1.8) * Math.PI * 2)) * 0.9;
      confetti.burst(t - 0.7);
    },
    { eye: [3.4, 10, 1.9], veil: 0.74, table: true },
  );
}

/** Пачка летит от плательщика к получателю или в никуда. */
export function payShow(cast: Cast, from: number, to: number | "each" | null, amount: number): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(from), 1.3);
  who.group.position.set(-4, 0, 0);
  who.group.rotation.y = 0.7;
  group.add(who.group);
  const targets = to === "each" ? [...cast.keys()].filter((id) => id !== from) : to === null ? [] : [to];
  const ends = targets.map((id, i) => {
    const x = actor(cast.get(id), targets.length > 1 ? 1 : 1.3);
    x.group.position.set(targets.length > 1 ? 2.2 + i * 1.5 : 4, 0, targets.length > 1 ? 1.2 - i * 1.7 : 0);
    x.group.rotation.y = -0.7;
    group.add(x.group);
    return x.group;
  });
  const bills = new Bills(Math.min(60, 10 + Math.round(amount / 12)), 0.95);
  group.add(bills.mesh);
  return show(
    group,
    (t, total) => {
      bills.place((i, d) => {
        const start = 0.05 + (i / bills.count) * total * 0.45;
        const k = part(t, start, start + 0.6);
        if (k <= 0 || k >= 1) return void d.position.set(0, -60, 0);
        const end = ends.length ? ends[i % ends.length].position : new THREE.Vector3(9, 6, 0);
        d.position.set(mix(-3.6, end.x - 0.2, k), 1.6 + Math.sin(k * Math.PI) * (1.6 + noise(i) * 1.5) + (ends.length ? 0 : k * 3), mix(0.6, end.z + 0.5, k) + (noise(i + 4) - 0.5));
        d.rotation.set(k * 6 + i, noise(i) * 3, k * 5);
      });
      ends.forEach((g, i) => (g.position.y = Math.abs(Math.sin(part(t, total * 0.4, total) * Math.PI * 2 + i * 0.4)) * 0.4));
    },
    { eye: [4.4, 12, 1.6], veil: 0.6, table: true },
  );
}

export function rainShow(cast: Cast, pid: number | null, count = 90): Show {
  const group = new THREE.Group();
  const bills = new Bills(count);
  group.add(bills.mesh);
  const who = pid === null ? null : actor(cast.get(pid), 1.6);
  if (who) group.add(who.group);
  return show(
    group,
    (t) => {
      bills.rain(t + 0.6);
      if (who) {
        who.group.position.y = Math.abs(Math.sin(t * 5)) * 0.6;
        who.group.rotation.y = Math.sin(t * 2.5) * 0.4;
      }
    },
    { eye: [3.8, 11.5, 1.9], veil: 0.55, table: true },
  );
}

export function loanShow(cast: Cast, pid: number, collect: boolean): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(pid), 1.3);
  const uncle = makePerson({ suit: "#2c6b3c", tie: "#ffd23e", hat: "#ffd23e", moustache: true });
  uncle.scale.setScalar(collect ? 1.9 : 1.45);
  const bag = makeBag("%");
  group.add(who.group, uncle, bag);
  return show(
    group,
    (t) => {
      const k = ease(part(t, 0.25, 1));
      uncle.position.set(collect ? mix(8, 1.6, out(part(t, 0, 0.6))) : 3.4, Math.abs(Math.sin(t * 6)) * 0.12, -0.3);
      uncle.rotation.y = -0.6;
      who.group.position.set(-2.6, 0, 0.4);
      who.group.rotation.set(0, 0.6, collect ? Math.sin(t * 32) * 0.06 : 0);
      bag.visible = !collect;
      bag.position.set(mix(2.6, -1.1, k), Math.sin(k * Math.PI) * 1.6, 1.3);
    },
    { eye: [3.8, 11, 1.7], veil: 0.7, table: true },
  );
}

/** Дон Батон выдаёт награду за поручение. */
export function missionShow(cast: Cast, pid: number): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(pid), 1.3);
  const don = makePerson({ suit: "#2a2d33", tie: "#d7263d", hat: "#d7263d", moustache: true });
  don.scale.setScalar(1.5);
  const bag = makeBag();
  const confetti = new Confetti();
  group.add(who.group, don, bag, confetti.mesh);
  return show(
    group,
    (t) => {
      const k = ease(part(t, 0.5, 1.2));
      don.position.set(3.2, Math.abs(Math.sin(t * 5)) * 0.12, -0.3);
      don.rotation.y = -0.6;
      who.group.position.set(-2.8, Math.abs(Math.sin(part(t, 1.2, 2.4) * Math.PI * 3)) * 0.7, 0.4);
      who.group.rotation.y = 0.6;
      bag.position.set(mix(2.2, -1.1, k), Math.sin(k * Math.PI) * 1.8, 1.3);
      confetti.burst(t - 1.2, -2.8);
    },
    { eye: [3.8, 11, 1.7], veil: 0.7, table: true },
  );
}

export function jobShow(cast: Cast, pid: number, win: boolean): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(pid), 1.3);
  const bag = makeBag();
  bag.scale.setScalar(1.25);
  const bills = new Bills(90);
  group.add(who.group, bag);
  if (win) group.add(bills.mesh);
  const cop = makePerson({ suit: "#1d2f45", hat: "#1d2f45", tie: "#c9d3dc" });
  cop.scale.setScalar(1.3);
  if (!win) group.add(cop);
  return show(
    group,
    (t) => {
      const run = part(t, 0, 1.6);
      const x = mix(-9, win ? 0 : 0.6, out(run));
      who.group.position.set(x, run < 1 ? Math.abs(Math.sin(t * 12)) * 0.45 : win ? Math.abs(Math.sin(t * 5)) * 0.5 : 0, 0);
      who.group.rotation.set(!win ? -ease(part(t, 1.8, 2.3)) * 1.3 : 0, run < 1 ? 1 : 0.2, 0);
      bag.position.set(x + 1.9, run < 1 ? Math.abs(Math.sin(t * 12 + 0.8)) * 0.4 : 0, 0.6);
      if (win) bills.rain(t - 1.2);
      else {
        const k = out(part(t, 1.1, 1.7));
        cop.position.set(mix(10, 3.6, k), 0, 0);
        cop.rotation.y = -0.8;
        bag.position.x += ease(part(t, 1.9, 2.4)) * 2.6;
      }
    },
    { eye: [3.8, 11.5, 1.7], veil: 0.7, table: true },
  );
}

export function dealShow(cast: Cast, a: number, b: number): Show {
  const group = new THREE.Group();
  const { left, right } = pair(cast, group, { a, b }, 3);
  return show(
    group,
    (t) => {
      const x = mix(5, 1.35, out(part(t, 0, 0.6)));
      const hop = Math.abs(Math.sin(part(t, 0.6, 1.8) * Math.PI * 3)) * 0.35;
      left.group.position.set(-x, hop, 0);
      right.group.position.set(x, hop, 0);
      left.group.rotation.y = 1;
      right.group.rotation.y = -1;
    },
    { eye: [3.4, 10, 1.6], veil: 0.62, table: true },
  );
}

export function gavelShow(): Show {
  const group = new THREE.Group();
  const gavel = makeGavel();
  const block = new Build().cyl(1, 1.1, 0.4, 0, 0, 0, "#8f5528", 30).cyl(0.9, 0.9, 0.05, 0, 0.4, 0, "#c98d4e", 30).mesh();
  block.position.x = 0.7;
  group.add(gavel, block);
  return show(
    group,
    (t) => {
      const hit = Math.abs(Math.sin(Math.min(t, 1) * Math.PI * 2));
      gavel.position.set(-0.7, 1.15 + hit * 0.7, 0);
      gavel.rotation.z = hit * 0.7;
    },
    { eye: [3.6, 8, 1.2], veil: 0.6, table: true },
  );
}

export function finalShow(cast: Cast, order: number[]): Show {
  const group = new THREE.Group();
  const confetti = new Confetti(180);
  const bills = new Bills(70);
  group.add(confetti.mesh, bills.mesh);
  const places = [0, -2.9, 2.9, 5.6];
  const heights = [1.9, 1.25, 0.75, 0.3];
  const people = order.map((id, i) => {
    const step = new Build().box(2.5, heights[i], 2.2, places[i], 0, 0, ["#ffc935", "#cfd6db", "#c98d4e", "#e9e4d6"][i]).mesh();
    const who = actor(cast.get(id), i ? 1 : 1.25);
    who.group.position.set(places[i], heights[i], 0);
    group.add(step, who.group);
    return who.group;
  });
  group.position.x = order.length > 3 ? -1.2 : 0;
  return show(
    group,
    (t) => {
      confetti.burst(t % 5, 0, 3);
      bills.rain(t % 9);
      people.forEach((g, i) => (g.position.y = heights[i] + (i ? 0 : Math.abs(Math.sin(t * 4)) * 0.6)));
    },
    { eye: [4.4, 13.5, 1.5], veil: 0.35 },
  );
}

// ---------- что играть ----------

/** Крупный план для записи журнала. null — всё видно и на карте. */
export function showFor(log: Log, cast: Cast): Show | null {
  const d = log.data;
  const pid = log.pid ?? 0;
  switch (log.kind) {
    case "roll":
      return rollShow(d.dice as number[], Number(d.power));
    case "duel":
      return duelShow(cast, d as Players);
    case "step":
      return winShow(cast, d, false);
    case "duelwin":
      return winShow(cast, d, true);
    case "brawl":
      return brawlShow(cast);
    case "roulette":
      return rouletteShow(Number(d.n));
    case "casino":
      return casinoShow(cast, pid, d);
    case "race":
      return raceShow(d.order as number[]);
    case "raid":
      return raidShow(cast, pid, Number(d.amount));
    case "broke":
      return brokeShow(cast, pid);
    case "back":
      return backShow(cast, pid);
    case "pay":
      return payShow(cast, pid, d.to as number | "each" | null, Number(d.amount));
    case "lap":
      return rainShow(cast, pid, 60);
    case "mission":
      return missionShow(cast, pid);
    case "triple":
      return rainShow(cast, pid, 100);
    case "loan":
      return loanShow(cast, pid, !!d.collect);
    case "job":
      return d.small ? null : jobShow(cast, pid, !!d.win);
    case "deal":
      return dealShow(cast, pid, Number(d.to));
    case "auction":
      return gavelShow();
    case "final":
      return rainShow(cast, pid, 120);
    default:
      return null;
  }
}

/** Что стоит на экране, пока ждут решения: разборка, рулетка, скачки. */
export function stillFor(scene: Scene, cast: Cast): { key: string; make: () => Show } | null {
  if (scene.t === "races") return { key: "races", make: () => raceShow(null) };
  if (scene.t === "casino" && scene.stage !== "door") return { key: `casino${scene.pid}${scene.game === "roulette" || !scene.game}`, make: () => (scene.game === "roulette" || !scene.game ? rouletteShow(null) : tableShow(cast, scene.pid)) };
  if (scene.t === "duel")
    return {
      key: `duel${scene.a}${scene.b}${scene.game}${scene.board}${JSON.stringify(scene.counts)}`,
      make: () => {
        const group = new THREE.Group();
        const { left, right } = pair(cast, group, scene);
        if (scene.game === "ttt" && scene.board) {
          const grid = makeGrid();
          grid.group.rotation.x = 0.35;
          grid.group.position.set(0, 1.1, 0.8);
          grid.set(scene.board, [colorOf(cast, scene.a), colorOf(cast, scene.b)]);
          group.add(grid.group);
        }
        for (const [id, x] of [[scene.a, -2.3], [scene.b, 2.3]] as const) closed(group, x, scene.counts[id] ?? 0);
        return show(
          group,
          (t) => {
            left.group.position.y = Math.abs(Math.sin(t * 2.6)) * 0.16;
            right.group.position.y = Math.abs(Math.sin(t * 2.6 + 1.2)) * 0.16;
          },
          { eye: [4.6, 12.2, 1.5], veil: 0.76, table: true },
        );
      },
    };
  if (scene.t === "brawl")
    return {
      key: `brawl${scene.alive.join()}${JSON.stringify(scene.counts)}`,
      make: () => {
        const group = new THREE.Group();
        const gap = Math.min(3.6, 11 / scene.alive.length);
        const list = scene.alive.map((id, i) => {
          const who = actor(cast.get(id), 1.05);
          const x = (i - (scene.alive.length - 1) / 2) * gap;
          who.group.position.set(x, 0, -0.6);
          group.add(who.group);
          closed(group, x, scene.counts[id] ?? 0, 0.74);
          return who.group;
        });
        return show(group, (t) => list.forEach((g, i) => (g.position.y = Math.abs(Math.sin(t * 2.6 + i)) * 0.16)), { eye: [6, 12, 1.2], veil: 0.74, table: true });
      },
    };
  return null;
}

/** Закрытые карты: столу видно, сколько их, но не какие. */
function closed(group: THREE.Group, x: number, count: number, scale = 1) {
  for (let i = 0; i < count; i++) {
    const card = makeCard(null);
    card.scale.setScalar(1.1 * scale);
    card.position.set(x + (i - (count - 1) / 2) * Math.min(0.82, 2.6 / count) * scale, 1.05 * scale, 2.1 + i * 0.05);
    card.rotation.x = -0.35;
    group.add(card);
  }
}

function tableShow(cast: Cast, pid: number): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(pid), 1.2);
  who.group.position.set(-4.3, 0, 0.4);
  who.group.rotation.y = 0.6;
  const man = dealer();
  man.scale.setScalar(1.3);
  man.position.set(4.3, 0, 0);
  man.rotation.y = -0.5;
  group.add(who.group, man);
  return show(group, (t) => (man.position.y = Math.abs(Math.sin(t * 2)) * 0.08), { eye: [4.6, 12, 1.5], veil: 0.74, table: true });
}

export { pop };
