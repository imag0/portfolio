import { getCache } from "@vercel/functions";
import type { Claim, Inbox, Room } from "./engine";

/**
 * Хранилище без настройки: Runtime Cache, встроенный в Vercel. Локально он сам заменяется памятью процесса.
 * Правило, на котором всё держится: у каждой записи один писатель. Комнату пишет только планшет, ящик — только его телефон.
 */

const TTL = 6 * 3600;
const memory = ((globalThis as { __bunker2?: Map<string, Room> }).__bunker2 ??= new Map<string, Room>());
const roomKey = (code: string) => `bunker2:${code}`;
const boxKey = (code: string, id: number) => `bunker2:${code}:${id}`;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Кэш может разок не ответить или отдать прошлую версию, поэтому промах и устаревшую запись перечитываем.
 * atLeast — версия, которую спрашивающий уже видел.
 */
export async function loadRoom(code: string, atLeast = 0): Promise<Room | null> {
  let best: Room | null = null;
  for (const wait of [0, 120, 300]) {
    if (wait) await pause(wait);
    const room = await readRoom(code);
    if (room && (!best || room.v > best.v)) best = room;
    if (best && best.v >= atLeast) return best;
  }
  return best;
}

async function readRoom(code: string): Promise<Room | null> {
  const stored = ((await getCache().get(roomKey(code))) as Room | null | undefined) ?? null;
  // Копия в памяти выручает, если кэш вытеснил запись или отдал её чуть устаревшей.
  const local = memory.get(code);
  if (!local || Date.now() - local.touched > TTL * 1000) return stored;
  if (!stored) return structuredClone(local);
  return local.host === stored.host && local.v > stored.v ? structuredClone(local) : stored;
}

export async function saveRoom(room: Room) {
  memory.set(room.code, structuredClone(room));
  if (memory.size > 200) memory.delete(memory.keys().next().value!);
  await getCache().set(roomKey(room.code), room, { ttl: TTL, name: "bunker-room" });
}

export async function loadBox(code: string, id: number): Promise<Inbox | null> {
  return ((await getCache().get(boxKey(code, id))) as Inbox | null | undefined) ?? null;
}

export async function loadBoxes(code: string, ids: number[]): Promise<Map<number, Inbox>> {
  const boxes = await Promise.all(ids.map((id) => loadBox(code, id)));
  return new Map(ids.flatMap((id, i) => (boxes[i] ? [[id, boxes[i]] as [number, Inbox]] : [])));
}

export const saveBox = (code: string, id: number, box: Inbox) => getCache().set(boxKey(code, id), box, { ttl: TTL, name: "bunker-inbox" });

/** Одна запись на комнату: просьба вернуть персонажа. Если просят двое сразу, второй телефон просто попросит ещё раз. */
export const loadClaim = async (code: string) => ((await getCache().get(`bunker2:${code}:claim`)) as Claim | null | undefined) ?? null;
export const saveClaim = (code: string, claim: Claim) => getCache().set(`bunker2:${code}:claim`, claim, { ttl: 120, name: "bunker-claim" });
