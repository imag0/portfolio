import { botAction } from "../../src/delo/bot";
import { act, addPlayer, asideFor, createGame, guess, expire, pl, promptFor, shuffle, startGame, waiting } from "../../src/delo/engine";
import { PIECES } from "../../src/delo/content";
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

export function newGame(players: number, rnd: Rng, mode: "fast" | "long" = "fast"): Game {
  const g = createGame("12345", "h", "s", "k", 0);
  const pieces = shuffle(PIECES.map((p) => p.id), rnd);
  for (let i = 0; i < players; i++) addPlayer(g, { id: i, tok: `t${i}`, name: `Игрок ${i + 1}`, piece: pieces[i] });
  g.mode = mode;
  startGame(g, rnd);
  return g;
}

export type Report = { game: Game; steps: number; minutes: number; brokeAt: number[]; ok: boolean };

export function simulate(seed: number, players: number, check?: (g: Game) => void, maxSteps = 20000): Report {
  const rnd = seeded(seed);
  const g = newGame(players, rnd);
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
    const prompt = promptFor(g, id)!;
    // пока один выбирает ход, остальные гадают: кто-то всегда, кто-то через раз
    for (const p of g.players) {
      const aside = asideFor(g, p.id);
      if (aside?.picked === null && rnd() < 0.7) guess(g, p.id, { key: aside.key, a: "guess", v: aside.ways[Math.floor(rnd() * aside.ways.length)].cell });
    }
    if (!act(g, id, botAction(g, id, prompt, rnd), rnd) && !expire(g, now, rnd)) throw new Error(`ответ не подошёл: ${prompt.kind} «${prompt.title}» ${JSON.stringify(g.stack.at(-1))}`);
    if (g.players.reduce((n, p) => n + p.stats.broke, 0) > before) brokeAt.push(g.elapsed / 60000);
    check?.(g);
  }
  void pl;
  return { game: g, steps, minutes: g.elapsed / 60000, brokeAt, ok: g.phase === "final" };
}
