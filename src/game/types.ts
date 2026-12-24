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
  | "reveal"
  | "pick"
  | "event"
  | "discuss"
  | "vote"
  | "tie"
  | "defend"
  | "revote"
  | "ghost"
  | "lot"
  | "exile"
  | "finale";

export type Story = {
  day: string[];
  month: string[];
  end: string[];
  verdict: { kind: "triumph" | "ok" | "loss" | "one" | "dead"; title: string; text: string };
  bars: { stat: Stat; value: number; why: string[] }[];
  fates: { id: number; alive: boolean; text: string }[];
  outside: { id: number; text: string }[];
};

export type OpenCard = { type: CardType; text: string };

/** Что видно всем: без закрытых карт и без чужих голосов. */
export type PublicPlayer = {
  id: number;
  name: string;
  alive: boolean;
  cards: OpenCard[];
  hidden: number;
  done: boolean;
  immune: boolean;
  silent: boolean;
  usedAbility: boolean;
};

export type PublicView = {
  v: number;
  now: number;
  code: string;
  mode: Mode;
  minutes: number;
  phase: Phase;
  key: number;
  game: number;
  round: number;
  rounds: number;
  until: number;
  total: number;
  paused: boolean;
  places: number;
  months: number;
  catastrophe: { title: string; text: string } | null;
  bunker: string;
  supplies: string[];
  event: { title: string; text: string; delta: Partial<Stats>; note: string; cancelled: boolean } | null;
  tied: number[];
  speaker: number | null;
  tally: { id: number; n: number }[];
  ballots: { from: number; to: number }[] | null;
  out: { id: number; how: "vote" | "ghost" | "lot" } | null;
  feed: { n: number; text: string; who: number | null; kind: string }[];
  claim: { id: number; c: string } | null;
  step: number;
  story: Story | null;
  players: PublicPlayer[];
};

export type MyCard = { type: CardType; text: string; open: boolean };

export type PlayerView = PublicView & {
  me: {
    id: number;
    name: string;
    alive: boolean;
    cards: MyCard[];
    ability: { title: string; rule: string; needsTarget: boolean; used: boolean; ready: boolean; why: string } | null;
    revealed: boolean;
    vote: number | null;
    pick: number | null;
    canVote: boolean;
    candidates: number[];
    options: { id: number; title: string; text: string }[] | null;
  } | null;
};
