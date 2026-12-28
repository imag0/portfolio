import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { getCache } from "@vercel/functions";
import { LIVE, wake } from "./live";

/**
 * Хранилище семейных игр поверх Runtime Cache, встроенного в Vercel. Локально он сам заменяется памятью процесса.
 * Правило, на котором всё держится: у каждой записи один писатель. Партию пишет только планшет, ящик — только его телефон.
 *
 * Чтения не бесплатные: миллион в месяц на все проекты, и каждые начатые 8 КБ считаются отдельно. Поэтому
 *  — партия лежит сжатой и помещается в одну такую порцию;
 *  — планшет смотрит на звонок и перечитывает ящики, только когда кто-то ответил;
 *  — телефон довольствуется копией, которую этот же сервер прочитал только что.
 */

type Saved = { v: number; code: string; host: string; touched: number };
type Names = { prefix: string; ttl: number; game: string; box: string; claim: string };
type Mail<B, C> = { bell: string | null; rang: number; read: number; boxes: Map<number, B | null>; claim: C | null; asked: boolean };

/** Звонок и ящик расходятся по серверам не мгновенно, поэтому через секунду после звонка смотрим ещё раз. */
const ECHO = 1000;
/** А на случай потерянного звонка ящики проверяем и просто так. */
const PATROL = 5000;
const ROOMS = 200;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/**
 * На Vercel сжимаем изо всех сил: лишние 40 мс на запись дешевле второй порции на каждом чтении.
 * На своём сервере чтения бесплатные, а процессор один на всех: лёгкое сжатие в 70 раз быстрее.
 */
const options = { params: { [constants.BROTLI_PARAM_QUALITY]: LIVE ? 4 : 11 } };
export const pack = (value: unknown) => brotliCompressSync(JSON.stringify(value), options).toString("base64");
/** Записи до сжатия лежат обычными объектами, их читаем как есть. */
export const unpack = <T>(stored: unknown): T | null => (typeof stored === "string" ? (JSON.parse(brotliDecompressSync(Buffer.from(stored, "base64")).toString()) as T) : ((stored as T | undefined) ?? null));

function remember<T>(map: Map<string, T>, code: string, value: T) {
  map.delete(code);
  map.set(code, value);
  if (map.size > ROOMS) map.delete(map.keys().next().value!);
}

export function openTable<G extends Saved, B, C>(names: Names) {
  const all = ((globalThis as { __tables?: Record<string, unknown> }).__tables ??= {});
  const near = (all[names.prefix] ??= { games: new Map(), peeks: new Map(), boxes: new Map(), mail: new Map() }) as {
    games: Map<string, G>;
    peeks: Map<string, { game: G; at: number }>;
    boxes: Map<string, Map<number, B>>;
    mail: Map<string, Mail<B, C>>;
  };
  const key = (code: string, part?: string | number) => (part === undefined ? `${names.prefix}:${code}` : `${names.prefix}:${code}:${part}`);
  const get = async <T>(k: string) => ((await getCache().get(k)) as T | null | undefined) ?? null;

  async function read(code: string): Promise<G | null> {
    const at = Date.now();
    const stored = unpack<G>(await get(key(code)));
    // Копия в памяти выручает, если кэш вытеснил запись или отдал её чуть устаревшей.
    const local = near.games.get(code);
    const mine = local && Date.now() - local.touched <= names.ttl * 1000 && (!stored || (local.host === stored.host && local.v > stored.v)) ? local : null;
    const game = mine ? structuredClone(mine) : stored;
    if (game) remember(near.peeks, code, { game: structuredClone(game), at });
    return game;
  }

  /**
   * Кэш может разок не ответить или отдать прошлую версию, поэтому промах и устаревшую запись перечитываем.
   * atLeast — версия, которую спрашивающий уже видел. maxAge — насколько старая копия его устроит, в миллисекундах.
   */
  async function load(code: string, atLeast = 0, maxAge = 0): Promise<G | null> {
    const peek = near.peeks.get(code);
    // свой сервер один, и всё записанное прошло через эту память: она всегда свежая
    if (peek && (LIVE || Date.now() - peek.at < maxAge) && peek.game.v >= atLeast) return structuredClone(peek.game);
    let best: G | null = null;
    for (const wait of [0, 120, 300]) {
      if (wait) await pause(wait);
      const game = await read(code);
      if (game && (!best || game.v > best.v)) best = game;
      if (best && best.v >= atLeast) return best;
    }
    return best;
  }

  async function save(game: G) {
    const copy = structuredClone(game);
    remember(near.games, game.code, copy);
    await getCache().set(key(game.code), pack(game), { ttl: names.ttl, name: names.game });
    remember(near.peeks, game.code, { game: copy, at: Date.now() });
    wake(key(game.code));
  }

  const loadBox = async (code: string, id: number): Promise<B | null> => (await get<B>(key(code, id))) ?? near.boxes.get(code)?.get(id) ?? null;

  async function loadBoxes(code: string, ids: number[]): Promise<Map<number, B>> {
    const boxes = await Promise.all(ids.map((id) => loadBox(code, id)));
    return new Map(ids.flatMap((id, i) => (boxes[i] ? [[id, boxes[i]] as [number, B]] : [])));
  }

  /** Сначала письмо, потом звонок: кто услышал звонок, тот найдёт и письмо. */
  async function ring(code: string) {
    near.mail.delete(code);
    await getCache().set(key(code, "bell"), Math.random().toString(36).slice(2), { ttl: names.ttl, name: `${names.prefix}-bell` });
    wake(key(code));
  }

  async function saveBox(code: string, id: number, box: B) {
    const mine = near.boxes.get(code) ?? new Map<number, B>();
    remember(near.boxes, code, mine.set(id, box));
    await getCache().set(key(code, id), box, { ttl: names.ttl, name: names.box });
    await ring(code);
  }

  /** Одна запись на партию: просьба пустить другой телефон. Если просят двое сразу, второй телефон просто попросит ещё раз. */
  const loadClaim = (code: string) => get<C>(key(code, "claim"));
  async function saveClaim(code: string, claim: C) {
    await getCache().set(key(code, "claim"), claim, { ttl: 120, name: names.claim });
    await ring(code);
  }

  /** Вся почта для планшета: ящики этих игроков и просьба пустить другой телефон. */
  async function loadMail(code: string, ids: number[], withClaim: boolean): Promise<{ boxes: Map<number, B>; claim: C | null }> {
    const bell = await get<string>(key(code, "bell"));
    const now = Date.now();
    const old = near.mail.get(code);
    const quiet = old && old.bell === bell;
    // звонка нет вовсе: ещё никто не отвечал или кэш молчит, полагаться на него нельзя
    const rest = quiet && bell && old.read - old.rang >= ECHO ? PATROL : ECHO;
    let mail = old;
    if (!old || !quiet || now - old.read >= rest || (withClaim && !old.asked) || ids.some((id) => !old.boxes.has(id))) {
      const [boxes, claim] = await Promise.all([loadBoxes(code, ids), withClaim ? loadClaim(code) : null]);
      mail = { bell, rang: quiet ? old.rang : now, read: now, boxes: new Map(ids.map((id) => [id, boxes.get(id) ?? null])), claim, asked: withClaim };
      remember(near.mail, code, mail);
    }
    return { boxes: new Map(ids.flatMap((id) => (mail!.boxes.get(id) ? [[id, structuredClone(mail!.boxes.get(id)!)] as [number, B]] : []))), claim: withClaim ? structuredClone(mail!.claim) : null };
  }

  return { load, save, loadBox, loadBoxes, saveBox, loadClaim, saveClaim, loadMail };
}
