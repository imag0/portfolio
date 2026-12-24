import * as adultPeople from "./content/adult-people";
import * as adultThings from "./content/adult-things";
import * as familyPeople from "./content/family-people";
import * as familyThings from "./content/family-things";
import * as days from "./content/days";
import * as world from "./content/world";
import type { CardType, Mode, Stat, Stats } from "./types";

export type Card = { text: string; d: Partial<Stats>; flags: string[] };
export type Ability = { title: string; effect: string; arg: string };
export type GameEvent = { title: string; text: string; d: Partial<Stats>; effect: string; arg: string };
export type Catastrophe = { title: string; text: string; need: Partial<Stats>; after: string };

const lines = (block: string) => block.trim().split("\n").filter(Boolean);

function tags(source: string) {
  const d: Partial<Stats> = {};
  const flags: string[] = [];
  for (const tag of source.trim().split(/\s+/).filter(Boolean)) {
    const stat = /^([fhtom])([+-]?\d)$/.exec(tag);
    if (stat) d[stat[1] as Stat] = Number(stat[2]);
    else flags.push(tag);
  }
  return { d, flags };
}

function cards(block: string): Card[] {
  return lines(block).map((line) => {
    const cut = line.lastIndexOf("|");
    return { text: line.slice(0, cut).trim(), ...tags(line.slice(cut + 1)) };
  });
}

function effect(source: string) {
  const [name, arg = ""] = source.trim().split(/:(.*)/);
  return { effect: name, arg };
}

const abilities = (block: string): Ability[] =>
  lines(block).map((line) => {
    const cut = line.lastIndexOf("|");
    return { title: line.slice(0, cut).trim(), ...effect(line.slice(cut + 1)) };
  });

const events = (block: string): GameEvent[] =>
  lines(block).map((line) => {
    const [title, text, d, special] = line.split("|");
    return { title, text, d: tags(d).d, ...effect(special ?? "") };
  });

const catastrophes = (block: string): Catastrophe[] =>
  lines(block).map((line) => {
    const [title, text, need, after] = line.split("|");
    return { title, text, need: tags(need).d, after };
  });

export type NightKind = "steal" | "help" | "risk" | "rest" | "spy";
export type NightChoice = { kind: NightKind; stat: Stat | null; button: string; report: string; fail: string };

const nights = (kind: NightKind, block: string): NightChoice[] =>
  lines(block).map((line) => {
    const parts = line.split("|");
    const stat = kind === "rest" || kind === "spy" ? null : (parts.shift() as Stat);
    return { kind, stat, button: parts[0], report: parts[1], fail: parts[2] ?? "" };
  });

export type Pool = {
  cards: Record<CardType, Card[]>;
  abilities: Ability[];
  events: GameEvent[];
  catastrophes: Catastrophe[];
  /** события, которые бьют по бункеру: из них получается кризис дня */
  crises: number[];
  /** всё остальное: новости утра */
  news: number[];
  nights: NightChoice[];
};

type Texts<T> = { [K in keyof T]: string };
const pick = (people: Texts<typeof familyPeople>, things: Texts<typeof familyThings>): Record<CardType, Card[]> => ({
  profession: cards(people.profession),
  age: cards(people.age),
  health: cards(people.health),
  hobby: cards(things.hobby),
  phobia: cards(things.phobia),
  baggage: cards(things.baggage),
  trait: cards(things.trait),
  secret: cards(things.secret),
});

const sharedEvents = events(world.events);
const sharedCatastrophes = catastrophes(world.catastrophes);

const total = (event: GameEvent) => Object.values(event.d).reduce((n, x) => n + x, 0);
const isCrisis = (event: GameEvent) => !event.effect && total(event) < 0 && !event.text.includes("{");
/** Новости: добрые события и те, что меняют карты. Особые правила голосований остались способностям. */
const isNews = (event: GameEvent) => (!event.effect && total(event) >= 0) || ["expose", "new", "swap", "lose"].includes(event.effect);
const split = (list: GameEvent[]) => ({
  events: list,
  crises: list.flatMap((event, i) => (isCrisis(event) ? [i] : [])),
  news: list.flatMap((event, i) => (isNews(event) ? [i] : [])),
});
const familyNights = [
  ...nights("steal", days.steal),
  ...nights("help", days.help),
  ...nights("risk", days.risk),
  ...nights("rest", days.rest),
  ...nights("spy", days.spy),
];
const adultNights = [...familyNights, ...nights("steal", days.stealAdult), ...nights("help", days.helpAdult), ...nights("risk", days.riskAdult)];

export const POOLS: Record<Mode, Pool> = {
  family: {
    cards: pick(familyPeople, familyThings),
    abilities: abilities(familyThings.ability),
    ...split(sharedEvents),
    nights: familyNights,
    catastrophes: sharedCatastrophes,
  },
  adult: {
    cards: pick(adultPeople, adultThings),
    abilities: abilities(adultThings.ability),
    ...split([...sharedEvents, ...events(world.eventsAdult)]),
    nights: adultNights,
    catastrophes: [...sharedCatastrophes, ...catastrophes(world.catastrophesAdult)],
  },
};

export const BUNKERS = cards(world.bunkers);
export const SUPPLIES = cards(world.supplies);

const LOST: Card = { text: "Ничего: чемодан уехал без хозяина", d: { m: -1 }, flags: [] };

export const cardOf = (mode: Mode, type: CardType, index: number): Card => (index < 0 ? LOST : POOLS[mode].cards[type][index]);
