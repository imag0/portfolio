import { CASINO, CELLS, pointsOf, priceOf } from "./board";
import { MISSIONS, type MissionId } from "./content";
import { canTake, hasDistrict, on, pl, priceNow, rentOf, shut, waysOf, worthOf } from "./engine";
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
      if (prompt.rat && chance(nerve * 0.3)) return { a: "rat" };
      return prompt.affairs && chance(0.55) ? { a: "affairs" } : { a: "roll", v: 0.3 + rnd() * 0.7 };
    case "go": {
      const f = g.stack.at(-1);
      if (f?.t !== "choose") return { a: "choose", v: prompt.ways[0].id };
      const score = (cell: number) => {
        const c = CELLS[cell];
        const owner = g.assets[cell]?.owner ?? null;
        const pig = (g.pigs[cell] !== undefined && g.pigs[cell] !== pid ? -250 : 0) + (g.van?.at === cell ? g.van.cash * 0.6 : 0);
        if (c.kind === "point") {
          if (owner === null) return pig + (p.clean >= priceNow(g, p, cell) ? (wants(cell) ? 400 : 160) : 0);
          return pig + (owner === pid ? 20 : shut(g, cell) ? 0 : -rentOf(g, cell) + (canTake(g, p, cell) ? 260 : 0));
        }
        if (c.kind === "fbi") return pig - (on(g, "calm") ? 0 : p.dirty * 0.8);
        if (c.kind === "casino") return pig + (p.dirty > 300 ? 120 * nerve : 0);
        if (c.kind === "job") return pig + 100 * nerve;
        if (c.kind === "shark") return pig + (p.debt && p.dirty ? 80 : 0);
        return pig + 40;
      };
      const ways = waysOf(g, p, f.dice, f.loaded).map((w) => ({ id: w.id, value: score(w.cell) + (w.path.includes(0) ? 200 : 0) - w.cost + rnd() * 90 }));
      return { a: "choose", v: ways.sort((a, b) => b.value - a.value)[0].id };
    }
    case "build": {
      const plan: Record<number, number> = {};
      let left = p.clean - 250;
      // строим ровно: сперва самую отстающую точку
      for (let guard = 0; guard < 12; guard++) {
        const lot = prompt.lots.filter((x) => x.level + (plan[x.id] ?? 0) < x.max && x.cost <= left).sort((a, b) => a.level + (plan[a.id] ?? 0) - b.level - (plan[b.id] ?? 0) || b.cost - a.cost)[0];
        if (!lot) break;
        plan[lot.id] = (plan[lot.id] ?? 0) + 1;
        left -= lot.cost;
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
    case "fork":
      return { a: "choose", v: chance(0.45) ? "1" : "0" };
    case "pay": {
      if (prompt.extra?.some((o) => o.id === "blame")) return { a: "choose", v: "blame" };
      if (prompt.extra?.some((o) => o.id === "duel") && chance(nerve * 0.6 + (prompt.amount > 250 ? 0.25 : 0))) return { a: "choose", v: "duel" };
      return { a: "pay", v: prompt.dirty ? "dirty" : prompt.clean ? "clean" : "mix" };
    }
    case "cells": {
      const list = [...prompt.cells].sort((a, b) => priceOf(a.id) - priceOf(b.id));
      if (g.stack.at(-1)?.t === "pay") {
        // продаём то, что не собирает район
        const spare = list.find((c) => c.id !== CASINO && !hasDistrict(g, pid, c.district)) ?? list[0];
        return { a: "choose", v: String(spare.id) };
      }
      return { a: "choose", v: String(list[list.length - 1].id) };
    }
    case "deal": {
      // меняем одиночную точку на ту, что закрывает район; доплачиваем разницу
      for (const partner of prompt.partners) {
        const want = partner.cells.find((c) => c.id !== CASINO && pointsOf(c.district).filter((x) => g.assets[x].owner === pid).length === 2);
        if (!want) continue;
        const spare = prompt.mine.find((c) => c.id !== CASINO && c.district !== want.district && pointsOf(c.district).filter((x) => g.assets[x].owner === pid).length === 1);
        const gap = priceOf(want.id) * 1.6 - (spare ? priceOf(spare.id) : 0);
        const cash = Math.max(0, Math.round(gap / 50) * 50);
        if (cash <= p.clean - 200) return { a: "deal", v: { to: partner.id, give: { cells: spare ? [spare.id] : [], money: cash }, take: { cells: [want.id], money: 0 } } };
      }
      return { a: "back" };
    }
    case "offer": {
      const f = g.stack.at(-1);
      if (f?.t !== "dealwait" || !prompt.ok) return { a: "no" };
      const value = (cells: number[]) => cells.reduce((n, c) => n + priceOf(c) * (c !== CASINO && pointsOf(CELLS[c].district).filter((x) => g.assets[x].owner === pid).length >= 1 ? 1.4 : 1), 0);
      return { a: value(f.give.cells) + f.give.money > (value(f.take.cells) + f.take.money) * 1.15 ? "yes" : "no" };
    }
    case "cards":
      if (prompt.double && prompt.total >= 9 && prompt.total <= 11 && chance(nerve)) return { a: "double" };
      return { a: prompt.total < 16 || (prompt.total === 16 && chance(0.5)) ? "hit" : "stand" };
    case "tap":
      return { a: "score", v: 24 + Math.floor(rnd() * 16) };
    case "stop":
      return { a: "score", v: Math.floor(rnd() * rnd() * 600) };
    case "quick":
      return { a: "score", v: chance(0.06) ? 9999 : 260 + Math.floor(rnd() * 330) };
    case "rps":
      return { a: "choose", v: ["rock", "scissors", "paper"][Math.floor(rnd() * 3)] };
    case "ttt": {
      const free = [...prompt.board].flatMap((x, i) => (x === "." ? [i] : []));
      const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
      const finish = (mark: string) => free.find((i) => lines.some((l) => l.includes(i) && l.every((x) => x === i || prompt.board[x] === mark)));
      const foe = prompt.mark === "X" ? "O" : "X";
      return { a: "choose", v: String(finish(prompt.mark) ?? (chance(0.8) ? finish(foe) : undefined) ?? free[Math.floor(rnd() * free.length)]) };
    }
  }

  const f = g.stack.at(-1)!;
  switch (f.t) {
    case "mission": {
      const hard: Partial<Record<MissionId, number>> = { district: 3, build: 2 };
      return choose([...f.open[pid]].sort((a, b) => MISSIONS[b].pay / (hard[b] ?? 1) - MISSIONS[a].pay / (hard[a] ?? 1))[0]);
    }
    case "fresh":
      return choose("ok");
    case "trick":
      return choose(...["steal", "wreck", "fbi", "hang", "close", "shake", "tires", "pig", ...(chance(0.3) ? ["swap"] : [])].sort(() => rnd() - 0.5), "back");
    case "shaken":
      return choose(chance(nerve * 0.7) ? "duel" : "pay");
    case "affairs":
      return choose(...(chance(0.7) ? ["build"] : []), ...(chance(0.2 + nerve * 0.35) ? ["trick"] : []), ...(p.debt > 500 && chance(0.6) ? ["repay"] : []), ...(chance(0.5) ? ["deal"] : []), ...(chance(0.35) ? ["card"] : []), "back");
    case "buy":
      return choose(...(p.clean - priceNow(g, p, f.cell) >= (wants(f.cell) ? 0 : 300 * (1 - nerve)) ? ["buy"] : []), "auction");
    case "auction": {
      const limit = CELLS[f.cell].price * (wants(f.cell) ? 1.4 : 0.6 + nerve * 0.5);
      if (f.by !== null && f.bid > 200 && chance(0.3) && p.clean > f.bid + 200) return choose("outbid", "bid", "pass");
      return choose(...(f.bid + 100 <= limit && p.clean - f.bid - 100 >= 200 * (1 - nerve) ? ["bid"] : []), "pass");
    }
    case "rent":
      return choose(...(chance(0.7) ? ["blame"] : []), ...(chance(0.6) ? ["duel"] : []), "pay");
    case "pay":
      return choose(p.debt < 400 && chance(0.5) ? "loan" : "sell", "sell", "loan");
    case "duel":
      if (f.stage === "bet") return chance(0.6) ? choose(chance(0.5) ? String(f.a) : String(f.b)) : choose("pass");
      return prompt.kind === "choice" ? { a: "choose", v: prompt.options[Math.floor(rnd() * prompt.options.length)].id } : choose();
    case "brawl":
      return choose(chance(0.5) ? "heads" : "tails");
    case "casino":
      if (f.stage === "door") return choose(...(p.clean > 1200 && chance(0.5) ? ["own"] : []), ...(chance(0.5 + nerve / 2) ? ["play"] : []), "pass");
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
    case "takeover":
      return choose(...(chance(0.8) ? ["take"] : []), "pass");
    case "rat":
      return choose(...(p.dirty > 400 && chance(0.6) ? ["wash"] : []), ["dice", "pocket", "pocket", "peek"][Math.floor(rnd() * 4)]);
    case "ride":
      return choose(chance(0.35) ? "ride" : "stay");
    case "fbi":
      return choose(...(p.dirty > 300 ? ["bribe"] : []), "open");
    case "odd":
      return choose(chance(0.6) ? "work" : "luck");
    case "target": {
      const open = prompt.kind === "choice" ? prompt.options.map((o) => Number(o.id)) : [];
      const rich = g.players.filter((x) => open.includes(x.id)).sort((a, b) => worthOf(g, b) - worthOf(g, a));
      // напарника и чужую заначку выбираем наугад, подлянки шлём самому богатому
      const who = f.what === "mate" || f.what === "pocket" || f.what === "peek" ? rich[Math.floor(rnd() * rich.length)] : rich[0];
      return choose(...(who ? [String(who.id)] : []), "back");
    }
    case "note":
      return choose("ok");
    default:
      return choose();
  }
}
