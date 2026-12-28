import { CELLS } from "./board";
import { ALLEY_EVENTS, EVENTS, LAWS, PIECES, type PieceId } from "./content";
import { errandsFor, slyFor, CASINO_GAMES, DUEL_NAMES, FAST_MS, LIFT, lawText, missionOf, newsOf, newsText, pl, promptFor, propertyOf, rentOf, priceOf, readyIn, tableFor, total, shut, waiting, washOf, worthOf, chooserOf } from "./engine";
import type { MapStyle } from "./hill";
import { ORDERS } from "./order";
import { QUIZ } from "./quiz";
import { canUndo } from "./tick";
import type { Asset, CasinoGame, DuelGame, Entry, Errands, Game, Log, Mode, PlayingCard, Prompt, Result, Shown, Sly } from "./types";

/**
 * Кто что видит. Грязные деньги есть только в `me` у владельца; остальным их негде прочитать даже в сетевых ответах.
 * Исключения ровно два: сумма, найденная облавой, и итог партии.
 */

export type PublicPlayer = {
  id: number;
  name: string;
  piece: PieceId;
  color: number;
  bot: boolean;
  clean: number;
  worth: number;
  property: number;
  debt: number;
  at: number;
  broke: boolean;
  raided: number | null;
  cells: number[];
  seat: number;
  /** острова: отметки на площади до зарплаты; null в городе */
  stamps: number | null;
};

export type Scene =
  | { t: "none" }
  | { t: "auction"; cell: number; bid: number; by: number | null; until: number; left: number[] }
  | { t: "duel"; a: number; b: number; picker: number; stage: "pick" | "bet" | "play"; game: DuelGame | null; name: string; bets: number; until: number; counts: Record<number, number>; ready: number[]; stake: string; /** вопрос игры «На глаз»: ответа тут нет */ ask: string }
  | { t: "brawl"; game: string; pot: number; alive: number[]; ready: number[]; counts: Record<number, number>; ask: string }
  | { t: "races"; field: number[]; stage: "bet" | "half"; until: number; bets: { pid: number; stake: number; on: string }[]; ready: number[]; order: number[]; chances: number[] }
  | { t: "council"; until: number; laws: { title: string; text: string }[]; ready: number[] }
  | { t: "casino"; pid: number; game: CasinoGame | null; stage: string; name: string; until: number; by: number | null; bets: { pid: number; stake: number; on: string }[]; ready: number[]; level: number; pays: number; inside: number[]; /** в казино играют против крупье, поэтому карты открыты; у крупье видна одна (место −1) */ hands: Record<number, PlayingCard[]>; totals: Record<number, number> }
  | { t: "pay"; pid: number; amount: number; to: string; why: string }
  | { t: "fate"; pid: number; title: string; text: string };

export type PublicView = {
  v: number;
  now: number;
  code: string;
  phase: Game["phase"];
  mode: Mode;
  round: number;
  turn: number | null;
  /** сколько осталось до последнего круга; null в длинной партии */
  left: number | null;
  last: boolean;
  busy: number;
  players: PublicPlayer[];
  assets: Record<number, Asset & { rent: number; price: number; shut: boolean }>;
  wait: { ids: number[]; text: string };
  scene: Scene;
  log: Log[];
  claim: { id: number; c: string } | null;
  undo: boolean;
  /** сохранена и отложена */
  parked: boolean;
  /** какую карту рисовать: на телефонах та же, что на планшете */
  style: MapStyle;
  /** острова: куда показывает Дон, где дирижабль, накал вулкана */
  isles: Game["isles"] | null;
  /** короткая строка с действующей новостью */
  news: string | null;
  pigs: number[];
  jackpot: number;
  result: Result | null;
};

export type PhoneView = PublicView & {
  me: { id: number; name: string; clean: number; dirty: number; debt: number; worth: number; wash: number; broke: boolean; cards: string[]; perk: string; grit: number; mission: { text: string; pay: number; progress: string } | null; prompt: Prompt | null; book: Entry[]; errands: Errands | null; sly: Sly | null; /** карты на столе: свои, пока идёт раздача, и чем она кончилась */ table: Shown | null; /** кто с кого не берёт дань и сколько ещё кругов */ passes: { name: string; mine: boolean; left: number }[] } | null;
  /** половина сохранения: планшет хранит шифр, телефоны хранят ключ */
  key: string | null;
};

/** Что спрашивают в идущей игре: вопрос виден всем, ответ никому. */
function askOf(f: { game: string | null; quiz?: number; mix?: number[] }): string {
  if (f.quiz === undefined) return "";
  if (f.game === "guess") return QUIZ[f.quiz].text;
  if (f.game === "order") return `${ORDERS[f.quiz].title}: ${f.mix!.map((i) => ORDERS[f.quiz!].items[i]).join(", ")}`;
  return "";
}

function scene(g: Game): Scene {
  const f = g.stack.at(-1);
  if (g.phase !== "play" || !f) return { t: "none" };
  switch (f.t) {
    case "auction":
      return { t: "auction", cell: f.cell, bid: f.bid, by: f.by, until: f.until, left: waiting(g) };
    case "duel": {
      const ask = f.stage === "play" ? askOf(f) : "";
      return {
        t: "duel", a: f.a, b: f.b, picker: chooserOf(f), stage: f.stage, game: f.game, name: f.game ? DUEL_NAMES[f.game][0] : "", bets: Object.keys(f.bets).length, until: f.stage === "bet" ? f.until : 0,
        counts: Object.fromEntries(Object.entries(f.hands).map(([id, h]) => [id, h.cards.length])), ready: readyIn(f), ask,
        stake: f.reason.kind === "rent" ? `Дань $${f.reason.amount}: ноль или вдвое` : f.reason.kind === "steal" ? `На кону: ${CELLS[f.reason.cell].name}. ${f.wins ? "Одна победа есть, нужна ещё одна" : "Нужны две победы подряд"}` : `Долг $${f.reason.amount}: ноль или вдвое`,
      };
    }
    case "brawl":
      return { t: "brawl", game: f.game, pot: f.pot, alive: f.alive, ask: askOf(f), ready: readyIn(f), counts: Object.fromEntries(Object.entries(f.hands).map(([id, h]) => [id, h.cards.length])) };
    case "races":
      return { t: "races", field: f.field, stage: f.stage, until: f.until, bets: Object.entries(f.bets).map(([pid, b]) => ({ pid: Number(pid), stake: b.stake, on: b.on })), ready: Object.keys(f.picks).map(Number), order: f.order, chances: f.chances };
    case "council":
      // кто уже занёс конверт, видно всем; за что и сколько, узнают в конце
      return { t: "council", until: f.until, laws: f.laws.map((x) => ({ title: lawText(x), text: LAWS[x.id].text })), ready: [...Object.keys(f.bets).map(Number), ...f.out] };
    case "casino":
      return {
        t: "casino", pid: f.pid, game: f.game, stage: f.stage, name: f.game ? CASINO_GAMES[f.game][0] : "", until: f.stage === "bet" || f.stage === "throw" || f.stage === "play" ? f.until : 0, by: f.by ?? null,
        bets: Object.entries(f.bets).map(([pid, b]) => ({ pid: Number(pid), stake: b.stake, on: b.on })), ready: Object.keys(f.bets).map(Number).filter((id) => f.picks[id] || f.hands[id]?.done),
        level: f.level, pays: LIFT[f.level], inside: Object.keys(f.bets).map(Number).filter((id) => f.gone[id] === undefined),
        hands: Object.fromEntries(Object.entries(f.hands).map(([id, h]) => [id, id === "-1" ? h.cards.slice(0, 1) : h.cards])), totals: Object.fromEntries(Object.entries(f.hands).filter(([id]) => id !== "-1").map(([id, h]) => [id, total(h.cards)])),
      };
    case "fate": {
      const { title, text } = (f.deck === "events" ? EVENTS : ALLEY_EVENTS)[f.event];
      return { t: "fate", pid: f.pid, title, text };
    }
    case "pay":
      return { t: "pay", pid: f.pid, amount: f.amount, to: f.to === null ? "" : f.to === "each" ? "всем" : pl(g, f.to).name, why: f.why };
    case "rent":
      return { t: "pay", pid: f.pid, amount: f.amount, to: pl(g, g.assets[f.cell].owner!).name, why: `Дань: ${CELLS[f.cell].name}` };
    default:
      return { t: "none" };
  }
}

export function publicView(g: Game, now: number): PublicView {
  const ids = waiting(g);
  const turn = g.stack.find((f) => f.t === "turn");
  const first = ids.length ? promptFor(g, ids[0]) : null;
  return {
    v: g.v,
    now,
    code: g.code,
    phase: g.phase,
    mode: g.mode,
    round: g.round,
    turn: turn?.t === "turn" ? turn.pid : null,
    left: g.mode === "fast" ? Math.max(0, FAST_MS - g.elapsed) : null,
    last: g.lastRound || (g.mode === "fast" && g.elapsed >= FAST_MS),
    busy: g.busy,
    players: g.players.map((p, seat) => ({
      id: p.id, name: p.name, piece: p.piece, color: p.id, bot: p.bot, clean: p.clean, worth: worthOf(g, p), property: propertyOf(g, p.id), debt: p.debt, at: p.at, broke: p.broke, raided: p.raided, seat, stamps: p.stamps ?? null,
      cells: Object.keys(g.assets).map(Number).filter((c) => g.assets[c].owner === p.id),
    })),
    assets: Object.fromEntries(Object.entries(g.assets).map(([id, a]) => [id, { ...a, price: priceOf(g, Number(id)), rent: rentOf(g, Number(id)), shut: a.owner !== null && shut(g, Number(id)) }])),
    wait: { ids, text: ids.length > 1 ? "Ждём всех на телефонах" : first ? first.wait : "" },
    scene: scene(g),
    log: g.log,
    claim: g.claim ? { id: g.claim.id, c: g.claim.c } : null,
    undo: canUndo(g),
    parked: !!g.parked,
    style: g.style ?? "ring",
    isles: g.isles ?? null,
    news: g.news ? newsText(g, newsOf(g, g.news.id).short) : null,
    pigs: Object.keys(g.pigs).map(Number),
    jackpot: g.jackpot,
    result: g.result,
  };
}

export function phoneView(g: Game, id: number, tok: string, now: number): PhoneView {
  const view = publicView(g, now);
  const p = g.players.find((x) => x.id === id && x.tok === tok && !x.bot);
  if (!p) return { ...view, me: null, key: null };
  const mission = missionOf(g, p);
  return {
    ...view,
    key: g.key,
    me: { id, name: p.name, clean: p.clean, dirty: p.dirty, debt: p.debt, worth: worthOf(g, p), wash: washOf(g, id), broke: p.broke, cards: [...p.cards], grit: p.grit, perk: PIECES.find((x) => x.id === p.piece)?.perk ?? "", mission: mission && { text: mission.text, pay: mission.pay, progress: mission.progress }, prompt: promptFor(g, id), book: [...p.book].reverse(), errands: errandsFor(g, id), sly: slyFor(g, id), table: tableFor(g, id),
      passes: g.passes.filter((x) => (x.from === id || x.to === id) && x.until >= g.round).map((x) => ({ name: pl(g, x.from === id ? x.to : x.from).name, mine: x.from === id, left: x.until - g.round })) },
  };
}
