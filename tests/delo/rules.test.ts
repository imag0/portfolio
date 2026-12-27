import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ALLEYS, CASINO, CASINO_PRICE, CELLS, DISTRICTS, RING_PATH, RING_SIZE, POINTS, bypassed, pointsOf } from "../../src/delo/board";
import { ALLEY_EVENTS, CARDS, CARD_PRICE, CREW_BONUS, DISTRICT_PERKS, EVENTS, HORSES, JOBS, LAWS, MISSIONS, PIECES, type LawId, type PieceId } from "../../src/delo/content";
import {
  AMBUSH, BANANA, BET, CHEAT_FINE, ERRAND, errand, errandsFor, wage, COLLECT, COUNCIL_EVERY, JACK, JACKPOT, TICKET, VAN, VAN_MIN, VOICE, WHIP, natural, halfChances, raceFee, LIFT, LIFT_CRASH, RENT_MAX, TOLL_BUILT, rentParts, POCKET, STEP, TAKEOVER, TOLL, diceBack, rouletteBack, shut, tollsOf, waysOf, PIG, SHAKE, FAST_MS, INTEREST, LOAN_FEE, MERCY_MS, PAYS, SALARY, START_CLEAN, act, addPlayer, buildNow, ownedBy, priceNow, upgrade, colorOf, createGame, dealerPlays, expire, finishGame, fits, heat, pl, promptFor, propertyOf, rentFor, rentOf, sellPrice, settle, startGame, total,
  waiting, washOf, worthOf, sly, slyFor, runPlots, baseRent, buildCost, dealPrices, plainPrices, priceOf, tableFor, letsPass, dealFacts, DEAL_EVERY, PASS_FOR, BIRDS, FAKE, CREDIT, BANQUET,
} from "../../src/delo/engine";
import { hash, newKey, seal, unseal } from "../../src/delo/seal";
import { canUndo, listening, tick, type Inbox } from "../../src/delo/tick";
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
  // цены по порядку: правила проверяем на известных числах
  g.prices = plainPrices();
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
/** Общий стол казино на нужной стадии. */
const casino = (pid: number, more: object = {}): Frame => ({ t: "casino", pid, stage: "door", game: null, bets: {}, out: [], until: 0, plays: 0, hands: {}, deck: [], level: 0, gone: {}, picks: {}, ...more }) as Frame;
const races = (more: object = {}): Frame => ({ t: "races", stage: "bet", bets: {}, out: [], until: 1, order: [], chances: [], picks: {}, ...more }) as Frame;
/** Начало хода игрока без старых вопросов. */
const fresh = (g: Game, id: number) => {
  g.stack = [{ t: "turn", pid: id, stage: "start", n: 1 }];
};
/** Тайное дело с телефона. */
const plot = (g: Game, id: number, what: string, on?: number, random: Rng = rnd) => {
  const ok = sly(g, id, { key: slyFor(g, id)!.key, a: "sly", v: { do: what, on: on === undefined ? undefined : String(on) } }, random);
  if (ok) settle(g, random);
  return ok;
};
const offers = (g: Game, id: number) => slyFor(g, id)!.acts.map((a) => a.id);
/** Даёт заказанному случиться. */
const hatched = (g: Game, random: Rng = rnd) => {
  g.turnNo += 10;
  runPlots(g, random);
  settle(g, random);
};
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
  it("взятку берут только грязными, в казино грязные уходят первыми", () => {
    const { g, a } = table();
    put(g, { t: "fbi", pid: a.id, bribe: 150 });
    assert.deepEqual(ids(ask(g, a.id)), ["open"], "чистыми не возьмёт");
    a.dirty = 500;
    put(g, { t: "fbi", pid: a.id, bribe: 150 });
    say(g, a.id, "bribe");
    assert.deepEqual([a.clean, a.dirty], [1500, 350]);
    put(g, casino(a.id, { stage: "bet", game: "roulette" }));
    say(g, a.id, { stake: 300, on: "red" }, rnd, "bet");
    assert.deepEqual([a.clean, a.dirty], [1500, 50]);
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
  it("переулок виден сразу при выборе хода и возвращает на кольцо", () => {
    const { g, a } = table();
    a.at = 4;
    act(g, a.id, { a: "roll", v: 1 }, scripted(dice(3, 3, 1)));
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "go");
    const alley = prompt.ways.filter((w) => w.via === "alley").map((w) => [w.steps, w.cell]);
    assert.deepEqual(alley, [[4, 41], [6, 13]], "две клетки до развилки, три переулком и снова кольцо");
    say(g, a.id, "a6.0");
    assert.equal(a.at, 13);
  });
  it("с клетки у входа тоже можно свернуть, а остановка на развилке в переулок не ведёт", () => {
    const { g, a } = table();
    a.at = 6;
    assert.ok(waysOf(g, a, [2, 2, 1]).some((w) => w.id === "a4.0"));
    a.at = 3;
    assert.ok(!waysOf(g, a, [1, 2]).some((w) => w.via === "alley"));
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
    const bill = ask(g, a.id);
    assert.ok(bill.kind === "pay" && bill.extra!.map((o) => o.id).join() === "duel");
    say(g, a.id, "clean", rnd, "pay");
    assert.equal(b.dirty, baseRent(g, 3));
    assert.equal(a.clean, 1500 - baseRent(g, 3));
  });
  it("весь район: дань вдвое, стройка до третьего уровня поднимает её дальше", () => {
    const { g, a } = table();
    const [x, y, z] = pointsOf(2);
    own(g, a.id, x, y);
    assert.equal(rentOf(g, x), baseRent(g, x));
    own(g, a.id, z);
    assert.equal(rentOf(g, x), baseRent(g, x) * 2);
    a.clean = 5000;
    let last = rentOf(g, x);
    for (let level = 1; level <= 3; level++) {
      g.stack = [{ t: "turn", pid: a.id, stage: "start", n: 1 }];
      act(g, a.id, { a: "affairs" }, rnd);
      say(g, a.id, "build");
      const before = a.clean;
      say(g, a.id, { [x]: 1 }, rnd, "build");
      assert.equal(g.assets[x].level, level);
      assert.equal(before - a.clean, buildCost(g, x));
      assert.ok(rentOf(g, x) > last);
      last = rentOf(g, x);
    }
    put(g, { t: "build", pid: a.id });
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "build" && !prompt.lots.some((c) => c.id === x), "выше третьего не строим");
  });
  it("окно стройки переживает сохранение на сервере", () => {
    const { g, a } = table();
    own(g, a.id, ...pointsOf(2));
    a.clean = 5000;
    act(g, a.id, { a: "affairs" }, rnd);
    say(g, a.id, "build");
    const stored = upgrade(JSON.parse(JSON.stringify(g)) as Game);
    assert.equal(ask(stored, a.id).kind, "build");
  });
  it("чужую точку можно только предложить купить: решает хозяин", () => {
    for (const answer of ["no", "yes"]) {
      const { g, a, b } = table();
      const [x, y] = pointsOf(2);
      own(g, a.id, y);
      own(g, b.id, x);
      put(g, { t: "takeover", pid: a.id, cell: x });
      const money = [a.clean, b.clean];
      say(g, a.id, "take");
      assert.equal(g.assets[x].owner, b.id, "пока хозяин не ответил, точка его");
      assert.equal(ask(g, b.id).kind, "offer");
      assert.ok(act(g, b.id, { a: answer }, rnd));
      const paid = answer === "yes" ? priceOf(g, x) * TAKEOVER : 0;
      assert.equal(g.assets[x].owner, answer === "yes" ? a.id : b.id);
      assert.deepEqual([a.clean, b.clean], [money[0] - paid, money[1] + paid]);
    }
  });
  it("дань растёт каждые четыре круга, но не больше чем вдвое", () => {
    const { g } = table();
    const at = (round: number) => heat({ ...g, round });
    assert.deepEqual([at(1), at(4), at(5), at(9), at(17), at(99)], [1, 1, 1.5, 2, 2, 2]);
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
    assert.equal(sellPrice(g, x), Math.round((buildCost(g, x) * 0.6) / 10) * 10);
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
    assert.ok(offer.kind === "offer");
    // «Получаешь» и «Отдаёшь» глазами того, кого спрашивают: колонки однажды были перепутаны
    assert.deepEqual([offer.get, offer.lose], [[CELLS[1].name, "$200 чистыми"], [CELLS[3].name]]);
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
    for (const e of [edge(PAYS.color, reds / 38), edge(PAYS.zero, 2 / 38), edge(PAYS.dozen, 12 / 38), edge(PAYS.dice, 15 / 36), edge(PAYS.seven, 6 / 36), edge(PAYS.double, 6 / 36)]) assert.ok(e >= 0.05 && e <= 0.1, String(e));
    // то же самое перебором всех исходов настоящими функциями
    for (const on of ["red", "black", "zero", "d1", "d2", "d3"]) {
      const back = Array.from({ length: 38 }, (_, n) => rouletteBack(on, n)).reduce((n, x) => n + x, 0) / 38;
      assert.ok(back >= 0.9 && back <= 0.95, `${on}: ${back}`);
    }
    for (const on of ["low", "high", "seven", "double"]) {
      let back = 0;
      for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) back += diceBack(on, [a, b]) / 36;
      assert.ok(back >= 0.9 && back <= 0.95, `${on}: ${back}`);
    }
  });
  it("«очко»: преимущество заведения 5–10 % при разумной игре", () => {
    const random = seeded(5);
    const { g, a } = table();
    let staked = 0;
    let back = 0;
    for (let i = 0; i < 60000; i++) {
      a.dirty = 100;
      a.clean = 1500;
      g.jackpot = 0;
      g.log = [];
      g.stack = [{ t: "turn", pid: a.id, stage: "end", n: 1 }, { ...casino(a.id, { stage: "bet", game: "ochko", out: g.players.slice(1).map((x) => x.id) }), n: 2 }];
      act(g, a.id, { a: "bet", v: { stake: 100, on: "in" } }, random);
      for (let p = promptFor(g, a.id); p?.kind === "cards"; p = promptFor(g, a.id)) act(g, a.id, { a: p.total < 16 ? "hit" : "stand" }, random);
      staked += 100;
      back += a.dirty + a.clean - 1500;
      a.clean = 1500;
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
    const ace: PlayingCard = { rank: "A", suit: "♠", value: 11 };
    assert.deepEqual([total([ace, ace]), total([ace, card(10)]), total([ace, card(9), card(5)])], [12, 21, 15], "туз считается за 11 или за 1");
  });
  it("отмыв в казино: выиграл — чистыми, не выиграл — грязные как были", () => {
    const play = (on: string, roll: number, dirty: number) => {
      const { g, a } = table();
      a.dirty = dirty;
      put(g, casino(a.id, { stage: "bet", game: "roulette", out: g.players.slice(1).map((x) => x.id) }));
      say(g, a.id, { stake: 100, on }, rnd, "bet");
      say(g, a.id, 0.5, () => (roll + 0.5) / 38, "throw");
      return [a.dirty, a.clean, a.done.wash ?? 0];
    };
    assert.deepEqual(play("red", 1, 100), [0, 1700, 100]);
    assert.deepEqual(play("red", 2, 100), [0, 1500, 0]);
    // в ставке было поровну: чистая половина и так чистая, отмылась грязная
    assert.deepEqual(play("red", 1, 40), [0, 1640, 40]);
  });
  it("вышел из лифта на первом этаже без выигрыша: отмыть нечего", () => {
    const { g, a, b } = table();
    a.dirty = 100;
    put(g, casino(a.id, { stage: "play", game: "lift", bets: { [a.id]: { stake: 100, on: "in", dirty: 100 }, [b.id]: { stake: 100, on: "in", dirty: 0 } }, level: 0 }));
    a.dirty = 0;
    say(g, a.id, "exit");
    say(g, b.id, "exit");
    assert.deepEqual([a.dirty, a.clean], [100, 1500]);
  });
  it("казино можно купить; хозяин забирает проигрыши и платит выигрыши", () => {
    const { g, a, b } = table();
    put(g, casino(a.id));
    say(g, a.id, "own");
    assert.deepEqual([g.assets[CASINO].owner, a.clean], [a.id, 1500 - CASINO_PRICE]);
    b.dirty = 300;
    a.dirty = 500;
    const bet = (n: number) => {
      put(g, casino(b.id));
      say(g, b.id, "play");
      say(g, b.id, "roulette");
      assert.equal(promptFor(g, a.id), null, "хозяин держит банк и не ставит");
      for (const p of g.players) if (p !== a && p !== b) assert.ok(act(g, p.id, { a: "pass" }, rnd));
      say(g, b.id, { stake: 100, on: "red" }, rnd, "bet");
      say(g, b.id, 0.8, () => (n + 0.5) / 38, "throw");
    };
    bet(2); // чёрное: хозяину сотня без десятки, она падает в джекпот
    assert.deepEqual([b.dirty, a.dirty, g.jackpot], [200, 590, JACK.from + 10]);
    const clean = b.clean;
    bet(1); // красное: выигрыш выдают чистыми
    assert.deepEqual([b.dirty, b.clean, a.dirty], [100, clean + 200, 490]);
  });
  it("ипподром: ставят все, выплата по объявленному коэффициенту", () => {
    const { g, a, b, c, d } = table();
    put(g, races());
    assert.equal(waiting(g).length, 4);
    say(g, a.id, { stake: 300, on: "0" }, rnd, "bet");
    say(g, b.id, { stake: 100, on: "3" }, rnd, "bet");
    assert.ok(act(g, c.id, { a: "pass" }, rnd));
    say(g, d.id, { stake: 100, on: "0" }, () => 0.99, "bet");
    assert.deepEqual(waiting(g).sort(), [a.id, b.id, d.id].sort(), "на повороте решают только те, кто ставил");
    for (const p of [a, b, d]) say(g, p.id, "hold", () => 0.999);
    assert.equal(b.clean, 1400 + Math.round(BET * HORSES[3].pays), "выигрыш чистыми");
    assert.deepEqual([a.clean, a.dirty, b.dirty, c.clean], [1200, 0, 0, 1500]);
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
    ({ t: "duel", a, b, reason, stage: "play", options: [], game, bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], wins: 0 }) as Frame;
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
  it("двое на одной клетке просто стоят рядом: стычки нет", () => {
    const { g, a, b } = table();
    b.at = 5;
    roll(g, a.id, 2, 3);
    assert.equal(g.stack.at(-1)!.t, "ride");
    assert.ok(!g.stack.some((f) => f.t === "duel"));
    assert.ok(!g.log.some((l) => l.kind === "duel"));
  });
  it("старая партия: начатая стычка закрывается, ставки целы, крестики-нолики становятся сейфом", () => {
    const { g, a, b, c } = table();
    const old = JSON.parse(JSON.stringify(g)) as Game;
    const at = (id: number) => old.players.find((p) => p.id === id)!;
    old.stack = [{ t: "turn", pid: a.id, stage: "end", n: 4 }, { ...(duel(g, a.id, b.id, "dice", { kind: "clash", stake: 100 }) as object), stage: "bet", bets: { [c.id]: a.id }, n: 5 } as unknown as Frame];
    const fixed = upgrade(old);
    assert.deepEqual([fixed.stack.length, at(c.id).dirty], [1, BET]);
    old.stack = [{ ...(duel(g, a.id, b.id, "ttt", rent) as object), options: ["ttt", "dice"], tries: 4, n: 5 } as unknown as Frame];
    const f = upgrade(old).stack[0] as Extract<Frame, { t: "duel" }>;
    assert.deepEqual([f.game, f.options, f.tries], ["stop", ["stop", "dice"], 0]);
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
  it("взлом сейфа: побеждает тот, кто ближе к центру; армрестлинга больше нет", () => {
    const { g, a, b } = table();
    put(g, duel(g, a.id, b.id, "stop", rent));
    say(g, a.id, 40, rnd, "score");
    say(g, b.id, 210, rnd, "score");
    assert.equal(a.stats.duels, 1);
    assert.ok(g.log.findLast((l) => l.kind === "duelwin")!.text.includes("96,0% против 79,0%"));
    const old = JSON.parse(JSON.stringify(g)) as Game;
    old.stack = [{ ...(duel(g, a.id, b.id, "arm", rent) as object), options: ["arm", "dice"], picks: { [a.id]: "0" }, n: 5 } as unknown as Frame];
    const f = upgrade(old).stack[0] as Extract<Frame, { t: "duel" }>;
    assert.deepEqual([f.game, f.options, f.picks], ["stop", ["stop", "dice"], {}]);
  });
  it("вечной ничьей не бывает", () => {
    const { g, a, b } = table();
    put(g, duel(g, a.id, b.id, "rps", rent));
    for (let i = 0; i < 3; i++) {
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
  it("каждые 3 круга общая заварушка, банк забирает один", () => {
    const { g } = table();
    const random = seeded(3);
    const rounds: number[] = [];
    g.mode = "long";
    for (let round = 2; round <= 7; round++) {
      g.round = round - 1;
      g.stack = [{ t: "turn", pid: g.players[3].id, stage: "end", n: 1 }];
      settle(g, random);
      // в нечётный круг сверху лежат новые подлянки
      if (g.stack.at(-1)!.t === "fresh") for (const p of g.players) say(g, p.id, "ok", random);
      if (g.stack.at(-1)!.t === "brawl") rounds.push(g.round);
    }
    assert.deepEqual(rounds, [4, 7]);
    const f = g.stack.at(-1) as Extract<Frame, { t: "brawl" }>;
    const before = g.players.reduce((n, p) => n + p.dirty, 0);
    for (let guard = 0; g.stack.at(-1)!.t === "brawl" && guard < 200; guard++) {
      const id = waiting(g)[0];
      const prompt = ask(g, id);
      act(g, id, prompt.kind === "cards" ? { a: "stand" } : prompt.kind === "tap" || prompt.kind === "quick" || prompt.kind === "stop" ? { a: "score", v: 200 + id } : { a: "choose", v: "heads" }, random);
    }
    assert.equal(g.players.reduce((n, p) => n + p.dirty, 0) - before, f.pot);
  });
  it("подлянка: украсть точку через разборку", () => {
    const { g, a, b } = table();
    own(g, b.id, 3, 39);
    a.cards = ["steal"];
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: 1 }];
    assert.ok(plot(g, a.id, "steal", 3));
    assert.deepEqual(a.cards, []);
    const f = g.stack.at(-1) as Extract<Frame, { t: "duel" }>;
    // выбирает хозяин, и только из игр на руки
    assert.equal(ask(g, a.id), null);
    assert.equal(ids(ask(g, b.id)).length, 2);
    assert.ok(f.options.every((x) => ["tap", "quick", "stop"].includes(x)));
    say(g, b.id, f.options[0]);
    for (const p of g.players) if (ask(g, p.id)?.kind === "choice") say(g, p.id, "pass");
    const keys: string[] = [];
    for (const round of [1, 2]) {
      assert.equal(g.assets[3].owner, b.id, "одной победы мало");
      keys.push(ask(g, a.id)!.key);
      const [good, poor] = f.game === "tap" ? [50, 10] : [150, 900];
      say(g, a.id, good, rnd, "score");
      // пока хозяин не сыграл, точка его
      assert.equal(g.assets[3].owner, b.id, `круг ${round}`);
      say(g, b.id, poor, rnd, "score");
    }
    assert.notEqual(keys[0], keys[1], "двойное нажатие не засчитает второй круг");
    assert.equal(g.assets[3].owner, a.id);
    assert.equal(g.betrayals.length, 1);
  });
  /** a лезет за точкой 3 игрока b, у которого есть и другая */
  const raidOn = () => {
    const t = table();
    own(t.g, t.b.id, 3, 39);
    put(t.g, { t: "duel", a: t.a.id, b: t.b.id, reason: { kind: "steal", cell: 3 }, stage: "play", options: [], game: "stop", bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], wins: 0 });
    return t;
  };
  it("хозяин выиграл хоть раз: точка его, а с нападавшего $200", () => {
    for (const lead of [0, 1]) {
      const { g, a, b } = raidOn();
      if (lead) {
        say(g, a.id, 10, rnd, "score");
        say(g, b.id, 400, rnd, "score");
      }
      say(g, a.id, 400, rnd, "score");
      say(g, b.id, 10, rnd, "score");
      assert.equal(g.assets[3].owner, b.id);
      const pay = ask(g, a.id);
      assert.equal(pay.kind === "pay" && pay.amount, 200);
    }
  });
  it("три ничьи подряд в пользу хозяина", () => {
    const { g, a, b } = raidOn();
    for (let i = 0; i < 3; i++) {
      say(g, a.id, 100, rnd, "score");
      say(g, b.id, 100, rnd, "score");
    }
    assert.equal(b.stats.duels, 1);
    assert.equal(g.assets[3].owner, b.id);
  });
  it("после разборки хозяина два круга не трогают, а последнюю точку не отжать никогда", () => {
    const { g, a, b } = table();
    own(g, b.id, 3, 39);
    a.cards = ["steal"];
    const offered = () => {
      g.stack = [{ t: "turn", pid: a.id, stage: "start", n: 1 }];
      return offers(g, a.id).includes("steal");
    };
    assert.ok(offered());
    g.guard[b.id] = g.turnNo + 2;
    assert.ok(!offered());
    g.guard = {};
    g.assets[39].owner = null;
    assert.ok(!offered());
  });
  it("старый спор за точку монеткой начинают заново, и выбирает хозяин", () => {
    const { g, a, b } = raidOn();
    const f = g.stack.at(-1) as Extract<Frame, { t: "duel" }>;
    Object.assign(f, { game: "coin", options: ["tap", "coin"], wins: undefined });
    upgrade(g);
    assert.equal(ask(g, a.id), null);
    assert.ok(ids(ask(g, b.id)).every((x) => x !== "coin"));
    assert.deepEqual(upgrade(structuredClone(g)), g);
  });
  it("застроенный район украсть нельзя", () => {
    const { g, a, b } = table();
    own(g, b.id, ...pointsOf(0));
    g.assets[pointsOf(0)[0]].level = 1;
    a.cards = ["steal"];
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: 1 }];
    assert.ok(!offers(g, a.id).includes("steal"));
  });
  it("подлянка: натравить ФБР, тайком и не сразу", () => {
    const { g, a, b } = table();
    a.cards = ["fbi"];
    b.dirty = 400;
    fresh(g, a.id);
    assert.ok(plot(g, a.id, "fbi", b.id));
    assert.deepEqual([b.dirty, a.cards.length], [400, 0], "случится потом");
    hatched(g);
    assert.deepEqual([b.dirty, b.raided], [0, 400]);
    const news = g.log.filter((l) => l.kind === "card").at(-1)!;
    assert.equal(news.pid, null);
    assert.ok(!news.text.includes(a.name) && !("by" in news.data));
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
        const move = p.kind === "choice" ? { a: "choose", v: p.options.at(-1)!.id } : p.kind === "pay" ? { a: "pay", v: p.clean ? "clean" : p.dirty ? "dirty" : "mix" } : p.kind === "go" ? { a: "choose", v: p.ways[0].id } : p.kind === "bet" ? { a: "pass" } : p.kind === "build" ? { a: "back" } : p.kind === "cards" ? { a: "stand" } : p.kind === "tap" || p.kind === "quick" || p.kind === "stop" ? { a: "score", v: 200 + id } : { a: "choose", v: p.kind === "rps" ? "rock" : 1 };
        assert.ok(act(g, id, move, rnd), `${EVENTS[i].title}: ${p.kind}`);
      }
      for (const p of g.players) assert.ok(p.clean >= 0 && p.dirty >= 0 && p.debt >= 0, EVENTS[i].title);
    }
  });
  it("одиннадцать фигурок, девятнадцать подлянок, двадцать дел", () => {
    assert.equal(PIECES.length, 11);
    assert.equal(Object.keys(CARDS).length, 19);
    assert.equal(JOBS.length, 20);
    assert.equal(new Set(JOBS.map((j) => j.title)).size, 20);
    assert.equal(DISTRICT_PERKS.length, DISTRICTS.length);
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
    assert.ok(prompt.kind === "go");
    const main = prompt.ways.filter((w) => w.via === "main");
    assert.deepEqual(main.map((w) => w.id), ["3", "5", "6"]);
    assert.equal(main[0].name, CELLS[3].name);
    assert.ok(main[0].sub.includes("Свободно"));
    assert.equal(act(g, a.id, { a: "choose", v: "12" }, rnd), false, "сумму со стороны взять нельзя");
    say(g, a.id, "5");
    assert.equal(a.at, 5);
  });
  it("три одинаковых: банк", () => {
    const { g, a } = table();
    act(g, a.id, { a: "roll", v: 1 }, scripted(dice(2, 2, 2)));
    assert.equal(a.dirty, JACKPOT);
    say(g, a.id, "4");
    assert.equal(a.at, 4);
  });
  it("в начале у каждого две точки, две подлянки и поручение", () => {
    for (const n of [2, 3, 4]) {
      const g = newGame(n, seeded(n));
      for (const p of g.players) {
        assert.equal(ownedBy(g, p.id).length, 2);
        assert.equal(p.cards.length, p.piece === "dumpling" ? 3 : 2);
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
    for (let i = 0; i < 300; i++) {
      g.news = { id: "hot", district: -1 };
      g.hold = g.round = 4;
      g.round = 3;
      g.stack = [{ t: "turn", pid: g.players[3].id, stage: "end", n: 1 }];
      settle(g, rnd);
      assert.notEqual(g.news?.id, "hot", "два раза подряд одна новость не приходит");
    }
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
    assert.deepEqual([a.dirty, a.raided], [300, 100]);
    as("cadillac");
    a.dirty = 0;
    a.at = 39;
    put(g, { t: "move", pid: a.id, left: 1 });
    assert.equal(a.clean, 1500 + SALARY + 100);
    as("dumpling");
    // отстающему и хозяину Свалки дали бы ещё одну
    a.clean = 9000;
    g.assets[x].owner = null;
    a.cards = [];
    a.at = 39;
    put(g, { t: "move", pid: a.id, left: 1 });
    assert.equal(a.cards.length, 2);
    as("cadillac");
    own(g, b.id, 39);
    const due = rentFor(g, a, 39);
    as("capybara");
    assert.ok(rentFor(g, a, 39) < due, "капибаре скидка");
    g.assets[x].owner = a.id;
    as("cadillac");
    const take = rentOf(g, x);
    as("toad");
    assert.ok(rentOf(g, x) > take, "жаба берёт больше");
    as("raccoon");
    a.dirty = 0;
    put(g, { t: "job", pid: a.id, job: 0 });
    say(g, a.id, "go", () => 0);
    assert.equal(a.dirty, JOBS[0].win * 2);
    as("goose");
    a.dirty = 0;
    put(g, { t: "duel", a: a.id, b: b.id, reason: { kind: "rent", cell: 3, amount: 100 }, stage: "play", options: [], game: "coin", bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], wins: 0 });
    say(g, a.id, "heads", () => 0.1);
    assert.equal(a.dirty, 300);
  });
  it("разборка на скорость: у кого больше касаний и кто быстрее", () => {
    for (const [game, x, y] of [["tap", 40, 31], ["quick", 280, 410], ["quick", 9000, 9999]] as const) {
      const { g, a, b } = table();
      put(g, { t: "duel", a: a.id, b: b.id, reason: { kind: "rent", cell: 3, amount: 100 }, stage: "play", options: [], game, bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], wins: 0 });
      say(g, b.id, y, rnd, "score");
      say(g, a.id, x, rnd, "score");
      assert.equal(a.stats.duels, 1, game);
    }
  });
  it("касаний сколько угодно, а реакция быстрее человеческой считается фальстартом", () => {
    const { g, a, b } = table();
    const f = { t: "duel", a: a.id, b: b.id, reason: { kind: "rent", cell: 3, amount: 100 }, stage: "play", options: [], game: "quick", bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], wins: 0 } as Frame;
    put(g, f);
    say(g, a.id, 3, rnd, "score");
    say(g, b.id, 500, rnd, "score");
    assert.equal(b.stats.duels, 1);
    put(g, { ...f, game: "tap", picks: {} } as Frame);
    assert.equal(act(g, a.id, { a: "score", v: "много" }, rnd), false);
    a.stats.duels = 0;
    say(g, a.id, 131, rnd, "score");
    say(g, b.id, 75, rnd, "score");
    assert.equal(a.stats.duels, 1, "потолка нет");
  });
  it("свинья: ложится на пути жертвы, чужой платит, а кому, не говорят", () => {
    const { g, a, b } = table();
    a.cards = ["pig"];
    b.at = 5;
    fresh(g, a.id);
    assert.ok(plot(g, a.id, "pig", b.id));
    hatched(g);
    const [cell] = publicView(g, 0).pigs;
    assert.ok(cell >= 8 && cell < RING_SIZE, "впереди, не под ногами");
    g.pigs = { 5: a.id };
    a.at = 20;
    g.stack = [{ t: "turn", pid: b.id, stage: "start", n: 1 }];
    b.at = 0;
    roll(g, b.id, 2, 3);
    const prompt = ask(g, b.id);
    assert.ok(prompt.kind === "pay" && prompt.amount === PIG && !prompt.text!.includes(a.name));
    say(g, b.id, "clean", rnd, "pay");
    assert.equal(a.dirty, PIG);
    assert.deepEqual(g.pigs, {});
    assert.ok(prompt.kind === "pay" && prompt.amount === PIG && !prompt.text!.includes(a.name));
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
    assert.equal(b.grit, 0, "отказ потрачен");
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

describe("Третья версия: глубже и честнее", () => {
  const duelOf = (g: Game) => g.stack.at(-1) as Extract<Frame, { t: "duel" }>;

  it("отказаться платить можно один раз за круг, старт возвращает отказ", () => {
    const { g, a, b } = table();
    own(g, b.id, 3);
    const rent: Frame = { t: "rent", pid: a.id, cell: 3, amount: 40 };
    put(g, rent);
    say(g, a.id, "duel");
    assert.equal(duelOf(g).t, "duel");
    put(g, rent);
    const bill = ask(g, a.id);
    assert.ok(bill.kind === "pay" && bill.extra!.length === 0 && bill.text!.includes("Отказ уже потрачен"));
    assert.equal(act(g, a.id, { a: "choose", v: "duel" }, rnd), false);
    a.at = 39;
    put(g, { t: "move", pid: a.id, left: 1 });
    put(g, rent);
    const again = ask(g, a.id);
    assert.ok(again.kind === "pay" && again.extra!.some((o) => o.id === "duel"));
  });

  it("улицы у переулка кормят хозяина: за проход платят сразу и без вопросов", () => {
    const { g, a, b, c } = table();
    const [x, y, z] = bypassed(0);
    own(g, b.id, x, y);
    own(g, c.id, z);
    const share = () => TOLL;
    assert.deepEqual(tollsOf(g, a, 0), [{ to: b.id, sum: share() + share() }, { to: c.id, sum: share() }]);
    a.at = 6;
    act(g, a.id, { a: "roll", v: 1 }, scripted(dice(2, 2, 1)));
    say(g, a.id, "a4.0");
    assert.equal(a.at, 13);
    assert.equal(b.dirty, share() + share());
    assert.equal(c.dirty, share());
    assert.equal(a.clean, 1500 - b.dirty - c.dirty);
    a.clean = 0;
    a.at = 6;
    assert.ok(!waysOf(g, a, [2, 2, 1]).some((w) => w.via === "alley"), "без денег в переулок не пускают");
  });

  it("по улице мимо чужих домов едут бесплатно, а переулок стоит твёрдую цену", () => {
    const { g, a, b } = table();
    own(g, b.id, ...pointsOf(0));
    for (const c of pointsOf(0)) g.assets[c].level = 3;
    for (const n of [1, 5]) assert.equal(waysOf(g, a, [n])[0].cost, 0);
    for (const alley of [0, 1, 2]) for (const t of tollsOf(g, a, alley)) assert.ok(t.sum <= 3 * TOLL_BUILT);
  });

  it("дань не выше потолка, что бы ни совпало, и видно, из чего она сложилась", () => {
    const { g, a, b } = table();
    const cells = pointsOf(7);
    own(g, b.id, ...cells);
    for (const c of cells) g.assets[c].level = 3;
    g.round = 40;
    g.news = { id: "hot", district: -1 } as Game["news"];
    b.idle.trap = cells[2];
    a.at = cells[2] - 1;
    put(g, { t: "move", pid: a.id, left: 1 });
    const ask1 = ask(g, a.id);
    assert.ok(ask1.kind === "pay" || ask1.kind === "choice");
    const f = g.stack.find((x) => x.t === "rent") as Extract<Frame, { t: "rent" }>;
    assert.equal(f.amount, RENT_MAX);
    const parts = rentParts(g, a, cells[2], f.amount);
    assert.ok(parts.length >= 4);
    assert.match(parts.at(-1)!.name, /Больше .* не берут/);
    // простая дань без надбавок объяснений не требует
    own(g, b.id, 1);
    g.round = 1;
    g.news = null;
    assert.deepEqual(rentParts(g, a, 1, rentOf(g, 1)), []);
  });

  it("в книжке видно, кто, кому и за что: у обоих", () => {
    const { g, a, b } = table();
    put(g, { t: "pay", pid: a.id, to: b.id, amount: 140, why: "Дань: Прачечная" });
    say(g, a.id, "clean", rnd, "pay");
    assert.deepEqual([a.book.at(-1)!.sum, a.book.at(-1)!.who, a.book.at(-1)!.why], [-140, b.id, "Дань: Прачечная"]);
    assert.deepEqual([b.book.at(-1)!.sum, b.book.at(-1)!.who, b.book.at(-1)!.why], [140, a.id, "Дань: Прачечная"]);
  });

  it("шаг в сторону: один на круг, за деньги; Автострада даёт его даром", () => {
    const { g, a } = table();
    const steps = () => waysOf(g, a, [1, 2, 4]).filter((w) => w.via === "step");
    assert.deepEqual(steps().map((w) => [w.steps, w.cost]), [[2, STEP], [4, STEP], [7, STEP]]);
    act(g, a.id, { a: "roll", v: 1 }, scripted(dice(1, 2, 4)));
    say(g, a.id, "s4");
    assert.deepEqual([a.at, a.clean], [4, 1500 - STEP]);
    assert.equal(steps().length, 0);
    own(g, a.id, ...pointsOf(3));
    assert.ok(steps().length && steps().every((w) => w.cost === 0));
  });

  it("мимо казино и ипподрома можно не проходить: завернуть разрешают всегда", () => {
    const { g, a } = table();
    a.at = CASINO - 3;
    const ways = waysOf(g, a, [6, 5, 4]);
    assert.ok(ways.some((w) => w.id === "v3" && w.cell === CASINO && w.cost === 0));
    assert.equal(new Set(ways.filter((w) => w.via !== "alley").map((w) => w.steps)).size, ways.filter((w) => w.via !== "alley").length, "каждая клетка предлагается один раз");
    a.at = CASINO + 1;
    assert.ok(!waysOf(g, a, [2, 1]).some((w) => w.id.startsWith("v")));
  });

  it("можно построить сразу всё, но не больше, чем есть денег и уровней", () => {
    const { g, a } = table();
    const [x, y, z] = pointsOf(0);
    own(g, a.id, x, y, z);
    a.clean = 5000;
    put(g, { t: "build", pid: a.id });
    assert.equal(act(g, a.id, { a: "build", v: { [x]: 4 } }, rnd), false);
    assert.equal(act(g, a.id, { a: "build", v: { 39: 1 } }, rnd), false);
    assert.equal(act(g, a.id, { a: "build", v: { [x]: -1, [y]: 2 } }, rnd), false);
    assert.equal(act(g, a.id, { a: "build", v: {} }, rnd), false);
    assert.equal(a.clean, 5000, "отклонённое ничего не меняет");
    say(g, a.id, { [x]: 3, [y]: 3, [z]: 3 }, rnd, "build");
    assert.deepEqual([x, y, z].map((c) => g.assets[c].level), [3, 3, 3]);
    assert.equal(a.clean, 5000 - 3 * [x, y, z].reduce((n, c) => n + buildCost(g, c), 0));
    assert.equal(g.log.filter((l) => l.kind === "build").length, 1, "одна анимация на всё");
  });

  it("выкуп предлагают, только если в районе уже есть своя точка", () => {
    const { g, a, b } = table();
    own(g, b.id, 3);
    const rent: Frame = { t: "rent", pid: a.id, cell: 3, amount: 40 };
    put(g, rent);
    say(g, a.id, "clean", rnd, "pay");
    assert.equal(promptFor(g, a.id), null, "без своей точки в районе не предлагают");
    own(g, a.id, 1);
    put(g, rent);
    say(g, a.id, "clean", rnd, "pay");
    assert.deepEqual(ids(ask(g, a.id)), ["take", "pass"]);
  });

  it("казино: ставят все сразу, каждый на своё, и чужая ставка не сбрасывает мою", () => {
    const { g, a, b, c, d } = table();
    put(g, casino(a.id));
    say(g, a.id, "play");
    say(g, a.id, "roulette");
    assert.equal(waiting(g).length, 4);
    const key = ask(g, d.id).key;
    say(g, a.id, { stake: 100, on: "red" }, rnd, "bet");
    assert.equal(ask(g, d.id).key, key);
    say(g, b.id, { stake: 300, on: "zero" }, rnd, "bet");
    assert.equal(act(g, c.id, { a: "bet", v: { stake: 700, on: "red" } }, rnd), false, "такой фишки нет");
    assert.equal(act(g, c.id, { a: "bet", v: { stake: 100, on: "луна" } }, rnd), false);
    say(g, c.id, { stake: 100, on: "d1" }, rnd, "bet");
    assert.ok(act(g, d.id, { a: "pass" }, rnd));
    assert.deepEqual(waiting(g), [b.id], "крутит тот, кто поставил больше всех");
    say(g, b.id, 0.9, () => 1.5 / 38, "throw"); // выпадает 1, красное
    assert.deepEqual([a.dirty, b.dirty, c.dirty, d.dirty], [0, 0, 0, 0]);
    assert.deepEqual([a.clean, b.clean, c.clean, d.clean], [1600, 1200, 1700, 1500]);
    assert.equal((g.log.findLast((l) => l.kind === "roulette")!.data.results as unknown[]).length, 3);
    assert.deepEqual(ids(ask(g, a.id)), ["more", "other", "pass"]);
  });

  it("лифт: вышел и забрал, остался и упал; преимущество заведения 3–8 %", () => {
    for (let k = 1; k < LIFT.length; k++) {
      const e = 1 - LIFT[k] * (1 - LIFT_CRASH) ** k;
      assert.ok(e >= 0.03 && e <= 0.08, `этаж ${k}: ${(e * 100).toFixed(1)} %`);
    }
    const { g, a, b, c, d } = table();
    put(g, casino(a.id, { stage: "bet", game: "lift", out: [c.id, d.id] }));
    say(g, a.id, { stake: 100, on: "in" }, rnd, "bet");
    say(g, b.id, { stake: 100, on: "in" }, () => 0.9, "bet"); // первый этаж
    say(g, a.id, "up");
    say(g, b.id, "up", () => 0.9); // второй
    say(g, a.id, "exit");
    say(g, b.id, "up", () => 0.1); // обрыв
    assert.deepEqual([a.dirty, a.clean, b.dirty], [0, 1400 + 100 * LIFT[2], 0]);
  });
  it("лифт: кто молчит, того высаживают", () => {
    const { g, a, b, c, d } = table();
    put(g, casino(a.id, { stage: "bet", game: "lift", out: [b.id, c.id, d.id] }));
    say(g, a.id, { stake: 100, on: "in" }, () => 0.9, "bet");
    const f = g.stack.at(-1) as Extract<Frame, { t: "casino" }>;
    assert.ok(expire(g, f.until, () => 0.9));
    assert.deepEqual([a.dirty, a.clean], [0, 1400 + 100 * LIFT[1]]);
  });

  it("дело с напарником: шанс выше, показанный шанс честный", () => {
    const random = seeded(12);
    let wins = 0;
    const job = JOBS.findIndex((j) => j.chance === 50);
    for (let i = 0; i < 4000; i++) {
      const { g, a, b } = table(2);
      put(g, { t: "job", pid: a.id, job });
      say(g, a.id, "crew");
      say(g, a.id, b.id);
      act(g, b.id, { a: "choose", v: "yes" }, random);
      if (g.stack.at(-1)!.t === "crew") wins++;
    }
    assert.ok(Math.abs(wins / 40 - 50 - CREW_BONUS) < 3, String(wins / 40));
  });
  it("мешок на двоих: честно пополам, один кинул, кинули оба", () => {
    for (const [x, y, share] of [["share", "share", [0.5, 0.5]], ["grab", "share", [1, 0]], ["share", "grab", [0, 1]], ["grab", "grab", [0, 0]]] as const) {
      const { g, a, b } = table();
      put(g, { t: "crew", pid: a.id, mate: b.id, job: 0, stage: "split", picks: {} });
      assert.equal(waiting(g).length, 2, "решают одновременно");
      const key = ask(g, b.id).key;
      say(g, a.id, x);
      assert.equal(ask(g, b.id).key, key);
      assert.ok(!JSON.stringify(phoneView(g, b.id, b.tok, 0)).includes('"grab"}'), "чужой выбор не виден");
      say(g, b.id, y);
      assert.deepEqual([a.dirty, b.dirty], share.map((k) => k * JOBS[0].win));
    }
  });
  it("напарник отказался: можно пойти одному, но звать больше некого", () => {
    const { g, a, b } = table();
    put(g, { t: "job", pid: a.id, job: 1 });
    say(g, a.id, "crew");
    say(g, a.id, b.id);
    say(g, b.id, "no");
    assert.deepEqual(ids(ask(g, a.id)), ["go", "pass"]);
  });

  it("в крысу: одно дельце между ходами, стол ничего не замечает", () => {
    const { g, a, b } = table();
    fresh(g, a.id);
    b.dirty = 1000;
    const before = JSON.stringify(publicView(g, 0));
    assert.ok(plot(g, a.id, "pocket", b.id, () => 0.5));
    assert.equal(JSON.stringify(publicView(g, 0)), before, "на планшете ничего не изменилось");
    assert.ok(a.dirty > 0 && a.dirty <= POCKET);
    assert.equal(b.dirty, 1000, "хозяин ещё не хватился, и телефон его не выдаёт");
    assert.match(a.sly.notes[0].title, /Вытащил/);
    assert.ok(!offers(g, a.id).some((x) => ["pocket", "peek", "dice", "wash"].includes(x)), "второй раз до своего хода нельзя");
  });
  it("в чужой ход в крысу тоже можно, а ответ того, кто ходит, не сбивается", () => {
    const { g, a, b, c } = table();
    fresh(g, a.id);
    b.dirty = 500;
    c.dirty = 500;
    const key = ask(g, a.id).key;
    assert.ok(plot(g, b.id, "pocket", c.id));
    assert.ok(!offers(g, b.id).includes("dice"), "кубики только в свой ход");
    assert.equal(ask(g, a.id).key, key);
    const seen = publicView(g, 0);
    assert.ok(!JSON.stringify(seen).includes("cards"), "сколько подлянок на руках, столу не видно");
  });
  it("открытая подлянка из чужого хода начинается в начале следующего", () => {
    const { g, a, b, c } = table();
    own(g, c.id, 3, 39);
    b.cards = ["steal"];
    fresh(g, a.id);
    assert.ok(plot(g, b.id, "steal", 3));
    assert.equal(g.stack.length, 1, "сейчас никому не мешаем");
    assert.equal(slyFor(g, b.id)!.planned.length, 1);
    g.turnNo++;
    runPlots(g, rnd);
    const f = g.stack.at(-1) as Extract<Frame, { t: "duel" }>;
    assert.deepEqual([f.t, f.a, f.b], ["duel", b.id, c.id]);
  });
  it("пока ждала, всё переменилось: карта возвращается", () => {
    const { g, a, b } = table();
    own(g, b.id, 3);
    g.assets[3].level = 1;
    a.cards = ["wreck"];
    fresh(g, a.id);
    assert.ok(plot(g, a.id, "wreck", 3));
    g.assets[3].level = 0;
    hatched(g);
    assert.deepEqual([a.cards, g.plots], [["wreck"], []]);
  });
  it("тайное поручение платит грязными и никому не объявляется", () => {
    const { g, a, b } = table();
    a.mission = { id: "trick", from: 0, goal: 1 };
    a.cards = ["tires"];
    fresh(g, a.id);
    const clean = a.clean;
    assert.ok(plot(g, a.id, "tires", b.id));
    assert.deepEqual([a.dirty, a.clean], [MISSIONS.trick.pay, clean]);
    assert.ok(!g.log.some((l) => l.kind === "mission"));
    assert.ok(!g.stack.some((f) => f.t === "mission"));
  });
  it("раньше срока хозяин не хватится: по времени вора не вычислить", () => {
    const { g, a, b } = table();
    b.dirty = 500;
    b.thefts = [{ by: a.id, amount: 200, due: g.turnNo + 3 }];
    fresh(g, b.id);
    settle(g, rnd);
    assert.deepEqual([b.dirty, g.stack.at(-1)!.t], [500, "turn"]);
  });
  it("хозяин хватается в свой ход: угадал вора и получил вдвойне, ошибся и заплатил", () => {
    const start = () => {
      const t = table();
      t.b.dirty = 500;
      t.b.thefts = [{ by: t.a.id, amount: 200, due: 0 }];
      fresh(t.g, t.b.id);
      settle(t.g, rnd);
      return t;
    };
    const one = start();
    assert.equal(one.b.dirty, 300);
    assert.equal(one.g.stack.at(-1)!.t, "robbed");
    assert.ok(!JSON.stringify(phoneView(one.g, one.b.id, one.b.tok, 0)).includes('"by":['), "кто вор, телефон не знает");
    say(one.g, one.b.id, one.a.id);
    const bill = ask(one.g, one.a.id);
    assert.ok(bill.kind === "pay" && bill.amount === 400);
    const two = start();
    say(two.g, two.b.id, two.c.id);
    const fine = ask(two.g, two.b.id);
    assert.ok(fine.kind === "pay" && fine.amount === BET && fine.to === two.c.name);
  });
  it("кубики с грузиком: любая клетка в 2–12 шагах, а поймают, платишь каждому", () => {
    const { g, a, b, c, d } = table();
    fresh(g, a.id);
    assert.ok(plot(g, a.id, "dice"));
    act(g, a.id, { a: "roll", v: 1 }, scripted(dice(1, 1, 2)));
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "go" && prompt.ways.filter((w) => w.via === "main").length === 11);
    const shown = publicView(g, 0).scene;
    assert.ok(shown.t === "choose" && shown.ways.every((w) => [2, 3].includes(w.sum)), "стол видит только честные клетки");
    say(g, a.id, "12", () => 0.1);
    assert.equal(a.at, 12);
    assert.ok(g.log.some((l) => l.kind === "caught"));
    say(g, a.id, "auction");
    for (const p of [a, b, c, d]) if (waiting(g).includes(p.id)) say(g, p.id, "pass");
    const fine = ask(g, a.id);
    assert.ok(fine.kind === "pay" && fine.amount === CHEAT_FINE);
  });
  it("отмыть налево: 70 % чистыми", () => {
    const { g, a } = table();
    a.dirty = 400;
    fresh(g, a.id);
    assert.ok(plot(g, a.id, "wash", undefined, () => 0.9));
    assert.deepEqual([a.dirty, a.clean], [100, 1710]);
  });

  it("подлянки: поменяться местами, проколоть шины, закрыть точку, подпилить балку, повесить долг", () => {
    const { g, a, b } = table();
    a.cards = ["swap", "tires", "close", "wreck", "hang"];
    a.at = 5;
    b.at = 20;
    fresh(g, a.id);
    assert.ok(plot(g, a.id, "swap", b.id));
    assert.deepEqual([a.at, b.at], [20, 5], "в свой ход открытая срабатывает сразу");
    assert.ok(plot(g, a.id, "tires", b.id));
    assert.equal(b.flat, false);
    hatched(g);
    fresh(g, b.id);
    act(g, b.id, { a: "roll", v: 1 }, scripted(dice(4)));
    const prompt = ask(g, b.id);
    assert.ok(prompt.kind === "go" && prompt.ways.filter((w) => w.via === "main").length === 1);
    assert.equal(b.flat, false, "на один ход");
    own(g, b.id, ...pointsOf(0));
    fresh(g, a.id);
    assert.ok(plot(g, a.id, "close", 1));
    hatched(g);
    assert.ok(shut(g, 1));
    assert.equal(rentOf(g, 1), 0);
    g.turnNo += 5;
    assert.ok(rentOf(g, 1) > 0, "через круг открылась");
    g.assets[3].level = 2;
    fresh(g, a.id);
    assert.ok(plot(g, a.id, "wreck", 3));
    hatched(g);
    assert.equal(g.assets[3].level, 1);
    a.debt = 250;
    fresh(g, a.id);
    assert.ok(plot(g, a.id, "hang", b.id));
    assert.deepEqual([a.debt, b.debt], [0, 250]);
    assert.deepEqual(a.cards, []);
  });
  it("перевести стрелки: дань платит третий, хозяина точки назначить нельзя", () => {
    const { g, a, b, c, d } = table();
    own(g, b.id, 3);
    a.cards = ["blame"];
    put(g, { t: "rent", pid: a.id, cell: 3, amount: 40 });
    say(g, a.id, "blame");
    assert.deepEqual(ids(ask(g, a.id)).sort(), [String(c.id), String(d.id), "back"].sort());
    say(g, a.id, c.id);
    say(g, c.id, "clean", rnd, "pay");
    assert.deepEqual([a.clean, c.clean, b.dirty], [1500, 1460, 40]);
  });
  it("крыша ловит первую подлянку и сгорает", () => {
    const { g, a, b } = table();
    a.cards = ["fbi", "tires"];
    b.cards = ["roof"];
    b.dirty = 700;
    fresh(g, a.id);
    plot(g, a.id, "fbi", b.id);
    hatched(g);
    assert.equal(b.dirty, 700);
    assert.deepEqual([a.cards, b.cards], [["tires"], []]);
    fresh(g, a.id);
    plot(g, a.id, "tires", b.id);
    hatched(g);
    assert.ok(b.flat);
  });
  it("подлянку можно купить за грязные, одну между ходами и без объявления", () => {
    const { g, a, b } = table();
    b.dirty = 500;
    fresh(g, a.id);
    const logs = g.log.length;
    assert.ok(plot(g, b.id, "buy"));
    assert.deepEqual([b.dirty, b.cards.length, g.log.length], [500 - CARD_PRICE, 1, logs]);
    assert.ok(!g.stack.some((f) => f.t === "fresh"));
    assert.ok(!offers(g, b.id).includes("buy"));
  });

  it("собранный район даёт хозяину своё преимущество", () => {
    const { g, a } = table();
    const plain = { price: priceNow(g, a, 39), wash: washOf(g, a.id), build: buildNow(g, a, 1) };
    own(g, a.id, ...pointsOf(2));
    assert.ok(priceNow(g, a, 39) < plain.price, "Рынок");
    own(g, a.id, ...pointsOf(5));
    assert.ok(buildNow(g, a, 1) < plain.build, "Бетонка");
    own(g, a.id, ...pointsOf(7));
    a.dirty = 500;
    put(g, { t: "fbi", pid: a.id, bribe: 150 });
    say(g, a.id, "open");
    assert.equal(a.dirty, 500, "Холм");
    own(g, a.id, ...pointsOf(1));
    a.dirty = 0;
    a.at = 39;
    a.clean = 9000;
    put(g, { t: "move", pid: a.id, left: 1 });
    assert.equal(a.dirty, 200, "Порт");
    assert.equal(a.cards.length, 1);
    own(g, a.id, ...pointsOf(0));
    a.at = 39;
    put(g, { t: "move", pid: a.id, left: 1 });
    assert.equal(a.cards.length, 3, "Свалка");
    const before = washOf(g, a.id);
    own(g, a.id, ...pointsOf(4));
    assert.equal(washOf(g, a.id), (before + 3 * 40) * 2, "Набережная");
    own(g, a.id, ...pointsOf(6));
    a.dirty = 0;
    put(g, races({ stage: "half", order: [0, 1, 2, 3], chances: [40, 30, 20, 10], bets: { [g.players[1].id]: { stake: 100, on: "0" } }, picks: { [g.players[1].id]: "hold" } }));
    assert.equal(a.dirty, 150, "Променад");
  });
});

describe("Четвёртая версия: фургон, совет, джекпот и поворот", () => {
  it("джекпот: зеро делит весь стол, проигрыши его пополняют", () => {
    const { g, a, b, c, d } = table();
    put(g, casino(a.id, { stage: "bet", game: "roulette", out: [c.id, d.id] }));
    g.jackpot = 500;
    say(g, a.id, { stake: 100, on: "red" }, rnd, "bet");
    say(g, b.id, { stake: 100, on: "zero" }, rnd, "bet");
    say(g, a.id, 0.5, () => 37.5 / 38, "throw");
    // 500 и ещё десятка с проигравшей сотни
    assert.deepEqual([a.clean, b.clean], [1400 + 250, 1400 + 1800 + 250]);
    assert.equal(g.jackpot, JACK.from);
  });
  it("джекпот в «очко»: только за 21 двумя картами одной масти", () => {
    const ace: PlayingCard = { rank: "A", suit: "♠", value: 11 };
    assert.ok(natural([ace, card(10)]) && !natural([ace, { rank: "K", suit: "♥", value: 10 }]));
    assert.ok(!natural([ace, card(9)]) && !natural([ace, card(8), card(2)]));
  });
  it("«очко»: удвоить можно один раз, на двух картах и на свои", () => {
    const { g, a, b, c, d } = table();
    put(g, casino(a.id, { stage: "play", game: "ochko", bets: { [a.id]: { stake: 100, on: "in" } }, hands: { [a.id]: { cards: [card(6), card(4)], done: false }, [-1]: { cards: [card(10), card(7)], done: false } }, deck: [card(9), card(9)] }));
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "cards" && prompt.double === 100);
    assert.ok(act(g, a.id, { a: "double" }, rnd));
    assert.deepEqual([a.clean, a.dirty], [1400 + 400, 0], "19 против 17: вернулось вдвое больше удвоенной ставки");
    assert.equal(b.dirty + c.dirty + d.dirty, 0);
    a.clean = 50;
    a.dirty = 0;
    put(g, casino(a.id, { stage: "play", game: "ochko", bets: { [a.id]: { stake: 100, on: "in" } }, hands: { [a.id]: { cards: [card(6), card(4)], done: false }, [-1]: { cards: [card(10), card(7)], done: false } }, deck: [card(9), card(9)] }));
    assert.equal(act(g, a.id, { a: "double" }, rnd), false);
  });
  it("если за стол никто не бросил, он крутится сам", () => {
    const { g, a, b, c, d } = table();
    put(g, casino(a.id, { stage: "bet", game: "dice", out: [b.id, c.id, d.id] }));
    say(g, a.id, { stake: 100, on: "low" }, rnd, "bet");
    const f = g.stack.at(-1) as Extract<Frame, { t: "casino" }>;
    assert.equal(f.stage, "throw");
    assert.ok(expire(g, f.until, rnd));
    assert.ok(g.log.some((l) => l.kind === "casino"));
  });

  it("скачки: показанный на повороте шанс честный", () => {
    const random = seeded(21);
    const hits = [0, 0, 0, 0];
    let shown = 0;
    let won = 0;
    const N = 12000;
    for (let i = 0; i < N; i++) {
      const { g, a, b, c, d } = table();
      put(g, races({ out: [b.id, c.id, d.id] }));
      say(g, a.id, { stake: 100, on: "1" }, random, "bet");
      const f = g.stack.at(-1) as Extract<Frame, { t: "races" }>;
      shown += halfChances(f.order)[1];
      say(g, a.id, "hold", random);
      const end = g.log.findLast((l) => l.kind === "race")!.data.order as number[];
      hits[end[0]]++;
      if (end[0] === 1) won++;
    }
    HORSES.forEach((h, i) => assert.ok(Math.abs((hits[i] / N) * 100 - h.chance) < 1.6, `${h.name}: ${((hits[i] / N) * 100).toFixed(1)} вместо ${h.chance}`));
    assert.ok(Math.abs(shown / N - (won / N) * 100) < 1.6);
  });
  it("скачки: даже при лучшей игре на повороте заведение остаётся в плюсе", () => {
    const perms = (list: number[]): number[][] => (list.length < 2 ? [list] : list.flatMap((x, i) => perms([...list.slice(0, i), ...list.slice(i + 1)]).map((r) => [x, ...r])));
    const turn = [0.5, 0.27, 0.15, 0.08];
    HORSES.forEach((horse, h) => {
      let best = 0;
      let useful = 0;
      for (const order of perms([0, 1, 2, 3])) {
        const odds = HORSES.reduce((n, x, i) => n + ((x.chance / 100) * turn[order.indexOf(i)]) / 6, 0);
        const c = halfChances(order).map((x) => x / 100);
        const rival = Math.max(...c.filter((_, i) => i !== h));
        const fee = 0.08 + 0.025 * horse.pays;
        const hold = c[h] * horse.pays;
        const top = Math.max(hold, hold * TICKET, ((c[h] * WHIP) / (1 + c[h] * (WHIP - 1))) * horse.pays - fee, (c[h] / (1 - rival * (1 - BANANA))) * horse.pays - fee);
        best += odds * top;
        if (top > hold + 1e-9) useful += odds;
      }
      assert.ok(best < 0.99, `${horse.name}: ${best.toFixed(3)}`);
      assert.ok(useful > 0.1, `${horse.name}: вмешиваться иногда выгодно`);
    });
  });
  it("скачки: билет продают один раз, морковка и банан стоят денег", () => {
    const { g, a, b, c, d } = table();
    put(g, races({ stage: "half", order: [0, 1, 2, 3], chances: halfChances([0, 1, 2, 3]).map(Math.round), bets: { [a.id]: { stake: 300, on: "0" }, [b.id]: { stake: 100, on: "1" }, [c.id]: { stake: 100, on: "0" } } }));
    assert.equal(promptFor(g, d.id), null);
    const price = Math.round((300 * HORSES[0].pays * halfChances([0, 1, 2, 3])[0] * TICKET) / 1000) * 10;
    say(g, a.id, "sell");
    assert.equal(a.dirty, price);
    say(g, b.id, "banana");
    assert.equal(b.clean, 1500 - raceFee(100, 1));
    say(g, c.id, "whip", () => 0.001); // победил фаворит
    assert.equal(a.dirty, price, "проданный билет второй раз не платит");
    assert.equal(b.dirty, 0);
    assert.equal(c.clean, 1500 - raceFee(100, 0) + Math.round(100 * HORSES[0].pays));
    assert.equal(a.done.horse ?? 0, 0);
  });
  it("старая гонка со ставками по сотне доигрывается", () => {
    const { g, a, b } = table();
    g.stack = [{ t: "turn", pid: a.id, stage: "end", n: 1 }, { t: "races", bets: { [a.id]: 2, [b.id]: -1 }, until: 5, n: 2 } as unknown as Frame];
    for (const key of ["van", "vanAt", "jackpot", "hold"]) delete (g as unknown as Record<string, unknown>)[key];
    upgrade(g);
    const f = g.stack[1] as Extract<Frame, { t: "races" }>;
    assert.deepEqual([f.stage, f.bets, f.out], ["bet", { [a.id]: { stake: 100, on: "2" } }, [b.id]]);
    assert.deepEqual(upgrade(structuredClone(g)), upgrade(upgrade(structuredClone(g))));
    assert.deepEqual([g.van, g.jackpot], [null, JACK.from]);
    assert.equal(waiting(g).length, 2);
  });

  it("фургон: едет навстречу, копит, и достаётся тому, кто встал на его клетку", () => {
    const { g, a, b } = table();
    g.van = { at: 7, cash: 500 };
    a.at = 0;
    own(g, a.id, 7);
    roll(g, a.id, 3, 4);
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "stop" && prompt.title.startsWith("Фургон"));
    assert.equal(promptFor(g, b.id), null);
    say(g, a.id, 0, rnd, "score");
    assert.equal(a.dirty, 500);
    assert.equal(g.van, null);
    assert.ok(g.vanAt > g.turnNo);
  });
  it("фургон: кривой взлом приносит меньше, но не ноль; чужой ход его двигает", () => {
    const { g, a } = table();
    g.van = { at: 20, cash: 1000 };
    a.at = 20;
    put(g, { t: "van", pid: a.id });
    assert.equal(act(g, a.id, { a: "score", v: "всё" }, rnd), false);
    say(g, a.id, 1000, rnd, "score");
    assert.equal(a.dirty, 1000 * VAN_MIN);
    const next = table();
    next.g.van = { at: 2, cash: VAN.max - 20 };
    next.g.stack = [{ t: "turn", pid: next.a.id, stage: "end", n: 1 }];
    settle(next.g, () => 0.9);
    assert.deepEqual(next.g.van, { at: 39, cash: VAN.max }, "на старте не останавливается");
  });

  it("совет: собирается каждый третий круг, побеждает сторона с большими конвертами", () => {
    const { g, a, b, c, d } = table();
    g.round = COUNCIL_EVERY - 1;
    g.stack = [{ t: "turn", pid: d.id, stage: "end", n: 1 }];
    settle(g, rnd);
    // круг ещё и нечётный: сначала каждый прячет новую подлянку
    for (const p of g.players) say(g, p.id, "ok");
    assert.equal(g.stack.at(-1)!.t, "council");
    const f = g.stack.at(-1) as Extract<Frame, { t: "council" }>;
    f.laws = [{ id: "hot", district: -1 }, { id: "sale", district: -1 }];
    assert.equal(waiting(g).length, 4);
    a.dirty = 200;
    say(g, a.id, { stake: 300, on: "0" }, rnd, "bet");
    say(g, b.id, { stake: 0, on: "1" }, rnd, "bet");
    say(g, c.id, { stake: 100, on: "1" }, rnd, "bet");
    assert.equal(act(g, d.id, { a: "bet", v: { stake: 1000, on: "1" } }, rnd), false, "такого конверта нет");
    // до вскрытия стол видит только то, что человек решил
    const seen = JSON.stringify(publicView(g, 0).scene);
    assert.ok(!/stake|"on"|300/.test(seen), seen);
    assert.ok(act(g, d.id, { a: "pass" }, rnd));
    assert.equal(g.news?.id, "hot", "300 против 100 и голоса");
    assert.deepEqual([a.clean, a.dirty, b.clean, c.clean], [1400, 0, 1500, 1400], "конверты не возвращают");
    assert.equal(g.hold, g.round + 2);
  });
  it("совет: один голос без конверта весит больше тишины", () => {
    const { g, a, b, c, d } = table();
    own(g, a.id, ...pointsOf(7));
    put(g, { t: "council", laws: [{ id: "calm", district: -1 }, { id: "robin", district: -1 }], bets: {}, out: [a.id, b.id, c.id], until: 1 });
    say(g, d.id, { stake: 0, on: "1" }, rnd, "bet");
    const prompt = ask(g, a.id);
    assert.ok(prompt.kind === "pay" && prompt.amount === 400, "самый богатый делится");
    assert.ok(VOICE > 0);
  });
  it("совет: каждый закон срабатывает и никого не вешает", () => {
    for (const id of Object.keys(LAWS) as LawId[]) {
      const { g, a, b } = table();
      own(g, a.id, ...pointsOf(1));
      g.assets[pointsOf(1)[0]].level = 2;
      b.debt = 700;
      a.dirty = 300;
      put(g, { t: "council", laws: [{ id, district: id === "fest" ? 1 : -1 }, { id: "sale", district: -1 }], bets: { [b.id]: { stake: 0, on: "0" } }, out: g.players.filter((p) => p !== b).map((p) => p.id), until: 1 });
      assert.ok(g.log.some((l) => l.kind === "law"), id);
      assert.ok(waiting(g).length > 0, id);
      if (id === "floors") assert.ok(g.stack.some((f) => f.t === "pay" && f.pid === a.id && f.amount === 120));
      if (id === "amnesty") assert.equal(b.debt, 200);
      if (id === "purge") assert.equal(a.dirty, 0);
    }
  });

  it("чуйки больше нет: партия с начатой догадкой и её поручением продолжается", () => {
    const { g, a, b, c } = table();
    a.at = 0;
    b.mission = { id: "guess", from: 0, goal: 3 } as never;
    g.stack = [{ t: "turn", pid: a.id, stage: "end", n: 1 }, { t: "choose", pid: a.id, dice: [1, 2, 4], guess: { [b.id]: 5 }, n: 2 } as unknown as Frame];
    upgrade(g);
    assert.equal(b.mission, null);
    say(g, a.id, "5");
    assert.deepEqual([a.dirty, b.dirty], [0, 0]);
    g.stack = [{ t: "mission", open: { [c.id]: ["guess", "lap"] }, n: 9 } as unknown as Frame];
    upgrade(g);
    assert.deepEqual((g.stack[0] as Extract<Frame, { t: "mission" }>).open[c.id], ["lap"]);
  });
});

describe("Пока ходят другие", () => {
  const errandKey = (g: Game, id: number) => errandsFor(g, id)!.key;
  it("халтура: платят по ловкости, один раз между ходами, вопрос ходящего не сбивается", () => {
    const { g, a, b } = table();
    const asked = ask(g, a.id).key;
    assert.equal(errandsFor(g, a.id), null, "в свой ход халтуры нет");
    b.idle.job = 0;
    const key = errandKey(g, b.id);
    assert.equal(errand(g, b.id, { key, a: "errand", v: "много" }), false);
    assert.ok(errand(g, b.id, { key, a: "errand", v: 0 }));
    assert.equal(b.dirty, ERRAND);
    assert.equal(errand(g, b.id, { key, a: "errand", v: 0 }), false, "двойное нажатие не платит дважды");
    assert.equal(errand(g, b.id, { key: errandKey(g, b.id), a: "errand", v: 0 }), false, "и второй раз до своего хода нельзя");
    assert.equal(ask(g, a.id).key, asked);
    assert.deepEqual(waiting(g), [a.id], "партия никого не ждёт");
    assert.equal(b.done.errand, 1);
  });
  it("халтура: расценки не выходят за рамки", () => {
    for (const [game, good, bad] of [["stop", 0, 1000], ["tap", 40, 0], ["quick", 200, 99999], ["cups", 1, 0]] as const) {
      assert.equal(wage(game, good), ERRAND, game);
      const low = wage(game, bad)!;
      assert.ok(low >= 0 && low <= 10, `${game}: ${low}`);
      for (const junk of ["x", -5, null, {}, 1e99]) assert.ok((wage(game, junk) ?? 0) <= ERRAND);
    }
    assert.equal(wage("cups", 7), null);
  });
  it("дело обновляется, когда игрок отходил", () => {
    const { g, a, b } = table();
    b.idle = { ...b.idle, free: false, trap: 1 };
    g.stack = [{ t: "turn", pid: a.id, stage: "end", n: 1 }];
    settle(g, rnd);
    assert.equal(b.idle.trap, 1, "засада стоит до конца своего хода");
    g.stack = [{ t: "turn", pid: b.id, stage: "end", n: 5 }];
    settle(g, rnd);
    assert.deepEqual([b.idle.free, b.idle.trap], [true, null]);
  });
  it("засада: гость платит вдвойне, один раз, а где она, не знает никто", () => {
    const { g, a, b } = table();
    own(g, b.id, 7);
    a.at = 0;
    assert.equal(errand(g, b.id, { key: errandKey(g, b.id), a: "ambush", v: 39 }), false, "только на своей точке");
    assert.ok(errand(g, b.id, { key: errandKey(g, b.id), a: "ambush", v: 7 }));
    assert.equal(errandsFor(g, b.id)!.trap, CELLS[7].name);
    const seen = JSON.stringify(publicView(g, 0)) + JSON.stringify(phoneView(g, a.id, a.tok, 0));
    assert.ok(!/trap|idle/.test(seen.replace(/"trap":null/g, "")), "место засады утекло");
    const rent = rentOf(g, 7);
    assert.ok(act(g, a.id, { a: "roll", v: 0.5 }, scripted(dice(3, 4, 6))));
    const go = ask(g, a.id);
    assert.ok(go.kind === "go" && go.ways.find((w) => w.cell === 7)!.sub.includes("засада"), "гостя честно предупреждают");
    say(g, a.id, "7");
    const pay = ask(g, a.id);
    assert.ok(pay.kind === "pay" && pay.amount === rent * AMBUSH);
    assert.equal(b.idle.trap, null);
    assert.ok(g.log.some((l) => l.kind === "ambush"));
  });
  it("засада на проданной точке не срабатывает", () => {
    const { g, a, b, c } = table();
    own(g, b.id, 7);
    assert.ok(errand(g, b.id, { key: errandKey(g, b.id), a: "ambush", v: 7 }));
    own(g, c.id, 7);
    a.at = 0;
    roll(g, a.id, 3, 4);
    const pay = ask(g, a.id);
    assert.ok(pay.kind === "pay" && pay.amount === rentOf(g, 7));
  });
  it("стройка чужим ходом: можно в спокойный момент, нельзя посреди торгов и дважды", () => {
    const { g, a, b, c } = table();
    own(g, b.id, ...pointsOf(0));
    const cell = pointsOf(0)[0];
    const asked = ask(g, a.id).key;
    const list = errandsFor(g, b.id)!;
    assert.equal(list.lots.length, 3);
    const move = { key: list.key, a: "raise", v: { [cell]: 1 } };
    assert.ok(errand(g, b.id, move));
    assert.equal(errand(g, b.id, move), false);
    assert.equal(g.assets[cell].level, 1);
    assert.equal(b.clean, 1500 - list.lots[0].cost);
    assert.equal(ask(g, a.id).key, asked);
    assert.ok(errandsFor(g, b.id)!.free, "стройка не тратит дело");
    put(g, { t: "auction", cell: 39, bid: 200, by: b.id, out: [], until: 1e12 });
    assert.equal(errandsFor(g, b.id)!.lots.length, 0, "ставка уже обещана");
    assert.equal(errand(g, b.id, { key: errandKey(g, b.id), a: "raise", v: { [cell]: 1 } }), false);
    assert.equal(errandsFor(g, c.id)!.lots.length, 0);
  });
  it("дела доходят через ящик; халтура засчитывается, даже если пока играл, дошла очередь", () => {
    const { g, a, b } = table();
    own(g, b.id, 7);
    assert.ok(listening(g).includes(b.id));
    b.idle.job = 3;
    const key = errandKey(g, b.id);
    g.stack = [{ t: "turn", pid: b.id, stage: "start", n: 3 }];
    const box = new Map<number, Inbox>([[b.id, { tok: b.tok, name: b.name, side: { key, a: "errand", v: 1 } }]]);
    tick(g, box, 1000, null, rnd);
    tick(g, box, 2000, null, rnd);
    assert.equal(b.dirty, ERRAND);
    const alien = new Map<number, Inbox>([[a.id, { tok: "чужой", name: a.name, side: { key: errandKey(g, a.id), a: "errand", v: 1 } }]]);
    tick(g, alien, 3000, null, rnd);
    assert.equal(a.dirty, 0);
  });
  it("старая партия без дел продолжается", () => {
    const { g, b } = table();
    for (const p of g.players) delete (p as Partial<typeof p>).idle;
    upgrade(g);
    assert.ok(errandsFor(g, b.id)!.free);
  });
});

describe("Пятая версия: цены вразнобой, торг, карты и новые подлянки", () => {
  const deal = (g: Game, id: number, to: number, give: object, take: object) => {
    fresh(g, id);
    act(g, id, { a: "affairs" }, rnd);
    say(g, id, "deal");
    assert.ok(act(g, id, { a: "deal", v: { to, give, take } }, rnd));
  };

  it("цены раздаются заново: те же деньги на весь город, но вразнобой и по-разному в каждой партии", () => {
    const pool = POINTS.map((c) => CELLS[c].price).sort((x, y) => x - y);
    const seen = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const prices = dealPrices(seeded(seed));
      const line = POINTS.map((c) => prices[c]);
      assert.deepEqual([...line].sort((x, y) => x - y), pool);
      const ups = line.filter((x, i) => i && x > line[i - 1]).length;
      assert.ok(ups > 4 && ups < 19, "цена то растёт, то падает");
      for (let d = 0; d < 8; d++) {
        const three = pointsOf(d).map((c) => prices[c]);
        const sum = three.reduce((n, x) => n + x, 0);
        assert.ok(sum >= 480 && sum <= 1100 && Math.max(...three) - Math.min(...three) >= 60, `район ${d}: ${three.join()}`);
      }
      seen.add(line.join());
    }
    assert.equal(seen.size, 200);
  });
  it("дань, стройка и продажа считаются от розданной цены, а телефоны и планшет видят её", () => {
    const { g, a } = table();
    g.prices[1] = 480;
    own(g, a.id, 1);
    assert.deepEqual([priceOf(g, 1), baseRent(g, 1), rentOf(g, 1), buildCost(g, 1)], [480, 190, 190, 190]);
    assert.equal(publicView(g, 0).assets[1].price, 480);
  });
  it("наследство честное: у каждого точка из дешёвой половины и из дорогой, в разных районах", () => {
    for (let seed = 0; seed < 60; seed++) {
      const g = newGame(4, seeded(seed));
      const middle = Object.values(g.prices).sort((x, y) => x - y)[11];
      for (const p of g.players) {
        const cells = ownedBy(g, p.id);
        assert.equal(cells.filter((c) => priceOf(g, c) <= middle).length, 1);
        assert.notEqual(CELLS[cells[0]].district, CELLS[cells[1]].district);
      }
    }
  });
  it("две точки из трёх: по одному этажу, дань вдвое; весь район открывает остальные", () => {
    const { g, a, b } = table();
    const [x, y, z] = pointsOf(0);
    own(g, a.id, x);
    fresh(g, a.id);
    assert.equal(act(g, a.id, { a: "affairs" }, rnd) && ids(ask(g, a.id)).includes("build"), false, "с одной точки не строят");
    own(g, a.id, y);
    own(g, b.id, z);
    put(g, { t: "build", pid: a.id });
    const p = ask(g, a.id);
    assert.ok(p.kind === "build" && p.lots.length === 2 && p.lots.every((l) => l.max === 1 && l.rents.length === 2));
    assert.equal(act(g, a.id, { a: "build", v: { [x]: 2 } }, rnd), false, "второй этаж только со всем районом");
    assert.ok(act(g, a.id, { a: "build", v: { [x]: 1 } }, rnd));
    assert.equal(rentOf(g, x), baseRent(g, x) * 2);
    own(g, a.id, z);
    assert.equal(rentOf(g, x), baseRent(g, x) * 3);
    put(g, { t: "build", pid: a.id });
    const whole = ask(g, a.id);
    assert.ok(whole.kind === "build" && whole.lots.every((l) => l.max === 3));
  });
  it("чужой этаж в районе не мешает продать свою точку, свой мешает", () => {
    const { g, a, b } = table();
    const [x, y, z] = pointsOf(0);
    own(g, a.id, x, y);
    own(g, b.id, z);
    g.assets[x].level = 1;
    fresh(g, a.id);
    act(g, a.id, { a: "affairs" }, rnd);
    say(g, a.id, "deal");
    const p = ask(g, a.id);
    assert.ok(p.kind === "deal");
    assert.deepEqual([p.mine.length, p.partners.find((q) => q.id === b.id)!.cells.map((c) => c.id)], [0, [z]]);
  });
  it("проход без дани: входит в сделку, держится три круга и сам кончается", () => {
    const { g, a, b } = table();
    own(g, b.id, 3);
    own(g, a.id, 1);
    deal(g, a.id, b.id, { cells: [1], money: 0 }, { cells: [], money: 0, pass: true });
    const offer = ask(g, b.id);
    assert.ok(offer.kind === "offer" && offer.lose.some((t) => t.includes("без дани")));
    assert.ok(act(g, b.id, { a: "yes" }, rnd));
    assert.ok(letsPass(g, b.id, a.id) && !letsPass(g, a.id, b.id));
    assert.equal(rentFor(g, a, 3), 0);
    assert.deepEqual(phoneView(g, a.id, a.tok, 0).me!.passes, [{ name: b.name, mine: false, left: PASS_FOR }]);
    fresh(g, a.id);
    a.at = 0;
    const was = a.clean;
    roll(g, a.id, 1, 2);
    assert.equal(a.clean, was, "встал на чужую точку и не заплатил");
    assert.ok(!g.stack.some((f) => f.t === "rent"));
    g.round += PASS_FOR + 1;
    assert.ok(!letsPass(g, b.id, a.id));
    assert.equal(rentFor(g, a, 3) > 0, true);
  });
  it("торг: «Добавь!» возвращает предложение с того же места, но не бесконечно", () => {
    const { g, a, b } = table();
    own(g, a.id, 1);
    own(g, b.id, 39);
    deal(g, a.id, b.id, { cells: [1], money: 0 }, { cells: [39], money: 0 });
    for (let i = 0; i < 3; i++) {
      const p = ask(g, b.id);
      assert.ok(p.kind === "offer" && p.more);
      assert.ok(act(g, b.id, { a: "more" }, rnd));
      const again = ask(g, a.id);
      assert.ok(again.kind === "deal" && again.draft!.to === b.id);
      assert.deepEqual(again.draft!.take.cells, [39]);
      assert.ok(act(g, a.id, { a: "deal", v: { ...again.draft, give: { cells: [1], money: 50 * (i + 1) } } }, rnd));
    }
    const last = ask(g, b.id);
    assert.ok(last.kind === "offer" && !last.more);
    assert.equal(act(g, b.id, { a: "more" }, rnd), false);
    assert.ok(act(g, b.id, { a: "yes" }, rnd));
    assert.deepEqual([g.assets[1].owner, g.assets[39].owner, a.clean], [b.id, a.id, 1350]);
  });
  it("обе стороны видят, что даст сделка", () => {
    const { g, a, b } = table();
    const [x, y, z] = pointsOf(0);
    const [q, w, e] = pointsOf(7);
    own(g, a.id, x, y, q);
    own(g, b.id, z, w, e);
    const give = { cells: [q], money: 0 };
    const take = { cells: [z], money: 0 };
    const mine = dealFacts(g, a.id, b.id, take, give);
    assert.ok(mine.some((t) => t.good && t.text.includes(DISTRICTS[0].name)) && mine.some((t) => !t.good && t.text.includes(DISTRICTS[7].name)));
    const theirs = dealFacts(g, b.id, a.id, give, take);
    assert.ok(theirs.some((t) => t.good && t.text.includes(DISTRICTS[7].name)) && theirs.some((t) => !t.good && t.text.includes(DISTRICTS[0].name)));
  });
  it("«очко»: карты остаются на экране, пока ждёшь, и после раздачи видно, чем кончилось", () => {
    const { g, a, b } = table();
    put(g, { t: "duel", a: a.id, b: b.id, reason: { kind: "rent", cell: 3, amount: 100 }, stage: "play", options: [], game: "ochko", bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, deck: [card(10)], wins: 0, hands: { [a.id]: { cards: [card(10), card(9)], done: false }, [b.id]: { cards: [card(10), card(8)], done: false } } });
    say(g, a.id, null, rnd, "hit");
    const wait = tableFor(g, a.id)!;
    assert.deepEqual([wait.verdict, wait.cards.length, wait.total, wait.foes.length], ["wait", 3, 29, 0], "вытянутая карта на месте, чужих не видно");
    assert.ok(!JSON.stringify(phoneView(g, b.id, b.tok, 0).me!.table ?? "").includes("29"));
    say(g, b.id, null, rnd, "stand");
    const [mine, theirs] = [tableFor(g, a.id)!, tableFor(g, b.id)!];
    assert.deepEqual([mine.verdict, mine.total, mine.foes[0].total], ["lose", 29, 18]);
    assert.deepEqual([theirs.verdict, theirs.total], ["win", 18]);
    assert.equal(ask(g, a.id).kind, "pay", "платёж ждёт под картами");
  });
  it("колода американская: 52 карты, валеты, дамы и короли по 10", () => {
    const { g, a, b } = table();
    const f = { t: "duel", a: a.id, b: b.id, reason: { kind: "rent", cell: 3, amount: 100 }, stage: "pick", options: ["ochko", "tap"], game: null, bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, deck: [], wins: 0, hands: {} } as Frame;
    put(g, f);
    say(g, a.id, "ochko");
    for (const x of waiting(g)) say(g, x, "pass");
    const d = g.stack.at(-1) as Extract<Frame, { t: "duel" }>;
    const all = [...d.deck, ...Object.values(d.hands).flatMap((h) => h.cards)];
    assert.equal(new Set(all.map((c) => c.rank + c.suit)).size, 52);
    for (const rank of ["J", "Q", "K"]) assert.ok(all.filter((c) => c.rank === rank).every((c) => c.value === 10));
  });
  it("подлянки по делу: «Перекупить» не приходит, когда всё раскуплено, и меняется, если осталась", () => {
    const { g, a, b, c } = table();
    POINTS.forEach((x, i) => own(g, [a, b, c][i % 3].id, x));
    a.cards = ["outbid", "hang", "steal"];
    g.stack = [{ t: "turn", pid: g.players[3].id, stage: "end", n: 1 }];
    g.round = 1;
    settle(g, rnd);
    assert.ok(!a.cards.includes("outbid") && !a.cards.includes("hang") && a.cards.includes("steal"));
    assert.equal(a.cards.length, 3, "вместо бесполезных дали годные");
    assert.ok(a.sly.notes.some((x) => x.title.includes("Перекупить")));
    for (let seed = 0; seed < 40; seed++) {
      const x = newGame(4, seeded(seed));
      for (const p of x.players) assert.ok(!p.cards.some((k) => ["hang", "wreck"].includes(k)), "ни долгов, ни домов ещё нет");
    }
  });
  it("Семья раздаёт всем по подлянке через круг", () => {
    const { g, d } = table();
    g.round = DEAL_EVERY * 2;
    g.stack = [{ t: "turn", pid: d.id, stage: "end", n: 1 }];
    settle(g, rnd);
    assert.deepEqual(g.players.map((p) => p.cards.length), [1, 1, 1, 1]);
  });
  const trick = (kind: string, prepare: (t: ReturnType<typeof table>) => void = () => {}) => {
    const t = table();
    t.b.at = 12;
    own(t.g, t.b.id, 1, 39);
    prepare(t);
    fresh(t.g, t.c.id);
    t.a.cards = [kind as never];
    assert.ok(plot(t.g, t.a.id, kind, t.b.id), kind);
    const from = t.g.logN;
    hatched(t.g);
    const news = t.g.log.filter((l) => l.n > from);
    assert.ok(news.length && news.every((l) => !l.text.includes(t.a.name) && l.pid !== t.a.id && !JSON.stringify(l.data).includes(`"by":${t.a.id}`)), `${kind}: автора не называют`);
    return t;
  };
  it("голуби и банкет: жертва платит, но не знает кому обязана", () => {
    const birds = trick("birds");
    const p = ask(birds.g, birds.b.id);
    assert.ok(p.kind === "pay" && p.amount === BIRDS * 2 && !p.to);
    const feast = trick("banquet");
    say(feast.g, feast.b.id, "clean", rnd, "pay");
    assert.deepEqual([feast.b.clean, feast.a.dirty, feast.c.dirty, feast.d.dirty], [1500 - BANQUET * 3, BANQUET, BANQUET, BANQUET]);
  });
  it("фальшивки, заём на чужое имя и карманы", () => {
    const fake = trick("fake");
    assert.deepEqual([fake.b.clean, fake.b.dirty], [1500 - FAKE, FAKE]);
    const credit = trick("credit");
    assert.deepEqual([credit.a.dirty, credit.b.debt], [CREDIT, CREDIT * (1 + LOAN_FEE)]);
    const pockets = trick("snatch", ({ b }) => (b.cards = ["swap"]));
    assert.deepEqual([pockets.a.cards, pockets.b.cards], [["swap"], []]);
  });
  it("мама зовёт домой без зарплаты, а указатели ведут куда попало", () => {
    const mom = trick("mom");
    assert.deepEqual([mom.b.at, mom.b.clean, mom.b.laps], [0, 1500, 0]);
    const { g, b } = trick("signs");
    assert.ok(b.lost);
    b.at = 0;
    fresh(g, b.id);
    assert.ok(act(g, b.id, { a: "roll", v: 0.5 }, scripted(dice(2, 3, 6))));
    assert.equal(b.lost, false);
    assert.ok(!g.stack.some((f) => f.t === "choose"), "выбора нет");
    assert.ok([5, 8, 9].includes(b.at) || CELLS[b.at].kind === "casino", String(b.at));
  });
  it("крыша ловит и новые подлянки", () => {
    const { b } = trick("birds", (t) => (t.b.cards = ["roof"]));
    assert.deepEqual([b.clean, b.cards], [1500, []]);
  });
});
