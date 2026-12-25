import { CASINO, CELLS, pointsOf, priceOf } from "./board";
import { MISSIONS, type MissionId } from "./content";
import { hasDistrict, landings, on, pl, priceNow, rentOf, worthOf } from "./engine";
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
    case "throw":
      return { a: "throw", v: rnd() };
    case "fork":
      return { a: "choose", v: chance(0.45) ? "1" : "0" };
    case "pay":
      return { a: "pay", v: prompt.dirty ? "dirty" : prompt.clean ? "clean" : "mix" };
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
      return { a: prompt.total < 16 || (prompt.total === 16 && chance(0.5)) ? "hit" : "stand" };
    case "tap":
      return { a: "score", v: 24 + Math.floor(rnd() * 16) };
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
    case "choose": {
      const score = (cell: number) => {
        const c = CELLS[cell];
        const owner = g.assets[cell]?.owner ?? null;
        const pig = g.pigs[cell] !== undefined && g.pigs[cell] !== pid ? -250 : 0;
        if (c.kind === "point") {
          if (owner === null) return pig + (p.clean >= priceNow(g, p, cell) ? (wants(cell) ? 400 : 160) : 0);
          return pig + (owner === pid ? 20 : -rentOf(g, cell));
        }
        if (c.kind === "fbi") return pig - (on(g, "calm") ? 0 : p.dirty * 0.8);
        if (c.kind === "casino") return pig + (p.dirty > 300 ? 120 * nerve : 0);
        if (c.kind === "job") return pig + 100 * nerve;
        if (c.kind === "shark") return pig + (p.debt && p.dirty ? 80 : 0);
        return pig + 40;
      };
      const ways = landings(p, f.dice).map((l) => ({ id: String(l.sum), value: score(l.cell) + (l.path.includes(0) ? 200 : 0) + rnd() * 90 }));
      return choose(ways.sort((a, b) => b.value - a.value)[0].id);
    }
    case "mission": {
      const hard: Partial<Record<MissionId, number>> = { district: 3, build: 2 };
      return choose([...f.open[pid]].sort((a, b) => MISSIONS[b].pay / (hard[b] ?? 1) - MISSIONS[a].pay / (hard[a] ?? 1))[0]);
    }
    case "fresh":
      return choose("ok");
    case "trick":
      return choose("steal", "fbi", "shake", "pig", "back");
    case "shaken":
      return choose(chance(nerve * 0.7) ? "duel" : "pay");
    case "affairs":
      return choose(...(chance(0.7) ? ["build"] : []), ...(chance(0.2 + nerve * 0.35) ? ["trick"] : []), ...(p.debt > 500 && chance(0.6) ? ["repay"] : []), ...(chance(0.5) ? ["deal"] : []), "back");
    case "buy":
      return choose(...(p.clean - priceNow(g, p, f.cell) >= (wants(f.cell) ? 0 : 300 * (1 - nerve)) ? ["buy"] : []), "auction");
    case "auction": {
      const limit = CELLS[f.cell].price * (wants(f.cell) ? 1.4 : 0.6 + nerve * 0.5);
      if (f.by !== null && f.bid > 200 && chance(0.3) && p.clean > f.bid + 200) return choose("outbid", "bid", "pass");
      return choose(...(f.bid + 100 <= limit && p.clean - f.bid - 100 >= 200 * (1 - nerve) ? ["bid"] : []), "pass");
    }
    case "rent":
      return choose(chance(nerve * 0.6 + (f.amount > 250 ? 0.15 : 0)) ? "duel" : "pay");
    case "pay":
      return choose(p.debt < 400 && chance(0.5) ? "loan" : "sell", "sell", "loan");
    case "duel":
      if (f.stage === "bet") return chance(0.6) ? choose(chance(0.5) ? String(f.a) : String(f.b)) : choose("pass");
      return prompt.kind === "choice" ? { a: "choose", v: prompt.options[Math.floor(rnd() * prompt.options.length)].id } : choose();
    case "brawl":
      return choose(chance(0.5) ? "heads" : "tails");
    case "casino":
      if (f.stage === "door") return choose(...(p.clean > 1200 && chance(0.5) ? ["own"] : []), ...(chance(0.5 + nerve / 2) ? ["play"] : []), "pass");
      if (f.stage === "game") return choose(["roulette", "dice", "ochko"][Math.floor(rnd() * 3)]);
      if (f.stage === "stake") return choose(...(chance(nerve * 0.25) ? ["1000"] : chance(0.3) ? ["300"] : []), "100");
      if (f.stage === "bet") return prompt.kind === "choice" ? { a: "choose", v: prompt.options[Math.floor(rnd() * prompt.options.length)].id } : choose();
      return choose(chance(nerve * 0.7) ? "more" : "pass");
    case "races":
      return choose(...(chance(0.7) ? [String(Math.floor(rnd() * 4))] : []), "pass");
    case "shark":
      return choose(...(p.debt > 0 && p.dirty > 200 ? ["dirty"] : []), ...(p.debt === 0 && (p.clean < 300 || nerve > 0.75) && chance(0.6) ? ["loan"] : []), "pass");
    case "repay":
      return choose("dirty", ...(p.clean > p.debt + 400 ? ["clean"] : []), "back");
    case "job":
      return choose(worthOf(g, p) > 400 * (1 - nerve) && chance(nerve) ? "go" : "pass");
    case "ride":
      return choose(chance(0.35) ? "ride" : "stay");
    case "fbi":
      return choose(...(p.dirty > 300 ? ["bribe"] : []), "open");
    case "odd":
      return choose(chance(0.6) ? "work" : "luck");
    case "shake":
    case "sic": {
      const rich = g.players.filter((x) => x.id !== pid && !x.broke).sort((a, b) => worthOf(g, b) - worthOf(g, a))[0];
      return choose(String(rich?.id));
    }
    case "note":
      return choose("ok");
    default:
      return choose();
  }
}
