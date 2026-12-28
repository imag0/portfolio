import { getCache } from "@vercel/functions";
import { openTable } from "@/lib/table";
import { upgrade } from "./engine";
import type { Inbox } from "./tick";
import type { Claim, Game } from "./types";

/** Месяц: партию можно отложить и доиграть на следующем семейном ужине. */
const TTL = 30 * 24 * 3600;
const table = openTable<Game, Inbox, Claim>({ prefix: "delo", ttl: TTL, game: "delo-game", box: "delo-inbox", claim: "delo-claim" });

export const { save: saveGame, loadBox, loadBoxes, saveBox, loadClaim, saveClaim, loadMail } = table;

export async function loadGame(code: string, atLeast = 0, maxAge = 0): Promise<Game | null> {
  const game = await table.load(code, atLeast, maxAge);
  return game && upgrade(game);
}

/** Ключ от запечатанной копии: телефон кладёт его сюда, если партия пропала из кэша. */
export const loadKeys = async (code: string) => ((await getCache().get(`delo:${code}:key`)) as string | null | undefined) ?? null;
export const saveKeyFor = (code: string, key: string) => getCache().set(`delo:${code}:key`, key, { ttl: 600, name: "delo-key" });
