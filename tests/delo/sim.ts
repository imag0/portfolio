import { botAction } from "../../src/delo/bot";
import { act, addPlayer, botSly, createGame, errand, errandsFor, expire, pl, promptFor, settle, shuffle, startGame, waiting } from "../../src/delo/engine";
import { PIECES } from "../../src/delo/content";
import type { MapStyle } from "../../src/delo/hill";
import type { Game, Rng } from "../../src/delo/types";

/** Быстрая партия без экранов: часы идут так, как шли бы за столом. */
export const seeded = (seed: number): Rng => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Сколько человек думает над одним экраном. */
export const THINK_MS = 4500;

export function newGame(players: number, rnd: Rng, mode: "fast" | "long" = "fast", style?: MapStyle): Game {
  const g = createGame("12345", "h", "s", "k", 0, style);
  const pieces = shuffle(PIECES.map((p) => p.id), rnd);
  for (let i = 0; i < players; i++) addPlayer(g, { id: i, tok: `t${i}`, name: `Игрок ${i + 1}`, piece: pieces[i] });
  g.mode = mode;
  startGame(g, rnd);
  return g;
}

export type Report = { game: Game; steps: number; minutes: number; brokeAt: number[]; ok: boolean };

export function simulate(seed: number, players: number, check?: (g: Game) => void, maxSteps = 20000, style?: MapStyle): Report {
  const rnd = seeded(seed);
  const g = newGame(players, rnd, "fast", style);
  const brokeAt: number[] = [];
  let steps = 0;
  while (g.phase === "play" && steps < maxSteps) {
    steps++;
    const ids = waiting(g);
    if (!ids.length) throw new Error(`никого не ждут: ${JSON.stringify(g.stack.at(-1))}`);
    const now = Math.max(g.busy, g.lastTick) + THINK_MS;
    g.elapsed += now - g.lastTick;
    g.lastTick = now;
    const before = g.players.reduce((n, p) => n + p.stats.broke, 0);
    const id = ids[Math.floor(rnd() * ids.length)];
    // пока один думает, остальные заняты: кто подрабатывает, кто ставит засаду, кто строит
    for (const p of g.players) {
      const list = errandsFor(g, p.id);
      if (!list || rnd() > 0.12) continue;
      const lot = list.lots.find((l) => l.costs[0] <= list.clean);
      if (lot && rnd() < 0.5) errand(g, p.id, { key: list.key, a: "raise", v: { [lot.id]: 1 } });
      else if (list.free && list.spots.length && rnd() < 0.5) errand(g, p.id, { key: list.key, a: "ambush", v: list.spots[Math.floor(rnd() * list.spots.length)].id });
      else if (list.free) errand(g, p.id, { key: list.key, a: "errand", v: list.job.game === "safe" ? 1 + Math.floor(rnd() * 5) : Number(rnd() < 0.7) });
    }
    // и пакостят с телефона, в свой ход и в чужой
    for (const p of g.players) if (rnd() < 0.08) {
      botSly(g, p, rnd);
      settle(g, rnd);
    }
    if (g.phase !== "play") break;
    if (!promptFor(g, id)) continue;
    const prompt = promptFor(g, id)!;
    if (!act(g, id, botAction(g, id, prompt, rnd), rnd) && !expire(g, now, rnd)) throw new Error(`ответ не подошёл: ${prompt.kind} «${prompt.title}» ${JSON.stringify(g.stack.at(-1))}`);
    if (g.players.reduce((n, p) => n + p.stats.broke, 0) > before) brokeAt.push(g.elapsed / 60000);
    check?.(g);
  }
  void pl;
  return { game: g, steps, minutes: g.elapsed / 60000, brokeAt, ok: g.phase === "final" };
}
