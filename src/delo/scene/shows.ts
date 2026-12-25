import * as THREE from "three";
import { COLORS, type PieceId } from "../content";
import { LIFT, scoreText } from "../engine";
import type { BetResult, Log, PlayingCard } from "../types";
import type { PublicPlayer, Scene } from "../view";
import { Build, signboard, ease, mix, noise, out, part, pop } from "./kit";
import { makePerson, makePiece, makeStand } from "./pieces";
import { Bills, Confetti, bounce, makeBag, makeBoxers, makeCard, makeCoin, makeDie, makeGavel, makeGrid, makeBooth, makeHand, makeHorse, makeLift, makeNail, makeTrousers, makeTyre, makeUmbrella, makeWheel, tumble } from "./props";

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
  } else if (game === "tap" || game === "quick" || game === "stop") {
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

/** Кто сколько унёс: участники в ряд, над каждым табличка с итогом. show от 0 до 1. */
function winners(group: THREE.Group, cast: Cast, results: BetResult[], z = 0, scale = 1) {
  const gap = Math.min(3.5, 11 / Math.max(1, results.length));
  const list = results.map((r, i) => {
    const x = (i - (results.length - 1) / 2) * gap;
    const who = actor(cast.get(r.pid), scale);
    who.group.position.set(x, 0, z);
    const diff = r.back - r.stake;
    const board = signboard(diff ? `${diff > 0 ? "+" : "−"}$${Math.abs(diff)}` : "$0", 2.3, 0.95, diff > 0 ? "#0b6b3a" : diff < 0 ? "#c01f33" : "#54606b", "#ffffff", colorOf(cast, r.pid));
    board.position.set(x, 2.95 * scale + 0.5, z + 0.3);
    group.add(who.group, board);
    return { who, board, good: diff > 0, bad: diff < 0, x };
  });
  return (t: number, k: number) =>
    list.forEach(({ who, board, good, bad }, i) => {
      board.scale.setScalar(Math.max(0.001, pop(k)));
      who.group.position.y = k <= 0 ? Math.abs(Math.sin(t * 3 + i)) * 0.12 : good ? Math.abs(Math.sin(t * 6 + i)) * 0.7 : 0;
      who.group.rotation.x = bad ? -ease(k) * 0.55 : 0;
    });
}

export function rouletteShow(n: number | null, cast?: Cast, results: BetResult[] = []): Show {
  const group = new THREE.Group();
  const wheel = makeWheel();
  group.add(wheel.group);
  const line = new THREE.Group();
  const cheer = cast && results.length ? winners(line, cast, results, 0, 0.95) : null;
  line.position.set(0, 0, 2.7);
  line.scale.setScalar(0.62);
  line.visible = false;
  group.add(line);
  return show(
    group,
    (t, total) => {
      wheel.spin(n, n === null ? 0 : part(t, 0, total * 0.7), t);
      const k = n === null ? 0 : part(t, total * 0.74, total * 0.74 + 0.45);
      // колесо уезжает назад, вперёд выходят игроки
      line.visible = k > 0;
      wheel.group.position.z = cheer ? -ease(k) * 1.6 : 0;
      cheer?.(t, k);
    },
    { eye: [8.6, 7.4, 0.3], veil: 0.8 },
  );
}

/** Стол на всех: кости или «очко». */
export function casinoShow(cast: Cast, data: Record<string, unknown>): Show {
  const group = new THREE.Group();
  const results = data.results as BetResult[];
  const man = dealer();
  man.scale.setScalar(1.15);
  man.position.set(0, 0.2, -2.7);
  group.add(man);
  const won = results.some((r) => r.back > r.stake);
  const bills = new Bills(60, 0.9);
  if (won) group.add(bills.mesh);
  const cheer = winners(group, cast, results, -0.5, 0.92);
  const moves: ((t: number) => void)[] = [];
  if (data.game === "dice") moves.push(handProps(group, 0, "#ffffff", data.dice as [number, number], undefined, 1.35));
  else {
    const hands = data.hands as HandsOf;
    const gap = Math.min(3.5, 11 / Math.max(1, results.length));
    results.forEach((r, i) => moves.push(handProps(group, (i - (results.length - 1) / 2) * gap, "#ffffff", undefined, hands[r.pid], results.length > 2 ? 0.7 : 0.9)));
    const high = new THREE.Group();
    high.position.set(0, 3.7, -4.6);
    group.add(high);
    moves.push(handProps(high, 0, "#ffffff", undefined, data.dealer as PlayingCard[], 0.95));
  }
  return show(
    group,
    (t, total) => {
      moves.forEach((m) => m(t));
      cheer(t, part(t, total * 0.5, total * 0.5 + 0.4));
      if (won) bills.rain(t - total * 0.5);
    },
    { eye: [5.6, 12.4, 1.7], veil: 0.8, table: true },
  );
}

/** Лифт: на записи он едет или падает, между записями висит и ждёт решения. */
export function liftShow(cast: Cast, riders: number[], level: number, data?: Record<string, unknown>): Show {
  const group = new THREE.Group();
  const { group: shaft, cabin, rope, back } = makeLift();
  shaft.position.y = 0.4;
  group.add(shaft);
  const crash = !!data?.crash;
  const over = !!data?.over;
  const left = (data?.left as number[] | undefined) ?? [];
  const gap = Math.min(1.7, 4.4 / Math.max(1, riders.length));
  const people = riders.map((id, i) => {
    const who = actor(cast.get(id), 0.95);
    who.group.position.set((i - (riders.length - 1) / 2) * gap, 0, 0.1);
    cabin.add(who.group);
    return who.group;
  });
  const gone = left.map((id, i) => {
    const who = actor(cast.get(id), 0.95);
    group.add(who.group);
    return { g: who.group, i };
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
      people.forEach((g, i) => {
        g.position.y = crash ? fall * (1 - fall) * 5 : Math.abs(Math.sin(t * 3 + i)) * (data && !over ? 0.05 : 0.14);
        g.rotation.z = crash ? Math.sin(t * 30 + i) * 0.08 * (fall < 1 ? 1 : 0) : 0;
        g.rotation.x = crash && fall >= 1 ? -1.1 : 0;
      });
      gone.forEach(({ g, i }) => {
        const k = out(part(t, 0.1, 0.9));
        g.position.set(mix(2.4, 5.1 + i * 1.5, k), Math.abs(Math.sin(k * Math.PI * 3)) * 0.5, 1.2 + i * 0.4);
        g.rotation.y = k < 1 ? 1 : -0.3;
      });
      floor.scale.setScalar(data && !crash ? 0.7 + 0.3 * pop(part(t, 1.1, 1.5)) : 1 + Math.sin(t * 5) * 0.02);
      dust.burst(t - total * 0.4 - 0.4, 0, -1);
    },
    { eye: [4.4, 13.5, 2.1], veil: 0.82 },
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
      who.group.position.set(x, run < 1 ? Math.abs(Math.sin(t * 12)) * 0.45 : win ? Math.abs(Math.sin(t * 5)) * 0.5 : 0, 0);
      who.group.rotation.set(!win ? -ease(part(t, 1.8, 2.3)) * 1.3 : 0, run < 1 ? 1 : 0.2, 0);
      if (friend) {
        friend.group.position.set(x - 2.9, run < 1 ? Math.abs(Math.sin(t * 12 + 1.3)) * 0.45 : win ? Math.abs(Math.sin(t * 5 + 1)) * 0.5 : 0, -0.4);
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

/** Подлянка: слева кто, справа кому, между ними чем. */
export function trickShow(cast: Cast, pid: number, victim: number, card: string): Show {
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
  } else if (card === "hang") {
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
    const hand = makeHand("rock", colorOf(cast, pid));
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
      return rouletteShow(Number(d.n), cast, d.results as BetResult[]);
    case "casino":
      return casinoShow(cast, d);
    case "lift":
      return liftShow(cast, d.inside as number[], Number(d.level), d);
    case "split":
      return splitShow(cast, d);
    case "caught":
      return caughtShow(cast, pid);
    case "toll":
      return payShow(cast, pid, (d.tolls as { to: number }[]).map((t) => t.to), Number(d.amount));
    case "card":
      // эти видно на самой карте
      return d.card === "close" || d.card === "wreck" ? null : trickShow(cast, pid, Number(d.victim), String(d.card ?? ""));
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
export function stillFor(scene: Scene, cast: Cast): { key: string; make: () => Show } | null {
  if (scene.t === "races") return { key: "races", make: () => raceShow(null) };
  if (scene.t === "casino" && scene.stage !== "door" && scene.stage !== "again") {
    if (scene.game === "lift" && scene.stage === "play") return { key: `lift${scene.level}${scene.inside.join()}`, make: () => liftShow(cast, scene.inside, scene.level) };
    if (scene.game === "roulette") return { key: "wheel", make: () => rouletteShow(null) };
    const seats = scene.stage === "play" ? scene.inside : scene.bets.map((x) => x.pid);
    return { key: `table${scene.game}${scene.stage}${seats.join()}${JSON.stringify(scene.counts)}`, make: () => tableShow(cast, seats, scene.counts) };
  }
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

/** Стол ждёт: крупье за ним, перед ним те, кто уже поставил. */
function tableShow(cast: Cast, seats: number[], counts: Record<number, number>): Show {
  const group = new THREE.Group();
  const man = dealer();
  man.scale.setScalar(1.3);
  man.position.set(0, 0.1, -2.5);
  group.add(man);
  const gap = Math.min(3.5, 11 / Math.max(1, seats.length));
  const people = seats.map((id, i) => {
    const x = (i - (seats.length - 1) / 2) * gap;
    const who = actor(cast.get(id), 1);
    who.group.position.set(x, 0, -0.2);
    group.add(who.group);
    closed(group, x, counts[id] ?? 0, 0.74);
    return who.group;
  });
  return show(
    group,
    (t) => {
      man.position.y = 0.1 + Math.abs(Math.sin(t * 2)) * 0.08;
      people.forEach((g, i) => (g.position.y = Math.abs(Math.sin(t * 3 + i)) * 0.18));
    },
    { eye: [4.9, 12, 1.7], veil: 0.76, table: true },
  );
}

export { pop };
