import * as adultPeople from "./content/adult-people";
import * as adultThings from "./content/adult-things";
import * as familyPeople from "./content/family-people";
import * as familyThings from "./content/family-things";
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

export type Pool = {
  cards: Record<CardType, Card[]>;
  abilities: Ability[];
  events: GameEvent[];
  catastrophes: Catastrophe[];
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

export const POOLS: Record<Mode, Pool> = {
  family: {
    cards: pick(familyPeople, familyThings),
    abilities: abilities(familyThings.ability),
    events: sharedEvents,
    catastrophes: sharedCatastrophes,
  },
  adult: {
    cards: pick(adultPeople, adultThings),
    abilities: abilities(adultThings.ability),
    events: [...sharedEvents, ...events(world.eventsAdult)],
    catastrophes: [...sharedCatastrophes, ...catastrophes(world.catastrophesAdult)],
  },
};

export const BUNKERS = cards(world.bunkers);
export const SUPPLIES = cards(world.supplies);

const LOST: Card = { text: "Ничего: чемодан уехал без хозяина", d: { m: -1 }, flags: [] };

export const cardOf = (mode: Mode, type: CardType, index: number): Card => (index < 0 ? LOST : POOLS[mode].cards[type][index]);
