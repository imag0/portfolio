import { mistakes, ORDERS } from "../../src/delo/order";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ALLEYS, CASINO, CELLS, ISLES, ISLE_NAMES, TOWN_CELLS, TOWN, VOLCANO, boardOf, cellsOf, dockOf, firstOf, isleOf, before, moved, DISTRICTS, RING_PATH, RING_SIZE, bypassed, pointsOf, isLong } from "../../src/delo/board";
import { HORSE_PAYS, MISHAPS, ALLEY_EVENTS, CARDS, CARD_PRICE, CREW_BONUS, DISTRICT_PERKS, EVENTS, HORSES, JOBS, LAWS, MISSIONS, PIECES, type LawId, type PieceId } from "../../src/delo/content";
import {
  AMBUSH, BANANA, LAVA_MAX, STAMPS, BET, CHEAT_FINE, ERRAND, errand, errandsFor, wage, COLLECT, COUNCIL_EVERY, JACK, TICKET, VOICE, WHIP, natural, halfChances, raceFee, LIFT, LIFT_CRASH, rentMax, rentParts, POCKET, TAKEOVER, TOLL, diceBack, rouletteBack, shut, tollsOf, PIG, SHAKE, FAST_MS, INTEREST, LOAN_FEE, MERCY_MS, PAYS, SALARY, START_CLEAN, act, addPlayer, buildNow, ownedBy, priceNow, upgrade, colorOf, createGame, dealerPlays, expire, finishGame, fits, heat, pl, promptFor, propertyOf, rentFor, rentOf, sellPrice, settle, startGame, total,
  log, waiting, washOf, worthOf, sly, slyFor, runPlots, routeOf, rewardOf, donDeal, DON, DOUBLE, FERRY_CUT, baseRent, buildCost, dealPrices, plainPrices, priceOf, siren, SAFES, SIRENS, tableFor, letsPass, dealFacts, DEAL_EVERY, PASS_FOR, BIRDS, FAKE, CREDIT, BANQUET,
} from "../../src/delo/engine";
import { hash, newKey, seal, unseal } from "../../src/delo/seal";
import { canUndo, listening, tick, type Inbox } from "../../src/delo/tick";
import { HALF_ROAD, HILL_RETURN, HILL_ROAD, HILL_SPOTS, RISE, RUN, STEP, terraceOf, type XYZ } from "../../src/delo/hill";
import { botAction } from "../../src/delo/bot";
import { ISLE_BACK, ISLE_OUT, ISLE_SPOTS } from "../../src/delo/isles";
import { QUIZ } from "../../src/delo/quiz";
import { lettersSince, markOf } from "../../src/delo/ui/mail";
import type { DuelGame, Frame, Game, PlayingCard, Prompt, Rng } from "../../src/delo/types";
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
  assert.ok(act(g, id, { a: "roll", v: 0.5 }, scripted(dice(x, y))));
  return true;
};
/** Доходит до старта: с клетки за n шагов до него, по умолчанию за три (1 и 2, не дубль). */
const lap = (g: Game, id: number, n = 3) => {
  pl(g, id).at = RING_SIZE - n;
  fresh(g, id);
  assert.ok(act(g, id, { a: "roll", v: 1 }, scripted(n === 2 ? dice(1, 1) : dice(1, 2))));
};
const own = (g: Game, id: number, ...cells: number[]) => cells.forEach((c) => (g.assets[c].owner = id));
/** Общий стол казино на нужной стадии. */
const casino = (pid: number, more: object = {}): Frame => ({ t: "casino", pid, stage: "door", game: null, bets: {}, out: [], until: 0, plays: 0, hands: {}, deck: [], level: 0, gone: {}, picks: {}, ...more }) as Frame;
const races = (more: object = {}): Frame => ({ t: "races", field: [0, 1, 2, 3], stage: "bet", bets: {}, out: [], until: 1, order: [], chances: [], picks: {}, ...more }) as Frame;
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
/** Какой-нибудь годный ответ на любой вопрос: из выбора последний. */
const anyMove = (p: Prompt) =>
  p.kind === "choice" ? { a: "choose", v: p.options.at(-1)!.id } : p.kind === "pay" ? { a: "pay", v: p.clean ? "clean" : p.dirty ? "dirty" : "mix" } : p.kind === "cells" ? { a: "choose", v: String(p.cells[0].id) } : p.kind === "bet" ? { a: "pass" } : p.kind === "build" ? { a: "back" } : p.kind === "cards" ? { a: "stand" } : p.kind === "guess" ? { a: "guess", v: p.min } : p.kind === "order" ? { a: "order", v: [0, 1, 2, 3] } : { a: "choose", v: p.kind === "rps" ? "rock" : 1 };
/** Разборка посреди игры. */
const fight = (g: Game, a: number, b: number, game: DuelGame, more: object = {}) =>
  put(g, { t: "duel", a, b, reason: { kind: "rent", cell: 3, amount: 100 }, stage: "play", options: [], game, bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], wins: 0, ...more } as Frame);
/** Тайник: где прячу и где ищу. */
const hide = (g: Game, id: number, where: string, seek: string) => {
  say(g, id, where);
  say(g, id, seek);
};
/** Даёт заказанному случиться. */
const hatched = (g: Game, random: Rng = rnd) => {
  g.turnNo += 10;
  runPlots(g, random);
  settle(g, random);
};
const card = (value: number): PlayingCard => ({ rank: String(value), suit: "♠", value });

describe("5. Карта", () => {
  it("кольцо из 42 клеток, переулки возвращаются на кольцо, 10 районов по 3 точки, два «?» и два причала", () => {
    assert.equal(RING_SIZE, 42);
    assert.equal(TOWN_CELLS.filter((c) => c.kind === "event").length, 2);
    assert.equal(TOWN.ferry.length, 2);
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
    assert.equal(TOWN.districts.length, 10);
    TOWN.districts.forEach((i) => assert.equal(pointsOf(i).length, 3));
  });
  it("есть все особые клетки", () => {
    for (const kind of ["start", "casino", "races", "shark", "fbi", "transport", "event", "job"]) assert.ok(CELLS.some((c) => c.kind === kind), kind);
  });
  it("форма неправильная: расстояние до центра заметно гуляет", () => {
    const r = RING_PATH.map(([x, z]) => Math.hypot(x, z));
    assert.ok(Math.max(...r) / Math.min(...r) > 1.5);
  });
});

describe("Новая карта: город на склоне", () => {
  const flat = (a: XYZ, b: XYZ) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  it("клетки те же, каждая на своём месте и ни одна не наезжает на другую", () => {
    assert.equal(HILL_SPOTS.length, TOWN_CELLS.length);
    HILL_SPOTS.forEach((a, i) => HILL_SPOTS.forEach((b, j) => j > i && assert.ok(flat(a, b) > (i < RING_SIZE ? 1.2 : 1.05), `${i} и ${j}: ${flat(a, b).toFixed(2)}`)));
    for (let i = 0; i < RING_SIZE; i++) assert.ok(terraceOf(i) >= 0, CELLS[i].name);
  });
  it("район целиком на одной террасе, а дорога только поднимается", () => {
    TOWN.districts.forEach((i) => assert.equal(new Set(pointsOf(i).map(terraceOf)).size, 1, DISTRICTS[i].name));
    for (let i = 1; i < HILL_ROAD.length; i++) assert.ok(HILL_ROAD[i][1] >= HILL_ROAD[i - 1][1] - 1e-9);
    const near = (cell: number) => HILL_ROAD.reduce((best, p, i) => (flat(p, HILL_SPOTS[cell]) < flat(HILL_ROAD[best], HILL_SPOTS[cell]) ? i : best), 0);
    for (let i = 0; i < RING_SIZE; i++) assert.ok(flat(HILL_ROAD[near(i)], HILL_SPOTS[i]) < 0.3, `дорога проходит через клетку ${i}`);
    for (let i = 1; i < RING_SIZE; i++) assert.ok(near(i) > near(i - 1), `клетки по порядку: ${i}`);
  });
  it("дорога на поворотах не накрывает ценники, фуникулёр замыкает круг", () => {
    for (let i = 0; i < RING_SIZE; i++) {
      const [x, y, z] = HILL_SPOTS[i];
      for (const p of HILL_ROAD) {
        const front = p[2] - z > HALF_ROAD + 0.3 && p[2] - z < HALF_ROAD + RUN && p[1] > y - RISE - 0.1;
        assert.ok(!front || Math.abs(p[0] - x) > STEP / 2 + HALF_ROAD - 0.35, `поворот у клетки ${i}`);
      }
    }
    assert.deepEqual([HILL_RETURN[0], HILL_RETURN.at(-1)], [HILL_SPOTS[RING_SIZE - 1], HILL_SPOTS[0]]);
  });
  it("переключается с планшета, правила и деньги не трогает, переживает отмену и новую партию", () => {
    const { g, a } = table();
    tick(g, new Map(), 1000, null, rnd);
    assert.equal(publicView(g, 0).style, "ring", "старые партии остаются на прежней карте");
    const rest = () => JSON.stringify([g.players, g.assets, g.prices, g.stack, g.step, g.log, g.jackpot]);
    const was = rest();
    assert.ok(tick(g, new Map(), 1001, { do: "map", style: "hill" }, rnd), "телефоны узнают о смене");
    assert.equal(rest(), was);
    assert.equal(phoneView(g, a.id, a.tok, 0).style, "hill");
    for (let i = 0; i < 40 && !canUndo(g); i++) tick(g, new Map(), 2000 + i * 9000, { do: "decide", id: waiting(g)[0] }, rnd);
    assert.ok(canUndo(g));
    tick(g, new Map(), 500_000, { do: "map", style: "ring" }, rnd);
    tick(g, new Map(), 500_001, { do: "undo" }, rnd);
    assert.equal(g.style, "ring", "отмена хода не возвращает прежнюю карту");
    tick(g, new Map(), 500_002, { do: "map", style: "hill" }, rnd);
    tick(g, new Map(), 500_003, { do: "finish" }, rnd);
    tick(g, new Map(), 500_004, { do: "again" }, rnd);
    assert.deepEqual([g.phase, g.style], ["lobby", "hill"]);
  });
});

describe("Острова: другая доска", () => {
  const start = (players = 2, seed = 1) => {
    const g = newGame(players, seeded(seed), "fast", "isles");
    while (g.stack.some((f) => f.t === "mission" || f.t === "fresh")) for (const id of waiting(g)) act(g, id, botAction(g, id, promptFor(g, id)!, rnd), rnd);
    for (const p of g.players) Object.assign(p, { cards: [], clean: 5000 });
    for (const c of ISLES.points) g.assets[c] = { owner: null, level: 0 };
    return { g, a: g.players[0], b: g.players[1] };
  };
  /** Ход на n шагов: кубики подставные. */
  const step = (g: Game, n: number) => {
    const [x, y] = n < 8 ? [1, n - 1] : [6, n - 6];
    const p = pl(g, waiting(g)[0]);
    const q = promptFor(g, p.id)!;
    assert.equal(q.kind, "roll");
    assert.ok(act(g, p.id, { a: "roll", v: 0.5 }, scripted(dice(x, y, 6))));
    return p;
  };

  it("на мосты и концы островов времени больше: фигурка идёт, а не несётся", () => {
    const { g, a } = start();
    a.at = firstOf(0);
    const from = a.at;
    step(g, 6);
    const move = g.log.filter((l) => l.kind === "move").at(-1)!;
    const path = move.data.path as number[];
    assert.deepEqual(path, [1, 2, 3, 4, 5, 6].map((i) => from + i));
    assert.equal(move.ms, 350 + 6 * 300 + 450, "один разворот на мысу");
    assert.ok(isLong(ISLES.home, firstOf(2)) && isLong(firstOf(1) + 9, ISLES.home) && !isLong(firstOf(1), firstOf(1) + 1));
  });

  it("своя доска: номера клеток не пересекаются с городом, районы целиком на одном острове", () => {
    assert.equal(ISLES.cells.length, 41);
    assert.ok(!ISLES.cells.some((c) => TOWN.cells.includes(c)));
    assert.deepEqual([ISLES.points.length, ISLES.districts.length, ISLES.ferry.length], [24, 8, 2]);
    const mean = (list: number[]) => list.reduce((n, c) => n + CELLS[c].price, 0) / list.length;
    assert.ok(Math.abs(mean(ISLES.points) - mean(TOWN.points)) < 5, "в среднем точка стоит столько же, сколько в городе");
    for (const d of ISLES.districts) {
      assert.equal(pointsOf(d).length, 3);
      assert.equal(new Set(pointsOf(d).map(isleOf)).size, 1);
    }
    assert.equal(new Set(ISLES.districts.map((d) => DISTRICTS[d].perk)).size, 8, "награды за районы разные");
    for (let isle = 0; isle < 4; isle++) assert.ok(dockOf(isle), ISLE_NAMES[isle]);
    const signs = CELLS.filter((c) => c.kind === "point").map((c) => c.sign);
    assert.equal(new Set(signs).size, signs.length, "у каждой точки свой дом");
  });

  it("с площади идут туда, куда показывает Дон, и он поворачивается к следующему острову", () => {
    const { g, a } = start();
    g.isles!.guide = 2;
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: ++g.step }];
    step(g, 3);
    assert.equal(a.at, firstOf(2) + 2);
    assert.equal(g.isles!.guide, 3);
    // прошёл площадь насквозь: отметка есть, а путь продолжается по указателю
    a.at = firstOf(2) + 8;
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: ++g.step }];
    step(g, 4);
    assert.deepEqual([a.at, a.stamps, g.isles!.guide], [firstOf(3) + 1, 1, 0]);
    assert.equal(before(ISLES.home, 1), firstOf(1) + 9, "назад с площади: в конец острова");
  });

  it("зарплату дают за третью отметку на площади", () => {
    const { g, a } = start();
    const laps = a.laps;
    for (let i = 1; i <= STAMPS; i++) {
      a.at = firstOf(i) + 9 - 10 * Number(i === 4);
      a.stamps = i - 1;
      const was = a.laps;
      g.stack = [{ t: "turn", pid: a.id, stage: "start", n: ++g.step }];
      step(g, 4);
      assert.equal(a.laps - was, i === STAMPS ? 1 : 0, `отметка ${i}`);
    }
    assert.equal(a.laps, laps + 1);
    assert.equal(a.stamps, 0);
  });

  it("встал ровно на площадь: сам поворачиваешь Дона", () => {
    const { g, a } = start();
    a.at = firstOf(1) + 6;
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: ++g.step }];
    step(g, 4);
    assert.equal(a.at, ISLES.home);
    const q = promptFor(g, a.id)!;
    assert.ok(q.kind === "choice" && q.options.length === 4);
    assert.ok(act(g, a.id, { a: "choose", v: "3" }, rnd));
    assert.equal(g.isles!.guide, 3);
    assert.notEqual(promptFor(g, a.id)?.key, q.key, "вопрос закрыт: второе нажатие ничего не меняет");
  });

  it("казино там, где дирижабль, и каждый круг он на другом острове", () => {
    const { g, a } = start();
    g.isles!.ship = 1;
    a.at = dockOf(1) - 3;
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: ++g.step }];
    step(g, 3);
    assert.equal(g.stack.at(-1)!.t, "casino");
    a.at = dockOf(0) - 3;
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: ++g.step }];
    const n = g.logN;
    step(g, 3);
    assert.ok(g.log.some((l) => l.n > n && l.kind === "event"), "на пустом причале темно");
    const ship = g.isles!.ship;
    const round = g.round;
    for (let i = 0; i < 400 && g.round === round && g.phase === "play"; i++) {
      const id = waiting(g)[0];
      if (!act(g, id, botAction(g, id, promptFor(g, id)!, rnd), rnd)) expire(g, Infinity, rnd);
    }
    assert.equal(g.isles!.ship, (ship + 1) % 4);
  });

  it("вулкан: дань у него выше, на пределе он жжёт этажи, закрывает точки и уносит всех на площадь", () => {
    const { g, a, b } = start();
    const [hot, cold] = [firstOf(VOLCANO), firstOf(0)];
    g.prices[hot] = g.prices[cold] = 200;
    for (const c of [hot, cold]) g.assets[c] = { owner: b.id, level: 0 };
    assert.ok(Math.abs(rentOf(g, hot) - rentOf(g, cold) * 1.5) <= 10, "в полтора раза, с округлением до десятки");
    for (const c of pointsOf(CELLS[hot].district)) g.assets[c] = { owner: b.id, level: 2 };
    b.at = hot;
    a.at = firstOf(VOLCANO);
    g.isles!.lava = LAVA_MAX - 2;
    const dirty = a.dirty;
    g.stack = [{ t: "turn", pid: a.id, stage: "start", n: ++g.step }];
    step(g, 5);
    assert.equal(a.dirty, dirty + 200, "камни проданы");
    assert.deepEqual([a.at, b.at], [ISLES.home, ISLES.home]);
    assert.deepEqual(pointsOf(CELLS[hot].district).map((c) => [g.assets[c].level, rentOf(g, c)]), [[1, 0], [1, 0], [1, 0]]);
    assert.equal(g.isles!.lava, 0);
    assert.ok(g.log.some((l) => l.kind === "erupt"));
    assert.ok(cellsOf(0).every((c) => !g.closed[c]), "другие острова не задеты");
  });

  it("доску выбирают до начала: посреди партии острова на город не меняются", () => {
    const g = newGame(2, seeded(3), "fast", "isles");
    tick(g, new Map(), 1000, { do: "map", style: "ring" }, rnd);
    assert.equal(g.style, "isles");
    const lobby = createGame("1", "h", "s", "k", 0, "ring");
    addPlayer(lobby, { id: 0, tok: "t", name: "А", piece: "goose" });
    tick(lobby, new Map(), 1000, { do: "map", style: "isles" }, rnd);
    assert.deepEqual([lobby.style, lobby.players[0].at], ["isles", ISLES.home]);
    tick(lobby, new Map(), 1100, { do: "map", style: "hill" }, rnd);
    assert.deepEqual([lobby.players[0].at, boardOf(lobby)], [0, TOWN]);
  });

  it("форма: клетки не слипаются, все дороги сходятся на площади", () => {
    const flat = (a: XYZ, b: XYZ) => Math.hypot(a[0] - b[0], a[2] - b[2]);
    for (const a of ISLES.cells) for (const b of ISLES.cells) if (b > a) assert.ok(flat(ISLE_SPOTS[a], ISLE_SPOTS[b]) > 2.8, `${a} и ${b}`);
    for (let isle = 0; isle < 4; isle++) {
      const [first, last] = [cellsOf(isle)[0], cellsOf(isle).at(-1)!];
      assert.ok(flat(ISLE_OUT[isle][0], ISLE_SPOTS[ISLES.home]) < 0.01 && flat(ISLE_OUT[isle].at(-1)!, ISLE_SPOTS[first]) < 0.01);
      assert.ok(flat(ISLE_BACK[isle][0], ISLE_SPOTS[last]) < 0.01 && flat(ISLE_BACK[isle].at(-1)!, ISLE_SPOTS[ISLES.home]) < 0.01);
    }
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
    a.at = RING_SIZE - 2;
    fresh(g, a.id);
    assert.equal(washOf(g, a.id), 80);
    lap(g, a.id, 2);
    assert.equal(a.at, 0);
    assert.equal(a.clean, 1500 + SALARY + 80);
    assert.equal(a.dirty, 20 + DOUBLE, "и дубль на кубиках");
    assert.equal(a.debt, 200 * (1 + INTEREST));
    assert.equal(a.laps, 1);
  });
  it("отмыть можно не больше, чем есть", () => {
    const { g, a } = table();
    own(g, a.id, ...pointsOf(0));
    a.dirty = 30;
    lap(g, a.id);
    assert.deepEqual([a.clean, a.dirty], [1500 + SALARY + 30, 0]);
  });
  it("чужие деньги приходят грязными, покупка идёт только за чистые", () => {
    const { g, a, b } = table();
    own(g, b.id, 1);
    put(g, { t: "pay", pid: a.id, to: b.id, amount: 100, why: "Проигрыш" });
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
      act(g, a.id, { a: "roll", v: power }, scripted(dice(1, 3), 5));
      return a.at;
    };
    assert.equal(land(0), land(1));
  });
  it("куда вывели кубики, туда и пришёл: никакого выбора", () => {
    const { g, a } = table();
    act(g, a.id, { a: "roll", v: 1 }, scripted(dice(3, 4)));
    assert.equal(a.at, 7);
    assert.equal(ask(g, a.id).title, CELLS[7].name, "сразу вопрос клетки");
    assert.deepEqual([a.clean, a.dirty], [1500, 0]);
  });
  it("переулок: сворачивает тот, кто остановился на развилке, мимо проезжают прямо", () => {
    const { g, a } = table();
    for (const { from, to, length } of ALLEYS) {
      a.at = from;
      assert.equal(CELLS[routeOf(g, a, 1).path[0]].kind, "alley");
      assert.equal(routeOf(g, a, length + 1).path.at(-1), to);
      a.at = from - 1;
      assert.ok(routeOf(g, a, 6).path.every((c) => CELLS[c].kind !== "alley"));
    }
    a.at = ALLEYS[0].from;
    fresh(g, a.id);
    const p = ask(g, a.id);
    assert.ok(p.kind === "roll" && p.text!.includes("переулком"));
    // назад идут по своим следам, в том числе из переулка
    assert.equal(before(CELLS[ALLEYS[0].from].next[1]), ALLEYS[0].from);
    assert.equal(before(0), RING_SIZE - 1);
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
    assert.deepEqual([b.clean, b.dirty], [1500 + baseRent(g, 3), 0], "дань приходит чистыми");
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
      assert.equal(before - a.clean, buildCost(g, x, level - 1));
      if (level > 1) assert.ok(buildCost(g, x, level - 1) > buildCost(g, x, level - 2) * 1.2, "каждый этаж заметно дороже прошлого");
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
  it("с пятого круга дань в полтора раза выше, и больше не растёт", () => {
    const { g } = table();
    const at = (round: number) => heat({ ...g, round });
    assert.deepEqual([at(1), at(4), at(5), at(9), at(17), at(99)], [1, 1, 1.5, 1.5, 1.5, 1.5]);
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
    assert.equal(sellPrice(g, x), Math.round((buildCost(g, x, 0) * 0.6) / 10) * 10);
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
  it("паром: бесплатно и без вопросов, вниз — мимо старта, поэтому с зарплатой", () => {
    const { g, a, b } = table();
    const [low, high] = TOWN.ferry;
    a.at = low - 3;
    roll(g, a.id, 1, 2);
    assert.deepEqual([a.at, a.clean, a.laps], [high, 1500, 0], "вверх: старт не по пути");
    assert.ok(g.log.some((l) => l.kind === "ride" && l.data.from === low && l.data.to === high));
    own(g, b.id, ...pointsOf(3));
    a.at = high - 3;
    fresh(g, a.id);
    roll(g, a.id, 1, 2);
    assert.deepEqual([a.at, a.clean, a.laps], [low, 1500 + SALARY, 1]);
    assert.equal(b.clean, 1500 + FERRY_CUT, "хозяин Автострады имеет долю");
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
      for (let p = promptFor(g, a.id); p?.kind === "cards"; p = promptFor(g, a.id)) act(g, a.id, { a: p.total < 17 ? "hit" : "stand" }, random);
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
    const ace: PlayingCard = { rank: "Т", suit: "♠", value: 11 };
    assert.deepEqual([total([ace, ace]), total([ace, card(10)]), total([ace, card(9), card(5)])], [21, 21, 25], "туз всегда 11, два туза сразу дают очко");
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
  it("казино не продаётся: только играть или пройти мимо", () => {
    const { g, a } = table();
    put(g, casino(a.id));
    assert.deepEqual(ids(ask(g, a.id)), ["play", "pass"]);
    assert.equal(g.assets[CASINO], undefined);
    assert.equal(act(g, a.id, { a: "choose", v: "own" }, rnd), false);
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
    assert.equal(b.clean, 1400 + Math.round(BET * HORSE_PAYS), "выигрыш чистыми");
    assert.deepEqual([a.clean, a.dirty, b.dirty, c.clean], [1200, 0, 0, 1500]);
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
    b.at = 3;
    roll(g, a.id, 1, 2);
    assert.equal(g.stack.at(-1)!.t, "buy");
    assert.ok(!g.stack.some((f) => f.t === "duel"));
    assert.ok(!g.log.some((l) => l.kind === "duel"));
  });
  it("партия со старой карты переезжает: точки и фигурки по вывескам, ставки целы, казино возвращает деньги", () => {
    const { g, a, b, c } = table();
    const old = JSON.parse(JSON.stringify(g)) as Game;
    const at = (id: number) => old.players.find((p) => p.id === id)!;
    delete (old as Partial<Game>).map;
    delete (old as Partial<Game>).prices;
    // старая карта: 19 — Качалка, 20 — казино, 39 — Вилла, 35 — лимузин
    old.assets = Object.fromEntries([1, 3, 4, 6, 7, 9, 11, 12, 13, 16, 17, 19, 20, 21, 22, 24, 27, 28, 29, 31, 32, 34, 37, 38, 39].map((x) => [x, { owner: null, level: 0 }]));
    old.assets[19] = { owner: a.id, level: 2 };
    old.assets[39] = { owner: b.id, level: 0 };
    old.assets[20] = { owner: b.id, level: 0 };
    at(a.id).at = 39;
    at(b.id).at = 35;
    at(b.id).idle.trap = 39;
    old.pigs = { 19: b.id };
    old.stack = [{ t: "turn", pid: a.id, stage: "end", n: 4 }, { t: "duel", a: a.id, b: b.id, reason: { kind: "clash", stake: 100 }, stage: "bet", options: ["ttt"], game: "ttt", bets: { [c.id]: a.id }, n: 5 } as unknown as Frame, races({ bets: { [a.id]: { stake: 300, on: "1", dirty: 100 } } })];
    const fixed = upgrade(old);
    const name = (sign: string) => CELLS.find((x) => x.sign === sign)!.id;
    assert.deepEqual(fixed.assets[name("КАЧАЛКА")], { owner: a.id, level: 2 });
    assert.equal(fixed.assets[name("ВИЛЛА")].owner, b.id);
    assert.equal(Object.keys(fixed.assets).length, 30);
    assert.equal(at(a.id).at, name("ВИЛЛА"));
    assert.equal(CELLS[at(b.id).at].kind, "job");
    assert.equal(at(b.id).idle.trap, name("ВИЛЛА"));
    assert.deepEqual(fixed.pigs, { [name("КАЧАЛКА")]: b.id });
    assert.deepEqual([at(c.id).dirty, at(a.id).dirty, at(a.id).clean, at(b.id).clean], [BET, 100, 1700, 2200]);
    assert.equal(fixed.stack.length, 1);
    assert.deepEqual(upgrade(structuredClone(fixed)), fixed, "второй раз ничего не меняется");
    settle(fixed, rnd);
    assert.ok(waiting(fixed).length, "игра идёт дальше");
    for (let i = 0; i < 40; i++) assert.ok(CELLS[moved(i)], String(i));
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
  it("тайник: выигрывает тот, кто нашёл чужое и не дал найти своё", () => {
    const { g, a, b } = table();
    fight(g, a.id, b.id, "stash");
    const key = ask(g, a.id).key;
    say(g, a.id, "stove");
    assert.notEqual(ask(g, a.id).key, key, "двойное нажатие не ответит за второй шаг");
    assert.ok(!JSON.stringify(publicView(g, 0)).includes("stove") && !JSON.stringify(phoneView(g, b.id, b.tok, 0)).includes("stove>"), "где спрятано, никому не видно");
    say(g, a.id, "bed");
    hide(g, b.id, "bed", "bed");
    assert.equal(a.stats.duels, 1);
    fight(g, a.id, b.id, "stash");
    hide(g, a.id, "stove", "bed");
    hide(g, b.id, "bed", "stove");
    assert.equal(a.stats.duels, 1, "нашли оба: ещё раз");
    hide(g, a.id, "fish", "stove");
    hide(g, b.id, "stove", "bed");
    assert.equal(a.stats.duels, 2);
  });
  it("на глаз: ближе к правде, а сам ответ до конца не знает ни один телефон", () => {
    for (const [i, q] of QUIZ.entries()) {
      assert.ok(q.min < q.answer && q.answer < q.max && q.step >= 1, q.text);
      const { g, a, b } = table();
      fight(g, a.id, b.id, "guess", { quiz: 0 });
      const f = g.stack.at(-1) as Extract<Frame, { t: "duel" }>;
      f.quiz = i;
      const p = ask(g, a.id);
      assert.ok(p.kind === "guess" && p.title === q.text);
      // с другим ответом экраны те же самые, значит правда на них не попадает
      const seen = () => JSON.stringify([publicView(g, 0).scene, ask(g, a.id)]);
      const shown = seen();
      q.answer += 1;
      assert.equal(seen(), shown, `ответ утёк: ${q.text}`);
      q.answer -= 1;
      for (const junk of [q.min - 1, q.max + 1, 1.5, "x", null]) assert.equal(act(g, a.id, { a: "guess", v: junk }, rnd), false);
      const near = Math.min(q.max, q.answer + 1);
      say(g, b.id, q.min, rnd, "guess");
      assert.equal(a.stats.duels + b.stats.duels, 0);
      say(g, a.id, near === q.min ? q.answer : near, rnd, "guess");
      assert.equal(a.stats.duels, q.answer - q.min > 1 ? 1 : a.stats.duels, q.text);
    }
    assert.ok(QUIZ.length >= 500 && new Set(QUIZ.map((q) => q.text)).size === QUIZ.length);
    // правда не сидит в середине бегунка, где стоит ответ по умолчанию
    const middle = QUIZ.filter((q) => Math.abs((q.answer - q.min) / (q.max - q.min) - 0.5) < 0.05).length;
    assert.ok(middle < QUIZ.length / 5, `в середине: ${middle}`);
  });
  it("по порядку: телефон не знает верного порядка, выигрывает тот, у кого меньше ошибок", () => {
    const { g, a, b } = table();
    const start = () => fight(g, a.id, b.id, "order", { quiz: 0, mix: [2, 0, 3, 1] });
    start();
    for (const junk of [[0, 1, 2], [0, 0, 1, 2], [0, 1, 2, 4], "0123", null, [0.5, 1, 2, 3]]) assert.equal(act(g, a.id, { a: "order", v: junk }, rnd), false, String(junk));
    const p = ask(g, a.id);
    assert.ok(p.kind === "order");
    assert.deepEqual(p.items, [2, 0, 3, 1].map((i) => ORDERS[0].items[i]), "вещи перемешаны");
    assert.ok(!("mix" in p));
    say(g, a.id, [1, 3, 0, 2], rnd, "order");
    assert.ok(!JSON.stringify(phoneView(g, b.id, b.tok, 0)).includes("0123"), "чужой ответ не виден");
    say(g, b.id, [0, 1, 2, 3], rnd, "order");
    assert.equal(a.stats.duels, 1, "у первого всё верно");
    start();
    say(g, a.id, [1, 3, 0, 2], rnd, "order");
    say(g, b.id, [1, 3, 0, 2], rnd, "order");
    assert.equal(a.stats.duels + b.stats.duels, 1, "поровну: новая задача");
    assert.deepEqual([mistakes([0, 1, 2, 3]), mistakes([1, 0, 2, 3]), mistakes([3, 2, 1, 0])], [0, 1, 6]);
    assert.ok(ORDERS.length >= 30 && ORDERS.every((q) => q.items.length === 4 && new Set(q.items).size === 4 && q.items.every((x) => x.length <= 32)));
  });
  it("сейфы: шанс сирены показан честно, завыло — мешок пустой", () => {
    const { g, a, b } = table();
    fight(g, a.id, b.id, "safes", { loot: { [a.id]: { sum: 0, n: 0, done: false }, [b.id]: { sum: 0, n: 0, done: false } } });
    assert.deepEqual(ids(ask(g, a.id)), ["open"], "сперва хоть один");
    assert.equal(act(g, a.id, { a: "choose", v: "stop" }, rnd), false);
    say(g, a.id, "open", scripted([0.99, 0.5]));
    const p = ask(g, a.id);
    assert.ok(p.kind === "choice" && p.options[0].sub === `С сиреной ${SIRENS} из ${SAFES - 1}`);
    say(g, a.id, "stop");
    say(g, b.id, "open", scripted([0.99, 0.99]));
    say(g, b.id, "open", scripted([0.01]));
    assert.equal(a.stats.duels, 1, "у жадного пусто");
    assert.deepEqual([siren(0), siren(6)], [0.25, 1]);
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
  it("новые подлянки картами видит только тот, кому они достались", () => {
    const { g, a, b } = table();
    put(g, { t: "fresh", open: { [a.id]: ["pig", "birds"] } });
    const p = ask(g, a.id);
    assert.deepEqual(p.kind === "choice" && p.cards, ["pig", "birds"]);
    assert.equal(promptFor(g, b.id), null);
    assert.ok(!JSON.stringify(publicView(g, 0)).includes("birds"));
    assert.equal(phoneView(g, b.id, b.tok, 0).me!.prompt, null);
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
      act(g, id, prompt.kind === "guess" ? { a: "guess", v: prompt.min + id } : prompt.kind === "order" ? { a: "order", v: id % 2 ? [0, 1, 2, 3] : [3, 2, 1, 0] } : anyMove(prompt), random);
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
    // выбирает хозяин, и только из игр на голову
    assert.equal(ask(g, a.id), null);
    assert.equal(ids(ask(g, b.id)).length, 2);
    assert.ok(f.options.every((x) => ["guess", "stash", "order"].includes(x)));
    f.options = ["stash", "order"];
    say(g, b.id, "stash");
    for (const p of [g.players[2], g.players[3]]) say(g, p.id, "pass");
    const keys: string[] = [];
    for (const round of [1, 2]) {
      assert.equal(g.assets[3].owner, b.id, "одной победы мало");
      keys.push(ask(g, a.id)!.key);
      hide(g, a.id, "stove", "bed");
      // пока хозяин не сыграл, точка его
      assert.equal(g.assets[3].owner, b.id, `круг ${round}`);
      hide(g, b.id, "bed", "fish");
    }
    assert.notEqual(keys[0], keys[1], "двойное нажатие не засчитает второй круг");
    assert.equal(g.assets[3].owner, a.id);
    assert.equal(g.betrayals.length, 1);
  });
  /** a лезет за точкой 3 игрока b, у которого есть и другая */
  const raidOn = () => {
    const t = table();
    own(t.g, t.b.id, 3, 39);
    put(t.g, { t: "duel", a: t.a.id, b: t.b.id, reason: { kind: "steal", cell: 3 }, stage: "play", options: [], game: "stash", bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], wins: 0 });
    return t;
  };
  it("хозяин выиграл хоть раз: точка его, а с нападавшего $200", () => {
    for (const lead of [0, 1]) {
      const { g, a, b } = raidOn();
      if (lead) {
        hide(g, a.id, "stove", "bed");
        hide(g, b.id, "bed", "fish");
      }
      hide(g, a.id, "stove", "fish");
      hide(g, b.id, "bed", "stove");
      assert.equal(g.assets[3].owner, b.id);
      const pay = ask(g, a.id);
      assert.equal(pay.kind === "pay" && pay.amount, 200);
    }
  });
  it("три ничьи подряд в пользу хозяина", () => {
    const { g, a, b } = raidOn();
    for (let i = 0; i < 3; i++) {
      hide(g, a.id, "stove", "fish");
      hide(g, b.id, "bed", "fish");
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
  /** Стол, где возможно любое событие: есть точки, этаж, долг, грязные и богатый сосед. */
  const rich = () => {
    const t = table();
    own(t.g, t.a.id, ...pointsOf(1));
    own(t.g, t.a.id, 28, 1);
    t.g.assets[pointsOf(1)[0]].level = 1;
    own(t.g, t.b.id, ...pointsOf(6), 11);
    t.g.assets[pointsOf(6)[0]].level = 1;
    t.b.clean = 3000;
    for (const p of t.g.players) p.dirty = 400;
    t.a.debt = 500;
    t.a.cards = ["pig"];
    return t;
  };
  const LISTS = { events: EVENTS, alleys: ALLEY_EVENTS };
  const picture = (g: Game) => JSON.stringify([g.players.map((p) => [p.clean, p.dirty, p.debt, p.at, p.cards]), g.assets, g.closed, g.passes, g.stack.slice(1).filter((f) => f.t !== "fate").map((f) => f.t), g.players.map((p) => p.raided)]);
  it("почти каждое событие даёт выбор, и дороги разные", () => {
    const all = [...EVENTS, ...ALLEY_EVENTS];
    assert.equal(new Set(all.map((e) => e.title)).size, all.length);
    assert.ok(EVENTS.length >= 30 && ALLEY_EVENTS.length >= 8);
    assert.ok(EVENTS.filter((e) => e.ways.length).length >= EVENTS.length * 0.8);
    assert.ok(ALLEY_EVENTS.every((e) => e.ways.length === 2));
    for (const e of all) if (e.ways.length) {
      assert.equal(new Set(e.ways.map((w) => w.code)).size, e.ways.length);
      assert.ok(e.ways.every((w) => w.label && w.sub && w.code), e.title);
      // суммы на кнопке те же, что в правилах
      for (const w of e.ways) for (const [, n] of w.code.matchAll(/(?:pay|each|rob|point|debt|rich|poor|launder|c|d)[+:-](\d+)/g)) assert.ok(w.sub.includes(`$${n}`) || w.label.includes(`$${n}`), `${e.title}: ${w.label}, нет $${n}`);
      for (const w of e.ways) for (const [, n] of w.code.matchAll(/\?(\d+) /g)) assert.ok(w.sub.includes(`${n}%`), e.title);
    }
  });
  it("каждая дорога каждого события что-то меняет и доигрывается до конца", () => {
    for (const deck of ["events", "alleys"] as const) for (const [i, e] of LISTS[deck].entries()) for (let way = 0; way < Math.max(1, e.ways.length); way++) for (const luck of [0.01, 0.99]) {
      const { g, a } = rich();
      g.deck[deck] = [i];
      a.at = deck === "events" ? 1 : ALLEYS[0].from;
      roll(g, a.id, 1, 2);
      assert.ok(g.log.some((l) => l.kind === "event" && l.text === e.title), `${e.title}: не выпало`);
      const about = `${e.title}, дорога ${way + 1}`;
      if (e.ways.length) {
        assert.deepEqual(ids(ask(g, a.id)), ["0", "1"], about);
        const was = picture(g);
        say(g, a.id, String(way), scripted([luck]));
        assert.equal(picture(g) !== was, e.ways[way].code !== "none", `${about}: ${e.ways[way].code}`);
      }
      for (let guard = 0; g.stack[0].t === "turn" && (g.stack[0] as { pid: number }).pid === a.id && guard < 60; guard++) {
        const id = waiting(g)[0];
        const p = ask(g, id);
        assert.ok(act(g, id, anyMove(p), rnd), `${about}: ${p.kind}`);
      }
      for (const p of g.players) assert.ok(p.clean >= 0 && p.dirty >= 0 && p.debt >= 0, about);
    }
  });
  it("бессмысленное событие не выпадает: ни налога с пустого места, ни стройки без района", () => {
    for (let seed = 0; seed < 400; seed++) {
      const { g, a } = table();
      a.at = 1;
      a.dirty = 0;
      act(g, a.id, { a: "roll", v: 1 }, scripted(dice(1, 2), seed));
      const title = g.log.findLast((l) => l.kind === "event")!.text;
      const e = EVENTS.find((x) => x.title === title)!;
      const codes = [e.code, ...e.ways.map((w) => w.code)].join(" ");
      // точек, этажей, долга и грязных нет ни у кого
      assert.ok(!/sell|seize|swap|launder|half|\bup\b|down|point|debt|close|wreck|safe/.test(codes), `${title}: ${codes}`);
    }
  });
  it("такси везёт на свободную точку, охрана избавляет от дани, а дорогу выбирает только сам игрок", () => {
    const { g, a, b } = rich();
    const pickWay = (title: string, way: number) => {
      const i = EVENTS.findIndex((e) => e.title === title);
      put(g, { t: "fate", pid: a.id, deck: "events", event: i });
      assert.equal(ask(g, b.id), null);
      say(g, a.id, String(way));
    };
    pickWay("Такси до мечты", 0);
    const p = ask(g, a.id);
    assert.ok(p.kind === "cells" && p.cells.every((c) => g.assets[c.id].owner === null));
    say(g, a.id, "16");
    assert.equal(a.at, 16);
    assert.equal(g.stack.at(-1)!.t, "buy");
    pickWay("Охрана освободилась", 0);
    say(g, a.id, "clean", rnd, "pay");
    assert.ok(letsPass(g, b.id, a.id));
    g.round += 2;
    assert.ok(!letsPass(g, b.id, a.id), "два круга и хватит");
  });
  it("одиннадцать фигурок, девятнадцать подлянок, двадцать дел", () => {
    assert.equal(PIECES.length, 11);
    assert.equal(Object.keys(CARDS).length, 19);
    assert.equal(JOBS.length, 20);
    assert.equal(new Set(JOBS.map((j) => j.title)).size, 20);
    assert.equal(DISTRICT_PERKS.length, TOWN.districts.length);
    assert.ok(DISTRICTS.every((d) => DISTRICT_PERKS[d.perk]));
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
    put(g, { t: "duel", a: a.id, b: b.id, reason: { kind: "rent", cell: 3, amount: 100 }, stage: "pick", options: ["stash", "dice"], game: null, bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], wins: 0 });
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
  it("дубль: сотня грязными", () => {
    const { g, a } = table();
    act(g, a.id, { a: "roll", v: 1 }, scripted(dice(2, 2)));
    assert.deepEqual([a.at, a.dirty], [4, DOUBLE].map((x, i) => (i ? a.dirty : x)));
    assert.ok(a.book.some((e) => e.sum === DOUBLE));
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
  it("поручение выполнено: деньги и новое поручение приходят на телефон, а стол об этом не знает", () => {
    const { g, a } = table();
    a.mission = { id: "buy", from: 0, goal: 1 };
    put(g, { t: "buy", pid: a.id, cell: 1 });
    say(g, a.id, "buy");
    assert.equal(a.clean, 1500 - CELLS[1].price + MISSIONS.buy.pay);
    assert.ok(a.mission && a.mission.id in MISSIONS);
    assert.ok(a.book.some((e) => e.sum === MISSIONS.buy.pay && e.why.startsWith("Поручение Дона")));
    assert.ok(a.sly.notes.at(-1)!.title.includes("Поручение выполнено"));
    const shown = JSON.stringify(publicView(g, 0));
    assert.ok(!/[Пп]оручени|mission/.test(shown), "общий экран молчит");
    assert.ok(!g.stack.some((f) => f.t === "mission"), "и никого не ждёт");
  });
  it("общий экран не говорит, сколько заработано на деле и на старте", () => {
    const seen = (g: Game, kind: string) => JSON.stringify(g.log.findLast((l) => l.kind === kind));
    const { g, a, b } = table();
    a.dirty = 5000;
    own(g, a.id, 1, 39);
    lap(g, a.id);
    assert.ok(!/\d{2,}/.test(seen(g, "lap").replace(/"(n|at|ms)":\d+/g, "")), seen(g, "lap"));
    for (const luck of [0, 0.99]) {
      put(g, { t: "job", pid: a.id, job: 1 });
      say(g, a.id, "go", () => luck);
      const log = g.log.findLast((l) => l.kind === "job")!;
      assert.ok(!("amount" in log.data) && !log.text.includes("$"), log.text);
    }
    put(g, { t: "crew", pid: a.id, mate: b.id, job: 1, stage: "split", picks: {} });
    for (const p of [a, b]) say(g, p.id, "share");
    assert.ok(!seen(g, "split").includes("$") && !seen(g, "split").includes("amount"));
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
    lap(g, a.id);
    assert.equal(a.clean, 1900);
    g.news = { id: "kind", district: -1 };
    put(g, { t: "shark", pid: b.id });
    say(g, b.id, "loan");
    assert.equal(b.debt, 500);
    g.news = { id: "calm", district: -1 };
    b.at = 10;
    g.stack = [{ t: "turn", pid: b.id, stage: "start", n: 1 }];
    roll(g, b.id, 1, 2);
    assert.equal(b.dirty, 500, "ФБР в отпуске");
  });
  it("у каждой фигурки своё свойство", () => {
    const { g, a, b } = table();
    const as = (piece: PieceId) => ((a as { piece: PieceId }).piece = piece);
    own(g, a.id, ...pointsOf(0));
    const [x] = pointsOf(0);
    const plain = { wash: washOf(g, a.id), price: priceNow(g, a, 39), build: buildNow(g, a, x) };
    as("suitcase");
    assert.equal(washOf(g, a.id), plain.wash * 3);
    as("duck");
    assert.ok(priceNow(g, a, 39) < plain.price);
    as("boots");
    assert.ok(buildNow(g, a, x) < plain.build);
    as("shoe");
    a.dirty = 400;
    put(g, { t: "fbi", pid: a.id, bribe: 150 });
    say(g, a.id, "open");
    assert.deepEqual([a.dirty, a.raided], [400, 0]);
    as("cadillac");
    a.dirty = 0;
    lap(g, a.id);
    assert.equal(a.clean, 1500 + SALARY + 100);
    as("dumpling");
    // отстающему и хозяину Свалки дали бы ещё одну
    a.clean = 9000;
    g.assets[x].owner = null;
    a.cards = [];
    lap(g, a.id);
    assert.equal(a.cards.length, 3);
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
    assert.equal(a.dirty, JOBS[0].win * 3);
    as("goose");
    a.dirty = 0;
    put(g, { t: "duel", a: a.id, b: b.id, reason: { kind: "rent", cell: 3, amount: 100 }, stage: "play", options: [], game: "coin", bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], wins: 0 });
    say(g, a.id, "heads", () => 0.1);
    assert.equal(a.dirty, 300);
  });
  it("игр на скорость больше нет, а начатая на старых правилах заменяется", () => {
    const { g, a, b } = table();
    const kinds = new Set<string>();
    for (let i = 0; i < 300; i++) {
      own(g, b.id, 3);
      a.grit = 1;
      put(g, { t: "rent", pid: a.id, cell: 3, amount: 100 });
      say(g, a.id, "duel", seeded(i));
      for (const x of (g.stack.at(-1) as Extract<Frame, { t: "duel" }>).options) kinds.add(x);
    }
    assert.deepEqual([...kinds].sort(), ["dice", "guess", "ochko", "order", "rps", "safes", "stash"]);
    for (const old of [{ stage: "play", game: "tap", options: ["tap", "dice"] }, { stage: "pick", game: null, options: ["quick", "stop"] }]) {
      fight(g, a.id, b.id, "dice");
      Object.assign(g.stack.at(-1)!, old, { picks: { [a.id]: "31" } });
      const fixed = upgrade(JSON.parse(JSON.stringify(g)) as Game);
      assert.deepEqual(ids(ask(fixed, a.id)), ["stash", "order"]);
      assert.deepEqual(upgrade(structuredClone(fixed)), fixed);
    }
    put(g, { t: "brawl", game: "dice", pot: 500, alive: g.players.map((p) => p.id), rolls: {}, picks: {}, hands: {}, deck: [], tries: 0 });
    Object.assign(g.stack.at(-1)!, { game: "quick", picks: { [a.id]: "300" } });
    g.deck.events = [79];
    b.idle.job = 3;
    const fixed = upgrade(JSON.parse(JSON.stringify(g)) as Game);
    assert.equal(waiting(fixed).length, 4);
    assert.equal(ask(fixed, a.id).kind, "order");
    assert.deepEqual(fixed.deck.events, []);
    assert.equal(pl(fixed, b.id).idle.job, 0);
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
    g.pigs = { 3: a.id };
    a.at = 20;
    g.stack = [{ t: "turn", pid: b.id, stage: "start", n: 1 }];
    b.at = 0;
    roll(g, b.id, 1, 2);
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
    lap(g, a.id);
    put(g, rent);
    const again = ask(g, a.id);
    assert.ok(again.kind === "pay" && again.extra!.some((o) => o.id === "duel"));
  });

  it("улицы у переулка кормят хозяина: за проход платят сразу и без вопросов", () => {
    const { g, a, b, c } = table();
    const [x, y, z] = bypassed(0);
    own(g, b.id, x, y);
    own(g, c.id, z);
    assert.deepEqual(tollsOf(g, a, 0), [{ to: b.id, sum: TOLL * 2 }, { to: c.id, sum: TOLL }]);
    a.at = 6;
    a.mission = { id: "alley", from: 0, goal: 1 };
    fresh(g, a.id);
    act(g, a.id, { a: "roll", v: 1 }, scripted(dice(1, 3)));
    assert.equal(a.at, 13);
    assert.deepEqual([b.dirty, c.dirty], [TOLL * 2, TOLL]);
    assert.equal(a.clean, 1500 - TOLL * 3 + rewardOf(g, "alley", TOLL * 3), "Дон вернул плату за проезд и заплатил сверху");
    a.clean = 60;
    a.dirty = 0;
    a.at = 6;
    assert.deepEqual(routeOf(g, a, 4).tolls, [{ to: b.id, sum: 60 }], "в долги переулок не загоняет");
  });

  it("по улице мимо чужих домов едут бесплатно, а переулок стоит твёрдую цену", () => {
    const { g, a, b } = table();
    own(g, b.id, ...pointsOf(0));
    for (const c of pointsOf(0)) g.assets[c].level = 3;
    for (const n of [2, 5]) assert.deepEqual(routeOf(g, a, n).tolls, []);
    for (const alley of [0, 1, 2]) for (const t of tollsOf(g, a, alley)) assert.ok(t.sum <= 5 * TOLL);
  });

  it("дорогая точка всегда берёт больше дешёвой, и каждый этаж поднимает дань, на любом круге", () => {
    for (const round of [1, 5, 9, 40]) {
      const { g, b } = table();
      own(g, b.id, ...TOWN.points);
      g.round = round;
      const rents = (level: number) => [...TOWN.points].sort((x, y) => priceOf(g, x) - priceOf(g, y)).map((c) => {
        g.assets[c].level = level;
        return { price: priceOf(g, c), rent: rentOf(g, c) };
      });
      const all = [0, 1, 2, 3].map(rents);
      for (const list of all) for (let i = 1; i < list.length; i++) if (list[i].price > list[i - 1].price) assert.ok(list[i].rent >= list[i - 1].rent && (list[i].price - list[i - 1].price < 20 || list[i].rent > list[i - 1].rent), `круг ${round}: ${JSON.stringify(list.slice(i - 1, i + 1))}`);
      for (let i = 0; i < TOWN.points.length; i++) for (let l = 1; l < 4; l++) assert.ok(all[l][i].rent > all[l - 1][i].rent, "этаж не зря");
      assert.ok(all[3].at(-1)!.rent <= 1500, "но не минное поле");
    }
  });
  it("дань не выше потолка, что бы ни совпало, и видно, из чего она сложилась", () => {
    const { g, a, b } = table();
    const cells = pointsOf(7);
    own(g, b.id, ...cells);
    for (const c of cells) g.assets[c].level = 3;
    g.round = 40;
    g.news = { id: "hot", district: -1 } as Game["news"];
    b.idle.trap = cells[2];
    a.at = cells[2] - 3;
    fresh(g, a.id);
    roll(g, a.id, 1, 2);
    const ask1 = ask(g, a.id);
    assert.ok(ask1.kind === "pay" || ask1.kind === "choice");
    const f = g.stack.find((x) => x.t === "rent") as Extract<Frame, { t: "rent" }>;
    assert.equal(f.amount, rentMax(g, cells[2]));
    assert.equal(rentMax(g, cells[2]), priceOf(g, cells[2]) * 4);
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
    assert.equal(a.clean, 5000 - [x, y, z].reduce((n, c) => n + [0, 1, 2].reduce((m, i) => m + buildCost(g, c, i), 0), 0));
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
  it("кубики с грузиком: сам решаешь, сколько выпадет, стол видит обычный бросок, а поймают, платишь каждому", () => {
    const { g, a, b, c, d } = table();
    fresh(g, a.id);
    const menu = slyFor(g, a.id)!.acts.find((x) => x.id === "dice")!;
    assert.deepEqual(menu.pick!.options!.map((o) => o.id), Array.from({ length: 11 }, (_, i) => String(i + 2)));
    assert.equal(plot(g, a.id, "dice", 13), false);
    assert.ok(plot(g, a.id, "dice", 12));
    assert.ok(!JSON.stringify(publicView(g, 0)).includes("loaded"));
    assert.ok(act(g, a.id, { a: "roll", v: 1 }, () => 0.1));
    assert.deepEqual(g.log.findLast((l) => l.kind === "roll")!.data.dice, [6, 6]);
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
    a.at = 6;
    b.at = 20;
    fresh(g, a.id);
    assert.ok(plot(g, a.id, "swap", b.id));
    b.at = 7;
    assert.deepEqual([a.at, b.at], [20, 7], "в свой ход открытая срабатывает сразу");
    assert.ok(plot(g, a.id, "tires", b.id));
    assert.equal(b.flat, false);
    hatched(g);
    fresh(g, b.id);
    act(g, b.id, { a: "roll", v: 1 }, scripted(dice(4)));
    assert.equal(b.at, 11, "один кубик");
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
    assert.deepEqual([a.clean, c.clean, b.clean], [1500, 1460, 1540]);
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
    a.clean = 9000;
    lap(g, a.id);
    assert.equal(a.dirty, 200, "Порт");
    assert.equal(a.cards.length, 1);
    own(g, a.id, ...pointsOf(0));
    lap(g, a.id);
    assert.equal(a.cards.length, 3, "Свалка");
    own(g, a.id, ...pointsOf(8));
    fresh(g, g.players[1].id);
    assert.equal(errandsFor(g, a.id)!.job.pay, ERRAND * 3, "Окраина");
    put(g, { t: "job", pid: a.id, job: 0 });
    const risky = ask(g, a.id);
    own(g, a.id, ...pointsOf(9));
    const safer = ask(g, a.id);
    assert.ok(risky.kind === "choice" && risky.options[0].sub!.includes(`${JOBS[0].chance}%`) && safer.kind === "choice" && safer.options[0].sub!.includes(`${JOBS[0].chance + 15}%`), "Театральная");
    const before = washOf(g, a.id);
    own(g, a.id, ...pointsOf(4));
    assert.equal(washOf(g, a.id), (before + 3 * 40) * 2, "Набережная");
    own(g, a.id, ...pointsOf(6));
    a.dirty = 0;
    put(g, races({ stage: "half", order: [0, 1, 2, 3], chances: [50, 27, 15, 8], bets: { [g.players[1].id]: { stake: 100, on: "0" } }, picks: { [g.players[1].id]: "hold" } }));
    assert.equal(a.dirty, 150, "Променад");
  });
});

describe("Четвёртая версия: совет, джекпот и поворот", () => {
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
  it("джекпот в «очко»: только за 21 на первых двух картах", () => {
    const ace: PlayingCard = { rank: "Т", suit: "♠", value: 11 };
    assert.ok(natural([ace, card(10)]) && natural([ace, ace]));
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
    hits.forEach((n, i) => assert.ok(Math.abs((n / N) * 100 - 25) < 1.6, `дорожка ${i + 1}: ${((n / N) * 100).toFixed(1)} вместо 25`));
    assert.ok(Math.abs(shown / N - (won / N) * 100) < 1.6);
  });
  it("скачки: даже при лучшей игре на повороте заведение остаётся в плюсе", () => {
    const perms = (list: number[]): number[][] => (list.length < 2 ? [list] : list.flatMap((x, i) => perms([...list.slice(0, i), ...list.slice(i + 1)]).map((r) => [x, ...r])));
    const turn = [0.5, 0.27, 0.15, 0.08];
    let best = 0;
    let useful = 0;
    for (const order of perms([0, 1, 2, 3])) {
      const odds = [0, 1, 2, 3].reduce((n, i) => n + (0.25 * turn[order.indexOf(i)]) / 6, 0);
      const c = halfChances(order).map((x) => x / 100);
      const rival = Math.max(...c.slice(1));
      const fee = raceFee(100) / 100;
      const hold = c[0] * HORSE_PAYS;
      const top = Math.max(hold, hold * TICKET, ((c[0] * WHIP) / (1 + c[0] * (WHIP - 1))) * HORSE_PAYS - fee, (c[0] / (1 - rival * (1 - BANANA))) * HORSE_PAYS - fee);
      best += odds * top;
      if (top > hold + 1e-9) useful += odds;
    }
    assert.ok(best < 0.99, best.toFixed(3));
    assert.ok(useful > 0.1, "вмешиваться иногда выгодно");
  });
  it("скачки: билет продают один раз, морковка и банан стоят денег", () => {
    const { g, a, b, c, d } = table();
    put(g, races({ stage: "half", order: [0, 1, 2, 3], chances: halfChances([0, 1, 2, 3]).map(Math.round), bets: { [a.id]: { stake: 300, on: "0" }, [b.id]: { stake: 100, on: "1" }, [c.id]: { stake: 100, on: "0" } } }));
    assert.equal(promptFor(g, d.id), null);
    const price = Math.round((300 * HORSE_PAYS * halfChances([0, 1, 2, 3])[0] * TICKET) / 1000) * 10;
    say(g, a.id, "sell");
    assert.equal(a.dirty, price);
    say(g, b.id, "banana");
    assert.equal(b.clean, 1500 - raceFee(100));
    say(g, c.id, "whip", () => 0.001); // победил фаворит
    assert.equal(a.dirty, price, "проданный билет второй раз не платит");
    assert.equal(b.dirty, 0);
    assert.equal(c.clean, 1500 - raceFee(100) + Math.round(100 * HORSE_PAYS));
    assert.equal(a.done.horse ?? 0, 0);
  });
  it("на забег выходят четыре разные лошади из двадцати, и за вечер они меняются", () => {
    assert.equal(new Set(HORSES.map((h) => h.name)).size, 20);
    const seen = new Set<number>();
    for (let seed = 0; seed < 60; seed++) {
      const { g, a } = table();
      a.at = CELLS.find((c) => c.kind === "races")!.id - 3;
      act(g, a.id, { a: "roll", v: 1 }, scripted(dice(1, 2), seed));
      const f = g.stack.at(-1) as Extract<Frame, { t: "races" }>;
      assert.equal(new Set(f.field).size, 4);
      f.field.forEach((x) => seen.add(x));
      const p = ask(g, a.id);
      assert.ok(p.kind === "bet" && p.spots.every((x, i) => x.label === HORSES[f.field[i]].name));
    }
    assert.equal(seen.size, 20);
  });
  it("происшествия: случаются почти в каждой гонке, выбывшая лошадь не выигрывает", () => {
    const random = seeded(77);
    const kinds = new Set<string>();
    let eventful = 0;
    for (let i = 0; i < 1500; i++) {
      const { g, a, b, c, d } = table();
      put(g, races({ out: [b.id, c.id, d.id] }));
      say(g, a.id, { stake: 100, on: "1" }, random, "bet");
      say(g, a.id, "hold", random);
      const end = g.log.findLast((l) => l.kind === "race")!.data as { order: number[]; mishaps: { lane: number; kind: keyof typeof MISHAPS }[] };
      if (end.mishaps.length) eventful++;
      for (const m of end.mishaps) {
        kinds.add(m.kind);
        if (MISHAPS[m.kind].out) assert.notEqual(end.order[0], m.lane);
      }
      assert.equal(new Set(end.order).size, 4);
      assert.equal(new Set(end.mishaps.map((m) => m.lane)).size, end.mishaps.length, "дважды одной лошади не достаётся");
    }
    assert.ok(eventful / 1500 > 0.8);
    assert.equal(kinds.size, Object.keys(MISHAPS).length);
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

  it("поручения, которого больше нет, у игрока не остаётся", () => {
    const { g, b } = table();
    b.mission = { id: "guess", from: 0, goal: 3 } as never;
    upgrade(g);
    assert.equal(b.mission, null);
  });
});

describe("Пока ходят другие", () => {
  const errandKey = (g: Game, id: number) => errandsFor(g, id)!.key;
  it("халтура: платят за голову, один раз между ходами, вопрос ходящего не сбивается", () => {
    const { g, a, b } = table();
    const asked = ask(g, a.id).key;
    assert.equal(errandsFor(g, a.id), null, "в свой ход халтуры нет");
    b.idle.job = 0;
    const key = errandKey(g, b.id);
    assert.equal(errand(g, b.id, { key, a: "errand", v: "много" }), false);
    assert.ok(errand(g, b.id, { key, a: "errand", v: 3 }));
    assert.equal(b.dirty, ERRAND);
    assert.equal(errand(g, b.id, { key, a: "errand", v: 0 }), false, "двойное нажатие не платит дважды");
    assert.equal(errand(g, b.id, { key: errandKey(g, b.id), a: "errand", v: 0 }), false, "и второй раз до своего хода нельзя");
    assert.equal(ask(g, a.id).key, asked);
    assert.deepEqual(waiting(g), [a.id], "партия никого не ждёт");
    assert.equal(b.done.errand, 1);
  });
  it("халтура: расценки не выходят за рамки", () => {
    for (const [game, good, bad] of [["safe", 4, 5], ["change", 1, 0], ["cups", 1, 0]] as const) {
      assert.equal(wage(game, good), ERRAND, game);
      const low = wage(game, bad)!;
      assert.ok(low >= 0 && low <= 10, `${game}: ${low}`);
      for (const junk of ["x", -5, null, {}, 1e99]) assert.ok((wage(game, junk) ?? 0) <= ERRAND);
    }
    for (const game of ["cups", "change", "safe"] as const) assert.equal(wage(game, 7), null);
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
    assert.ok(act(g, a.id, { a: "roll", v: 0.5 }, scripted(dice(3, 4))));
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
    assert.equal(b.clean, 1500 - list.lots[0].costs[0]);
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
    b.idle.job = 2;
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
    const pool = TOWN.points.map((c) => CELLS[c].price).sort((x, y) => x - y);
    const seen = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const prices = dealPrices(seeded(seed));
      const line = TOWN.points.map((c) => prices[c]);
      assert.deepEqual([...line].sort((x, y) => x - y), pool);
      const ups = line.filter((x, i) => i && x > line[i - 1]).length;
      assert.ok(ups > 6 && ups < 24, "цена то растёт, то падает");
      for (let d = 0; d < 10; d++) {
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
    assert.deepEqual([priceOf(g, 1), baseRent(g, 1), rentOf(g, 1), buildCost(g, 1, 0)], [480, 190, 190, 140]);
    assert.equal(publicView(g, 0).assets[1].price, 480);
  });
  it("наследство честное: у каждого точка из дешёвой половины и из дорогой, в разных районах", () => {
    for (let seed = 0; seed < 60; seed++) {
      const g = newGame(4, seeded(seed));
      const middle = Object.values(g.prices).sort((x, y) => x - y)[14];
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
  it("колода американская: 52 карты, В, Д, К и Т вместо туза с семейным счётом", () => {
    const { g, a, b } = table();
    const f = { t: "duel", a: a.id, b: b.id, reason: { kind: "rent", cell: 3, amount: 100 }, stage: "pick", options: ["ochko", "stash"], game: null, bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, deck: [], wins: 0, hands: {} } as Frame;
    put(g, f);
    say(g, a.id, "ochko");
    for (const x of waiting(g)) say(g, x, "pass");
    const d = g.stack.at(-1) as Extract<Frame, { t: "duel" }>;
    const all = [...d.deck, ...Object.values(d.hands).flatMap((h) => h.cards)];
    assert.equal(new Set(all.map((c) => c.rank + c.suit)).size, 52);
    for (const [rank, value] of [["В", 2], ["Д", 3], ["К", 4], ["Т", 11], ["7", 7]] as const) assert.deepEqual(all.filter((c) => c.rank === rank).map((c) => c.value), [value, value, value, value]);
  });
  it("подлянки по делу: «Перекупить» не приходит, когда всё раскуплено, и меняется, если осталась", () => {
    const { g, a, b, c } = table();
    TOWN.points.forEach((x, i) => own(g, [a, b, c][i % 3].id, x));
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
  it("мама зовёт домой без зарплаты, а указатели ведут назад", () => {
    const mom = trick("mom");
    assert.deepEqual([mom.b.at, mom.b.clean, mom.b.laps], [0, 1500, 0]);
    const { g, b } = trick("signs");
    assert.ok(b.lost);
    b.at = 2;
    fresh(g, b.id);
    assert.ok(act(g, b.id, { a: "roll", v: 0.5 }, scripted(dice(1, 4))));
    assert.deepEqual([b.lost, b.at, b.laps], [false, RING_SIZE - 3, 0], "назад через старт зарплату не платят");
  });
  it("крыша ловит и новые подлянки", () => {
    const { b } = trick("birds", (t) => (t.b.cards = ["roof"]));
    assert.deepEqual([b.clean, b.cards], [1500, []]);
  });
  it("награда Дона растёт с каждым кругом, но не бесконечно", () => {
    const { g, a } = table();
    a.mission = { id: "lap", from: 0, goal: 2 };
    const at = (round: number) => {
      g.round = round;
      return phoneView(g, a.id, a.tok, 0).me!.mission!.pay;
    };
    assert.deepEqual([at(1), at(6), at(11), at(16), at(40)], [300, 600, 900, 1200, 1200]);
  });
  it("Дон отмывает четверть грязных за ход и берёт свою долю", () => {
    const { g, a } = table();
    a.dirty = 1000;
    fresh(g, a.id);
    act(g, a.id, { a: "affairs" }, rnd);
    say(g, a.id, "don");
    assert.deepEqual([a.dirty, a.clean], [750, 1700]);
    assert.deepEqual(donDeal({ ...a, dirty: 1000 }), { dirty: 1000 * DON.share, clean: 200 });
    act(g, a.id, { a: "affairs" }, rnd);
    assert.ok(!ids(promptFor(g, a.id)!).includes("don"), "второй раз за ход нельзя");
    assert.ok(!JSON.stringify(g.log).includes("250"), "сколько отмыл, стол не знает");
  });
  it("азарт приходит сам: день скачек и вечер в казино по очереди", () => {
    for (const [round, kind] of [[2, "races"], [5, "casino"], [8, "races"]] as const) {
      const { g, d } = table();
      g.round = round - 1;
      g.stack = [{ t: "turn", pid: d.id, stage: "end", n: 1 }];
      settle(g, rnd);
      if (g.stack.at(-1)!.t === "fresh") for (const p of g.players) say(g, p.id, "ok");
      assert.equal(g.stack.at(-1)!.t, kind);
    }
  });
  it("судьба: заставляет продать точку за полторы цены и дарит чужую", () => {
    const { g, a } = table();
    own(g, a.id, 1, 39);
    put(g, { t: "selloff", pid: a.id });
    const p = ask(g, a.id);
    assert.ok(p.kind === "cells" && !p.back && p.cells.length === 2);
    assert.equal(act(g, a.id, { a: "choose", v: "back" }, rnd), false, "отказаться нельзя");
    say(g, a.id, "39");
    assert.deepEqual([g.assets[39].owner, a.clean], [null, 1500 + Math.round(priceOf(g, 39) * 0.15) * 10]);
  });
  it("за круг платят всегда, даже когда заодно отмываются грязные, и сверх отмытого", () => {
    for (const dirty of [0, 50, 5000]) {
      const { g, a } = table();
      own(g, a.id, 1, 39);
      a.dirty = dirty;
      const washed = Math.min(dirty, washOf(g, a.id));
      lap(g, a.id);
      assert.deepEqual([a.clean, a.dirty], [1500 + SALARY + washed, dirty - washed]);
      assert.equal(a.book.find((e) => e.why.startsWith("Зарплата"))!.sum, SALARY);
    }
  });
});

describe("Письма: что случилось с игроком, висит до кнопки «Понятно»", () => {
  const look = (g: Game, id: number) => phoneView(g, id, pl(g, id).tok, 0);
  /** Что придёт этому игроку после хода событий. */
  const mail = (g: Game, id: number, run: () => void) => {
    const mark = markOf(look(g, id));
    run();
    return lettersSince(look(g, id), id, mark);
  };
  it("чужая подлянка, новость и деньги приходят, а свои траты и чужие дела нет", () => {
    const { g, a, b } = table();
    own(g, b.id, 3);
    b.cards = ["tires"];
    const all = [a, b].map((p) => markOf(look(g, p.id)));
    put(g, { t: "buy", pid: a.id, cell: 1 });
    say(g, a.id, "buy");
    assert.deepEqual(lettersSince(look(g, a.id), a.id, all[0]), [], "свою покупку игрок и так видел");
    assert.deepEqual(lettersSince(look(g, b.id), b.id, all[1]), []);
    const paid = mail(g, b.id, () => {
      put(g, { t: "pay", pid: a.id, to: b.id, amount: 100, why: "Дань", rent: true });
      say(g, a.id, "clean", rnd, "pay");
    });
    assert.deepEqual(paid.map((x) => [x.title, x.sum]), [["+$100", 100]]);
    assert.ok(paid[0].text.includes(a.name));
  });
  it("прочитанное второй раз не приходит, и в письме нет чужих грязных", () => {
    const { g, a, b } = table();
    b.dirty = 777;
    a.dirty = 300;
    const mark = markOf(look(g, a.id));
    lap(g, a.id);
    const first = lettersSince(look(g, a.id), a.id, mark);
    assert.ok(first.some((x) => x.text.startsWith("Зарплата за круг")));
    assert.ok(!JSON.stringify(first).includes("777"));
    assert.deepEqual(lettersSince(look(g, a.id), a.id, markOf(look(g, a.id))), []);
  });
  it("выполненное поручение приходит письмом только исполнителю", () => {
    const { g, a, b } = table();
    a.mission = { id: "buy", from: 0, goal: 1 };
    const other = markOf(look(g, b.id));
    const mine = mail(g, a.id, () => {
      put(g, { t: "buy", pid: a.id, cell: 1 });
      say(g, a.id, "buy");
    });
    assert.ok(mine.some((x) => x.title.startsWith("Поручение выполнено") && x.text.startsWith("Новое:")));
    assert.ok(!JSON.stringify(lettersSince(look(g, b.id), b.id, other)).includes("оручени"));
  });
  it("надпись на планшете висит тем дольше, чем она длиннее, а выбор по событию ждёт игрока", () => {
    const { g, a } = table();
    log(g, "note", null, "Коротко", {}, 1200);
    const short = g.log.at(-1)!.ms;
    log(g, "note", null, "Кто-то прокалывает шины. Тётя Зина пойдёт на одном кубике до самого дома", {}, 1200);
    assert.ok(short >= 1200 && g.log.at(-1)!.ms > 5000);
    put(g, { t: "fate", pid: a.id, deck: "events", event: 0 });
    const scene = publicView(g, 0).scene;
    assert.ok(scene.t === "fate" && scene.text === EVENTS[0].text);
  });
});

describe("Сохранить и продолжить потом", () => {
  const WEEK = 7 * 24 * 3600_000;
  it("отложенная партия стоит: ни ходов, ни часов, пока не нажмут «Играем»", () => {
    const rnd = seeded(5);
    const g = newGame(3, rnd);
    for (const p of g.players) p.bot = p.id > 0;
    const t = Math.max(g.busy, g.lastTick) + 10_000;
    assert.ok(tick(g, new Map(), t, { do: "save" }, rnd));
    assert.equal(publicView(g, t).parked, true);
    const frozen = JSON.stringify(g);
    for (const dt of [1, 1000, WEEK]) assert.equal(tick(g, new Map(), t + dt, null, rnd), false);
    assert.equal(tick(g, new Map(), t + WEEK, { do: "save" }, rnd), false, "второе нажатие ничего не меняет");
    assert.equal(JSON.stringify(g), frozen);
    const { elapsed } = g;
    assert.ok(tick(g, new Map(), t + WEEK, { do: "resume" }, rnd));
    assert.equal(publicView(g, t).parked, false);
    assert.ok(g.elapsed - elapsed <= 25_000, "неделя в счёт партии не идёт");
  });
  it("торги, прерванные на середине, ждут столько же, сколько оставалось", () => {
    for (const how of ["save", "закрыли планшет"]) {
      const rnd = seeded(8);
      const g = newGame(3, rnd);
      for (const p of g.players) p.bot = false;
      const t = Math.max(g.busy, g.lastTick) + 1000;
      g.lastTick = t;
      const f: Extract<Frame, { t: "auction" }> = { t: "auction", n: ++g.step, cell: TOWN.points[0], bid: 100, by: null, out: [], until: t + 20_000 } as never;
      g.stack.push(f);
      if (how === "save") tick(g, new Map(), t, { do: "save" }, rnd);
      tick(g, new Map(), t + WEEK, how === "save" ? { do: "resume" } : null, rnd);
      assert.equal(g.stack.at(-1), f, how);
      assert.deepEqual(f.out, [], "никто не спасовал сам собой");
      assert.equal(f.until, t + WEEK + 20_000);
      tick(g, new Map(), t + WEEK + 21_000, null, rnd);
      assert.notEqual(g.stack.at(-1), f, "а потом время всё-таки выходит");
    }
  });
  it("в прихожей и после итогов сохранять нечего", () => {
    const rnd = seeded(2);
    const g = newGame(2, rnd);
    g.phase = "final";
    assert.equal(tick(g, new Map(), g.lastTick + 1, { do: "save" }, rnd), false);
    assert.ok(!g.parked);
  });
});
