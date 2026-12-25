import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ALLEYS, CASINO, CASINO_PRICE, CELLS, DISTRICTS, RING_PATH, RING_SIZE, buildCost, pointsOf } from "../../src/delo/board";
import { ALLEY_EVENTS, CARDS, EVENTS, HORSES, JOBS, MISSIONS, PIECES, type PieceId } from "../../src/delo/content";
import {
  BET, COLLECT, JACKPOT, PIG, SHAKE, FAST_MS, INTEREST, LOAN_FEE, MERCY_MS, PAYS, SALARY, START_CLEAN, act, addPlayer, buildNow, ownedBy, priceNow, upgrade, colorOf, createGame, dealerPlays, expire, finishGame, fits, heat, pl, promptFor, propertyOf, rentOf, sellPrice, settle, startGame, total, tttWinner,
  waiting, washOf, worthOf,
} from "../../src/delo/engine";
import { hash, newKey, seal, unseal } from "../../src/delo/seal";
import { canUndo, tick, type Inbox } from "../../src/delo/tick";
import type { Frame, Game, PlayingCard, Prompt, Rng } from "../../src/delo/types";
import { phoneView, publicView } from "../../src/delo/view";
import { newGame, seeded } from "./sim";

/** Случайность по списку: сначала заказанные числа, потом обычные. */
const scripted = (values: number[], seed = 1): Rng => {
  const queue = [...values];
  const rest = seeded(seed);
  return () => queue.shift() ?? rest();
};
/** Бросок ровно на эти кубики. */
const dice = (...list: number[]) => list.map((n) => (n - 0.5) / 6);
const rnd = seeded(42);

/** Стол без наследства, подлянок и свойств фигурок: чтобы каждое правило проверялось отдельно. */
function table(players = 4) {
  const g = newGame(players, seeded(7));
  for (const id of Object.keys(g.assets)) g.assets[Number(id)] = { owner: null, level: 0 };
  g.players.forEach((p) => {
    p.cards = [];
    p.fresh = [];
    p.mission = { id: "lap", from: 0, goal: 1e9 };
    (p as { piece: string }).piece = "nobody";
  });
  g.stack = [{ t: "turn", pid: g.players[0].id, stage: "start", n: 800 }];
  const [a, b, c, d] = g.players;
  return { g, a, b, c, d };
}
const ask = (g: Game, id: number) => promptFor(g, id) as Prompt;
const ids = (p: Prompt) => (p.kind === "choice" ? p.options.map((o) => o.id) : []);
const say = (g: Game, id: number, v: unknown, random: Rng = rnd, a = "choose") => assert.ok(act(g, id, { a, v }, random), `ответ ${String(v)} не принят: ${JSON.stringify(ask(g, id))}`);
/** Ставит вопрос поверх начатого хода игрока. */
const put = (g: Game, frame: Frame) => {
  g.stack = [{ t: "turn", pid: g.players[0].id, stage: "end", n: 900 }, { ...frame, n: 901 } as Frame];
  settle(g, rnd);
};
const roll = (g: Game, id: number, x: number, y: number) => {
  // третий кубик не равен первым двум, чтобы не выпали три одинаковых
  assert.ok(act(g, id, { a: "roll", v: 0.5 }, scripted(dice(x, y, x === 6 || y === 6 ? 1 : 6))));
  return act(g, id, { a: "choose", v: String(x + y) }, rnd);
};
const own = (g: Game, id: number, ...cells: number[]) => cells.forEach((c) => (g.assets[c].owner = id));
const card = (value: number): PlayingCard => ({ rank: String(value), suit: "♠", value });

describe("5. Карта", () => {
  it("кольцо из 40 клеток, переулки возвращаются на кольцо, 8 районов по 3 точки", () => {
    assert.equal(RING_SIZE, 40);
    let at = 0;
    for (let i = 0; i < RING_SIZE; i++) at = CELLS[at].next[0];
    assert.equal(at, 0, "по кольцу приходим на старт");
    for (const alley of ALLEYS) {
      let cell = CELLS[alley.from].next[1];
      for (let i = 0; i < alley.length; i++) {
        assert.equal(CELLS[cell].kind, "alley");
        cell = CELLS[cell].next[0];
      }
      assert.equal(cell, alley.to);
      assert.ok(alley.length < alley.to - alley.from, "переулок короче дороги");
    }
    assert.equal(DISTRICTS.length, 8);
    DISTRICTS.forEach((_, i) => assert.equal(pointsOf(i).length, 3));
  });
  it("есть все особые клетки", () => {
    for (const kind of ["start", "casino", "races", "shark", "fbi", "transport", "event", "job"]) assert.ok(CELLS.some((c) => c.kind === kind), kind);
  });
  it("форма неправильная: расстояние до центра заметно гуляет", () => {
    const r = RING_PATH.map(([x, z]) => Math.hypot(x, z));
    assert.ok(Math.max(...r) / Math.min(...r) > 1.5);
  });
});

describe("6. Деньги", () => {
  it("старт: 1500 чистых и ни одной грязной", () => {
    const { g } = table();
    assert.equal(START_CLEAN, 1500);
    for (const p of g.players) assert.deepEqual([p.clean, p.dirty, p.debt], [1500, 0, 0]);
  });
  it("за круг: зарплата чистыми, каждый бизнес отмывает часть грязных, долг растёт", () => {
    const { g, a } = table();
    own(g, a.id, 1, 3);
    a.dirty = 100;
    a.debt = 200;
    a.at = 38;
    assert.equal(washOf(g, a.id), 80);
    put(g, { t: "move", pid: a.id, left: 2 });
    assert.equal(a.at, 0);
    assert.equal(a.clean, 1500 + SALARY + 80);
    assert.equal(a.dirty, 20);
    assert.equal(a.debt, 200 * (1 + INTEREST));
    assert.equal(a.laps, 1);
  });
  it("отмыть можно не больше, чем есть", () => {
    const { g, a } = table();
    own(g, a.id, ...pointsOf(0));
    a.dirty = 30;
    a.at = 39;
    put(g, { t: "move", pid: a.id, left: 1 });
    assert.deepEqual([a.clean, a.dirty], [1500 + SALARY + 30, 0]);
  });
  it("дань приходит грязными, покупка идёт только за чистые", () => {
    const { g, a, b } = table();
    own(g, b.id, 1);
    put(g, { t: "pay", pid: a.id, to: b.id, amount: 100, why: "Дань" });
    say(g, a.id, "clean", rnd, "pay");
    assert.deepEqual([a.clean, b.clean, b.dirty], [1400, 1500, 100]);
    a.clean = 50;
    a.dirty = 5000;
    put(g, { t: "buy", pid: a.id, cell: 1 });
    assert.ok(!ids(ask(g, a.id)).includes("buy"), "за грязные точку не купить");
  });
  it("строить можно только за чистые", () => {
    const { g, a } = table();
    own(g, a.id, ...pointsOf(0));
    a.clean = 0;
    a.dirty = 5000;
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: 1 }];
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "roll");
    act(g, a.id, { a: "affairs" }, rnd);
    assert.ok(!ids(ask(g, a.id)).includes("build"));
  });
  it("взятка и казино берут только грязные", () => {
    const { g, a } = table();
    put(g, { t: "fbi", pid: a.id, bribe: 150 });
    assert.deepEqual(ids(ask(g, a.id)), ["open"], "чистыми не возьмёт");
    put(g, { t: "casino", pid: a.id, stage: "door", game: null, stake: 0, plays: 0, hands: {}, deck: [] });
    assert.ok(!ids(ask(g, a.id)).includes("play"));
    a.dirty = 500;
    put(g, { t: "fbi", pid: a.id, bribe: 150 });
    say(g, a.id, "bribe");
    assert.deepEqual([a.clean, a.dirty], [1500, 350]);
  });
  it("облава забирает все грязные и показывает найденное всем", () => {
    const { g, a, b } = table();
    a.dirty = 730;
    b.dirty = 40;
    put(g, { t: "fbi", pid: a.id, bribe: 150 });
    say(g, a.id, "open");
    assert.deepEqual([a.dirty, a.raided, b.dirty], [0, 730, 40]);
    const seen = publicView(g, 0);
    assert.equal(seen.players.find((p) => p.id === a.id)!.raided, 730);
    assert.ok(seen.log.some((l) => l.kind === "raid" && l.data.amount === 730));
  });
  it("чужие грязные не попадают ни на планшет, ни на чужой телефон", () => {
    const { g, a, b } = table();
    a.dirty = 77431;
    b.dirty = 55219;
    for (const frame of [{ t: "shark", pid: a.id }, { t: "repay", pid: a.id }, { t: "fbi", pid: a.id, bribe: 150 }, { t: "pay", pid: a.id, to: b.id, amount: 90, why: "x" }] as Frame[]) {
      put(g, frame);
      assert.ok(!/77431|77 431|55219|55 219/.test(JSON.stringify(publicView(g, 0))));
      const foreign = JSON.stringify(phoneView(g, b.id, b.tok, 0));
      assert.ok(!/77431|77 431/.test(foreign));
      assert.ok(foreign.includes("55219"), "свои видны");
      assert.equal(phoneView(g, a.id, "чужой ключ", 0).me, null, "без ключа телефона не видно ничего");
    }
  });
});

describe("7. Ход", () => {
  it("фишка идёт на сумму двух выбранных кубиков", () => {
    const { g, a } = table();
    assert.deepEqual(waiting(g), [a.id]);
    roll(g, a.id, 1, 2);
    assert.equal(a.at, 3);
  });
  it("сила броска ничего не решает", () => {
    const land = (power: number) => {
      const { g, a } = table();
      act(g, a.id, { a: "roll", v: power }, scripted(dice(1, 3, 6)));
      return JSON.stringify(ask(g, a.id));
    };
    assert.equal(land(0), land(1));
  });
  it("на развилке спрашивает дорогу; переулок возвращает на кольцо", () => {
    const { g, a } = table();
    a.at = 4;
    roll(g, a.id, 3, 3);
    assert.equal(ask(g, a.id).kind, "fork");
    assert.equal(a.at, 6);
    say(g, a.id, "1");
    assert.equal(a.at, 13, "три клетки переулка и обратно на кольцо");
    const second = table();
    second.a.at = 6;
    roll(second.g, second.a.id, 2, 2);
    say(second.g, second.a.id, "0");
    assert.equal(second.a.at, 10);
  });
  it("остановка на развилке ничего не спрашивает", () => {
    const { g, a } = table();
    a.at = 3;
    roll(g, a.id, 1, 2);
    assert.equal(a.at, 6);
    assert.notEqual(promptFor(g, a.id)?.kind, "fork");
  });
  it("свободная точка: купить", () => {
    const { g, a } = table();
    put(g, { t: "buy", pid: a.id, cell: 1 });
    assert.deepEqual(ids(ask(g, a.id)), ["buy", "auction"]);
    say(g, a.id, "buy");
    assert.equal(g.assets[1].owner, a.id);
    assert.equal(a.clean, 1500 - CELLS[1].price);
  });
  it("аукцион: «+100», «Пас», побеждает последняя ставка", () => {
    const { g, a, b, c, d } = table();
    put(g, { t: "buy", pid: a.id, cell: 39 });
    say(g, a.id, "auction");
    assert.deepEqual([...waiting(g)].sort(), [0, 1, 2, 3]);
    say(g, b.id, "bid");
    const first = (g.stack.at(-1) as Extract<Frame, { t: "auction" }>).bid;
    say(g, c.id, "bid");
    say(g, a.id, "pass");
    say(g, d.id, "pass");
    assert.equal(promptFor(g, a.id), null, "спасовал и свободен");
    say(g, b.id, "pass");
    assert.equal(g.assets[39].owner, c.id);
    assert.equal(c.clean, 1500 - first - 100);
    assert.equal(b.clean, 1500);
  });
  it("аукцион без ставок оставляет точку ничьей, молчание считается пасом", () => {
    const { g, a } = table();
    put(g, { t: "buy", pid: a.id, cell: 39 });
    say(g, a.id, "auction");
    const until = (g.stack.at(-1) as Extract<Frame, { t: "auction" }>).until;
    assert.equal(expire(g, until - 1, rnd), false);
    assert.equal(expire(g, until, rnd), true);
    assert.equal(g.assets[39].owner, null);
  });
  it("две ставки сразу по одной цене: вторая не удваивается втихую, а пас проходит всегда", () => {
    const { g, a, b, c } = table();
    put(g, { t: "buy", pid: a.id, cell: 39 });
    say(g, a.id, "auction");
    const kb = ask(g, b.id).key;
    const kc = ask(g, c.id).key;
    say(g, b.id, "bid");
    assert.equal(fits(g, c.id, { key: kc, a: "choose", v: "bid" }), false);
    assert.equal(fits(g, c.id, { key: kc, a: "choose", v: "pass" }), true);
    assert.equal(kb, kc);
  });
  it("чужая точка: заплатить или разборка", () => {
    const { g, a, b } = table();
    own(g, b.id, 3);
    b.at = 20;
    roll(g, a.id, 1, 2);
    assert.deepEqual(ids(ask(g, a.id)), ["pay", "duel"]);
    say(g, a.id, "pay");
    say(g, a.id, "clean", rnd, "pay");
    assert.equal(b.dirty, CELLS[3].rent);
    assert.equal(a.clean, 1500 - CELLS[3].rent);
  });
  it("весь район: дань вдвое, стройка до третьего уровня поднимает её дальше", () => {
    const { g, a } = table();
    const [x, y, z] = pointsOf(2);
    own(g, a.id, x, y);
    assert.equal(rentOf(g, x), CELLS[x].rent);
    own(g, a.id, z);
    assert.equal(rentOf(g, x), CELLS[x].rent * 2);
    a.clean = 5000;
    let last = rentOf(g, x);
    for (let level = 1; level <= 3; level++) {
      g.stack = [{ t: "turn", pid: a.id, stage: "start", n: 1 }];
      act(g, a.id, { a: "affairs" }, rnd);
      say(g, a.id, "build");
      const before = a.clean;
      say(g, a.id, String(x));
      assert.equal(g.assets[x].level, level);
      assert.equal(before - a.clean, buildCost(x));
      assert.ok(rentOf(g, x) > last);
      last = rentOf(g, x);
    }
    put(g, { t: "build", pid: a.id });
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "cells" && !prompt.cells.some((c) => c.id === x), "выше третьего не строим");
  });
  it("дань растёт после каждой заварушки, но не больше чем втрое", () => {
    const { g } = table();
    const at = (round: number) => heat({ ...g, round });
    assert.deepEqual([at(1), at(4), at(5), at(9), at(17), at(99)], [1, 1, 1.5, 2, 3, 3]);
  });
  it("нечем платить: продажа имущества", () => {
    const { g, a, b } = table();
    own(g, a.id, 1);
    a.clean = 10;
    put(g, { t: "pay", pid: a.id, to: b.id, amount: 40, why: "Дань" });
    assert.deepEqual(ids(ask(g, a.id)), ["sell", "loan"]);
    say(g, a.id, "sell");
    say(g, a.id, "1");
    assert.equal(g.assets[1].owner, null);
    assert.equal(a.clean, 10 + sellPrice({ ...g, assets: { 1: { owner: 0, level: 0 } } } as Game, 1));
    assert.equal(ask(g, a.id).kind, "pay", "теперь хватает, платим");
  });
  it("нечем платить: заём под грабительский процент", () => {
    const { g, a, b } = table();
    a.clean = 10;
    put(g, { t: "pay", pid: a.id, to: b.id, amount: 300, why: "Дань" });
    say(g, a.id, "loan");
    assert.equal(a.dirty, 300);
    assert.equal(a.debt, 300 * (1 + LOAN_FEE));
    say(g, a.id, "dirty", rnd, "pay");
    assert.equal(b.dirty, 300);
  });
  it("не хватает ни чистых, ни грязных по отдельности: платит всё вместе", () => {
    const { g, a, b } = table();
    a.clean = 60;
    a.dirty = 60;
    put(g, { t: "pay", pid: a.id, to: b.id, amount: 100, why: "Дань" });
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "pay" && prompt.mix && !prompt.clean && !prompt.dirty);
    say(g, a.id, "mix", rnd, "pay");
    assert.deepEqual([a.dirty, a.clean, b.dirty], [0, 20, 100]);
  });
  it("из застроенного района сперва сносят ремонт", () => {
    const { g, a } = table();
    const [x, y, z] = pointsOf(0);
    own(g, a.id, x, y, z);
    g.assets[x].level = 1;
    a.clean = 0;
    put(g, { t: "pay", pid: a.id, to: null, amount: 5, why: "x", selling: true });
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "cells");
    assert.deepEqual(prompt.cells.map((c) => c.id), [x]);
    assert.equal(sellPrice(g, x), Math.round((buildCost(x) * 0.6) / 10) * 10);
  });
  it("сделка: что даю, что беру, «Согласен»", () => {
    const { g, a, b } = table();
    own(g, a.id, 1);
    own(g, b.id, 3);
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: 1 }];
    act(g, a.id, { a: "affairs" }, rnd);
    say(g, a.id, "deal");
    assert.equal(act(g, a.id, { a: "deal", v: { to: b.id, give: { cells: [3], money: 0 }, take: { cells: [], money: 0 } } }, rnd), false, "чужое отдать нельзя");
    assert.equal(act(g, a.id, { a: "deal", v: { to: b.id, give: { cells: [], money: 99999 }, take: { cells: [], money: 0 } } }, rnd), false, "больше, чем есть, нельзя");
    assert.ok(act(g, a.id, { a: "deal", v: { to: b.id, give: { cells: [1], money: 200 }, take: { cells: [3], money: 0 } } }, rnd));
    assert.equal(g.assets[1].owner, a.id, "до согласия ничего не меняется");
    const offer = ask(g, b.id);
    assert.ok(offer.kind === "offer" && offer.give.length === 1 && offer.take.length === 2);
    assert.ok(act(g, b.id, { a: "yes" }, rnd));
    assert.deepEqual([g.assets[1].owner, g.assets[3].owner, a.clean, b.clean], [b.id, a.id, 1300, 1700]);
    assert.equal(ask(g, a.id).kind, "roll", "ход продолжается");
  });
  it("отказ от сделки ничего не меняет", () => {
    const { g, a, b } = table();
    own(g, a.id, 1);
    put(g, { t: "dealwait", from: a.id, to: b.id, give: { cells: [1], money: 0 }, take: { cells: [], money: 500 } });
    act(g, b.id, { a: "no" }, rnd);
    assert.deepEqual([g.assets[1].owner, b.clean], [a.id, 1500]);
  });
  it("транспорт везёт до следующей остановки", () => {
    const { g, a } = table();
    a.at = 5;
    put(g, { t: "ride", pid: a.id, to: 15 });
    say(g, a.id, "ride");
    assert.deepEqual([a.at, a.clean], [15, 1450]);
  });
});

describe("8. Азарт", () => {
  const edge = (payout: number, chance: number) => 1 - payout * chance;
  it("рулетка и кости: преимущество заведения 5–10 %", () => {
    const reds = Array.from({ length: 38 }, (_, n) => colorOf(n)).filter((c) => c === "red").length;
    for (const e of [edge(PAYS.color, reds / 38), edge(PAYS.zero, 2 / 38), edge(PAYS.dice, 15 / 36), edge(PAYS.seven, 6 / 36)]) assert.ok(e >= 0.05 && e <= 0.1, String(e));
  });
  it("«очко»: преимущество заведения 5–10 % при разумной игре", () => {
    const random = seeded(5);
    const { g, a } = table();
    let staked = 0;
    let back = 0;
    for (let i = 0; i < 60000; i++) {
      a.dirty = 100;
      g.log = [];
      g.stack = [{ t: "turn", pid: a.id, stage: "end", n: 1 }, { t: "casino", pid: a.id, stage: "stake", game: "ochko", stake: 0, plays: 0, hands: {}, deck: [], n: 2 }];
      act(g, a.id, { a: "choose", v: "100" }, random);
      for (let p = promptFor(g, a.id); p?.kind === "cards"; p = promptFor(g, a.id)) act(g, a.id, { a: p.total < 16 ? "hit" : "stand" }, random);
      staked += 100;
      back += a.dirty;
      g.turnNo = 1;
      g.round = 1;
      g.phase = "play";
    }
    const e = 1 - back / staked;
    assert.ok(e >= 0.05 && e <= 0.1, `преимущество ${(e * 100).toFixed(1)} %`);
  });
  it("крупье берёт до 17", () => {
    const hand = [card(6), card(6)];
    dealerPlays(hand, [card(2), card(4), card(3)]);
    assert.ok(total(hand) >= 17);
    assert.equal(total([{ rank: "Т", suit: "♠", value: 11 }, { rank: "Т", suit: "♥", value: 11 }]), 21, "два туза дают очко");
  });
  it("казино можно купить; хозяин забирает проигрыши и платит выигрыши", () => {
    const { g, a, b } = table();
    const door: Frame = { t: "casino", pid: a.id, stage: "door", game: null, stake: 0, plays: 0, hands: {}, deck: [] };
    put(g, door);
    say(g, a.id, "own");
    assert.deepEqual([g.assets[CASINO].owner, a.clean], [a.id, 1500 - CASINO_PRICE]);
    b.dirty = 300;
    a.dirty = 500;
    const bet = (n: number) => {
      put(g, { ...door, pid: b.id });
      say(g, b.id, "play");
      say(g, b.id, "roulette");
      say(g, b.id, "100");
      say(g, b.id, "red", () => (n + 0.5) / 38);
    };
    bet(2); // чёрное
    assert.deepEqual([b.dirty, a.dirty], [200, 600]);
    bet(1); // красное
    assert.deepEqual([b.dirty, a.dirty], [300, 500]);
  });
  it("ипподром: ставят все, выплата по объявленному коэффициенту", () => {
    const { g, a, b, c, d } = table();
    put(g, { t: "races", bets: {}, until: 1 });
    assert.equal(waiting(g).length, 4);
    say(g, a.id, "0");
    say(g, b.id, "3");
    say(g, c.id, "pass");
    say(g, d.id, "0", () => 0.99);
    assert.equal(b.dirty, Math.round(BET * HORSES[3].pays));
    assert.deepEqual([a.clean, b.clean, c.clean], [1400, 1400, 1500]);
    assert.equal(HORSES.reduce((n, h) => n + h.chance, 0), 100);
  });
  it("крупное дело: показанный шанс честный", () => {
    const random = seeded(11);
    for (const [job, { chance, win }] of JOBS.entries()) {
      let wins = 0;
      for (let i = 0; i < 4000; i++) {
        const { g, a } = table(2);
        put(g, { t: "job", pid: a.id, job });
        act(g, a.id, { a: "choose", v: "go" }, random);
        if (a.dirty === win) wins++;
      }
      assert.ok(Math.abs((wins / 4000) * 100 - chance) < 3, `${JOBS[job].title}: ${wins / 40} вместо ${chance}`);
    }
  });
  it("ростовщик даёт грязные, а в конце хода приходит за большим долгом", () => {
    const { g, a } = table();
    put(g, { t: "shark", pid: a.id });
    say(g, a.id, "loan");
    assert.deepEqual([a.dirty, a.debt], [500, 600]);
    g.elapsed = MERCY_MS;
    a.debt = 1200;
    put(g, { t: "note", pid: a.id, title: "", text: "" });
    say(g, a.id, "ok");
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "pay" && prompt.amount === COLLECT);
    say(g, a.id, "clean", rnd, "pay");
    assert.equal(a.debt, 700);
  });
  it("банкрот не выбывает: подрабатывает и возвращается", () => {
    const { g, a, b } = table();
    g.elapsed = MERCY_MS + 1;
    own(g, a.id, 1);
    a.clean = 5;
    a.debt = 990;
    put(g, { t: "pay", pid: a.id, to: b.id, amount: 5000, why: "Дань" });
    say(g, a.id, "sell");
    say(g, a.id, "1");
    assert.ok(a.broke);
    assert.deepEqual([a.clean, a.dirty, a.debt, propertyOf(g, a.id)], [0, 0, 0, 0]);
    assert.ok(b.dirty > 0, "остатки достаются кредитору");
    for (let i = 0; i < 3; i++) {
      g.stack = [{ t: "turn", pid: a.id, stage: "start", n: 1 }];
      settle(g, rnd);
      assert.deepEqual(ids(ask(g, a.id)), ["work", "luck"]);
      say(g, a.id, "work");
    }
    assert.equal(a.broke, false);
    assert.equal(a.clean, 300);
  });
  it("редкий шанс банкрота поднимает его сразу", () => {
    const { g, a } = table();
    a.broke = true;
    a.clean = 0;
    put(g, { t: "odd", pid: a.id, boss: null, job: 0 });
    say(g, a.id, "luck", () => 0.1);
    assert.deepEqual([a.broke, a.clean], [false, 700]);
  });
  it("в первые 15 минут вместо банкротства растёт долг", () => {
    const { g, a, b } = table();
    a.clean = 0;
    a.debt = 990;
    put(g, { t: "pay", pid: a.id, to: b.id, amount: 1500, why: "Дань" });
    assert.equal(a.broke, false);
    assert.equal(ask(g, a.id).kind, "pay");
  });
});

describe("9. Разборки", () => {
  const duel = (g: Game, a: number, b: number, game: string, reason: object): Frame =>
    ({ t: "duel", a, b, reason, stage: "play", options: [], game, bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], board: ".........", mover: a }) as Frame;
  const rent = { kind: "rent", cell: 3, amount: 100 };

  it("выиграл и не платишь", () => {
    const { g, a, b } = table();
    put(g, duel(g, a.id, b.id, "dice", rent));
    say(g, a.id, 1, scripted(dice(6, 6)), "throw");
    say(g, b.id, 1, scripted(dice(1, 1)), "throw");
    assert.deepEqual([a.clean, b.dirty], [1500, 0]);
    assert.equal(promptFor(g, a.id), null);
  });
  it("проиграл и платишь вдвое", () => {
    const { g, a, b } = table();
    put(g, duel(g, a.id, b.id, "dice", rent));
    say(g, a.id, 1, scripted(dice(1, 1)), "throw");
    say(g, b.id, 1, scripted(dice(6, 6)), "throw");
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "pay" && prompt.amount === 200);
  });
  it("двое на клетке: тоже разборка, а потом сама клетка", () => {
    const { g, a, b } = table();
    b.at = 5;
    roll(g, a.id, 2, 3);
    const f = g.stack.at(-1)!;
    assert.ok(f.t === "duel" && f.reason.kind === "clash" && f.a === a.id && f.b === b.id);
    assert.equal(g.stack.at(-2)!.t, "ride");
  });
  it("камень-ножницы-бумага: ничья переигрывается", () => {
    const { g, a, b } = table();
    put(g, duel(g, a.id, b.id, "rps", rent));
    say(g, a.id, "rock");
    assert.equal(promptFor(g, a.id), null);
    say(g, b.id, "rock");
    say(g, a.id, "rock");
    say(g, b.id, "scissors");
    assert.equal(a.stats.duels, 1);
  });
  it("крестики-нолики: ход по очереди, занятую клетку не взять", () => {
    const { g, a, b } = table();
    put(g, duel(g, a.id, b.id, "ttt", rent));
    say(g, a.id, 0);
    assert.equal(promptFor(g, a.id), null);
    assert.equal(act(g, b.id, { a: "choose", v: 0 }, rnd), false);
    say(g, b.id, 3);
    say(g, a.id, 1);
    say(g, b.id, 4);
    say(g, a.id, 2);
    assert.equal(a.stats.duels, 1);
    assert.equal(tttWinner("XOXOXOOXO"), null);
  });
  it("орёл или решка", () => {
    const { g, a, b } = table();
    put(g, duel(g, a.id, b.id, "coin", rent));
    assert.equal(promptFor(g, b.id), null);
    say(g, a.id, "heads", () => 0.9);
    assert.equal(b.stats.duels, 1);
  });
  it("«очко» на двоих: перебор проигрывает", () => {
    const { g, a, b } = table();
    const f = duel(g, a.id, b.id, "ochko", rent) as Extract<Frame, { t: "duel" }>;
    f.hands = { [a.id]: { cards: [card(10), card(8)], done: false }, [b.id]: { cards: [card(10), card(9)], done: false } };
    f.deck = [card(10)];
    put(g, f);
    say(g, a.id, null, rnd, "stand");
    say(g, b.id, null, rnd, "hit");
    assert.equal(a.stats.duels, 1);
  });
  it("армрестлинг: победителя подтверждают оба", () => {
    const { g, a, b } = table();
    put(g, duel(g, a.id, b.id, "arm", rent));
    say(g, a.id, a.id);
    say(g, b.id, b.id);
    assert.equal(a.stats.duels + b.stats.duels, 0, "показания расходятся: спрашивает снова");
    say(g, a.id, b.id);
    say(g, b.id, b.id);
    assert.equal(b.stats.duels, 1);
  });
  it("вечной ничьей не бывает", () => {
    const { g, a, b } = table();
    put(g, duel(g, a.id, b.id, "rps", rent));
    for (let i = 0; i < 5; i++) {
      say(g, a.id, "rock");
      say(g, b.id, "rock");
    }
    assert.equal(a.stats.duels + b.stats.duels, 1);
    const win = g.log.findLast((l) => l.kind === "duelwin")!;
    assert.ok(win.data.picks, "планшету есть что показать");
  });
  it("остальные ставят на участников, угадавший удваивает", () => {
    const { g, a, b, c, d } = table();
    const f = duel(g, a.id, b.id, "coin", rent) as Extract<Frame, { t: "duel" }>;
    f.stage = "pick";
    f.options = ["coin", "dice"];
    put(g, f);
    say(g, a.id, "coin");
    assert.deepEqual([...waiting(g)].sort(), [c.id, d.id].sort());
    say(g, c.id, a.id);
    say(g, d.id, b.id);
    say(g, a.id, "heads", () => 0.1);
    assert.deepEqual([c.clean, c.dirty, d.clean, d.dirty], [1400, 200, 1400, 0]);
  });
  it("ставка второго зрителя не сбрасывается из-за первого", () => {
    const { g, a, b, c, d } = table();
    const f = duel(g, a.id, b.id, "coin", rent) as Extract<Frame, { t: "duel" }>;
    f.stage = "bet";
    f.until = 1e12;
    put(g, f);
    const key = ask(g, d.id).key;
    say(g, c.id, "pass");
    assert.equal(ask(g, d.id).key, key);
  });
  it("каждые 4 круга общая заварушка, банк забирает один", () => {
    const { g } = table();
    const random = seeded(3);
    const rounds: number[] = [];
    g.mode = "long";
    for (let round = 2; round <= 9; round++) {
      g.round = round - 1;
      g.stack = [{ t: "turn", pid: g.players[3].id, stage: "end", n: 1 }];
      settle(g, random);
      if (g.stack.at(-1)!.t === "brawl") rounds.push(g.round);
    }
    assert.deepEqual(rounds, [5, 9]);
    const f = g.stack.at(-1) as Extract<Frame, { t: "brawl" }>;
    const before = g.players.reduce((n, p) => n + p.dirty, 0);
    for (let guard = 0; g.stack.at(-1)!.t === "brawl" && guard < 200; guard++) {
      const id = waiting(g)[0];
      const prompt = ask(g, id);
      act(g, id, prompt.kind === "cards" ? { a: "stand" } : prompt.kind === "tap" || prompt.kind === "quick" ? { a: "score", v: 200 + id } : { a: "choose", v: "heads" }, random);
    }
    assert.equal(g.players.reduce((n, p) => n + p.dirty, 0) - before, f.pot);
  });
  it("подлянка: украсть точку через разборку", () => {
    const { g, a, b } = table();
    own(g, b.id, 3);
    a.cards = ["steal"];
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: 1 }];
    act(g, a.id, { a: "affairs" }, rnd);
    say(g, a.id, "trick");
    say(g, a.id, "steal");
    say(g, a.id, "3");
    assert.deepEqual(a.cards, []);
    const f = g.stack.at(-1) as Extract<Frame, { t: "duel" }>;
    f.game = "coin";
    f.stage = "play";
    say(g, a.id, "heads", () => 0.1);
    assert.equal(g.assets[3].owner, a.id);
    assert.equal(g.betrayals.length, 1);
  });
  it("застроенный район украсть нельзя", () => {
    const { g, a, b } = table();
    own(g, b.id, ...pointsOf(0));
    g.assets[pointsOf(0)[0]].level = 1;
    a.cards = ["steal"];
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: 1 }];
    act(g, a.id, { a: "affairs" }, rnd);
    assert.ok(!ids(ask(g, a.id)).includes("trick"));
  });
  it("подлянка: натравить ФБР", () => {
    const { g, a, b } = table();
    a.cards = ["fbi"];
    b.dirty = 400;
    put(g, { t: "sic", pid: a.id });
    say(g, a.id, b.id);
    assert.deepEqual([b.dirty, b.raided, a.cards.length], [0, 400, 0]);
  });
  it("подлянка: перекупить ставку", () => {
    const { g, a, b } = table();
    a.cards = ["outbid"];
    put(g, { t: "auction", cell: 39, bid: 300, by: b.id, out: [], until: 1e12 });
    say(g, a.id, "outbid");
    assert.deepEqual([g.assets[39].owner, a.clean, b.clean], [a.id, 1200, 1500]);
    assert.equal(g.betrayals[0].victim, b.id);
  });
});

describe("11. События", () => {
  it("их не меньше 80, все разные, и каждое срабатывает", () => {
    assert.ok(EVENTS.length >= 80);
    assert.equal(new Set(EVENTS.map((e) => e.title)).size, EVENTS.length);
    assert.equal(new Set([...EVENTS, ...ALLEY_EVENTS].map((e) => e.text)).size, EVENTS.length + ALLEY_EVENTS.length);
    for (const [i] of EVENTS.entries()) {
      const { g, a, b } = table();
      own(g, a.id, ...pointsOf(1));
      g.assets[pointsOf(1)[0]].level = 1;
      a.dirty = b.dirty = 300;
      a.at = 0;
      g.deck.events = [i];
      roll(g, a.id, 1, 1);
      assert.ok(g.log.some((l) => l.kind === "event" && l.text === EVENTS[i].title), EVENTS[i].title);
      for (let guard = 0; g.stack[0].t === "turn" && (g.stack[0] as { pid: number }).pid === a.id && guard < 60; guard++) {
        const id = waiting(g)[0];
        const p = ask(g, id);
        const move = p.kind === "choice" ? { a: "choose", v: p.options.at(-1)!.id } : p.kind === "pay" ? { a: "pay", v: p.clean ? "clean" : p.dirty ? "dirty" : "mix" } : p.kind === "fork" ? { a: "choose", v: "0" } : p.kind === "cards" ? { a: "stand" } : p.kind === "tap" || p.kind === "quick" ? { a: "score", v: 200 + id } : { a: "choose", v: p.kind === "rps" ? "rock" : p.kind === "ttt" ? p.board.indexOf(".") : 1 };
        assert.ok(act(g, id, move, rnd), `${EVENTS[i].title}: ${p.kind}`);
      }
      for (const p of g.players) assert.ok(p.clean >= 0 && p.dirty >= 0 && p.debt >= 0, EVENTS[i].title);
    }
  });
  it("семь фигурок, пять подлянок", () => {
    assert.equal(PIECES.length, 7);
    assert.equal(Object.keys(CARDS).length, 5);
  });
});

describe("12. Конец партии", () => {
  it("быстрая: после 45 минут доигрывают круг", () => {
    const { g, a, d } = table();
    g.elapsed = FAST_MS + 1;
    g.stack = [{ t: "turn", pid: a.id, stage: "end", n: 1 }];
    settle(g, rnd);
    assert.equal(g.phase, "play", "круг ещё не закончен");
    g.stack = [{ t: "turn", pid: d.id, stage: "end", n: 1 }];
    settle(g, rnd);
    assert.equal(g.phase, "final");
  });
  it("длинная идёт, пока не нажмут «Закончить»", () => {
    const { g, d } = table();
    g.mode = "long";
    g.elapsed = FAST_MS * 5;
    g.stack = [{ t: "turn", pid: d.id, stage: "end", n: 1 }];
    settle(g, rnd);
    assert.equal(g.phase, "play");
    tick(g, new Map(), 1000, { do: "finish" }, rnd);
    assert.equal(g.phase, "final");
  });
  it("побеждают чистые и имущество минус долги, грязные не считаются", () => {
    const { g, a, b } = table();
    a.dirty = 99999;
    a.debt = 200;
    own(g, b.id, 39);
    assert.equal(worthOf(g, a), 1300);
    assert.equal(worthOf(g, b), 1500 + CELLS[39].price);
    finishGame(g);
    assert.equal(g.result!.ranking[0].pid, b.id);
    assert.equal(g.result!.ranking.at(-1)!.pid, a.id);
    assert.equal(g.result!.ranking.at(-1)!.dirty, 99999, "в конце заначку показывают всем");
  });
  it("награды: крыса, друг ростовщика, самое подлое предательство", () => {
    const { g, a, b, c } = table();
    a.stats.rat = 5;
    b.stats.borrowed = 900;
    g.betrayals = [{ pid: c.id, victim: a.id, score: 10, text: "мелочь" }, { pid: a.id, victim: b.id, score: 500, text: "подлость" }];
    finishGame(g);
    assert.deepEqual(g.result!.awards.map((x) => [x.title, x.pid]), [["Главная крыса", a.id], ["Лучший друг ростовщика", b.id], ["Самое подлое предательство", a.id]]);
    assert.equal(g.result!.awards[2].text, "подлость");
  });
});

describe("13. Надёжность", () => {
  const box = (g: Game, id: number, a: string, v?: unknown, key = ask(g, id).key): [number, Inbox] => [id, { tok: pl(g, id).tok, name: "", move: { key, a, v } }];

  it("двойное нажатие не списывает дважды", () => {
    const { g, a } = table();
    put(g, { t: "pay", pid: a.id, to: null, amount: 100, why: "x" });
    const boxes = new Map([box(g, a.id, "pay", "clean")]);
    tick(g, boxes, 1000, null, rnd);
    tick(g, boxes, 2000, null, rnd);
    tick(g, boxes, 3000, null, rnd);
    assert.equal(a.clean, 1400);
  });
  it("чужой телефон не может ответить за игрока", () => {
    const { g, a } = table();
    put(g, { t: "pay", pid: a.id, to: null, amount: 100, why: "x" });
    tick(g, new Map([[a.id, { tok: "чужой", name: "", move: { key: ask(g, a.id).key, a: "pay", v: "clean" } }]]), 1000, null, rnd);
    assert.equal(a.clean, 1500);
  });
  it("сохранение посреди разборки: партия продолжается с того же вопроса", () => {
    const { g, a, b } = table();
    b.at = 5;
    roll(g, a.id, 2, 3);
    const copy = JSON.parse(JSON.stringify(g)) as Game;
    assert.deepEqual(promptFor(copy, a.id), promptFor(g, a.id));
    const r1 = seeded(9);
    const r2 = seeded(9);
    const v = ids(ask(g, a.id))[0];
    act(g, a.id, { a: "choose", v }, r1);
    act(copy, a.id, { a: "choose", v }, r2);
    assert.deepEqual(copy, JSON.parse(JSON.stringify(g)));
  });
  it("запечатанная копия открывается только своим ключом и не поддаётся правке", () => {
    const { g, a } = table();
    g.key = newKey();
    a.dirty = 4321;
    const blob = seal(g);
    assert.equal(unseal(blob, g.key)!.players.find((p) => p.id === a.id)!.dirty, 4321);
    assert.equal(unseal(blob, newKey()), null);
    const broken = Buffer.from(blob, "base64url");
    broken[60] ^= 1;
    assert.equal(unseal(broken.toString("base64url"), g.key), null);
    assert.ok(!Buffer.from(blob, "base64url").toString("latin1").includes("4321"));
    assert.ok(!JSON.stringify(publicView(g, 0)).includes(g.key), "ключ на планшет не уходит");
    assert.equal(phoneView(g, a.id, a.tok, 0).key, g.key);
  });
  it("отмена возвращает к началу хода и не повторяет старый ответ", () => {
    const { g, a } = table();
    tick(g, new Map(), 1000, null, rnd);
    assert.equal(canUndo(g), false);
    a.at = 0;
    const old = new Map([box(g, a.id, "roll", 0.5)]);
    tick(g, old, 2000, null, scripted(dice(1, 2, 6)));
    tick(g, new Map([box(g, a.id, "choose", "3")]), 2500, null, rnd);
    assert.equal(pl(g, a.id).at, 3);
    assert.ok(canUndo(g));
    tick(g, old, 3000, { do: "undo" }, rnd);
    assert.equal(pl(g, a.id).at, 0);
    assert.equal(ask(g, a.id).kind, "roll");
    tick(g, old, 4000, null, rnd);
    assert.equal(pl(g, a.id).at, 0, "старый бросок не сработал второй раз");
  });
  it("за отошедшего можно решить с планшета", () => {
    const { g, a } = table();
    tick(g, new Map(), 1000, { do: "decide", id: a.id }, rnd);
    assert.ok(g.log.some((l) => l.kind === "roll") || g.stack.length > 1);
  });
  it("новый телефон пускают только с планшета", () => {
    const { g, a } = table();
    const claim = { id: a.id, tok: hash("новый"), c: "c1", at: 1000 };
    tick(g, new Map(), 1000, null, rnd, claim);
    assert.equal(publicView(g, 0).claim!.id, a.id);
    assert.notEqual(a.tok, claim.tok);
    tick(g, new Map(), 1100, { do: "claim", c: "c1", ok: true }, rnd, claim);
    assert.equal(a.tok, claim.tok);
    assert.equal(g.claim, null);
  });
  it("закрытый планшет не съедает время партии", () => {
    const { g } = table();
    tick(g, new Map(), 1000, null, rnd);
    const before = g.elapsed;
    tick(g, new Map(), 1000 + 3 * 3600_000, null, rnd);
    assert.ok(g.elapsed - before <= 25_000);
  });
});

describe("Меньше четырёх игроков", () => {
  it("двое и трое играют без подсадных, одному подсаживают соперника", () => {
    for (const n of [2, 3]) assert.equal(table(n).g.players.filter((p) => p.bot).length, 0);
    const solo = createGame("1", "h", "s", "k", 0);
    addPlayer(solo, { id: 0, tok: "t", name: "Один" });
    startGame(solo, rnd);
    assert.equal(solo.players.length, 2);
    assert.equal(solo.players.filter((p) => p.bot).length, 1);
  });
  it("подсадной ходит сам, без телефона", () => {
    const g = createGame("1", "h", "s", "k", 0);
    addPlayer(g, { id: 0, tok: "t", name: "Один" });
    startGame(g, rnd);
    const bot = g.players.find((p) => p.bot)!;
    for (const p of g.players) p.mission = { id: "lap", from: 0, goal: 1e9 };
    g.stack = [{ t: "turn", pid: bot.id, stage: "start", n: 1 }];
    g.busy = 0;
    for (let now = 1000; now < 60000 && !g.log.some((l) => l.kind === "roll"); now += 1000) tick(g, new Map(), now, null, rnd);
    assert.ok(g.log.some((l) => l.kind === "roll" && l.pid === bot.id));
  });
});

describe("Новое: выбор, поручения, новости, фигурки", () => {
  it("из трёх кубиков выбирают сумму двух, и видно, куда она приведёт", () => {
    const { g, a } = table();
    act(g, a.id, { a: "roll", v: 1 }, scripted(dice(1, 2, 4)));
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "choice");
    assert.deepEqual(ids(prompt), ["3", "5", "6"]);
    assert.ok(prompt.options[0].label.includes(CELLS[3].name));
    assert.ok(prompt.options[0].sub!.includes("Свободно"));
    assert.equal(act(g, a.id, { a: "choose", v: "12" }, rnd), false, "сумму со стороны взять нельзя");
    say(g, a.id, "5");
    assert.equal(a.at, 5);
  });
  it("три одинаковых: банк и ход без лишнего вопроса", () => {
    const { g, a } = table();
    act(g, a.id, { a: "roll", v: 1 }, scripted(dice(2, 2, 2)));
    assert.equal(a.at, 4);
    assert.equal(a.dirty, JACKPOT);
  });
  it("в начале у каждого две точки, подлянка и поручение", () => {
    for (const n of [2, 3, 4]) {
      const g = newGame(n, seeded(n));
      for (const p of g.players) {
        assert.equal(ownedBy(g, p.id).length, 2);
        assert.equal(p.cards.length, 1);
        assert.equal(p.clean, START_CLEAN);
      }
      assert.equal(waiting(g).length, n, "поручение или подлянку все смотрят сразу");
    }
  });
  it("поручение: выполнил, получил чистыми и сразу выбираешь новое", () => {
    const { g, a } = table();
    a.mission = { id: "buy", from: 0, goal: 1 };
    put(g, { t: "buy", pid: a.id, cell: 1 });
    say(g, a.id, "buy");
    assert.equal(a.clean, 1500 - CELLS[1].price + MISSIONS.buy.pay);
    const prompt = ask(g, a.id);
    assert.equal(prompt.title, "Поручение Дона");
    say(g, a.id, ids(prompt)[0]);
    assert.ok(a.mission);
  });
  it("чужое поручение не видно ни на планшете, ни на другом телефоне", () => {
    const { g, a, b } = table();
    a.mission = { id: "horse", from: 0, goal: 1 };
    assert.ok(!JSON.stringify(publicView(g, 0)).includes(MISSIONS.horse.text));
    assert.ok(!JSON.stringify(phoneView(g, b.id, b.tok, 0)).includes(MISSIONS.horse.text));
    assert.ok(JSON.stringify(phoneView(g, a.id, a.tok, 0)).includes(MISSIONS.horse.text));
  });
  it("новость приходит каждый второй круг и держится до следующей", () => {
    const { g } = table();
    g.mode = "long";
    const seen: (string | undefined)[] = [];
    for (let round = 2; round <= 6; round++) {
      g.round = round - 1;
      g.stack = [{ t: "turn", pid: g.players[3].id, stage: "end", n: 1 }];
      settle(g, rnd);
      seen.push(g.news?.id);
    }
    assert.ok(seen[0]);
    assert.equal(seen[0], seen[1]);
    assert.notEqual(seen[1], seen[2]);
    assert.equal(seen[2], seen[3]);
  });
  it("новости меняют цены, дань, зарплату, отмыв, стройку, заём и облавы", () => {
    const { g, a, b } = table();
    const [x, y, z] = pointsOf(0);
    own(g, a.id, x, y, z);
    const base = [rentOf(g, x), priceNow(g, a, 39), washOf(g, a.id), buildNow(g, a, x)];
    g.news = { id: "fest", district: 0 };
    assert.equal(rentOf(g, x), base[0] * 2);
    g.news = { id: "sale", district: -1 };
    assert.equal(priceNow(g, a, 39), Math.round((base[1] * 0.7) / 10) * 10);
    g.news = { id: "laundry", district: -1 };
    assert.equal(washOf(g, a.id), base[2] * 2);
    g.news = { id: "bricks", district: -1 };
    assert.equal(buildNow(g, a, x), Math.round((base[3] * 0.5) / 10) * 10);
    g.news = { id: "salary", district: -1 };
    a.at = 39;
    put(g, { t: "move", pid: a.id, left: 1 });
    assert.equal(a.clean, 1900);
    g.news = { id: "kind", district: -1 };
    put(g, { t: "shark", pid: b.id });
    say(g, b.id, "loan");
    assert.equal(b.debt, 500);
    g.news = { id: "calm", district: -1 };
    b.at = 12;
    g.stack = [{ t: "turn", pid: b.id, stage: "start", n: 1 }];
    roll(g, b.id, 1, 1);
    assert.equal(b.dirty, 500, "ФБР в отпуске");
  });
  it("у каждой фигурки своё свойство", () => {
    const { g, a, b } = table();
    const as = (piece: PieceId) => ((a as { piece: PieceId }).piece = piece);
    own(g, a.id, ...pointsOf(0));
    const [x] = pointsOf(0);
    const plain = { wash: washOf(g, a.id), price: priceNow(g, a, 39), build: buildNow(g, a, x) };
    as("suitcase");
    assert.equal(washOf(g, a.id), plain.wash * 2);
    as("duck");
    assert.ok(priceNow(g, a, 39) < plain.price);
    as("boots");
    assert.ok(buildNow(g, a, x) < plain.build);
    as("shoe");
    a.dirty = 400;
    put(g, { t: "fbi", pid: a.id, bribe: 150 });
    say(g, a.id, "open");
    assert.deepEqual([a.dirty, a.raided], [200, 200]);
    as("cadillac");
    a.dirty = 0;
    a.at = 39;
    put(g, { t: "move", pid: a.id, left: 1 });
    assert.equal(a.clean, 1500 + SALARY + 100);
    as("dumpling");
    a.cards = [];
    a.at = 39;
    put(g, { t: "move", pid: a.id, left: 1 });
    assert.equal(a.cards.length, 2);
    as("goose");
    a.dirty = 0;
    put(g, { t: "duel", a: a.id, b: b.id, reason: { kind: "rent", cell: 3, amount: 100 }, stage: "play", options: [], game: "coin", bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], board: ".........", mover: a.id });
    say(g, a.id, "heads", () => 0.1);
    assert.equal(a.dirty, 150);
  });
  it("разборка на скорость: у кого больше касаний и кто быстрее", () => {
    for (const [game, x, y] of [["tap", 40, 31], ["quick", 280, 410], ["quick", 9000, 9999]] as const) {
      const { g, a, b } = table();
      put(g, { t: "duel", a: a.id, b: b.id, reason: { kind: "rent", cell: 3, amount: 100 }, stage: "play", options: [], game, bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], board: ".........", mover: a.id });
      say(g, b.id, y, rnd, "score");
      say(g, a.id, x, rnd, "score");
      assert.equal(a.stats.duels, 1, game);
    }
  });
  it("невозможный результат сервер режет: 5000 касаний и реакция 3 мс не проходят", () => {
    const { g, a, b } = table();
    const f = { t: "duel", a: a.id, b: b.id, reason: { kind: "rent", cell: 3, amount: 100 }, stage: "play", options: [], game: "quick", bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], board: ".........", mover: a.id } as Frame;
    put(g, f);
    say(g, a.id, 3, rnd, "score");
    say(g, b.id, 500, rnd, "score");
    assert.equal(b.stats.duels, 1);
    put(g, { ...f, game: "tap", picks: {} } as Frame);
    assert.equal(act(g, a.id, { a: "score", v: "много" }, rnd), false);
    say(g, a.id, 5000, rnd, "score");
    say(g, b.id, 75, rnd, "score");
    assert.equal(g.stack.at(-1)!.t, "duel", "ничья: у обоих потолок");
  });
  it("свинья: свой проходит, чужой платит, второй раз её уже нет", () => {
    const { g, a, b } = table();
    a.cards = ["pig"];
    a.at = 5;
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: 1 }];
    act(g, a.id, { a: "affairs" }, rnd);
    say(g, a.id, "trick");
    say(g, a.id, "pig");
    assert.deepEqual(publicView(g, 0).pigs, [5]);
    a.at = 20;
    g.stack = [{ t: "turn", pid: b.id, stage: "start", n: 1 }];
    roll(g, b.id, 2, 3);
    const prompt = ask(g, b.id);
    assert.ok(prompt.kind === "pay" && prompt.amount === PIG);
    say(g, b.id, "clean", rnd, "pay");
    assert.equal(a.dirty, PIG);
    assert.deepEqual(g.pigs, {});
  });
  it("стрясти долг: отдать или в разборку, ноль или вдвое", () => {
    const { g, a, b } = table();
    a.cards = ["shake"];
    const start = () => {
      put(g, { t: "shaken", pid: b.id, from: a.id, amount: SHAKE });
    };
    start();
    say(g, b.id, "pay");
    say(g, b.id, "clean", rnd, "pay");
    assert.deepEqual([a.dirty, b.clean], [SHAKE, 1500 - SHAKE]);
    start();
    say(g, b.id, "duel");
    const f = g.stack.at(-1) as Extract<Frame, { t: "duel" }>;
    f.stage = "play";
    f.game = "coin";
    say(g, b.id, "heads", () => 0.9);
    const prompt = ask(g, b.id);
    assert.ok(prompt.kind === "pay" && prompt.amount === SHAKE * 2);
  });
  it("партия, начатая по старым правилам, продолжается", () => {
    const { g, a } = table();
    const old = JSON.parse(JSON.stringify(g)) as Record<string, unknown> & { players: Record<string, unknown>[] };
    delete old.news;
    delete old.pigs;
    for (const p of old.players) for (const key of ["fresh", "mission", "done"]) delete p[key];
    const now = upgrade(old as unknown as Game);
    tick(now, new Map(), 1000, { do: "decide", id: a.id }, rnd);
    assert.equal(now.phase, "play");
    assert.ok(waiting(now).length);
    assert.equal(ask(now, a.id).title, "Поручение Дона");
  });
});
