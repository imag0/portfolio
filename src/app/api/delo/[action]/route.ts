import { randomBytes, randomInt } from "node:crypto";
import { CLOUD_CODES, OWN_CODES } from "@/lib/home";
import { beat, HOLD, inLane, LIVE, nap } from "@/lib/live";
import { NextRequest, NextResponse } from "next/server";
import { PIECES, type PieceId } from "@/delo/content";
import { MAX_PLAYERS, cleanName, createGame, errandsFor, slyFor, fits, isErrand, pace, promptFor } from "@/delo/engine";
import { hash, newKey, seal, unseal } from "@/delo/seal";
import { loadBox, loadBoxes, loadClaim, loadGame, loadKeys, loadMail, saveBox, saveClaim, saveGame, saveKeyFor } from "@/delo/store";
import { listening, nextBeat, tick, type HostAction, type Inbox } from "@/delo/tick";
import type { MapStyle } from "@/delo/hill";
import type { Game } from "@/delo/types";
import { phoneView, publicView } from "@/delo/view";

/** Своему серверу и Vercel достались разные коды, чтобы телефон знал, куда идти. */
const CODES = process.env.GAMES_HOME === "own" ? OWN_CODES : CLOUD_CODES;

export const dynamic = "force-dynamic";

// только для автотеста: npm run test:e2e
pace.k = Math.max(1, Number(process.env.DELO_SPEED) || 1);

type Body = Record<string, unknown>;

/** live: сервер сам держит вопрос до новостей, спрашивать по таймеру не надо. */
const reply = (data: object, status = 200) => NextResponse.json(LIVE && status === 200 ? { ...data, live: true } : data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status = 400) => reply({ error }, status);
const rnd = () => randomInt(2 ** 40) / 2 ** 40;
const text = (value: unknown, max = 64) => (typeof value === "string" ? value.slice(0, max) : "");
const whole = (value: unknown) => (Number.isInteger(value) ? (value as number) : -1);
const style = (value: unknown): MapStyle => (value === "hill" || value === "isles" ? value : "ring");
const piece = (value: unknown): PieceId | undefined => PIECES.find((p) => p.id === value)?.id;

// Простая защита от случайного спама партиями с одного адреса.
const created = new Map<string, number[]>();
function tooMany(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  const recent = (created.get(ip) ?? []).filter((at) => Date.now() - at < 600_000);
  created.set(ip, [...recent, Date.now()]);
  if (created.size > 500) created.clear();
  return recent.length >= 20;
}

/** Планшет вместе с картинкой получает свежую запечатанную копию. */
const forTablet = (g: Game, now: number) => reply({ ...publicView(g, now), seal: seal(g) });

async function create(body: Body, request: NextRequest) {
  const token = text(body.token);
  if (token.length < 16) return fail("bad");
  if (tooMany(request)) return fail("slow", 429);
  for (let i = 0; i < 6; i++) {
    const code = String(randomInt(CODES[0], CODES[1]));
    if (await loadGame(code)) continue; // код уже занят
    const g = createGame(code, hash(token), "new", newKey(), Date.now(), style(body.style));
    await saveGame(g);
    return forTablet(g, Date.now());
  }
  return fail("slow", 503);
}

function hostAction(value: unknown): HostAction | null {
  if (!value || typeof value !== "object") return null;
  const a = value as Body;
  if (a.do === "start") return { do: "start", mode: a.mode === "long" ? "long" : "fast" };
  if (a.do === "bot" || a.do === "finish" || a.do === "undo" || a.do === "again" || a.do === "save" || a.do === "resume") return { do: a.do };
  if (a.do === "kick" || a.do === "decide") return { do: a.do, id: whole(a.id) };
  if (a.do === "map") return { do: "map", style: style(a.style) };
  if (a.do === "claim") return { do: "claim", c: text(a.c), ok: a.ok === true };
  return null;
}

/** Сколько спрашивающий готов ждать новостей. */
const patience = (body: Body) => (LIVE ? Math.min(HOLD, Math.max(0, whole(body.wait))) : 0);
const beatOf = (code: string) => `delo:${code}`;

/** Пульс за пульсом, пока не появится что показать. На Vercel терпения нет, и пульс ровно один. */
async function pulses(body: Body, code: string, since: number, signal: AbortSignal) {
  const end = Date.now() + (body.action ? 0 : patience(body));
  for (;;) {
    const seen = beat(beatOf(code));
    const step = await inLane(beatOf(code), async () => {
      const g = await loadGame(code, since);
      return g ? pulse(body, g) : fail("room", 404);
    });
    if (step instanceof Response) return step;
    const now = Date.now();
    if (now >= end || signal.aborted) return reply({ same: true, now });
    await nap(beatOf(code), seen, Math.min(end, step.next + 2) - now, signal);
    // планшет ушёл, не дождавшись: без него партия стоит
    if (signal.aborted) return reply({ same: true, now: Date.now() });
  }
}

/** Телефон ждёт партию новее той, что уже видел. */
async function glance(body: Body, code: string, since: number, signal: AbortSignal) {
  const end = Date.now() + patience(body);
  for (;;) {
    const seen = beat(beatOf(code));
    // телефону, который только смотрит, хватит копии секундной давности: её освежает пульс планшета
    const g = await loadGame(code, since, 900);
    if (!g) return fail("room", 404);
    const now = Date.now();
    if (g.v > since) return reply(phoneView(g, whole(body.id), hash(text(body.token)), now));
    if (now >= end || signal.aborted) return reply({ same: true, now });
    await nap(beatOf(code), seen, end - now, signal);
  }
}

/** Единственное место, где партия меняется: пульс планшета. Нечего показать — говорит, когда заглянуть снова. */
async function pulse(body: Body, g: Game): Promise<Response | { next: number }> {
  if (hash(text(body.token)) !== g.host) return fail("host", 403);
  // Кэш всё ещё отдаёт прошлое: шаг от старой версии стёр бы чужие ходы. Планшет повторит запрос.
  if (g.v < whole(body.since) && body.force !== true) return fail("stale", 503);
  const session = text(body.session);
  let changed = false;
  if (session !== g.session) {
    if (body.take !== true || !session) return fail("moved", 409);
    g.session = session;
    g.v++;
    changed = true;
  }
  const { boxes, claim } = await loadMail(g.code, listening(g), g.phase !== "lobby");
  const now = Date.now();
  changed = tick(g, boxes, now, hostAction(body.action), rnd, claim) || changed;
  if (changed) await saveGame(g);
  return g.v === body.since ? { next: nextBeat(g, now) } : forTablet(g, now);
}

async function join(body: Body, g: Game) {
  const raw = text(body.token);
  const name = cleanName(body.name);
  if (raw.length < 16) return fail("bad");
  const tok = hash(raw);
  const seat = g.players.find((p) => p.tok === tok && !p.bot);
  if (seat && !name) return reply({ id: seat.id });
  if (g.phase !== "lobby") return seat ? reply({ id: seat.id }) : fail("started", 409);
  if (!name) return fail("name");
  const want = piece(body.piece);
  if (seat) {
    await saveBox(g.code, seat.id, { tok, j: seat.j, name, piece: want });
    return reply({ id: seat.id });
  }
  const j = randomBytes(6).toString("base64url");
  for (let attempt = 0; attempt < 4; attempt++) {
    const all = Array.from({ length: MAX_PLAYERS }, (_, i) => i);
    const boxes = await loadBoxes(g.code, all);
    const mine = all.find((id) => boxes.get(id)?.j === j);
    const taken = (id: number) => {
      const box = boxes.get(id);
      return g.players.some((p) => p.id === id) || (!!box && box.tok !== tok && !box.leave && !g.banned.includes(box.j ?? box.tok));
    };
    const free = all.filter((id) => !taken(id));
    const id = mine ?? free[Math.floor(rnd() * free.length)];
    if (id === undefined) return fail("full", 409);
    await saveBox(g.code, id, { tok, j, name, piece: want });
    // Двое могли выбрать одно место одновременно: проверяем, что осталась наша запись.
    // На своём сервере рассаживаем по одному, спорить не с кем.
    if (LIVE) return reply({ id });
    await new Promise((done) => setTimeout(done, 150 + rnd() * 250));
    if ((await loadBox(g.code, id))?.j === j) return reply({ id });
  }
  return fail("slow", 503);
}

/** Другой телефон просит пустить его вместо старого. Решает планшет, иначе чужую заначку мог бы увидеть любой. */
async function claimSeat(body: Body, g: Game) {
  const raw = text(body.token);
  const c = text(body.claim);
  if (raw.length < 16 || !c) return fail("bad");
  const tok = hash(raw);
  const seat = g.players.find((p) => p.tok === tok && !p.bot);
  if (seat) return reply({ id: seat.id });
  const id = whole(body.id);
  if (g.phase === "lobby" || !g.players.some((p) => p.id === id && !p.bot)) return fail("lobby", 409);
  if (g.settled?.includes(c)) return fail("refused", 403);
  const now = Date.now();
  const current = await loadClaim(g.code);
  const busy = current && current.c !== c && now - current.at < 20_000 && !g.settled?.includes(current.c);
  if (!busy && (current?.c !== c || now - current.at > 12_000)) await saveClaim(g.code, { id, tok, c, at: now });
  return reply({ wait: true });
}

/** Телефон кладёт ответ в свой ящик. Деньги тут не двигаются: их посчитает пульс планшета. */
async function act(body: Body, g: Game) {
  const id = whole(body.id);
  const tok = hash(text(body.token));
  const seat = g.players.find((p) => p.id === id && p.tok === tok && !p.bot);
  if (!seat) return fail("seat", 403);
  const box: Inbox = { tok, j: seat.j, name: seat.name, piece: seat.piece };
  if (body.a === "leave" || body.a === "piece") {
    if (g.phase !== "lobby") return fail("late", 409);
    await saveBox(g.code, id, body.a === "leave" ? { ...box, leave: true } : { ...box, piece: piece(body.v) ?? seat.piece });
    return reply({ ok: true });
  }
  const move = { key: text(body.key), a: text(body.a, 12), v: body.v };
  const side = move.a === "sly" || isErrand(move.a);
  if (move.a === "sly") {
    if (slyFor(g, id)?.key !== move.key) return fail("late", 409);
  } else if (side) {
    const errands = errandsFor(g, id);
    // дошла очередь, пока играл: пусть решит планшет
    if (errands && errands.key !== move.key) return fail("late", 409);
  } else if (!promptFor(g, id) || !fits(g, id, move)) return fail("late", 409);
  // в ящике два места, и новое не затирает соседнее
  const old = await loadBox(g.code, id);
  const kept = old?.tok === tok ? { move: old.move, side: old.side } : {};
  await saveBox(g.code, id, { ...box, ...kept, [side ? "side" : "move"]: move });
  return reply({ ok: true });
}

/** Партия пропала из кэша: собираем её из копии на планшете и ключа с любого телефона. */
async function restore(body: Body, code: string) {
  const key = await loadKeys(code);
  const g = key ? unseal(text(body.seal, 60_000), key) : null;
  if (!g || g.code !== code || g.host !== hash(text(body.token))) return fail("key", 409);
  const now = Date.now();
  g.lastTick = now;
  g.busy = Math.min(g.busy, now);
  g.v += 5;
  await saveGame(g);
  return reply({ ok: true });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  let body: Body;
  try {
    const raw = await request.text();
    if (raw.length > (action === "restore" ? 80_000 : 3000)) return fail("bad", 413);
    body = JSON.parse(raw) as Body;
    if (!body || typeof body !== "object") return fail("bad");
  } catch {
    return fail("bad");
  }

  try {
    if (action === "create") return await create(body, request);
    const code = text(body.code, 5);
    if (!/^\d{5}$/.test(code)) return fail("room", 404);
    const since = Math.max(0, whole(body.since));
    if (action === "tick") return await pulses(body, code, since, request.signal);
    if (action === "state") return await glance(body, code, since, request.signal);
    if (action === "join" && LIVE) return await inLane(beatOf(code), async () => {
      const g = await loadGame(code);
      return g ? join(body, g) : fail("room", 404);
    });
    const g = await loadGame(code, since);
    if (!g) {
      if (action === "restore") return await restore(body, code);
      if (action === "key" && /^[\w-]{40,50}$/.test(text(body.key))) {
        await saveKeyFor(code, text(body.key));
        return reply({ ok: true });
      }
      return fail("room", 404);
    }
    if (action === "restore" || action === "key") return reply({ ok: true });
    if (action === "join") return await join(body, g);
    if (action === "claim") return await claimSeat(body, g);
    if (action === "act") return await act(body, g);
    return fail("bad", 404);
  } catch (error) {
    console.error("delo", action, error);
    return fail("server", 500);
  }
}
