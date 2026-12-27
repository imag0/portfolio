import { CELLS, cellsOf, pointsOf } from "./board";
import { MISSIONS, type MissionId } from "./content";
import { hasDistrict, pl, priceNow, priceOf, rentOf, worthOf } from "./engine";
import { QUIZ } from "./quiz";
import type { Action, Game, Prompt, Rng } from "./types";

/** «Подсадной»: осторожный, но живой соперник. Он же играет в симуляциях и вместо отошедшего игрока. */
export function botAction(g: Game, pid: number, prompt: Prompt, rnd: Rng): Action {
  const p = pl(g, pid);
  const chance = (x: number) => rnd() < x;
  /** Характер по месту за столом: от скупого до безбашенного. */
  const nerve = [0.35, 0.95, 0.6, 0.8][pid % 4];
  const pick = (...ids: string[]) => {
    if (prompt.kind !== "choice") return "";
    return ids.find((id) => prompt.options.some((o) => o.id === id)) ?? prompt.options[prompt.options.length - 1].id;
  };
  const choose = (...ids: string[]): Action => ({ a: "choose", v: pick(...ids) });
  const wants = (cell: number) => {
    const mates = pointsOf(CELLS[cell].district).filter((c) => c !== cell);
    return mates.some((c) => g.assets[c].owner === pid) || mates.every((c) => g.assets[c].owner !== null);
  };

  switch (prompt.kind) {
    case "roll":
      return prompt.affairs && chance(0.55) ? { a: "affairs" } : { a: "roll", v: 0.3 + rnd() * 0.7 };
    case "build": {
      const plan: Record<number, number> = {};
      let left = p.clean - 250;
      // строим ровно: сперва самую отстающую точку
      for (let guard = 0; guard < 12; guard++) {
        const lot = prompt.lots.filter((x) => x.costs[plan[x.id] ?? 0] <= left).sort((a, b) => a.level + (plan[a.id] ?? 0) - b.level - (plan[b.id] ?? 0) || b.costs[0] - a.costs[0])[0];
        if (!lot) break;
        left -= lot.costs[plan[lot.id] ?? 0];
        plan[lot.id] = (plan[lot.id] ?? 0) + 1;
      }
      return Object.keys(plan).length ? { a: "build", v: plan } : { a: "back" };
    }
    case "bet": {
      const council = g.stack.at(-1);
      if (council?.t === "council") {
        // за что голосовать, подсадной прикидывает по своему карману
        const rank = [...g.players].filter((x) => !x.broke).sort((a, b) => worthOf(g, b) - worthOf(g, a)).findIndex((x) => x.id === pid);
        const good = council.laws.map(({ id, district }) => {
          if (id === "fest") return pointsOf(district).reduce((n, c) => n + (g.assets[c].owner === pid ? 2 : g.assets[c].owner === null ? 0 : -1), 0);
          if (id === "robin") return rank === 0 ? -4 : rank === g.players.length - 1 ? 4 : 0;
          if (id === "floors") return pointsOf(0).length && Object.values(g.assets).some((a) => a.owner === pid && a.level) ? -3 : 2;
          if (id === "amnesty") return p.debt > 0 ? 3 : -1;
          if (id === "purge") return p.dirty > 300 ? -4 : 1;
          return 1;
        });
        const on = good[0] === good[1] ? Math.floor(rnd() * 2) : good[0] > good[1] ? 0 : 1;
        const care = Math.abs(good[0] - good[1]);
        const stake = Math.max(...prompt.stakes.filter((x) => x <= p.dirty * 0.4 && x <= (care > 3 ? 300 : 100) && (x === 0 || chance(nerve))));
        return { a: "bet", v: { stake: Number.isFinite(stake) ? stake : 0, on: String(on) } };
      }
      if (p.dirty < 100 || !chance(0.35 + nerve / 2)) return { a: "pass" };
      const stake = p.dirty >= 1000 && chance(nerve * 0.2) ? 1000 : p.dirty >= 300 && chance(0.35) ? 300 : 100;
      return { a: "bet", v: { stake, on: prompt.spots[Math.floor(rnd() * prompt.spots.length)].id } };
    }
    case "throw":
      return { a: "throw", v: rnd() };
    case "pay": {
      if (prompt.extra?.some((o) => o.id === "blame")) return { a: "choose", v: "blame" };
      if (prompt.extra?.some((o) => o.id === "duel") && chance(nerve * 0.6 + (prompt.amount > 250 ? 0.25 : 0))) return { a: "choose", v: "duel" };
      return { a: "pay", v: prompt.dirty ? "dirty" : prompt.clean ? "clean" : "mix" };
    }
    case "cells": {
      const list = [...prompt.cells].sort((a, b) => priceOf(g, a.id) - priceOf(g, b.id));
      if (["pay", "selloff"].includes(g.stack.at(-1)?.t ?? "")) {
        // продаём то, что не собирает район
        const spare = list.find((c) => !hasDistrict(g, pid, c.district)) ?? list[0];
        return { a: "choose", v: String(spare.id) };
      }
      return { a: "choose", v: String(list[list.length - 1].id) };
    }
    case "deal": {
      // просят добавить: докидываем, если не жалко, иначе расходимся
      if (prompt.draft) {
        const { to, give, take } = prompt.draft;
        const cash = give.money + 150;
        return cash <= p.clean - 200 && chance(0.4 + nerve / 2) ? { a: "deal", v: { to, give: { ...give, money: cash, pass: true }, take } } : { a: "back" };
      }
      // меняем одиночную точку на ту, что закрывает район; доплачиваем разницу
      for (const partner of prompt.partners) {
        const want = partner.cells.find((c) => pointsOf(c.district).filter((x) => g.assets[x].owner === pid).length === 2);
        if (!want) continue;
        // если есть чем закрыть район партнёру, это лучшая монета
        const lone = prompt.mine.filter((c) => c.district !== want.district && pointsOf(c.district).filter((x) => g.assets[x].owner === pid).length === 1);
        const spare = lone.find((c) => pointsOf(c.district).some((x) => g.assets[x].owner === partner.id)) ?? lone[0];
        const gap = priceOf(g, want.id) * 1.6 - (spare ? priceOf(g, spare.id) : 0);
        const cash = Math.max(0, Math.round(gap / 50) * 50);
        if (cash <= p.clean - 200) return { a: "deal", v: { to: partner.id, give: { cells: spare ? [spare.id] : [], money: cash, pass: chance(0.5) }, take: { cells: [want.id], money: 0 } } };
      }
      return { a: "back" };
    }
    case "offer": {
      const f = g.stack.at(-1);
      if (f?.t !== "dealwait" || !prompt.ok) return { a: "no" };
      const held = (c: number) => pointsOf(CELLS[c].district).filter((x) => x !== c && g.assets[x].owner === pid).length;
      // третья точка района дороже второй, вторая дороже одинокой
      const value = (cells: number[]) => cells.reduce((n, c) => n + priceOf(g, c) * [1, 1.4, 2.2][held(c)], 0);
      const pass = (owner: number) => 0.6 * Object.keys(g.assets).map(Number).filter((c) => g.assets[c].owner === owner).reduce((n, c) => n + rentOf(g, c), 0);
      const get = value(f.give.cells) + f.give.money + (f.give.pass ? pass(f.from) : 0);
      const lose = value(f.take.cells) + f.take.money + (f.take.pass ? pass(pid) : 0);
      if (get >= lose) return { a: "yes" };
      return prompt.more && get >= lose * 0.65 ? { a: "more" } : { a: "no" };
    }
    case "cards":
      if (prompt.double && prompt.total >= 9 && prompt.total <= 11 && chance(nerve)) return { a: "double" };
      return { a: prompt.total < 17 ? "hit" : "stand" };
    case "guess": {
      // подсадной знает жизнь примерно: промахивается, но не из космоса
      const f = g.stack.at(-1);
      const truth = f && "quiz" in f && f.quiz !== undefined ? QUIZ[f.quiz].answer : (prompt.min + prompt.max) / 2;
      const guess = truth + (rnd() + rnd() - 1) * (prompt.max - prompt.min) * 0.35;
      return { a: "guess", v: Math.min(prompt.max, Math.max(prompt.min, Math.round(guess))) };
    }
    case "order": {
      // помнит порядок не твёрдо: иногда путает соседей
      const f = g.stack.at(-1);
      const mix = f && "mix" in f && f.mix ? f.mix : prompt.items.map((_, i) => i);
      const at = mix.map((_, i) => i).sort((a, b) => mix[a] - mix[b]);
      for (let i = 0; i + 1 < at.length; i++) if (chance(0.3)) [at[i], at[i + 1]] = [at[i + 1], at[i]];
      return { a: "order", v: at };
    }
    case "rps":
      return { a: "choose", v: ["rock", "scissors", "paper"][Math.floor(rnd() * 3)] };
  }

  const f = g.stack.at(-1)!;
  switch (f.t) {
    case "mission": {
      const hard: Partial<Record<MissionId, number>> = { district: 3, build: 2 };
      return choose([...f.open[pid]].sort((a, b) => MISSIONS[b].pay / (hard[b] ?? 1) - MISSIONS[a].pay / (hard[a] ?? 1))[0]);
    }
    case "fresh":
      return choose("ok");
    case "shaken":
      return choose(chance(nerve * 0.7) ? "duel" : "pay");
    case "affairs":
      return choose(...(p.dirty > 300 && chance(0.7) ? ["don"] : []), ...(chance(0.7) ? ["build"] : []), ...(p.debt > 500 && chance(0.6) ? ["repay"] : []), ...(chance(0.5) ? ["deal"] : []), "back");
    case "buy":
      return choose(...(p.clean - priceNow(g, p, f.cell) >= (wants(f.cell) ? 0 : 300 * (1 - nerve)) ? ["buy"] : []), "auction");
    case "auction": {
      const limit = priceOf(g, f.cell) * (wants(f.cell) ? 1.4 : 0.6 + nerve * 0.5);
      if (f.by !== null && f.bid > 200 && chance(0.3) && p.clean > f.bid + 200) return choose("outbid", "bid", "pass");
      return choose(...(f.bid + 100 <= limit && p.clean - f.bid - 100 >= 200 * (1 - nerve) ? ["bid"] : []), "pass");
    }
    case "rent":
      return choose(...(chance(0.7) ? ["blame"] : []), ...(chance(0.6) ? ["duel"] : []), "pay");
    case "pay":
      return choose(p.debt < 400 && chance(0.5) ? "loan" : "sell", "sell", "loan");
    case "duel":
      if (f.stage === "bet") return chance(0.6) ? choose(chance(0.5) ? String(f.a) : String(f.b)) : choose("pass");
      if (f.stage === "play" && f.game === "safes") return choose((f.loot?.[pid]?.sum ?? 0) >= 350 + nerve * 200 ? "stop" : "open");
      return prompt.kind === "choice" ? { a: "choose", v: prompt.options[Math.floor(rnd() * prompt.options.length)].id } : choose();
    case "brawl":
      if (f.game === "safes") return choose((f.loot?.[pid]?.sum ?? 0) >= 350 + nerve * 200 ? "stop" : "open");
      return choose(chance(0.5) ? "heads" : "tails");
    case "casino":
      if (f.stage === "door") return choose(...(chance(0.5 + nerve / 2) ? ["play"] : []), "pass");
      if (f.stage === "game") return choose(["roulette", "dice", "ochko", "lift"][Math.floor(rnd() * 4)]);
      if (f.stage === "play") return choose(chance(0.3 + f.level * 0.12) ? "exit" : "up");
      return choose(chance(nerve * 0.7) ? "more" : "pass");
    case "races":
      return choose(chance(0.45) ? "hold" : ["sell", "whip", "banana"][Math.floor(rnd() * 3)], "hold");
    case "shark":
      return choose(...(p.debt > 0 && p.dirty > 200 ? ["dirty"] : []), ...(p.debt === 0 && (p.clean < 300 || nerve > 0.75) && chance(0.6) ? ["loan"] : []), "pass");
    case "repay":
      return choose("dirty", ...(p.clean > p.debt + 400 ? ["clean"] : []), "back");
    case "job":
      if (worthOf(g, p) <= 400 * (1 - nerve) || !chance(nerve + 0.1)) return choose("pass");
      return choose(...(chance(0.45) ? ["crew"] : []), "go");
    case "crew":
      return f.stage === "ask" ? choose(chance(0.4 + nerve / 2) ? "yes" : "no") : choose(chance(0.25 + nerve * 0.35) ? "grab" : "share");
    case "robbed": {
      const who = prompt.kind === "choice" ? prompt.options.filter((o) => o.id !== "pass") : [];
      return who.length && chance(nerve * 0.7) ? { a: "choose", v: who[Math.floor(rnd() * who.length)].id } : choose("pass");
    }
    case "fate": {
      // чаще первая дорога: она смелее; если просят денег, а их нет, вторая
      const ways = prompt.kind === "choice" ? prompt.options : [];
      return { a: "choose", v: ways[chance(0.35 + nerve * 0.4) ? 0 : ways.length - 1].id };
    }
    case "guide": {
      // туда, где меньше чужого
      const foreign = (isle: number) => cellsOf(isle).filter((c) => g.assets[c] && g.assets[c].owner !== null && g.assets[c].owner !== pid).length;
      return { a: "choose", v: String([0, 1, 2, 3].sort((a, b) => foreign(a) - foreign(b))[0]) };
    }
    case "takeover":
      return choose(...(chance(0.8) ? ["take"] : []), "pass");
    case "fbi":
      return choose(...(p.dirty > 300 ? ["bribe"] : []), "open");
    case "odd":
      return choose(chance(0.6) ? "work" : "luck");
    case "target": {
      const open = prompt.kind === "choice" ? prompt.options.map((o) => Number(o.id)) : [];
      const rich = g.players.filter((x) => open.includes(x.id)).sort((a, b) => worthOf(g, b) - worthOf(g, a));
      // напарника выбираем наугад, дань переводим на самого богатого
      const who = f.what === "mate" ? rich[Math.floor(rnd() * rich.length)] : rich[0];
      return choose(...(who ? [String(who.id)] : []), "back");
    }
    case "note":
      return choose("ok");
    default:
      return choose();
  }
}
