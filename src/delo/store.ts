import { getCache } from "@vercel/functions";
import { upgrade } from "./engine";
import type { Inbox } from "./tick";
import type { Claim, Game } from "./types";

/**
 * Хранилище без настройки: Runtime Cache, встроенный в Vercel. Локально он сам заменяется памятью процесса.
 * Правило, на котором всё держится: у каждой записи один писатель. Партию пишет только планшет, ящик — только его телефон.
 */

/** Месяц: партию можно отложить и доиграть на следующем семейном ужине. */
const TTL = 30 * 24 * 3600;
const memory = ((globalThis as { __delo?: Map<string, Game> }).__delo ??= new Map<string, Game>());
const gameKey = (code: string) => `delo:${code}`;
const boxKey = (code: string, id: number) => `delo:${code}:${id}`;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Кэш может разок не ответить или отдать прошлую версию, поэтому промах и устаревшую запись перечитываем.
 * atLeast — версия, которую спрашивающий уже видел.
 */
export async function loadGame(code: string, atLeast = 0): Promise<Game | null> {
  let best: Game | null = null;
  for (const wait of [0, 120, 300]) {
    if (wait) await pause(wait);
    const game = await readGame(code);
    if (game && (!best || game.v > best.v)) best = game;
    if (best && best.v >= atLeast) return upgrade(best);
  }
  return best && upgrade(best);
}

async function readGame(code: string): Promise<Game | null> {
  const stored = ((await getCache().get(gameKey(code))) as Game | null | undefined) ?? null;
  // Копия в памяти выручает, если кэш вытеснил запись или отдал её чуть устаревшей.
  const local = memory.get(code);
  if (!local || Date.now() - local.touched > TTL * 1000) return stored;
  if (!stored) return structuredClone(local);
  return local.host === stored.host && local.v > stored.v ? structuredClone(local) : stored;
}

export async function saveGame(game: Game) {
  memory.set(game.code, structuredClone(game));
  if (memory.size > 200) memory.delete(memory.keys().next().value!);
  await getCache().set(gameKey(game.code), game, { ttl: TTL, name: "delo-game" });
}

export async function loadBox(code: string, id: number): Promise<Inbox | null> {
  return ((await getCache().get(boxKey(code, id))) as Inbox | null | undefined) ?? null;
}

export async function loadBoxes(code: string, ids: number[]): Promise<Map<number, Inbox>> {
  const boxes = await Promise.all(ids.map((id) => loadBox(code, id)));
  return new Map(ids.flatMap((id, i) => (boxes[i] ? [[id, boxes[i]] as [number, Inbox]] : [])));
}

export const saveBox = (code: string, id: number, box: Inbox) => getCache().set(boxKey(code, id), box, { ttl: TTL, name: "delo-inbox" });

/** Одна запись на партию: просьба пустить другой телефон. Если просят двое сразу, второй телефон просто попросит ещё раз. */
export const loadClaim = async (code: string) => ((await getCache().get(`delo:${code}:claim`)) as Claim | null | undefined) ?? null;
export const saveClaim = (code: string, claim: Claim) => getCache().set(`delo:${code}:claim`, claim, { ttl: 120, name: "delo-claim" });

/** Ключ от запечатанной копии: телефон кладёт его сюда, если партия пропала из кэша. */
export const loadKeys = async (code: string) => ((await getCache().get(`delo:${code}:key`)) as string | null | undefined) ?? null;
export const saveKeyFor = (code: string, key: string) => getCache().set(`delo:${code}:key`, key, { ttl: 600, name: "delo-key" });
