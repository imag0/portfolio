import { createHash } from "node:crypto";
import * as texts from "./content/days";
import { findSpark, writeFates, type Spark } from "./ending";
import { BUNKERS, POOLS, SUPPLIES, cardOf } from "./pools";
import { abilityEffect, abilityInfo } from "./rules";
import { CARD_TYPES, STAT_NAMES, STATS, type CardType, type Delta, type Mode, type Phase, type PlayerView, type PublicView, type Stat, type Stats } from "./types";

/**
 * Правила без сети и без часов: вся комната — один объект, все переходы — в advance().
 * Комнату меняет только запрос планшета, телефоны пишут каждый в свой ящик (Inbox). Поэтому гонок нет.
 *
 * День: кризис → посты и мини-игры → итог → ночной выбор → утренняя сводка → совет.
 * После последнего дня: капсула. Мест в ней столько, сколько бункер сберёг.
 */

export const MAX_PLAYERS = 12;
const FULL = 10;
/** Красная черта. Показатель ниже неё в последний день стоит места в капсуле. */
export const RED = 2;
/** Сложность: сколько бункер теряет за день и сколько возвращает одна звезда. Подобрано симуляцией. */
const decay = (people: number) => Math.min(1.25, 0.88 + people * 0.06);
const GAIN = 1.5;

type P = {
  id: number;
  tok: string;
  j?: string;
  name: string;
  cards: Record<CardType, number>;
  open: CardType[];
  ability: number;
  used: boolean;
  item: boolean;
  /** польза: все звёзды за игру */
  help: number;
  stash: number;
  rested: boolean;
  jailed: boolean;
};

type Mods = { immune: number[]; double: number[]; mute: number[]; plus: number[]; silent: number[]; open: boolean; time: number };
type Act = { kind: string; stat: Stat | null; choice: number; won: boolean };

export type Room = {
  v: number;
  code: string;
  host: string;
  session: string;
  mode: Mode;
  days: number;
  game: number;
  phase: Phase;
  key: number;
  day: number;
  until: number;
  total: number;
  paused: number | null;
  players: P[];
  gauges: Stats;
  /** сколько мест в капсуле уже разобрали на запчасти */
  lost: number;
  cat: number;
  bunker: number;
  supplies: number[];
  crisis: { e: number; post: Stat; need: number } | null;
  posts: Record<number, Stat>;
  stars: Record<number, number>;
  result: PublicView["result"];
  collapses: { stat: Stat; text: string }[];
  offers: Record<number, number[]>;
  chosen: Record<number, number>;
  acts: Record<number, Act>;
  whispers: Record<number, string>;
  report: PublicView["report"];
  thief: number[];
  votes: Record<number, number>;
  mods: Mods;
  verdict: PublicView["verdict"];
  leaving: { id: number; score: number }[];
  left: number[];
  ready: number[];
  feed: PublicView["feed"];
  feedN: number;
  dealt: Record<string, number[]>;
  sparks: number[];
  chronicle: string[];
  nights: string[];
  step: number;
  story: PublicView["story"];
  touched: number;
  banned: string[];
  claim?: Claim | null;
  settled?: string[];
};

export type Claim = { id: number; tok: string; c: string; at: number };

export type Inbox = {
  tok: string;
  /** номер захода */
  j?: string;
  name: string;
  ready?: { k: number };
  work?: { k: number; post: Stat };
  score?: { k: number; stars: number };
  night?: { k: number; i: number };
  vote?: { k: number; to: number };
  ability?: { g: number; k: number; to: number | null };
  item?: { g: number; k: number };
  leave?: boolean;
};

export type HostAction =
  | { do: "start" }
  | { do: "next"; key: number }
  | { do: "pause"; on: boolean }
  | { do: "settings"; mode?: Mode; days?: number }
  | { do: "kick"; id: number }
  | { do: "again" }
  | { do: "claim"; c: string; ok: boolean };

export type Rng = () => number;

export const hash = (value: string) => createHash("sha256").update(value).digest("base64url").slice(0, 22);

const noMods = (): Mods => ({ immune: [], double: [], mute: [], plus: [], silent: [], open: false, time: 0 });
const any = <T>(list: T[], rnd: Rng) => list[Math.floor(rnd() * list.length)];
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const even = (): Stats => ({ f: 6, h: 6, t: 6, o: 6, m: 6 });

const SECONDS: Partial<Record<Phase, number>> = {
  catastrophe: 40,
  bunker: 40,
  crisis: 20,
  work: 60,
  result: 16,
  night: 35,
  report: 35,
  council: 60,
  verdict: 12,
  capsule: 120,
  boarding: 45,
  takeoff: 20,
};
/** Здесь все могут нажать «Готово» и не ждать таймера. */
const SKIPPABLE: Phase[] = ["catastrophe", "bunker", "crisis", "result", "report", "verdict", "capsule", "takeoff"];
/** Здесь можно применять способность и доставать багаж. */
const USABLE: Phase[] = ["crisis", "result", "report", "council", "capsule"];

export function createRoom(code: string, hostToken: string, session: string, now: number): Room {
  return {
    v: 1,
    code,
    host: hash(hostToken),
    session,
    mode: "family",
    days: 5,
    game: 0,
    phase: "lobby",
    key: 1,
    day: 0,
    until: 0,
    total: 0,
    paused: null,
    players: [],
    gauges: even(),
    lost: 0,
    cat: -1,
    bunker: 0,
    supplies: [],
    crisis: null,
    posts: {},
    stars: {},
    result: null,
    collapses: [],
    offers: {},
    chosen: {},
    acts: {},
    whispers: {},
    report: null,
    thief: [],
    votes: {},
    mods: noMods(),
    verdict: null,
    leaving: [],
    left: [],
    ready: [],
    feed: [],
    feedN: 0,
    dealt: {},
    sparks: [],
    chronicle: [],
    nights: [],
    step: 0,
    story: null,
    touched: now,
    banned: [],
  };
}

const byId = (room: Room, id: number | null) => room.players.find((p) => p.id === id);
const hiddenOf = (p: P) => CARD_TYPES.filter((type) => !p.open.includes(type));

/** Провал показателя стоит места. В больших компаниях сразу нескольких, иначе потеря незаметна. */
const lossPerCollapse = (n: number) => Math.max(1, Math.round(n / 5));
/**
 * Вдвоём прощается один провал, в одиночку два.
 * От трёх человек последнее кресло не отнимет никто: спорить всегда есть за что.
 */
export const seatsOf = (room: Room) => {
  const n = room.players.length;
  return n < 3 ? clamp(n + (n < 2 ? 2 : 1) - room.lost, 0, Math.max(1, n)) : clamp(n - room.lost, 1, n);
};

/** Насколько карты персонажа подходят посту. Профессия важнее остального, багаж не в счёт: его достают отдельно. */
const fitOf = (mode: Mode, p: Pick<P, "cards">, post: Stat) =>
  CARD_TYPES.filter((type) => type !== "baggage").reduce((n, type) => n + (cardOf(mode, type, p.cards[type]).d[post] ?? 0) * (type === "profession" ? 2 : 1), 0);

/** Бонус на посту. Хотя бы одна сильная сторона есть у каждого. */
export function bonusOf(mode: Mode, p: Pick<P, "cards">, post: Stat): number {
  const fit = fitOf(mode, p, post);
  if (fit >= 5) return 2;
  if (fit >= 2) return 1;
  const best = [...STATS].sort((a, b) => fitOf(mode, p, b) - fitOf(mode, p, a))[0];
  if (best === post) return 1;
  return fit <= -2 ? -1 : 0;
}

function pointsOf(room: Room, p: P): number | null {
  const post = room.posts[p.id];
  const stars = room.stars[p.id];
  if (!post || stars === undefined) return null;
  if (!stars) return 0;
  const points = Math.max(1, stars + bonusOf(room.mode, p, post) + (p.rested ? 1 : 0));
  return p.jailed ? Math.ceil(points / 2) : points;
}

const pointsAt = (room: Room, post: Stat) => room.players.reduce((n, p) => n + (room.posts[p.id] === post ? (pointsOf(room, p) ?? 0) : 0), 0);

/** Вклад одного человека в общий показатель: чем больше людей, тем меньше доля каждого. */
const share = (room: Room, whole: number) => whole / Math.sqrt(Math.max(1, room.players.length));

function change(room: Room, d: Delta, times = 1): Delta {
  const done: Delta = {};
  for (const stat of STATS) {
    if (!d[stat]) continue;
    const before = room.gauges[stat];
    room.gauges[stat] = clamp(before + d[stat]! * times, 0, FULL);
    done[stat] = Math.round((room.gauges[stat] - before) * 10) / 10;
  }
  return done;
}

/** Показатель на нуле: разбираем капсулу на запчасти и как-то живём дальше. */
function checkCollapse(room: Room) {
  room.collapses = [];
  for (const stat of STATS) {
    if (room.gauges[stat] > 0.05) continue;
    room.gauges[stat] = 3;
    room.lost += lossPerCollapse(room.players.length);
    room.collapses.push({ stat, text: texts.collapse[stat] });
    room.chronicle.push(`День ${room.day}. ${texts.collapse[stat]}`);
  }
}

// ---------- раздача ----------

function draw(room: Room, name: string, from: number[], rnd: Rng, held: number[] = []): number {
  const dealt = (room.dealt[name] ??= []);
  let free = from.filter((i) => !dealt.includes(i));
  if (!free.length) {
    room.dealt[name] = dealt.filter((i) => held.includes(i) || !from.includes(i));
    free = from.filter((i) => !room.dealt[name].includes(i));
    if (!free.length) free = from;
  }
  const i = any(free, rnd);
  room.dealt[name].push(i);
  return i;
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function drawCard(room: Room, type: CardType, rnd: Rng, fits: (i: number) => boolean = () => true): number {
  const all = range(POOLS[room.mode].cards[type].length).filter(fits);
  return draw(room, type, all, rnd, room.players.map((p) => p.cards[type]));
}

function deal(room: Room, rnd: Rng) {
  const pool = POOLS[room.mode];
  room.game++;
  room.day = 0;
  room.lost = 0;
  room.cat = draw(room, "cat", range(pool.catastrophes.length), rnd);
  room.bunker = draw(room, "bunker", range(BUNKERS.length), rnd);
  room.supplies = [0, 1, 2, 3].map(() => draw(room, "supplies", range(SUPPLIES.length), rnd));
  room.gauges = even();
  // катастрофа давит на свои показатели, бункер и припасы помогают или мешают
  const need = pool.catastrophes[room.cat].need;
  for (const stat of STATS) {
    const found = [BUNKERS[room.bunker], ...room.supplies.map((i) => SUPPLIES[i])].reduce((n, x) => n + (x.d[stat] ?? 0), 0);
    room.gauges[stat] = clamp(6 - (need[stat] ?? 0) * 0.6 + found * 0.4, 3.5, 8);
  }
  room.mods = noMods();
  room.feed = [];
  room.sparks = [];
  room.chronicle = [];
  room.nights = [];
  room.story = null;
  room.step = 0;
  room.leaving = [];
  room.left = [];
  room.collapses = [];
  const solo = room.players.length === 1;
  const small = room.players.length < 3;
  const abilities = range(pool.abilities.length).filter((i) => {
    const info = abilityInfo(pool.abilities[i]);
    return !(small && info.vote) && !(solo && info.target);
  });
  for (const p of room.players) {
    p.cards = Object.fromEntries(CARD_TYPES.map((type) => [type, drawCard(room, type, rnd)])) as P["cards"];
    p.open = ["profession"];
    p.ability = draw(room, "ability", abilities, rnd);
    p.used = false;
    p.item = false;
    p.help = 0;
    p.stash = 0;
    p.rested = false;
    p.jailed = false;
  }
}

// ---------- фазы ----------

function enter(room: Room, phase: Phase, now: number, seconds = SECONDS[phase] ?? 0) {
  room.phase = phase;
  room.key++;
  room.total = seconds * 1000;
  room.until = seconds ? now + seconds * 1000 : 0;
  room.votes = {};
  room.ready = [];
}

const say = (room: Room, text: string, who: number | null, kind: string) => {
  room.feed = [...room.feed, { n: ++room.feedN, text, who, kind }].slice(-14);
};

function show(room: Room, p: P, type: CardType) {
  if (!p.open.includes(type)) p.open.push(type);
  say(room, cardOf(room.mode, type, p.cards[type]).text, p.id, `card:${type}`);
}

function expose(room: Room, p: P, type: CardType | "", rnd: Rng) {
  const hidden = hiddenOf(p);
  if (hidden.length) show(room, p, type && hidden.includes(type) ? type : any(hidden, rnd));
}

function swap(room: Room, a: P, b: P, type: CardType) {
  [a.cards[type], b.cards[type]] = [b.cards[type], a.cards[type]];
  if (type === "baggage") [a.item, b.item] = [b.item, a.item];
  show(room, a, type);
  show(room, b, type);
}

function startDay(room: Room, now: number, rnd: Rng) {
  room.day++;
  room.collapses = [];
  room.result = null;
  room.report = null;
  room.verdict = null;
  room.posts = {};
  room.stars = {};
  room.chosen = {};
  room.acts = {};
  room.whispers = {};
  const pool = POOLS[room.mode];
  const e = draw(room, `crisis-${room.mode}`, pool.crises, rnd);
  const d = pool.events[e].d;
  const post = [...STATS].sort((a, b) => (d[a] ?? 0) - (d[b] ?? 0) || rnd() - 0.5)[0];
  // примерно треть компании должна прийти на горящий пост; к концу труднее
  const need = Math.max(2, Math.round(room.players.length * (0.9 + room.day * 0.08)));
  room.crisis = { e, post, need };
  // день стоит еды, сил и нервов
  if (room.day > 1) change(room, { f: -1, h: -1, t: -1, o: -1, m: -1 }, decay(room.players.length));
  enter(room, "crisis", now);
}

function finishWork(room: Room, now: number, rnd: Rng) {
  const crisis = room.crisis!;
  const n = room.players.length;
  const delta: Delta = {};
  const add = (d: Delta) => {
    for (const stat of STATS) if (d[stat]) delta[stat] = Math.round(((delta[stat] ?? 0) + d[stat]!) * 10) / 10;
  };
  for (const p of room.players) {
    const points = pointsOf(room, p);
    const post = room.posts[p.id];
    p.help += room.stars[p.id] ?? 0;
    if (!post || points === null) continue;
    // пост выдаёт человека: открываем карту, которая сильнее всего повлияла
    const telling = hiddenOf(p)
      .filter((type) => type !== "secret" && type !== "baggage")
      .sort((a, b) => Math.abs(cardOf(room.mode, b, p.cards[b]).d[post] ?? 0) - Math.abs(cardOf(room.mode, a, p.cards[a]).d[post] ?? 0))[0];
    if (telling) p.open.push(telling);
  }
  for (const stat of STATS) add(change(room, { [stat]: (pointsAt(room, stat) * GAIN) / n }));
  const got = pointsAt(room, crisis.post);
  const ok = got >= crisis.need;
  if (ok) add(change(room, { [crisis.post]: 0.8 }));
  else {
    // недобрали немного — и бьёт слабее
    const missing = 1 - got / crisis.need;
    add(change(room, { [crisis.post]: -(1.2 + 2.2 * missing) }));
  }
  room.result = { ok, text: any(ok ? texts.crisisWon : texts.crisisLost, rnd), delta };
  room.chronicle.push(`День ${room.day}. ${POOLS[room.mode].events[crisis.e].title}: ${ok ? "справились" : "не справились"}.`);
  for (const p of room.players) {
    p.rested = false;
    p.jailed = false;
  }
  checkCollapse(room);
  enter(room, "result", now, SECONDS.result! + (room.collapses.length ? 6 : 0));
}

function startNight(room: Room, now: number, rnd: Rng) {
  const nights = POOLS[room.mode].nights;
  const pickOf = (kind: string) => any(nights.flatMap((x, i) => (x.kind === kind ? [i] : [])), rnd);
  const many = room.players.length > 1;
  room.offers = {};
  for (const p of room.players) {
    const kinds = many ? ["steal", "help", any(["risk", "rest", "spy"], rnd)] : ["risk", "help", "rest"];
    room.offers[p.id] = kinds.map(pickOf).sort(() => rnd() - 0.5);
  }
  room.collapses = [];
  enter(room, "night", now);
}

function finishNight(room: Room, now: number, rnd: Rng) {
  const pool = POOLS[room.mode];
  const items: { text: string; delta: Delta }[] = [];
  room.thief = [];
  for (const p of room.players) {
    const index = room.chosen[p.id];
    if (index === undefined) continue;
    const choice = pool.nights[index];
    let won = true;
    let delta: Delta = {};
    const stat = choice.stat;
    if (choice.kind === "steal") {
      p.stash++;
      room.thief.push(p.id);
      delta = change(room, { [stat!]: -share(room, 2) });
    } else if (choice.kind === "help") {
      p.help++;
      delta = change(room, { [stat!]: share(room, 1.4) });
    } else if (choice.kind === "risk") {
      won = rnd() < 0.55;
      delta = change(room, { [stat!]: share(room, won ? 3 : -1.8) });
      if (won) p.help += 2;
    } else if (choice.kind === "rest") p.rested = true;
    room.acts[p.id] = { kind: choice.kind, stat, choice: index, won };
    items.push({ text: won ? choice.report : choice.fail, delta });
    if (choice.kind === "steal") room.nights.push(`Ночь ${room.day}. ${p.name}: «${choice.button.toLowerCase()}».`);
    if (choice.kind === "help" || (choice.kind === "risk" && won)) room.nights.push(`Ночь ${room.day}. ${p.name}: «${choice.button.toLowerCase()}». Спасибо.`);
  }
  // подсматривающий узнаёт о том, кому есть что скрывать; если таких нет, о ком угодно
  for (const p of room.players) {
    if (room.acts[p.id]?.kind !== "spy") continue;
    const others = room.players.filter((x) => x.id !== p.id && room.acts[x.id] && room.acts[x.id].kind !== "spy");
    const shady = others.filter((x) => room.thief.includes(x.id));
    const seen = any(shady.length && rnd() < 0.75 ? shady : others, rnd);
    room.whispers[p.id] = seen ? `Ночью видно только одно: ${seen.name} и «${pool.nights[room.acts[seen.id].choice].button.toLowerCase()}».` : "Ночью никто ничего не делал. Подозрительно.";
  }

  const spark: Spark | null = findSpark(room.mode, room.players, room.gauges, room.day <= room.days / 3 ? 1 : room.day <= (room.days * 2) / 3 ? 2 : 3, room.sparks, rnd);
  if (spark) {
    room.sparks.push(spark.rule);
    for (const { id, type } of spark.quoted) if (!byId(room, id)!.open.includes(type)) byId(room, id)!.open.push(type);
    room.chronicle.push(`День ${room.day}. ${spark.text}`);
  }
  let news: NonNullable<PublicView["report"]>["news"] = null;
  if (rnd() < 0.45) {
    const people = room.players;
    const fits = pool.news.filter((i) => people.length > 1 || (pool.events[i].effect !== "swap" && pool.events[i].effect !== "lose"));
    const event = pool.events[draw(room, `news-${room.mode}`, fits, rnd)];
    const a = any(people, rnd);
    const b = any(people.filter((x) => x !== a), rnd);
    const type = event.arg as CardType;
    const fill = (text: string) => text.replace(/\{a\}/g, a.name).replace(/\{b\}/g, b?.name ?? "");
    if (event.effect === "expose") expose(room, a, type, rnd);
    if (event.effect === "swap" && b) swap(room, a, b, type);
    if (event.effect === "new") {
      a.cards[type] = drawCard(room, type, rnd);
      show(room, a, type);
    }
    if (event.effect === "lose") {
      a.cards[type] = -1;
      a.item = true;
      show(room, a, type);
    }
    news = { title: event.title, text: fill(event.text), delta: change(room, event.d, 0.7) };
  }

  let clue = "";
  if (room.thief.length && room.players.length > 2) {
    const id = any(room.thief, rnd);
    const post = room.posts[id];
    const other = any(STATS.filter((s) => s !== post && Object.values(room.posts).includes(s)), rnd);
    if (post && other) {
      const pair = [post, other].sort(() => rnd() - 0.5).map((s) => `«${texts.posts[s].name}»`);
      clue = `Следы ведут к одному из постов: ${pair.join(" или ")}. Кто-то из тех, кто там вчера работал, врёт.`;
    } else if (post) clue = `Следы ведут к посту «${texts.posts[post].name}».`;
  }
  // порядок перемешан, чтобы место в списке никого не выдало
  // в большой компании тех, кто просто спал, не перечисляем
  const told = items.length > 8 ? items.filter((x) => STATS.some((stat) => x.delta[stat])) : items;
  room.report = { items: told.sort(() => rnd() - 0.5), spark: spark && { text: spark.text, delta: change(room, spark.d, 0.4) }, news, clue };
  checkCollapse(room);
  enter(room, "report", now, SECONDS.report! + Math.min(25, items.length * 2));
}

function afterReport(room: Room, now: number, rnd: Rng) {
  if (room.players.length > 2 && room.thief.length) return enter(room, "council", now, Math.max(20, SECONDS.council! + room.mods.time));
  return nextDay(room, now, rnd);
}

function nextDay(room: Room, now: number, rnd: Rng) {
  if (room.day < room.days) return startDay(room, now, rnd);
  room.collapses = [];
  for (const stat of STATS) {
    if (room.gauges[stat] >= RED) continue;
    room.lost += lossPerCollapse(room.players.length);
    room.collapses.push({ stat, text: `${STAT_NAMES[stat]} ниже черты` });
  }
  // терять больше нечего: все карты на стол
  for (const p of room.players) p.open = [...CARD_TYPES];
  if (seatsOf(room) > 0 && seatsOf(room) < room.players.length) return enter(room, "capsule", now, Math.max(30, SECONDS.capsule! + room.mods.time));
  room.leaving = [];
  room.left = seatsOf(room) ? [] : room.players.map((p) => p.id);
  return enter(room, "takeoff", now);
}

const voters = (room: Room) => (room.players.length < 2 ? [] : room.players.map((p) => p.id).filter((id) => !room.mods.mute.includes(id)));

function tallyOf(room: Room) {
  const sum = new Map(room.players.map((p) => [p.id, room.mods.plus.filter((x) => x === p.id).length]));
  let nobody = 0;
  for (const [from, to] of Object.entries(room.votes)) {
    const weight = room.mods.double.includes(Number(from)) ? 2 : 1;
    if (to < 0) nobody += weight;
    else sum.set(to, (sum.get(to) ?? 0) + weight);
  }
  for (const id of room.mods.immune) sum.set(id, Math.max(0, (sum.get(id) ?? 0) - 2));
  return { nobody, list: [...sum].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n) };
}

const ballotsOf = (room: Room) => (room.mods.open ? Object.entries(room.votes).map(([a, b]) => ({ from: Number(a), to: b })) : null);

function finishCouncil(room: Room, now: number) {
  const { nobody, list } = tallyOf(room);
  const [first, second] = list;
  const chosen = first.n > 0 && first.n > nobody && first.n > (second?.n ?? 0) ? first.id : null;
  const p = byId(room, chosen);
  const guilty = !!p && room.thief.includes(p.id);
  if (p) {
    p.jailed = true;
    if (guilty) p.stash = Math.max(0, p.stash - 1);
    else change(room, { m: -1 });
    room.chronicle.push(`День ${room.day}. ${p.name} в карцере. ${guilty ? "Было за что." : "Ни за что."}`);
  }
  room.verdict = { id: chosen, guilty, tally: list.filter((x) => x.n > 0), ballots: ballotsOf(room) };
  room.mods = noMods();
  enter(room, "verdict", now);
}

/** Голоса против минус заначка: за консервы место в капсуле продают. При равенстве решает польза, потом жребий. */
function finishBoarding(room: Room, now: number, rnd: Rng) {
  const { list } = tallyOf(room);
  const ranked = list
    .map(({ id, n }) => ({ id, score: n - byId(room, id)!.stash, help: byId(room, id)!.help, luck: rnd() }))
    .sort((a, b) => b.score - a.score || a.help - b.help || a.luck - b.luck);
  room.verdict = { id: null, guilty: false, tally: list, ballots: ballotsOf(room) };
  room.leaving = ranked.map(({ id, score }) => ({ id, score }));
  room.left = ranked.slice(0, room.players.length - seatsOf(room)).map((x) => x.id);
  room.mods = noMods();
  enter(room, "takeoff", now);
}

function tell(room: Room, rnd: Rng) {
  room.story = {
    chronicle: room.chronicle.slice(-10),
    nights: room.nights.slice(-11),
    fates: writeFates(room.mode, room.players.map((p) => ({ ...p, flies: !room.left.includes(p.id) })), rnd),
  };
}

function finish(room: Room, now: number, rnd: Rng) {
  switch (room.phase) {
    case "catastrophe":
      return enter(room, "bunker", now);
    case "bunker":
      return startDay(room, now, rnd);
    case "crisis":
      return enter(room, "work", now);
    case "work":
      return finishWork(room, now, rnd);
    case "result":
      return startNight(room, now, rnd);
    case "night":
      return finishNight(room, now, rnd);
    case "report":
      return afterReport(room, now, rnd);
    case "council":
      return finishCouncil(room, now);
    case "verdict":
      return nextDay(room, now, rnd);
    case "capsule":
      return enter(room, "boarding", now);
    case "boarding":
      return finishBoarding(room, now, rnd);
    case "takeoff":
      tell(room, rnd);
      return enter(room, "finale", now);
    case "finale":
      if (room.step < 1) room.step++;
      return;
  }
}

// ---------- способности и багаж ----------

function playAbility(room: Room, p: P, to: number | null, now: number, rnd: Rng) {
  const ability = POOLS[room.mode].abilities[p.ability];
  const info = abilityInfo(ability);
  const target = info.target ? room.players.find((x) => x.id === to && x !== p) : undefined;
  if (p.used || (info.target && !target)) return;
  const type = ability.arg as CardType;
  const mods = room.mods;
  p.used = true;
  say(room, `${ability.title}|${target?.name ?? ""}|${abilityEffect(ability)}`, p.id, "ability");
  const health = POOLS[room.mode].cards.health;
  switch (ability.effect) {
    case "immune":
      mods.immune.push(p.id);
      break;
    case "shield":
      mods.immune.push(target!.id);
      break;
    case "double":
      mods.double.push(p.id);
      break;
    case "mute":
      mods.mute.push(target!.id);
      break;
    case "plus":
      mods.plus.push(target!.id);
      break;
    case "open":
      mods.open = true;
      break;
    case "silence":
      mods.silent.push(target!.id);
      break;
    case "expose":
      expose(room, target!, type, rnd);
      break;
    case "swap":
      swap(room, p, target!, type);
      break;
    case "new":
      p.cards[type] = drawCard(room, type, rnd);
      if (type === "baggage") p.item = false;
      if (p.open.includes(type)) show(room, p, type);
      break;
    case "newT":
      target!.cards[type] = drawCard(room, type, rnd);
      if (type === "baggage") target!.item = false;
      show(room, target!, type);
      break;
    case "heal":
    case "healT": {
      const who = target ?? p;
      who.cards.health = drawCard(room, "health", rnd, (i) => (health[i].d.h ?? 0) >= 2 && !health[i].flags.includes("psycho"));
      if (target || p.open.includes("health")) show(room, who, "health");
      break;
    }
    case "sickT":
      target!.cards.health = drawCard(room, "health", rnd, (i) => health[i].flags.includes("sick"));
      show(room, target!, "health");
      break;
    case "stat":
      change(room, { [ability.arg[0] as Stat]: share(room, 3) });
      break;
    case "time":
      if (room.phase === "council" || room.phase === "capsule") room.until = Math.max(now + 5000, room.until + Number(ability.arg) * 1000);
      else mods.time += Number(ability.arg);
      break;
    case "cancel":
      if (room.crisis) room.crisis.need = Math.max(1, Math.ceil(room.crisis.need / 2));
      break;
  }
}

/** Что даст багаж, если его достать. Совсем бесполезная вещь хотя бы насмешит. */
function itemDelta(room: Room, p: P): Delta {
  const d = cardOf(room.mode, "baggage", p.cards.baggage).d;
  const scaled: Delta = Object.fromEntries(Object.entries(d).map(([stat, n]) => [stat, Math.round(share(room, n) * 10) / 10]));
  if (!Object.values(d).some((n) => n > 0)) scaled.m = Math.round(((scaled.m ?? 0) + share(room, 1) + Math.abs(Math.min(0, scaled.m ?? 0))) * 10) / 10;
  return scaled;
}

function unpack(room: Room, p: P) {
  if (p.item || p.cards.baggage < 0) return;
  const delta = change(room, itemDelta(room, p));
  p.item = true;
  if (!p.open.includes("baggage")) p.open.push("baggage");
  const effect = STATS.filter((stat) => delta[stat]).map((stat) => `${STAT_NAMES[stat]} ${delta[stat]! > 0 ? "+" : "−"}${String(Math.abs(delta[stat]!)).replace(".", ",")}`);
  say(room, `${cardOf(room.mode, "baggage", p.cards.baggage).text}||${effect.join(", ") || "Никакого толку"}`, p.id, "item");
}

// ---------- один шаг ----------

/** Чьи ящики сейчас имеет смысл читать. */
export function waitingFor(room: Room): number[] {
  if (room.phase === "lobby") return range(MAX_PLAYERS);
  if (room.paused !== null || room.phase === "finale") return [];
  return room.players
    .filter((p) => {
      if (USABLE.includes(room.phase) && (!p.used || !p.item)) return true;
      if (SKIPPABLE.includes(room.phase)) return !room.ready.includes(p.id);
      if (room.phase === "work") return !(p.id in room.stars);
      if (room.phase === "night") return !(p.id in room.chosen);
      if (room.phase === "council" || room.phase === "boarding") return voters(room).includes(p.id) && !(p.id in room.votes);
      return false;
    })
    .map((p) => p.id);
}

/** Меняет комнату на месте. Возвращает true, если что-то изменилось и её нужно сохранить. */
export function advance(room: Room, inboxes: Map<number, Inbox>, now: number, action: HostAction | null, rnd: Rng, claim: Claim | null = null): boolean {
  const before = JSON.stringify(room);

  const wanted = claim && now - claim.at < 45_000 && !room.settled?.includes(claim.c) ? byId(room, claim.id) : undefined;
  room.claim = room.phase !== "lobby" && wanted && wanted.tok !== claim!.tok ? claim : null;

  if (action) host(room, action, now, rnd);

  if (room.phase === "lobby") seat(room, inboxes);
  else if (room.paused === null) {
    for (const [id, box] of inboxes) {
      const p = byId(room, id);
      if (!p || p.tok !== box.tok) continue;
      read(room, p, box, now, rnd);
    }
    const soon = (ms: number) => (room.until = Math.min(room.until, now + ms));
    const all = room.players;
    if (SKIPPABLE.includes(room.phase) && all.every((p) => room.ready.includes(p.id))) soon(400);
    if (room.phase === "work" && all.every((p) => p.id in room.stars)) soon(1800);
    if (room.phase === "night" && all.every((p) => p.id in room.chosen)) soon(1200);
    if ((room.phase === "council" || room.phase === "boarding") && voters(room).every((id) => id in room.votes)) soon(1000);
    if (room.until && now >= room.until) finish(room, now, rnd);
  }

  if (JSON.stringify(room) === before) return false;
  room.v++;
  room.touched = now;
  return true;
}

function read(room: Room, p: P, box: Inbox, now: number, rnd: Rng) {
  const id = p.id;
  if (USABLE.includes(room.phase)) {
    if (box.ability?.g === room.game && box.ability.k === room.key) playAbility(room, p, box.ability.to, now, rnd);
    if (box.item?.g === room.game && box.item.k === room.key) unpack(room, p);
  }
  if (box.ready?.k === room.key && SKIPPABLE.includes(room.phase) && !room.ready.includes(id)) room.ready.push(id);
  if (room.phase === "work") {
    if (box.work?.k === room.key && STATS.includes(box.work.post) && !(id in room.stars)) room.posts[id] = box.work.post;
    if (box.score?.k === room.key && id in room.posts && !(id in room.stars)) room.stars[id] = clamp(Math.round(box.score.stars), 0, 3);
  }
  if (room.phase === "night" && box.night?.k === room.key && !(id in room.chosen)) {
    const choice = room.offers[id]?.[box.night.i];
    if (choice !== undefined) room.chosen[id] = choice;
  }
  if ((room.phase === "council" || room.phase === "boarding") && box.vote?.k === room.key && !(id in room.votes) && voters(room).includes(id)) {
    const to = box.vote.to;
    if ((to === -1 && room.phase === "council") || (to !== id && byId(room, to))) room.votes[id] = to;
  }
}

function seat(room: Room, inboxes: Map<number, Inbox>) {
  for (const [id, box] of inboxes) {
    if (room.banned.includes(box.j ?? box.tok)) continue;
    const old = byId(room, id);
    if (old) {
      if (old.tok !== box.tok) continue;
      if (box.leave) room.players = room.players.filter((p) => p !== old);
      else old.name = uniqueName(room, box.name, id);
    } else if (!box.leave && room.players.length < MAX_PLAYERS) {
      room.players.push({
        id,
        tok: box.tok,
        j: box.j,
        name: uniqueName(room, box.name, id),
        cards: Object.fromEntries(CARD_TYPES.map((type) => [type, 0])) as P["cards"],
        open: [],
        ability: 0,
        used: false,
        item: false,
        help: 0,
        stash: 0,
        rested: false,
        jailed: false,
      });
      room.players.sort((a, b) => a.id - b.id);
    }
  }
}

function host(room: Room, action: HostAction, now: number, rnd: Rng) {
  switch (action.do) {
    case "settings":
      if (room.phase !== "lobby") return;
      if (action.mode && action.mode !== room.mode) {
        room.mode = action.mode;
        room.dealt = {};
      }
      if (action.days) room.days = clamp(action.days, 3, 7);
      return;
    case "kick":
      if (room.phase === "lobby") {
        const out = byId(room, action.id);
        if (out) room.banned.push(out.j ?? out.tok);
        room.players = room.players.filter((p) => p !== out);
      }
      return;
    case "start":
      if (room.phase !== "lobby" || !room.players.length) return;
      deal(room, rnd);
      return enter(room, "catastrophe", now);
    case "claim": {
      const claim = room.claim;
      if (!claim || claim.c !== action.c) return;
      if (action.ok) byId(room, claim.id)!.tok = claim.tok;
      room.settled = [...(room.settled ?? []), claim.c].slice(-20);
      room.claim = null;
      return;
    }
    case "pause":
      if (room.phase === "lobby" || room.phase === "finale" || action.on === (room.paused !== null)) return;
      if (room.paused === null) room.paused = Math.max(0, room.until - now);
      else {
        room.until = now + room.paused;
        room.paused = null;
      }
      return;
    case "next":
      // ключ защищает от двойного нажатия: второе уже не относится к новой фазе
      if (room.phase === "lobby" || action.key !== room.key * 10 + room.step) return;
      room.paused = null;
      return finish(room, now, rnd);
    case "again":
      if (room.phase !== "finale") return;
      room.story = null;
      room.feed = [];
      room.day = 0;
      room.step = 0;
      room.crisis = null;
      room.report = null;
      room.result = null;
      room.verdict = null;
      return enter(room, "lobby", now);
  }
}

export const cleanName = (name: unknown) =>
  String(name ?? "")
    .replace(/[\p{C}|{}]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 14);

function uniqueName(room: Room, wanted: string, id: number) {
  const base = cleanName(wanted) || "Инкогнито";
  const others = room.players.filter((p) => p.id !== id).map((p) => p.name.toLowerCase());
  let name = base;
  for (let n = 2; others.includes(name.toLowerCase()); n++) name = `${base} ${n}`;
  return name;
}

// ---------- кто что видит ----------

function acted(room: Room, p: P): boolean {
  if (room.phase === "work") return p.id in room.stars;
  if (room.phase === "night") return p.id in room.chosen;
  if (room.phase === "council" || room.phase === "boarding") return p.id in room.votes;
  return room.ready.includes(p.id);
}

/** Планшет и чужие телефоны получают только это. Закрытых карт и ночных имён здесь нет физически. */
export function publicView(room: Room, now: number): PublicView {
  const playing = room.phase !== "lobby";
  const over = ["capsule", "boarding", "takeoff", "finale"].includes(room.phase);
  const pool = POOLS[room.mode];
  const crisis = room.crisis && pool.events[room.crisis.e];
  return {
    v: room.v,
    now,
    code: room.code,
    mode: room.mode,
    days: room.days,
    phase: room.phase,
    key: room.key * 10 + room.step,
    game: room.game,
    day: room.day,
    until: room.paused !== null ? now + room.paused : room.until,
    total: room.total,
    paused: room.paused !== null,
    seats: seatsOf(room),
    gauges: Object.fromEntries(STATS.map((stat) => [stat, Math.round(room.gauges[stat] * 10) / 10])) as Stats,
    catastrophe: playing ? { title: pool.catastrophes[room.cat].title, text: pool.catastrophes[room.cat].text } : null,
    bunker: playing ? BUNKERS[room.bunker].text : "",
    supplies: playing ? room.supplies.map((i) => SUPPLIES[i].text) : [],
    crisis: crisis && playing ? { title: crisis.title, text: crisis.text, post: room.crisis!.post, need: room.crisis!.need, got: pointsAt(room, room.crisis!.post) } : null,
    result: room.phase === "result" ? room.result : null,
    collapses: ["result", "report", "capsule", "takeoff"].includes(room.phase) ? room.collapses : [],
    report: ["report", "council"].includes(room.phase) ? room.report : null,
    verdict: ["verdict", "takeoff"].includes(room.phase) ? room.verdict : null,
    leaving: room.phase === "takeoff" ? room.leaving : [],
    left: ["takeoff", "finale"].includes(room.phase) ? room.left : [],
    feed: room.feed,
    claim: room.claim ? { id: room.claim.id, c: room.claim.c } : null,
    step: room.step,
    story: room.phase === "finale" ? room.story : null,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      cards: playing ? p.open.map((type) => ({ type, text: cardOf(room.mode, type, p.cards[type]).text })) : [],
      hidden: playing ? hiddenOf(p).length : 0,
      done: acted(room, p),
      post: ["work", "result"].includes(room.phase) ? (room.posts[p.id] ?? null) : null,
      stars: ["work", "result"].includes(room.phase) ? (room.stars[p.id] ?? null) : null,
      points: ["work"].includes(room.phase) ? pointsOf(room, p) : null,
      help: p.help,
      stash: over ? p.stash : null,
      jailed: playing && p.jailed,
      immune: playing && room.mods.immune.includes(p.id),
      silent: playing && room.mods.silent.includes(p.id),
    })),
  };
}

export function playerView(room: Room, id: number, tok: string, now: number): PlayerView {
  const view = publicView(room, now);
  const p = byId(room, id);
  if (!p || p.tok !== tok) return { ...view, me: null };
  const playing = room.phase !== "lobby";
  const pool = POOLS[room.mode];
  const ability = pool.abilities[p.ability];
  const info = abilityInfo(ability);
  const voting = room.phase === "council" || room.phase === "boarding";
  const usable = USABLE.includes(room.phase) && room.paused === null;
  return {
    ...view,
    me: {
      id,
      name: p.name,
      cards: playing ? CARD_TYPES.map((type) => ({ type, text: cardOf(room.mode, type, p.cards[type]).text, open: p.open.includes(type) })) : [],
      bonus: Object.fromEntries(STATS.map((stat) => [stat, playing ? bonusOf(room.mode, p, stat) : 0])) as Stats,
      rested: p.rested,
      ability: playing
        ? {
            title: ability.title,
            rule: info.rule,
            needsTarget: !!info.target,
            used: p.used,
            ready: !p.used && usable,
            why: p.used || usable ? "" : "Сейчас нельзя: дождись утра или разговора",
          }
        : null,
      item: playing && p.cards.baggage >= 0 ? { text: cardOf(room.mode, "baggage", p.cards.baggage).text, delta: itemDelta(room, p), used: p.item, ready: !p.item && usable } : null,
      ready: room.ready.includes(id),
      post: room.phase === "work" || room.phase === "result" ? (room.posts[id] ?? null) : null,
      stars: room.phase === "work" || room.phase === "result" ? (room.stars[id] ?? null) : null,
      night:
        room.phase === "night" && room.offers[id]
          ? room.offers[id].map((i) => ({ kind: pool.nights[i].kind, text: pool.nights[i].button, hint: nightHint(pool.nights[i].kind, pool.nights[i].stat, room.players.length) }))
          : null,
      chosen: room.phase === "night" && id in room.chosen ? room.offers[id].indexOf(room.chosen[id]) : null,
      whisper: ["report", "council"].includes(room.phase) ? (room.whispers[id] ?? "") : "",
      stash: p.stash,
      vote: voting ? (room.votes[id] ?? null) : null,
      canVote: voting && voters(room).includes(id),
      candidates: voting ? room.players.map((x) => x.id).filter((x) => x !== id) : [],
    },
  };
}

function nightHint(kind: string, stat: Stat | null, people: number): string {
  const name = stat ? STAT_NAMES[stat].toLowerCase() : "";
  switch (kind) {
    case "steal":
      return `Тебе заначка, бункеру минус: ${name}. ${people > 2 ? "Заначка снимает голос против тебя в финале, но могут поймать." : "Заначка пригодится, если не хватит мест."}`;
    case "help":
      return `Бункеру плюс: ${name}. Тебе польза.`;
    case "risk":
      return `Чуть больше половины шансов на большой плюс: ${name}. Иначе минус.`;
    case "rest":
      return "Завтра на посту плюс одна звезда.";
    default:
      return "Узнаешь, что ночью делал кто-то другой. Скорее всего, вор.";
  }
}
