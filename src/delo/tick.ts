import { botAction } from "./bot";
import { act, addBot, addPlayer, createGame, errand, isErrand, sly, upgrade, expire, finishGame, fits, log, pace, pl, promptFor, settle, startGame, waiting } from "./engine";
import type { Action, Claim, Game, Mode, Rng } from "./types";
import type { PieceId } from "./content";
import { boardOf } from "./board";
import type { MapStyle } from "./hill";

/** Один шаг времени. Партию меняет только он, а вызывает его только планшет: у записи один писатель, гонок нет. */

/** side — дело на стороне или тайное: у него своё место, чтобы ответ на вопрос его не затёр. */
export type Inbox = { tok: string; j?: string; name: string; piece?: PieceId; leave?: boolean; move?: { key: string } & Action; side?: { key: string } & Action };

export type HostAction =
  | { do: "start"; mode: Mode }
  | { do: "bot" }
  | { do: "kick"; id: number }
  | { do: "finish" }
  | { do: "decide"; id: number }
  | { do: "undo" }
  | { do: "claim"; c: string; ok: boolean }
  | { do: "map"; style: MapStyle }
  | { do: "again" }
  | { do: "save" | "resume" };

/** Чьи ящики сейчас стоит читать. */
export const listening = (g: Game): number[] => (g.phase === "lobby" ? [0, 1, 2, 3] : g.players.filter((p) => !p.bot && (!p.broke || promptFor(g, p.id))).map((p) => p.id));

export function tick(g: Game, boxes: Map<number, Inbox>, now: number, action: HostAction | null, rnd: Rng, claim: Claim | null = null): boolean {
  const before = JSON.stringify({ ...g, lastTick: 0, elapsed: 0 });
  if (g.parked || action?.do === "save") {
    if (g.parked ? !action || action.do === "save" : g.phase !== "play") return false;
    g.parked = !g.parked;
    if (g.parked) {
      g.lastTick = now;
      g.v++;
      g.touched = now;
      return true;
    }
  }
  // планшет был закрыт: время на ставки всё это время стояло, иначе торги кончились бы, не успев открыться
  const gap = now - g.lastTick;
  if (g.phase === "play" && (gap > 25_000 || action?.do === "resume")) for (const f of g.stack) if ("until" in f && f.until) f.until += gap;
  // время партии сохраняется вместе с ней, поэтому шаг длиннее этого означает, что планшет закрывали
  const dt = Math.min(25_000, Math.max(0, now - g.lastTick));
  g.lastTick = now;
  if (g.phase === "play") g.elapsed += dt * pace.k;

  const wanted = claim && now - claim.at < 45_000 && !g.settled?.includes(claim.c) ? g.players.find((p) => p.id === claim.id && !p.bot) : undefined;
  g.claim = g.phase !== "lobby" && wanted && wanted.tok !== claim!.tok ? claim : null;

  if (action) host(g, action, rnd);

  if (g.phase === "lobby") {
    for (const [id, box] of boxes) {
      if (g.banned.includes(box.j ?? box.tok)) continue;
      const seat = g.players.find((p) => p.id === id);
      if (seat && seat.tok === box.tok) {
        if (box.leave) g.players = g.players.filter((p) => p !== seat);
        else if (box.piece && box.piece !== seat.piece && !g.players.some((p) => p.piece === box.piece)) seat.piece = box.piece;
      } else if (!seat && !box.leave) addPlayer(g, { id, tok: box.tok, j: box.j, name: box.name, piece: box.piece });
    }
  } else if (g.phase === "play") {
    /** Дела на стороне от тех, кто и правда сидит на этом месте. */
    const sides = [...boxes].flatMap(([id, box]) => (box.side && g.players.some((p) => p.id === id && !p.bot && p.tok === box.tok) ? [[id, box.side] as const] : []));
    // тайные дела раньше ответов: грузик в кубики кладут до броска
    for (const [id, move] of sides) if (move.a === "sly" && sly(g, id, move, rnd)) settle(g, rnd);
    for (const id of waiting(g)) {
      const box = boxes.get(id);
      const p = pl(g, id);
      // ключ вопроса меняется после каждого ответа, поэтому второе нажатие ни к чему не подходит
      if (box?.move && box.tok === p.tok && fits(g, id, box.move)) act(g, id, { a: box.move.a, v: box.move.v }, rnd);
    }
    // дела на стороне после ходов: на того, кто уже решил, куда идёт, засада не действует
    for (const [id, move] of sides) if (isErrand(move.a)) errand(g, id, move);
    expire(g, now, rnd);
    // партию из старой версии могли открыть на вопросе, которого больше нет
    if (!waiting(g).length) settle(g, rnd);
    if (now >= g.busy + 700 / pace.k) {
      const bot = waiting(g).find((id) => pl(g, id).bot);
      if (bot !== undefined) act(g, bot, botAction(g, bot, promptFor(g, bot)!, rnd), rnd);
    }
  }

  if (g.phase === "play" && g.stack.at(-1)?.t !== "note") snapshot(g);

  const after = JSON.stringify({ ...g, lastTick: 0, elapsed: 0 });
  if (after === before && !(g.phase === "play" && dt >= 15_000)) return false;
  g.v++;
  g.touched = now;
  return true;
}

/** Когда партии снова понадобится пульс, если никто ничего не нажмёт. */
export function nextBeat(g: Game, now: number): number {
  if (g.phase !== "play" || g.parked) return Infinity;
  const times = [g.busy, g.lastTick + 15_000];
  if (waiting(g).some((id) => pl(g, id).bot)) times.push(g.busy + 700 / pace.k);
  for (const f of g.stack) if ("until" in f && f.until) times.push(f.until, f.until + 1500);
  // запас на всё, что решает время, но здесь не перечислено
  return Math.min(now + 1000, ...times.filter((t) => t > now));
}

function host(g: Game, action: HostAction, rnd: Rng) {
  switch (action.do) {
    case "start":
      g.mode = action.mode;
      return startGame(g, rnd);
    case "bot":
      return g.phase === "lobby" ? addBot(g) : undefined;
    case "kick": {
      const p = g.players.find((x) => x.id === action.id);
      if (g.phase !== "lobby" || !p) return;
      if (!p.bot) g.banned.push(p.j ?? p.tok);
      g.players = g.players.filter((x) => x !== p);
      return;
    }
    case "map": {
      // кольцо и склон — один город, их меняют и посреди партии; другую доску выбирают только до начала
      const same = boardOf(g) === boardOf(action);
      if (!same && g.phase !== "lobby") return;
      g.style = action.style;
      for (const p of same ? [] : g.players) p.at = boardOf(g).home;
      return;
    }
    case "undo":
      return undo(g);
    case "finish":
      return g.phase === "play" ? finishGame(g) : undefined;
    case "decide": {
      const prompt = promptFor(g, action.id);
      if (prompt) act(g, action.id, botAction(g, action.id, prompt, rnd), rnd);
      return;
    }
    case "claim": {
      const claim = g.claim;
      if (!claim || claim.c !== action.c) return;
      if (action.ok) pl(g, claim.id).tok = claim.tok;
      g.settled = [...(g.settled ?? []), claim.c].slice(-20);
      g.claim = null;
      return;
    }
    case "again": {
      if (g.phase !== "final") return;
      const old = g.players;
      const fresh = createGame(g.code, g.host, g.session, g.key, g.lastTick, g.style);
      Object.assign(g, fresh, { v: g.v, step: g.step + 1, logN: g.logN });
      for (const p of old) addPlayer(g, { id: p.id, tok: p.tok, j: p.j, name: p.name, piece: p.piece, bot: p.bot });
    }
  }
}

/** Снимок в начале каждого хода; хранится три последних. */
function snapshot(g: Game) {
  // поверх начала хода уже может лежать подлянка, до неё ещё никто не дотронулся
  const f = g.stack[0];
  if (f?.t !== "turn" || f.stage !== "start") return;
  const last = g.saved.at(-1);
  if (last && (JSON.parse(last) as Game).turnNo === g.turnNo) return;
  g.saved = [...g.saved, JSON.stringify({ ...g, saved: [], log: [] })].slice(-3);
}

/** Есть ли куда отматывать. */
export const canUndo = (g: Game) => g.phase === "play" && g.saved.length > (g.stack.at(-1)?.t === "turn" ? 1 : 0);

/**
 * Отмена ошибки. Посреди хода возвращает к его началу, в начале хода — к началу предыдущего.
 * Номера вопросов только растут, поэтому старые ответы с телефонов не сработают повторно.
 */
function undo(g: Game) {
  if (!canUndo(g)) return;
  if (g.stack.at(-1)?.t === "turn") g.saved = g.saved.slice(0, -1);
  const old = upgrade(JSON.parse(g.saved.at(-1)!) as Game);
  const tokens = new Map(g.players.map((p) => [p.id, p.tok]));
  Object.assign(g, old, { v: g.v, session: g.session, step: g.step + 1, elapsed: g.elapsed, lastTick: g.lastTick, busy: g.lastTick, log: g.log, logN: g.logN, saved: g.saved, claim: g.claim, settled: g.settled, touched: g.touched, style: g.style });
  // телефон мог перезайти после снимка
  for (const p of g.players) p.tok = tokens.get(p.id) ?? p.tok;
  for (const f of g.stack) f.n = ++g.step;
  log(g, "undo", null, `Отмотали назад. Ходит ${pl(g, g.stack[0].t === "turn" ? g.stack[0].pid : 0).name}`, {}, 1500);
}
