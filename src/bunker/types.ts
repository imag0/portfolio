export type Mode = "family" | "adult";
export type Stat = "f" | "h" | "t" | "o" | "m";
export type Stats = Record<Stat, number>;

export const STATS: Stat[] = ["f", "h", "t", "o", "m"];
export const STAT_NAMES: Record<Stat, string> = { f: "Еда", h: "Здоровье", t: "Техника", o: "Порядок", m: "Дух" };

export const CARD_TYPES = ["profession", "age", "health", "hobby", "phobia", "baggage", "trait", "secret"] as const;
export type CardType = (typeof CARD_TYPES)[number];
export const CARD_NAMES: Record<CardType, string> = {
  profession: "Профессия",
  age: "Возраст",
  health: "Здоровье",
  hobby: "Хобби",
  phobia: "Фобия",
  baggage: "Багаж",
  trait: "Характер",
  secret: "Секрет",
};

export type Phase =
  | "lobby"
  | "catastrophe"
  | "bunker"
  /** утро: что сломалось сегодня */
  | "crisis"
  /** посты и мини-игры */
  | "work"
  | "result"
  /** тайный выбор на телефоне */
  | "night"
  /** что нашли утром */
  | "report"
  /** кого запереть */
  | "council"
  | "verdict"
  /** последний разговор перед капсулой */
  | "capsule"
  | "boarding"
  | "takeoff"
  | "finale";

export type OpenCard = { type: CardType; text: string };
export type Delta = Partial<Stats>;

/** Что видно всем: без закрытых карт, ночных выборов и чужих голосов. */
export type PublicPlayer = {
  id: number;
  name: string;
  cards: OpenCard[];
  hidden: number;
  done: boolean;
  post: Stat | null;
  stars: number | null;
  points: number | null;
  help: number;
  stash: number | null;
  jailed: boolean;
  immune: boolean;
  silent: boolean;
};

export type PublicView = {
  v: number;
  now: number;
  code: string;
  mode: Mode;
  days: number;
  phase: Phase;
  key: number;
  game: number;
  day: number;
  until: number;
  total: number;
  paused: boolean;
  seats: number;
  gauges: Stats;
  catastrophe: { title: string; text: string } | null;
  bunker: string;
  supplies: string[];
  crisis: { title: string; text: string; post: Stat; need: number; got: number } | null;
  result: { ok: boolean; text: string; delta: Delta } | null;
  collapses: { stat: Stat; text: string }[];
  report: { items: { text: string; delta: Delta }[]; spark: { text: string; delta: Delta } | null; news: { title: string; text: string; delta: Delta } | null; clue: string } | null;
  verdict: { id: number | null; guilty: boolean; tally: { id: number; n: number }[]; ballots: { from: number; to: number }[] | null } | null;
  leaving: { id: number; score: number }[];
  left: number[];
  feed: { n: number; text: string; who: number | null; kind: string }[];
  claim: { id: number; c: string } | null;
  step: number;
  story: { chronicle: string[]; nights: string[]; fates: { id: number; flies: boolean; text: string }[] } | null;
  players: PublicPlayer[];
};

export type MyCard = { type: CardType; text: string; open: boolean };

export type PlayerView = PublicView & {
  me: {
    id: number;
    name: string;
    cards: MyCard[];
    bonus: Stats;
    rested: boolean;
    ability: { title: string; rule: string; needsTarget: boolean; used: boolean; ready: boolean; why: string } | null;
    item: { text: string; delta: Delta; used: boolean; ready: boolean } | null;
    ready: boolean;
    post: Stat | null;
    stars: number | null;
    night: { kind: string; text: string; hint: string }[] | null;
    chosen: number | null;
    whisper: string;
    stash: number;
    vote: number | null;
    canVote: boolean;
    candidates: number[];
  } | null;
};
