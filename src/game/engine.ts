import { createHash } from "node:crypto";
import { monthsText, writeStory } from "./ending";
import { BUNKERS, SUPPLIES, POOLS, cardOf, type GameEvent } from "./pools";
import { abilityEffect, abilityInfo } from "./rules";
import { CARD_TYPES, STAT_NAMES, STATS, type CardType, type Mode, type Phase, type PlayerView, type PublicView, type Stat, type Stats, type Story } from "./types";

/**
 * Правила игры без сети и без часов: вся комната — один объект, все переходы — в advance().
 * Комнату меняет только запрос планшета, телефоны пишут каждый в свой ящик (Inbox). Поэтому гонок нет.
 */

export const MAX_PLAYERS = 12;

type P = {
  id: number;
  tok: string;
  j?: string;
  name: string;
  cards: Record<CardType, number>;
  open: CardType[];
  ability: number;
  used: boolean;
  out: number;
};

type Mods = { immune: number[]; double: number[]; mute: number[]; plus: number[]; silent: number[]; open: boolean; time: number; cancel: boolean };
type LogEntry = { round: number; e: number; a: number | null; b: number | null; x: boolean };

export type Room = {
  v: number;
  code: string;
  host: string;
  session: string;
  mode: Mode;
  minutes: number;
  game: number;
  phase: Phase;
  key: number;
  round: number;
  until: number;
  total: number;
  paused: number | null;
  players: P[];
  places: number;
  cat: number;
  bunker: number;
  supplies: number[];
  months: number;
  log: LogEntry[];
  extra: { why: string; d: Partial<Stats> }[];
  mods: Mods;
  options: number[];
  picks: Record<number, number>;
  votes: Record<number, number>;
  tied: number[];
  speaker: number;
  tally: { id: number; n: number }[];
  ballots: { from: number; to: number }[] | null;
  out: { id: number; how: "vote" | "ghost" | "lot" } | null;
  feed: { n: number; text: string; who: number | null; kind: string }[];
  feedN: number;
  dealt: Record<string, number[]>;
  step: number;
  story: Story | null;
  touched: number;
  /** заходы, которые отменил планшет; тот же телефон может постучать заново */
  banned: string[];
  /** кто-то просит вернуть ему персонажа на новом телефоне */
  claim?: Claim | null;
  settled?: string[];
};

export type Claim = { id: number; tok: string; c: string; at: number };

export type Inbox = {
  tok: string;
  /** номер захода */
  j?: string;
  name: string;
  reveal?: { k: number; type: CardType };
  vote?: { k: number; to: number };
  pick?: { k: number; e: number };
  ability?: { g: number; k: number; to: number | null };
  leave?: boolean;
};

export type HostAction =
  | { do: "start" }
  | { do: "next"; key: number }
  | { do: "pause"; on: boolean }
  | { do: "settings"; mode?: Mode; minutes?: number }
  | { do: "kick"; id: number }
  | { do: "again" }
  | { do: "claim"; c: string; ok: boolean };

export type Rng = () => number;

export const hash = (value: string) => createHash("sha256").update(value).digest("base64url").slice(0, 22);

const noMods = (): Mods => ({ immune: [], double: [], mute: [], plus: [], silent: [], open: false, time: 0, cancel: false });
const any = <T>(list: T[], rnd: Rng) => list[Math.floor(rnd() * list.length)];

const SECONDS: Partial<Record<Phase, number>> = {
  catastrophe: 60,
  bunker: 60,
  reveal: 75,
  pick: 25,
  event: 30,
  vote: 45,
  tie: 7,
  defend: 30,
  revote: 30,
  ghost: 25,
  lot: 6,
  exile: 14,
};

export function createRoom(code: string, hostToken: string, session: string, now: number): Room {
  return {
    v: 1,
    code,
    host: hash(hostToken),
    session,
    mode: "family",
    minutes: 2,
    game: 0,
    phase: "lobby",
    key: 1,
    round: 0,
    until: 0,
    total: 0,
    paused: null,
    players: [],
    places: 0,
    cat: -1,
    bunker: 0,
    supplies: [],
    months: 0,
    log: [],
    extra: [],
    mods: noMods(),
    options: [],
    picks: {},
    votes: {},
    tied: [],
    speaker: 0,
    tally: [],
    ballots: null,
    out: null,
    feed: [],
    feedN: 0,
    dealt: {},
    step: 0,
    story: null,
    touched: now,
    banned: [],
  };
}

const living = (room: Room) => room.players.filter((p) => !p.out);
const byId = (room: Room, id: number | null) => room.players.find((p) => p.id === id);
/** Половина мест, но хотя бы одно: в одиночку тоже можно посмотреть, чем всё кончится. */
export const placesFor = (count: number) => Math.max(1, Math.floor(count / 2));
export const roundsFor = (count: number) => Math.max(1, count - placesFor(count) + 1);
const hiddenOf = (p: P) => CARD_TYPES.filter((type) => !p.open.includes(type));

/** Кого можно выгнать. Если защищены все, защита не работает. */
function candidates(room: Room): number[] {
  const all = living(room).map((p) => p.id);
  if (room.phase === "revote" || room.phase === "ghost") return room.tied;
  const free = all.filter((id) => !room.mods.immune.includes(id));
  return free.length ? free : all;
}

const voters = (room: Room): number[] =>
  room.phase === "ghost"
    ? room.players.filter((p) => p.out).map((p) => p.id)
    : living(room)
        .map((p) => p.id)
        .filter((id) => !room.mods.mute.includes(id) && candidates(room).some((c) => c !== id));

/** Чьи ящики сейчас вообще имеет смысл читать. */
export function waitingFor(room: Room): number[] {
  if (room.paused !== null) return [];
  if (room.phase === "lobby") return Array.from({ length: MAX_PLAYERS }, (_, i) => i);
  const alive = living(room);
  const withAbility = room.phase === "discuss" || room.phase === "event" || room.phase === "reveal" ? alive.filter((p) => !p.used).map((p) => p.id) : [];
  if (room.phase === "reveal") return [...new Set([...withAbility, ...alive.filter((p) => !revealed(room, p)).map((p) => p.id)])];
  if (room.phase === "pick") return room.players.filter((p) => p.out && !(p.id in room.picks)).map((p) => p.id);
  if (room.phase === "vote" || room.phase === "revote" || room.phase === "ghost") return voters(room).filter((id) => !(id in room.votes));
  return withAbility;
}

// ---------- раздача ----------

function draw(room: Room, name: string, size: number, rnd: Rng, fits: (i: number) => boolean = () => true): number {
  const dealt = (room.dealt[name] ??= []);
  let free = Array.from({ length: size }, (_, i) => i).filter((i) => !dealt.includes(i) && fits(i));
  if (!free.length) {
    // колода кончилась: возвращаем всё, кроме того, что на руках
    const held = new Set(room.players.map((p) => p.cards[name as CardType]));
    room.dealt[name] = dealt.filter((i) => held.has(i));
    free = Array.from({ length: size }, (_, i) => i).filter((i) => !room.dealt[name].includes(i) && fits(i));
    if (!free.length) free = Array.from({ length: size }, (_, i) => i).filter(fits);
  }
  const i = any(free, rnd);
  room.dealt[name].push(i);
  return i;
}

const drawCard = (room: Room, type: CardType, rnd: Rng, fits?: (i: number) => boolean) => draw(room, type, POOLS[room.mode].cards[type].length, rnd, fits);

function deal(room: Room, rnd: Rng) {
  const pool = POOLS[room.mode];
  room.game++;
  room.round = 0;
  room.places = placesFor(room.players.length);
  room.cat = draw(room, "cat", pool.catastrophes.length, rnd);
  room.bunker = draw(room, "bunker", BUNKERS.length, rnd);
  room.supplies = [0, 1, 2, 3].map(() => draw(room, "supplies", SUPPLIES.length, rnd));
  room.months = 6 + Math.floor(rnd() * 43);
  room.log = [];
  room.extra = [];
  room.mods = noMods();
  room.feed = [];
  room.story = null;
  room.step = 0;
  room.out = null;
  for (const p of room.players) {
    p.cards = Object.fromEntries(CARD_TYPES.map((type) => [type, drawCard(room, type, rnd)])) as P["cards"];
    p.open = [];
    p.ability = draw(room, "ability", pool.abilities.length, rnd);
    p.used = false;
    p.out = 0;
  }
}

// ---------- фазы ----------

function enter(room: Room, phase: Phase, now: number, seconds = SECONDS[phase] ?? 0) {
  room.phase = phase;
  room.key++;
  room.total = seconds * 1000;
  room.until = seconds ? now + seconds * 1000 : 0;
  room.votes = {};
  room.picks = {};
}

const say = (room: Room, text: string, who: number | null, kind: string) => {
  room.feed = [...room.feed, { n: ++room.feedN, text, who, kind }].slice(-14);
};

function show(room: Room, p: P, type: CardType, kind = "card") {
  if (!p.open.includes(type)) p.open.push(type);
  say(room, cardOf(room.mode, type, p.cards[type]).text, p.id, `${kind}:${type}`);
}

/** В круге r у каждого должно быть открыто не меньше r карт. */
const revealed = (room: Room, p: P) => p.open.length >= Math.min(room.round, CARD_TYPES.length) && (room.round !== 1 || p.open.includes("profession"));

function startRound(room: Room, now: number) {
  room.round++;
  room.mods = noMods();
  room.tied = [];
  room.tally = [];
  room.ballots = null;
  room.out = null;
  enter(room, "reveal", now);
}

function startEvent(room: Room, e: number, now: number, rnd: Rng) {
  const event = POOLS[room.mode].events[e];
  const people = living(room);
  const a = any(people, rnd);
  const b = any(people.filter((p) => p !== a), rnd);
  room.log.push({ round: room.round, e, a: a.id, b: b?.id ?? null, x: room.mods.cancel });
  enter(room, "event", now);
  if (!room.mods.cancel) applyEvent(room, event, a, b, rnd);
}

function swap(room: Room, a: P, b: P, type: CardType) {
  [a.cards[type], b.cards[type]] = [b.cards[type], a.cards[type]];
  show(room, a, type, "swap");
  show(room, b, type, "swap");
}

function expose(room: Room, p: P, type: CardType | "", rnd: Rng, kind = "expose"): boolean {
  const hidden = hiddenOf(p);
  if (!hidden.length) return false;
  show(room, p, type && hidden.includes(type) ? type : any(hidden, rnd), kind);
  return true;
}

function applyEvent(room: Room, event: GameEvent, a: P, b: P | undefined, rnd: Rng) {
  const type = event.arg as CardType;
  if (event.effect === "expose") expose(room, a, type, rnd);
  if (event.effect === "swap" && b) swap(room, a, b, type);
  if (event.effect === "new") {
    a.cards[type] = drawCard(room, type, rnd);
    show(room, a, type, "new");
  }
  if (event.effect === "lose") {
    a.cards[type] = -1;
    show(room, a, type, "new");
  }
  if (event.effect === "all") for (const p of living(room)) if (!p.open.includes(type)) show(room, p, type);
  if (event.effect === "time") room.mods.time += Number(event.arg);
  if (event.effect === "double") room.mods.double.push(a.id);
  if (event.effect === "shield") room.mods.immune.push(a.id);
  if (event.effect === "open") room.mods.open = true;
}

function playAbility(room: Room, p: P, to: number | null, now: number, rnd: Rng) {
  const ability = POOLS[room.mode].abilities[p.ability];
  const info = abilityInfo(ability);
  if (p.used || p.out || (info.voteOnly && room.round < 2)) return;
  const target = info.target ? living(room).find((x) => x.id === to && x.id !== p.id) : undefined;
  if (info.target && !target) return;
  const type = ability.arg as CardType;
  const mods = room.mods;
  p.used = true;
  say(room, `${ability.title}|${target ? target.name : ""}|${abilityEffect(ability)}`, p.id, "ability");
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
      if (p.open.includes(type)) show(room, p, type, "new");
      break;
    case "newT":
      target!.cards[type] = drawCard(room, type, rnd);
      show(room, target!, type, "new");
      break;
    case "heal":
    case "healT": {
      const who = target ?? p;
      const health = POOLS[room.mode].cards.health;
      who.cards.health = drawCard(room, "health", rnd, (i) => (health[i].d.h ?? 0) >= 2 && !health[i].flags.includes("psycho"));
      if (target || p.open.includes("health")) show(room, who, "health", "new");
      break;
    }
    case "sickT": {
      const health = POOLS[room.mode].cards.health;
      target!.cards.health = drawCard(room, "health", rnd, (i) => health[i].flags.includes("sick"));
      show(room, target!, "health", "new");
      break;
    }
    case "stat":
      room.extra.push({ why: `${p.name}: ${ability.title}`, d: { [ability.arg[0] as Stat]: Number(ability.arg.slice(1)) } });
      break;
    case "time":
      if (room.phase === "discuss") room.until = Math.max(now + 5000, room.until + Number(ability.arg) * 1000);
      else mods.time += Number(ability.arg);
      break;
    case "cancel": {
      mods.cancel = true;
      const last = room.log.at(-1);
      if (last?.round === room.round) last.x = true;
      break;
    }
  }
}

function count(room: Room): { id: number; n: number }[] {
  const sum = new Map(candidates(room).map((id) => [id, 0]));
  if (room.phase === "vote") for (const id of room.mods.plus) if (sum.has(id)) sum.set(id, sum.get(id)! + 1);
  for (const [from, to] of Object.entries(room.votes)) {
    const weight = room.phase !== "ghost" && room.mods.double.includes(Number(from)) ? 2 : 1;
    if (sum.has(to)) sum.set(to, sum.get(to)! + weight);
  }
  return [...sum].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n);
}

function exile(room: Room, id: number, how: "vote" | "ghost" | "lot", now: number) {
  byId(room, id)!.out = room.round;
  room.out = { id, how };
  enter(room, "exile", now);
}

/**
 * Подсчёт. Первая ничья: оправдания и второй тур между теми же людьми.
 * Вторая ничья: решают выбывшие. Их ещё нет или они тоже не договорились: жребий.
 */
function finishVote(room: Room, now: number) {
  const tally = count(room);
  const leaders = tally.filter((x) => x.n === tally[0].n).map((x) => x.id);
  const from = room.phase;
  if (from !== "ghost") {
    room.tally = tally;
    room.ballots = room.mods.open ? Object.entries(room.votes).map(([a, b]) => ({ from: Number(a), to: b })) : null;
  }
  if (leaders.length === 1) return exile(room, leaders[0], from === "ghost" ? "ghost" : "vote", now);
  room.tied = leaders;
  if (from === "vote") return enter(room, "tie", now);
  if (from === "revote" && room.players.some((p) => p.out)) return enter(room, "ghost", now);
  enter(room, "lot", now);
}

function finish(room: Room, now: number, rnd: Rng) {
  switch (room.phase) {
    case "catastrophe":
      return enter(room, "bunker", now);
    case "bunker":
      return startRound(room, now);
    case "reveal": {
      for (const p of living(room)) {
        if (!revealed(room, p) && hiddenOf(p).length) {
          expose(room, p, room.round === 1 ? "profession" : "", rnd, "card");
        }
      }
      const events = POOLS[room.mode].events;
      const needsTwo = living(room).length > 1;
      const fits = (i: number) => (events[i].effect !== "swap" || needsTwo) && (room.round > 1 || !["shield", "double", "open"].includes(events[i].effect));
      if (room.players.some((p) => p.out)) {
        room.options = [0, 1, 2].map(() => draw(room, `events-${room.mode}`, events.length, rnd, fits));
        return enter(room, "pick", now);
      }
      return startEvent(room, draw(room, `events-${room.mode}`, events.length, rnd, fits), now, rnd);
    }
    case "pick": {
      const sum = room.options.map((e) => Object.values(room.picks).filter((x) => x === e).length);
      const best = Math.max(...sum);
      return startEvent(room, any(room.options.filter((_, i) => sum[i] === best), rnd), now, rnd);
    }
    case "event":
      return enter(room, "discuss", now, Math.max(20, room.minutes * 60 + room.mods.time));
    case "discuss":
      if (living(room).length <= room.places) {
        tell(room, rnd);
        return enter(room, "finale", now);
      }
      // в первом круге только знакомимся
      if (room.round === 1) return startRound(room, now);
      return enter(room, "vote", now);
    case "vote":
    case "revote":
    case "ghost":
      return finishVote(room, now);
    case "tie":
      if (room.tied.length > 4) return enter(room, "revote", now);
      room.speaker = 0;
      return enter(room, "defend", now);
    case "defend":
      if (room.speaker + 1 < room.tied.length) {
        room.speaker++;
        return enter(room, "defend", now);
      }
      return enter(room, "revote", now);
    case "lot":
      return exile(room, any(room.tied, rnd), "lot", now);
    case "exile":
      if (living(room).length <= room.places) {
        tell(room, rnd);
        return enter(room, "finale", now);
      }
      return startRound(room, now);
    case "finale":
      if (room.step < 4) room.step++;
      return;
  }
}

function tell(room: Room, rnd: Rng) {
  const pool = POOLS[room.mode];
  const sources: { why: string; d: Partial<Stats> }[] = [
    { why: "Бункер", d: BUNKERS[room.bunker].d },
    ...room.supplies.map((i) => ({ why: SUPPLIES[i].text, d: SUPPLIES[i].d })),
    ...room.log.filter((x) => !x.x).map((x) => ({ why: pool.events[x.e].title, d: pool.events[x.e].d })),
    ...room.extra,
  ];
  room.story = writeStory({
    mode: room.mode,
    survivors: living(room),
    exiled: room.players.filter((p) => p.out),
    catastrophe: pool.catastrophes[room.cat],
    months: room.months,
    sources,
    rnd,
  });
  room.step = 0;
}

// ---------- один шаг ----------

/** Меняет комнату на месте. Возвращает true, если что-то изменилось и её нужно сохранить. */
export function advance(room: Room, inboxes: Map<number, Inbox>, now: number, action: HostAction | null, rnd: Rng, claim: Claim | null = null): boolean {
  const before = JSON.stringify(room);

  const wanted = claim && now - claim.at < 45_000 && !room.settled?.includes(claim.c) ? byId(room, claim.id) : undefined;
  room.claim = room.phase !== "lobby" && wanted && wanted.tok !== claim!.tok ? claim : null;

  if (action) host(room, action, now, rnd);

  if (room.phase === "lobby") {
    for (const [id, box] of inboxes) {
      if (room.banned.includes(box.j ?? box.tok)) continue;
      const seat = byId(room, id);
      if (seat) {
        if (seat.tok !== box.tok) continue;
        if (box.leave) room.players = room.players.filter((p) => p !== seat);
        else seat.name = uniqueName(room, box.name, id);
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
          out: 0,
        });
        room.players.sort((a, b) => a.id - b.id);
      }
    }
  } else if (room.paused === null) {
    for (const [id, box] of inboxes) {
      const p = byId(room, id);
      if (!p || p.tok !== box.tok) continue;
      if (box.reveal?.k === room.key && room.phase === "reveal" && !p.out && !revealed(room, p) && !p.open.includes(box.reveal.type)) {
        show(room, p, room.round === 1 ? "profession" : box.reveal.type);
      }
      if (box.ability && box.ability.g === room.game && box.ability.k === room.key && !p.used && !p.out && ["reveal", "event", "discuss"].includes(room.phase)) {
        playAbility(room, p, box.ability.to, now, rnd);
      }
      if (box.pick?.k === room.key && room.phase === "pick" && p.out && room.options.includes(box.pick.e)) room.picks[id] = box.pick.e;
      if (box.vote?.k === room.key && ["vote", "revote", "ghost"].includes(room.phase) && !(id in room.votes)) {
        if (voters(room).includes(id) && box.vote.to !== id && candidates(room).includes(box.vote.to)) room.votes[id] = box.vote.to;
      }
    }

    // все сделали ход: ждать таймер незачем, но дадим дочитать
    const soon = (ms: number) => (room.until = Math.min(room.until, now + ms));
    if (room.phase === "reveal" && living(room).every((p) => revealed(room, p) || !hiddenOf(p).length)) soon(6000);
    if (room.phase === "pick" && room.players.filter((p) => p.out).every((p) => p.id in room.picks)) soon(1000);
    if (["vote", "revote", "ghost"].includes(room.phase) && voters(room).every((id) => id in room.votes)) soon(1000);

    if (room.until && now >= room.until) finish(room, now, rnd);
  }

  if (JSON.stringify(room) === before) return false;
  room.v++;
  room.touched = now;
  return true;
}

function host(room: Room, action: HostAction, now: number, rnd: Rng) {
  switch (action.do) {
    case "settings":
      if (room.phase !== "lobby") return;
      if (action.mode && action.mode !== room.mode) {
        room.mode = action.mode;
        room.dealt = {};
      }
      if (action.minutes) room.minutes = Math.min(5, Math.max(1, action.minutes));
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
      if (room.phase === "lobby" || room.phase === "finale") return;
      if (action.on === (room.paused !== null)) return;
      if (room.paused === null) room.paused = Math.max(0, room.until - now);
      else {
        room.until = now + room.paused;
        room.paused = null;
      }
      return;
    case "next":
      // ключ защищает от двойного нажатия: второе уже не относится к новой фазе
      if (room.phase === "lobby" || action.key !== room.key * 10 + room.step) return;
      if (room.paused !== null) room.paused = null;
      return finish(room, now, rnd);
    case "again":
      if (room.phase !== "finale") return;
      room.story = null;
      room.feed = [];
      for (const p of room.players) {
        p.open = [];
        p.out = 0;
        p.used = false;
      }
      room.round = 0;
      room.cat = -1;
      room.log = [];
      room.out = null;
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

function eventText(room: Room, entry: LogEntry) {
  const event = POOLS[room.mode].events[entry.e];
  const fill = (text: string) => text.replace("{a}", byId(room, entry.a)?.name ?? "").replace("{b}", byId(room, entry.b)?.name ?? "");
  const notes: Record<string, string> = {
    time: Number(event.arg) > 0 ? "Плюс минута к обсуждению" : "Минус 45 секунд от обсуждения",
    double: `${byId(room, entry.a)?.name}: голос за двоих`,
    shield: `${byId(room, entry.a)?.name}: в этом круге не выгнать`,
    open: "Голосование открытое",
  };
  return { title: event.title, text: fill(event.text), delta: event.d, note: notes[event.effect] ?? "", cancelled: entry.x };
}

function acted(room: Room, p: P): boolean {
  if (room.phase === "reveal") return revealed(room, p);
  if (room.phase === "pick") return p.id in room.picks;
  if (["vote", "revote", "ghost"].includes(room.phase)) return p.id in room.votes;
  return false;
}

/** Планшет и чужие телефоны получают только это. Закрытых карт здесь нет физически. */
export function publicView(room: Room, now: number): PublicView {
  const playing = room.phase !== "lobby";
  const over = room.phase === "finale";
  const pool = POOLS[room.mode];
  const entry = room.log.at(-1);
  const inEvent = ["event", "discuss"].includes(room.phase);
  return {
    v: room.v,
    now,
    code: room.code,
    mode: room.mode,
    minutes: room.minutes,
    phase: room.phase,
    key: room.key * 10 + room.step,
    game: room.game,
    round: room.round,
    rounds: roundsFor(room.players.length),
    until: room.paused !== null ? now + room.paused : room.until,
    total: room.total,
    paused: room.paused !== null,
    places: playing ? room.places : placesFor(room.players.length),
    months: playing ? room.months : 0,
    catastrophe: playing ? { title: pool.catastrophes[room.cat].title, text: pool.catastrophes[room.cat].text } : null,
    bunker: playing ? BUNKERS[room.bunker].text : "",
    supplies: playing ? room.supplies.map((i) => SUPPLIES[i].text) : [],
    event: playing && inEvent && entry ? eventText(room, entry) : null,
    tied: room.tied,
    speaker: room.phase === "defend" ? room.tied[room.speaker] : null,
    tally: ["tie", "exile"].includes(room.phase) ? room.tally : [],
    ballots: ["tie", "exile"].includes(room.phase) ? room.ballots : null,
    out: room.phase === "exile" ? room.out : null,
    feed: room.feed,
    claim: room.claim ? { id: room.claim.id, c: room.claim.c } : null,
    step: room.step,
    story: over ? room.story : null,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      alive: !p.out,
      cards: playing ? (over ? [...CARD_TYPES] : p.open).map((type) => ({ type, text: cardOf(room.mode, type, p.cards[type]).text })) : [],
      hidden: playing && !over ? hiddenOf(p).length : 0,
      done: acted(room, p),
      immune: playing && room.mods.immune.includes(p.id),
      silent: playing && room.phase === "discuss" && room.mods.silent.includes(p.id),
      usedAbility: p.used,
    })),
  };
}

export function playerView(room: Room, id: number, tok: string, now: number): PlayerView {
  const view = publicView(room, now);
  const p = byId(room, id);
  if (!p || p.tok !== tok) return { ...view, me: null };
  const playing = room.phase !== "lobby";
  const ability = POOLS[room.mode].abilities[p.ability];
  const info = abilityInfo(ability);
  const voting = ["vote", "revote", "ghost"].includes(room.phase);
  const early = !!info.voteOnly && room.round < 2;
  const inPhase = ["reveal", "event", "discuss"].includes(room.phase);
  return {
    ...view,
    me: {
      id,
      name: p.name,
      alive: !p.out,
      cards: playing ? CARD_TYPES.map((type) => ({ type, text: cardOf(room.mode, type, p.cards[type]).text, open: p.open.includes(type) })) : [],
      ability: playing
        ? {
            title: ability.title,
            rule: info.rule,
            needsTarget: !!info.target,
            used: p.used,
            ready: !p.used && !p.out && inPhase && !early && room.paused === null,
            why: p.used || p.out ? "" : early ? "В первом круге не голосуют, прибереги" : inPhase ? "" : "Сейчас нельзя, жди следующего круга",
          }
        : null,
      revealed: revealed(room, p),
      vote: room.votes[id] ?? null,
      pick: room.picks[id] ?? null,
      canVote: voting && voters(room).includes(id),
      candidates: voting ? candidates(room).filter((x) => x !== id) : [],
      options:
        room.phase === "pick" && p.out
          ? room.options.map((e) => {
              const event = POOLS[room.mode].events[e];
              return { id: e, title: event.title, text: event.text.replace(/\{a\}/g, "кто-то").replace(/\{b\}/g, "ещё кто-то") };
            })
          : null,
    },
  };
}

export { STAT_NAMES, STATS, monthsText };
