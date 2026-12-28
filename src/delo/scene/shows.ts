import * as THREE from "three";
import { total } from "../engine";
import type { Log, PlayingCard } from "../types";
import type { Scene } from "../view";
import { actor, closed, colorOf, handProps, show, sumBoard, type Cast, type Show } from "./acts";
import { casinoShow, liftShow, rouletteShow, rouletteStill, tableStill } from "./casino";
import { councilStill, lawShow } from "./council";
import { ring, squash, wobble } from "./motion";
import { Build, signboard, ease, mix, noise, out, part, pop } from "./kit";
import { makePerson, makePiece } from "./pieces";
import { raceShow, raceStill } from "./races";
import { Bills, Confetti, bounce, makeBag, makeBoxers, makeCoin, makeDie, makeGavel, makeBooth, makeCard, makeHand, makeNail, makeTrousers, makeTyre, makeUmbrella, tumble } from "./props";

export type { Cast, Show };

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
        // встал — и надулся: глаз сразу находит число
        die.scale.setScalar(2.3 * (1 + 0.2 * ring(t - 1.2 - late)));
      }
    },
    { eye: [10.5, 6.2, 0.4], veil: 0.55, table: true, hits: [[0.24, 0.1 + power * 0.1], [0.72, 0.05 + power * 0.04], [1.2, 0.03]] },
  );
}

// ---------- разборки ----------

type Players = { a: number; b: number };
/** Неизвестный в чёрном: когда имя не называют. */
const stranger = () => {
  const group = new THREE.Group();
  const man = makePerson({ suit: "#23262b", tie: "#23262b", hat: "#14161a" });
  man.scale.setScalar(1.35);
  group.add(man);
  // стоит тихо: прыжки и гримасы выдали бы, чья это фигурка
  return { group, body: group, play: () => {} };
};

const pair = (cast: Cast, group: THREE.Group, { a, b }: { a: number | null; b: number }, x = 4.4) => {
  const left = a === null ? stranger() : actor(cast.get(a), 1.35);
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
      // отъехали назад, замерли — и с разгону лбами
      const wind = ease(part(t, 0.3, 0.52));
      const hit = part(t, 0.54, 0.75);
      const back = out(part(t, 0.75, 1.3));
      const x = mix(mix(9, 3.4, come) + wind * 0.9, mix(1.15, 3, back), hit * hit);
      const lean = wind * (1 - hit) * 0.2;
      const dent = 1 - 0.32 * wobble(t - 0.75) - 0.1 * wind * (1 - hit);
      for (const who of [left, right]) squash(who.body, dent);
      // клонится сама фигурка, подставка стоит
      left.body.rotation.z = lean;
      right.body.rotation.z = -lean;
      left.group.position.set(-x, Math.sin(hit * Math.PI) * 0.7, 0);
      right.group.position.set(x, Math.sin(hit * Math.PI) * 0.7, 0);
      left.group.rotation.set(0, 0.9, Math.sin(hit * Math.PI) * -0.25);
      right.group.rotation.set(0, -0.9, Math.sin(hit * Math.PI) * 0.25);
      for (const who of [left, right]) who.play(t < 0.5 ? "run" : "wait", t);
      spark.burst(t - 0.72, 0, 1.4);
    },
    { eye: [3.4, 11, 1.7], veil: 0.72, table: true, hits: [[0.75, 0.22]] },
  );
}

type Rolls = Record<string, [number, number]>;
type HandsOf = Record<string, PlayingCard[]>;

/** Табличка с ответом игрока. room — сколько места до соседней: длинный ответ мельче, но не наезжает. */
function scoreProp(group: THREE.Group, x: number, color: string, text: string, room: number, fit = 1) {
  const width = 1.1 + text.length * 0.42;
  const scale = Math.min(fit, (room - 0.2) / (width * 0.86));
  const board = signboard(text, width, 1.5, "#ffffff", "#14161a", color);
  group.add(board);
  return (t: number) => {
    const k = pop(part(t, 0.25, 0.7));
    board.scale.setScalar(Math.max(0.01, k) * scale * 0.86);
    board.position.set(x, 1.1 * scale, 2.1);
    board.rotation.x = -0.3;
  };
}

/** Сумма под раскрытыми картами: появляется, когда они легли. */
function handSum(group: THREE.Group, x: number, cards: PlayingCard[]) {
  const board = sumBoard(x, total(cards));
  group.add(board);
  return (t: number) => {
    board.visible = t > 0.9;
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
    const scores = data.scores as Record<string, string> | undefined;
    const ids = Object.keys(rolls ?? hands ?? picks ?? scores ?? {}).map(Number);
    if (winner !== null && !ids.includes(winner)) ids.push(winner);
    const gap = Math.min(3.6, 11 / ids.length);
    const scale = ids.length > 2 ? 0.74 : 0.95;
    ids.forEach((id, i) => {
      const x = (i - (ids.length - 1) / 2) * gap;
      const who = actor(cast.get(id), 1.05);
      group.add(who.group);
      moves.push(handProps(group, x, colorOf(cast, id), rolls?.[id], hands?.[id], scale, "closed"));
      if (hands?.[id]) moves.push(handSum(group, x, hands[id]));
      if (scores) moves.push(scoreProp(group, x, colorOf(cast, id), scores[id], gap, scale));
      const left = data.left as number[] | undefined;
      moves.push((t, total) => {
        const end = part(t, total * 0.5, total * 0.5 + 0.5);
        const good = winner === null ? !!left?.includes(id) : id === winner;
        who.group.position.set(x, 0, -0.6);
        who.play(end <= 0 ? "wait" : good ? "glad" : "sad", t + i);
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
    moves.push(handProps(group, -2.35, colorOf(cast, a), rolls?.[a], hands?.[a], 1, "closed"), handProps(group, 2.35, colorOf(cast, b), rolls?.[b], hands?.[b], 1, "closed"));
    if (hands) moves.push(handSum(group, -2.35, hands[a]), handSum(group, 2.35, hands[b]));
  } else if (data.scores) {
    const scores = data.scores as Record<string, string>;
    moves.push(scoreProp(group, -2.35, colorOf(cast, a), scores[a], 4.7), scoreProp(group, 2.35, colorOf(cast, b), scores[b], 4.7));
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
  }
  moves.push((t, total) => {
    const end = winner === null ? 0 : part(t, total * 0.55, total * 0.55 + 0.6);
    for (const [who, id, side] of [[left, a, -1], [right, b, 1]] as const) {
      const good = id === winner;
      who.group.rotation.set(0, -side * 0.7, 0);
      who.play(end <= 0 ? "wait" : good ? "glad" : "sad", t + side);
    }
    if (winner !== null) confetti.burst(t - total * 0.55, winner === a ? -4.4 : 4.4);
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
      if (t > 0.8) who.play("glad", t, 0.15);
      confetti.burst(t - 0.7);
    },
    { eye: [3.4, 10, 1.9], veil: 0.74, table: true },
  );
}

/** Пачка летит от плательщика к получателю или в никуда. */
export function payShow(cast: Cast, from: number, to: number | "each" | number[] | null, amount: number): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(from), 1.3);
  who.group.position.set(-4, 0, 0);
  who.group.rotation.y = 0.7;
  group.add(who.group);
  const targets = to === "each" ? [...cast.keys()].filter((id) => id !== from) : to === null ? [] : [to].flat();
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
      // присел, распрямился — и деньги полетели
      squash(who.body, 1 - 0.24 * Math.sin(part(t, 0, 0.14) * Math.PI) + 0.16 * ring(t - 0.12, 16, 6));
      bills.place((i, d) => {
        const start = 0.08 + (i / bills.count) * total * 0.42;
        const flight = part(t, start, start + 0.6);
        const k = mix(flight, ease(flight), 0.8);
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
        who.play("glad", t);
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
export function jobShow(cast: Cast, pid: number, win: boolean, mate?: number): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(pid), 1.3);
  const bag = makeBag();
  bag.scale.setScalar(1.25);
  const bills = new Bills(90);
  group.add(who.group, bag);
  const friend = mate === undefined ? null : actor(cast.get(mate), 1.3);
  if (friend) group.add(friend.group);
  if (win) group.add(bills.mesh);
  const cop = makePerson({ suit: "#1d2f45", hat: "#1d2f45", tie: "#c9d3dc" });
  cop.scale.setScalar(1.3);
  if (!win) group.add(cop);
  return show(
    group,
    (t) => {
      const run = part(t, 0, 1.6);
      const x = mix(-9, win ? 0 : 0.6, out(run));
      const mood = run < 1 ? "run" : win ? "glad" : t > 1.8 ? "sad" : "wait";
      who.group.position.set(x, 0, 0);
      who.group.rotation.set(0, run < 1 ? 1.35 : 0.2, 0);
      who.play(mood, t);
      if (friend) {
        friend.group.position.set(x - 2.9, 0, -0.4);
        friend.play(mood, t + 0.6);
        friend.group.rotation.copy(who.group.rotation);
      }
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
      // поднимают не спеша, а бьёт с размаху
      const p = t < 1 ? (t * 2) % 1 : 1;
      const hit = p < 0.62 ? out(p / 0.62) : 1 - ((p - 0.62) / 0.38) ** 2;
      block.scale.y = 1 - 0.22 * wobble(t - 0.5, 30, 14) - 0.26 * wobble(t - 1, 30, 14);
      gavel.position.set(-0.7, 1.15 + hit * 0.7, 0);
      gavel.rotation.z = hit * 0.7;
    },
    { eye: [3.6, 8, 1.2], veil: 0.6, table: true, hits: [[0.5, 0.12], [1, 0.16]] },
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
    return who;
  });
  group.position.x = order.length > 3 ? -1.2 : 0;
  return show(
    group,
    (t) => {
      confetti.burst(t % 5, 0, 3);
      bills.rain(t % 9);
      people.forEach((who, i) => who.play(!i ? "glad" : i === people.length - 1 ? "sad" : "wait", t + i));
    },
    { eye: [4.4, 13.5, 1.5], veil: 0.35 },
  );
}

/** Делёжка: сперва мешок между двумя, потом открываются таблички. */
export function splitShow(cast: Cast, data: Record<string, unknown>): Show {
  const group = new THREE.Group();
  const a = data.a as number;
  const b = data.b as number;
  const picks = data.picks as Record<string, "share" | "grab">;
  const { left, right } = pair(cast, group, { a, b }, 3.9);
  const bag = makeBag();
  bag.scale.setScalar(1.4);
  group.add(bag);
  const boards = [a, b].map((id, i) => {
    const grab = picks[id] === "grab";
    const board = signboard(grab ? "КИНУТЬ" : "ПОРОВНУ", 2.9, 1, grab ? "#c01f33" : "#0b6b3a", "#ffffff", "#ffffff");
    board.position.set(i ? 3.9 : -3.9, 3.9, 0.2);
    group.add(board);
    return board;
  });
  const bills = new Bills(50, 0.9);
  const both = picks[a] === picks[b];
  const fair = both && picks[a] === "share";
  if (fair) group.add(bills.mesh);
  return show(
    group,
    (t, total) => {
      const open = part(t, total * 0.42, total * 0.42 + 0.35);
      const end = ease(part(t, total * 0.58, total * 0.58 + 0.7));
      boards.forEach((x) => x.scale.setScalar(Math.max(0.001, pop(open))));
      const shake = open < 1 ? Math.sin(t * 26) * 0.05 * part(t, 0.4, total * 0.42) : 0;
      left.group.rotation.set(0, 0.7, shake);
      right.group.rotation.set(0, -0.7, -shake);
      const side = both ? 0 : picks[a] === "grab" ? -1 : 1;
      bag.position.set(side * end * 2.6, fair ? 0 : both ? end * 8 : Math.sin(end * Math.PI) * 1.2, 1.4);
      bag.rotation.y = both && !fair ? end * 9 : 0;
      for (const [who, s] of [[left, -1], [right, 1]] as const) {
        const glad = fair || side === s;
        who.group.position.y = end > 0 && glad ? Math.abs(Math.sin(t * 6)) * 0.7 : 0;
        if (end > 0 && !glad) who.group.rotation.x = -end * 0.9;
      }
      if (fair) bills.rain(t - total * 0.55);
    },
    { eye: [4.2, 12, 2], veil: 0.8, table: true },
  );
}

/** Поймали с поличным: свет прожектора и дрожь. */
export function caughtShow(cast: Cast, pid: number): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(pid), 1.7);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.6, 9, 40, 1, true), new THREE.MeshBasicMaterial({ color: "#fff2a8", transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  beam.position.y = 4.5;
  const spot = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40), new THREE.MeshBasicMaterial({ color: "#fff2a8", transparent: true, opacity: 0.7, toneMapped: false }));
  spot.rotation.x = -Math.PI / 2;
  spot.position.y = 0.05;
  const board = signboard("ПОПАЛСЯ!", 3.6, 1.1, "#c01f33", "#ffffff", "#ffffff");
  group.add(who.group, beam, spot, board);
  return show(
    group,
    (t) => {
      const lit = t > 0.3;
      beam.visible = spot.visible = lit && (t > 0.6 || Math.floor(t * 20) % 2 === 0);
      who.group.position.set(lit ? 0 : mix(-4, 0, part(t, 0, 0.3)), Math.sin(part(t, 0.35, 0.8) * Math.PI) * 1.2, 0);
      who.group.rotation.set(0, lit ? 0 : 1.2, t > 0.8 ? Math.sin(t * 34) * 0.05 : 0);
      board.scale.setScalar(Math.max(0.001, pop(part(t, 0.7, 1.1))));
      board.position.set(4.1, 2.7, 0.4);
      board.rotation.z = 0.12;
    },
    { eye: [3.6, 11, 1.9], veil: 0.84, table: true },
  );
}

/** Засада: гость пришёл, а с двух сторон уже выходят ребята хозяина. */
export function ambushShow(cast: Cast, pid: number, owner: number): Show {
  const group = new THREE.Group();
  const who = actor(cast.get(pid), 1.45);
  const host = actor(cast.get(owner), 1.15);
  const goons = [-1, 1].map((side) => {
    const man = makePerson({ suit: "#23262b", tie: colorOf(cast, owner), hat: colorOf(cast, owner), moustache: side > 0 });
    man.scale.setScalar(1.5);
    group.add(man);
    return { man, side };
  });
  const board = signboard("ЗАСАДА!", 4, 1.2, "#c01f33", "#ffffff", "#ffd23e");
  group.add(who.group, host.group, board);
  return show(
    group,
    (t) => {
      const walk = out(part(t, 0, 0.55));
      const scare = part(t, 0.75, 1.15);
      who.group.position.set(0, Math.sin(scare * Math.PI) * 1.3, mix(5, 0.9, walk));
      who.group.rotation.z = t > 1.15 ? Math.sin(t * 32) * 0.045 : 0;
      goons.forEach(({ man, side }) => {
        const k = out(part(t, 0.55, 0.95));
        man.position.set(side * mix(9, 2.7, k), Math.abs(Math.sin(k * Math.PI * 3)) * 0.25, 0.3);
        man.rotation.y = -side * 0.75;
      });
      host.group.position.set(0, Math.abs(Math.sin(t * 5)) * 0.3, -2.6);
      board.scale.setScalar(Math.max(0.001, pop(part(t, 0.8, 1.2))));
      board.position.set(0, 5.1, -1.6);
    },
    { eye: [4.4, 12, 2.3, 6.6], veil: 0.84, table: true },
  );
}

/** Подлянка: слева кто, справа кому, между ними чем. */
export function trickShow(cast: Cast, pid: number | null, victim: number, card: string): Show {
  const group = new THREE.Group();
  if (card === "roof") {
    const who = actor(cast.get(victim), 1.5);
    const cover = makeUmbrella(colorOf(cast, victim));
    const drops = Array.from({ length: 7 }, (_, i) => {
      const brick = new Build().rbox(0.7, 0.32, 0.36, 0.05, 0, 0, 0, "#b34a3c").mesh();
      group.add(brick);
      return { brick, i };
    });
    group.add(who.group, cover);
    return show(
      group,
      (t) => {
        cover.position.set(0.35, 3.5, 0.2);
        cover.scale.set(0.3 + 0.7 * pop(part(t, 0.1, 0.5)), 1, 0.3 + 0.7 * pop(part(t, 0.1, 0.5)));
        drops.forEach(({ brick, i }) => {
          const k = (t - 0.6 - i * 0.16) / 0.4;
          const x = (noise(i) - 0.5) * 2.4;
          const hop = Math.max(0, k - 1);
          brick.visible = k > 0 && hop < 1.6;
          brick.position.set(x + (x > 0 ? 1 : -1) * hop * 3.4, k < 1 ? mix(11, 5.1, k * k) : 5.1 + hop * 2.4 - hop * hop * 5, 0.2);
          brick.rotation.set(t * 3 + i, i, t * 4);
        });
        who.group.position.y = Math.abs(Math.sin(t * 5)) * 0.12;
      },
      { eye: [4.4, 12.5, 2.4], veil: 0.78, table: true },
    );
  }
  const { left, right } = pair(cast, group, { a: pid, b: victim }, 3.7);
  const more: ((t: number, total: number) => void)[] = [];
  if (card === "tires") {
    const tyre = makeTyre();
    const nail = makeNail();
    group.add(tyre, nail);
    more.push((t) => {
      const hit = part(t, 0.4, 0.65);
      const flat = ease(part(t, 0.65, 1.7));
      tyre.position.set(0.5, 1.3 * (1 - flat * 0.55), 1.2);
      tyre.scale.set(1 + flat * 0.28, 1 - flat * 0.5, 1);
      nail.position.set(0.5, mix(5, 2.1 - flat * 1.0, hit), 1.2);
    });
  } else if (card === "fbi") {
    const booth = makeBooth();
    booth.position.set(-3.7, 0, -1.1);
    left.group.position.z = -0.6;
    group.add(booth);
    const agent = makePerson({ suit: "#1d2f45", tie: "#c9d3dc", hat: "#c9d3dc" });
    agent.scale.setScalar(1.25);
    group.add(agent);
    more.push((t) => {
      left.group.position.set(-3.7, 0.2, -0.7);
      left.group.rotation.set(0, 0.5, Math.sin(t * 9) * 0.04);
      agent.position.set(mix(0, 2.2, ease(part(t, 0.6, 1.7))), Math.abs(Math.sin(t * 8)) * 0.15, 0.6);
      agent.rotation.y = 0.9;
    });
  } else if (card === "birds") {
    // стая проходит над жертвой, и небо становится белым
    const flock = Array.from({ length: 5 }, (_, i) => {
      const bird = makePiece("pigeon", "#54606b", true);
      bird.scale.setScalar(0.62);
      group.add(bird);
      return { bird, i };
    });
    const drops = Array.from({ length: 16 }, (_, i) => {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(0.13 + noise(i) * 0.09, 10, 8), new THREE.MeshBasicMaterial({ color: "#fbfbf4", toneMapped: false }));
      group.add(blob);
      return { blob, i };
    });
    more.push((t) => {
      flock.forEach(({ bird, i }) => {
        bird.position.set(mix(-9, 11, part(t, 0.1 + i * 0.12, 1.9 + i * 0.12)), 4.4 + noise(i) * 1.1 + Math.sin(t * 9 + i) * 0.18, 0.6 - i * 0.35);
        bird.rotation.set(0, Math.PI / 2, Math.sin(t * 16 + i) * 0.25);
      });
      drops.forEach(({ blob, i }) => {
        const k = part(t, 0.75 + noise(i + 3) * 0.8, 1.15 + noise(i + 3) * 0.8);
        blob.visible = k > 0;
        blob.position.set(3.7 + (noise(i + 7) - 0.5) * 2.2, mix(4.4, k < 1 ? 0.3 : 0.08, k * k), 0.9 + (noise(i + 11) - 0.5) * 1.2);
        blob.scale.set(1, k < 1 ? 1.5 : 0.3, 1);
      });
    });
  } else if (card === "signs") {
    const post = new THREE.Group();
    const pole = new Build().cyl(0.09, 0.11, 3.6, 0, 0, 0, "#8f5528", 16).mesh();
    const arrows = ["ТУДА", "СЮДА", "ОБРАТНО"].map((text, i) => {
      const arrow = signboard(text, 2, 0.62, ["#d7263d", "#1f6fd1", "#16915c"][i], "#ffffff", "#ffffff");
      arrow.position.y = 3.1 - i * 0.78;
      post.add(arrow);
      return arrow;
    });
    post.add(pole);
    group.add(post);
    more.push((t) => {
      post.position.set(0, 0, 0.6);
      arrows.forEach((x, i) => (x.rotation.y = Math.sin(ease(part(t, 0.3, 1.7)) * Math.PI * (2 + i)) * 0.9 + (i - 1) * 0.12));
    });
  } else if (card === "fake") {
    const bills = new Bills(26, 0.8);
    group.add(bills.mesh);
    more.push((t) =>
      bills.place((i, d) => {
        const k = ease(part(t, 0.25 + i * 0.035, 0.95 + i * 0.035));
        d.position.set(mix(-3, 3.6, k), 1.4 + Math.sin(k * Math.PI) * (1.6 + noise(i) * 1.4), 1 + (noise(i + 2) - 0.5));
        d.rotation.set(t * 3 + i, i, t * 2);
        d.scale.setScalar(k > 0 && k < 1 ? 1 : 0.001);
      }),
    );
  } else if (card === "banquet") {
    const bill = signboard("СЧЁТ", 2.6, 1.5, "#ffffff", "#c01f33", "#c01f33");
    const plates = new Build();
    for (let i = 0; i < 7; i++) plates.cyl(0.75, 0.5, 0.13, Math.sin(i * 2) * 0.08, i * 0.15, 0, i % 2 ? "#ffffff" : "#dfe7ee", 26);
    const pile = plates.mesh();
    group.add(bill, pile);
    more.push((t) => {
      pile.position.set(0, 0, 1);
      pile.rotation.z = Math.sin(t * 7) * 0.05;
      const k = part(t, 0.5, 0.85);
      bill.position.set(3.7, mix(9, 4.1, k * k), 0.4);
      bill.rotation.z = Math.sin(t * 20) * 0.08 * (1 - part(t, 0.85, 1.3));
    });
  } else if (card === "snatch") {
    const loot = makeCard(null);
    loot.scale.setScalar(1.3);
    group.add(loot);
    more.push((t) => {
      const k = ease(part(t, 0.45, 1.3));
      loot.position.set(mix(3.4, -2.9, k), 1.5 + Math.sin(k * Math.PI) * 1.8, 1.3);
      loot.rotation.set(-0.2, k * Math.PI * 2, -0.2);
    });
  } else if (card === "hang" || card === "credit") {
    const bag = makeBag("%");
    bag.scale.setScalar(1.25);
    group.add(bag);
    more.push((t) => {
      const k = ease(part(t, 0.3, 1.1));
      bag.position.set(mix(-2.4, 3.7, k), mix(0.2, 2.9, k) + Math.sin(k * Math.PI) * 2, 0.6);
      right.group.scale.set(1.35, 1.35 * (1 - 0.25 * part(t, 1.05, 1.25)), 1.35);
    });
  } else {
    // стрелки, долг и всё остальное: указующий перст
    const hand = makeHand("rock", colorOf(cast, pid ?? victim));
    hand.add(new Build().pill(0.17, 1, 0.75, 0.2, 0, "#eab98f", { rz: Math.PI / 2 }).mesh());
    group.add(hand);
    more.push((t) => {
      hand.position.set(-0.7 + Math.sin(t * 7) * 0.25, 1.9, 1.3);
    });
  }
  return show(
    group,
    (t, total) => {
      left.group.rotation.y = 0.8;
      right.group.rotation.set(0, -0.8, t > total * 0.45 ? Math.sin(t * 30) * 0.05 : 0);
      left.group.position.y = Math.abs(Math.sin(t * 5)) * 0.25;
      more.forEach((m) => m(t, total));
    },
    { eye: [4.2, 12, 1.8], veil: 0.76, table: true },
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
      return rouletteShow(cast, d);
    case "casino":
      return casinoShow(cast, d);
    case "lift":
      return liftShow(cast, d.inside as number[], Number(d.level), d);
    case "split":
      return splitShow(cast, d);
    case "ambush":
      return ambushShow(cast, pid, Number(d.owner));
    case "caught":
      return caughtShow(cast, pid);
    case "toll":
      return payShow(cast, pid, (d.tolls as { to: number }[]).map((t) => t.to), Number(d.amount));
    case "card":
      // эти видно на самой карте
      return d.card === "close" || d.card === "wreck" ? null : trickShow(cast, log.pid, Number(d.victim), String(d.card ?? ""));
    case "race":
      return raceShow(cast, d);
    case "council":
      return councilStill(cast, d.laws as { title: string; text: string }[], []);
    case "law":
      return lawShow(cast, d);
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
    case "triple":
      return rainShow(cast, pid, 100);
    case "loan":
      return loanShow(cast, pid, !!d.collect);
    case "job":
      return d.small ? null : jobShow(cast, pid, !!d.win, d.mate as number | undefined);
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
export function stillFor(scene: Scene, cast: Cast, jackpot = 0): { key: string; make: () => Show } | null {
  if (scene.t === "races") return { key: `races${scene.stage}${JSON.stringify(scene.bets)}`, make: () => raceStill(cast, scene.field, scene.stage, scene.bets, scene.order, scene.chances) };
  if (scene.t === "council") return { key: `council${scene.ready.join()}`, make: () => councilStill(cast, scene.laws, scene.ready) };
  if (scene.t === "casino" && scene.stage !== "door" && scene.stage !== "again") {
    if (scene.game === "lift" && scene.stage === "play") return { key: `lift${scene.level}${scene.inside.join()}`, make: () => liftShow(cast, scene.inside, scene.level) };
    const bets = JSON.stringify(scene.bets);
    if (scene.game === "roulette") return { key: `wheel${bets}`, make: () => rouletteStill(cast, scene.bets, jackpot) };
    return { key: `table${scene.game}${bets}${JSON.stringify(scene.hands)}`, make: () => tableStill(cast, scene.game, scene.bets, scene.hands, scene.totals, jackpot) };
  }
  if (scene.t === "duel")
    return {
      key: `duel${scene.a}${scene.b}${scene.game}${JSON.stringify(scene.counts)}`,
      make: () => {
        const group = new THREE.Group();
        const { left, right } = pair(cast, group, scene);
        for (const [id, x] of [[scene.a, -2.3], [scene.b, 2.3]] as const) closed(group, x, scene.counts[id] ?? 0);
        return show(
          group,
          (t) => {
            left.play("wait", t);
            right.play("wait", t + 1.2);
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
          return who;
        });
        return show(group, (t) => list.forEach((who, i) => who.play("wait", t + i)), { eye: [6, 12, 1.2], veil: 0.74, table: true });
      },
    };
  return null;
}

