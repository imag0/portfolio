import { randomBytes, randomInt } from "node:crypto";
import { CLOUD_CODES, OWN_CODES } from "@/lib/home";
import { NextRequest, NextResponse } from "next/server";
import { advance, cleanName, createRoom, hash, MAX_PLAYERS, playerView, publicView, waitingFor, type HostAction, type Inbox, type Room } from "@/bunker/engine";
import { loadBox, loadBoxes, loadClaim, loadMail, loadRoom, saveBox, saveClaim, saveRoom } from "@/bunker/store";
import { STATS, type Stat } from "@/bunker/types";

/** Своему серверу и Vercel достались разные коды, чтобы телефон знал, куда идти. */
const CODES = process.env.GAMES_HOME === "own" ? OWN_CODES : CLOUD_CODES;

export const dynamic = "force-dynamic";

type Body = Record<string, unknown>;

const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status = 400) => reply({ error }, status);
const rnd = () => randomInt(2 ** 40) / 2 ** 40;
const text = (value: unknown, max = 64) => (typeof value === "string" ? value.slice(0, max) : "");
const whole = (value: unknown) => (Number.isInteger(value) ? (value as number) : -1);

// Простая защита от случайного спама комнатами с одного адреса.
const created = new Map<string, number[]>();
function tooMany(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  const recent = (created.get(ip) ?? []).filter((at) => Date.now() - at < 600_000);
  created.set(ip, [...recent, Date.now()]);
  if (created.size > 500) created.clear();
  return recent.length >= 20;
}

async function create(body: Body, request: NextRequest) {
  const token = text(body.token);
  const session = text(body.session);
  if (token.length < 16 || !session) return fail("bad");
  if (tooMany(request)) return fail("slow", 429);
  for (let i = 0; i < 6; i++) {
    const code = String(randomInt(CODES[0], CODES[1]));
    if (await loadRoom(code)) continue; // код уже занят
    const room = createRoom(code, token, session, Date.now());
    await saveRoom(room);
    return reply(publicView(room, Date.now()));
  }
  return fail("slow", 503);
}

function hostAction(value: unknown): HostAction | null {
  if (!value || typeof value !== "object") return null;
  const a = value as Body;
  if (a.do === "start" || a.do === "again") return { do: a.do };
  if (a.do === "pause") return { do: "pause", on: a.on === true };
  if (a.do === "next") return { do: "next", key: whole(a.key) };
  if (a.do === "claim") return { do: "claim", c: text(a.c), ok: a.ok === true };
  if (a.do === "kick") return { do: "kick", id: whole(a.id) };
  if (a.do === "settings")
    return {
      do: "settings",
      ...(a.mode === "family" || a.mode === "adult" ? { mode: a.mode } : {}),
      ...(whole(a.days) > 0 ? { days: whole(a.days) } : {}),
    };
  return null;
}

/** Единственное место, где комната меняется: пульс планшета. */
async function tick(body: Body, room: Room) {
  if (hash(text(body.token)) !== room.host) return fail("host", 403);
  // Кэш всё ещё отдаёт прошлое: шаг от старой версии стёр бы чужие ходы. Планшет повторит запрос.
  if (room.v < whole(body.since) && body.force !== true) return fail("stale", 503);
  const session = text(body.session);
  let changed = false;
  if (session !== room.session) {
    if (body.take !== true || !session) return fail("moved", 409);
    room.session = session;
    room.v++;
    changed = true;
  }
  const { boxes, claim } = await loadMail(room.code, waitingFor(room), room.phase !== "lobby");
  const now = Date.now();
  changed = advance(room, boxes, now, hostAction(body.action), rnd, claim) || changed;
  if (changed) await saveRoom(room);
  return room.v === body.since ? reply({ same: true, now }) : reply(publicView(room, now));
}

async function join(body: Body, room: Room) {
  const raw = text(body.token);
  const name = cleanName(body.name);
  if (raw.length < 16) return fail("bad");
  const tok = hash(raw);
  const seat = room.players.find((p) => p.tok === tok);
  if (seat && !name) return reply({ id: seat.id });
  if (room.phase !== "lobby") return seat ? reply({ id: seat.id }) : fail("started", 409);
  if (!name) return fail("name");
  if (seat) {
    await saveBox(room.code, seat.id, { tok, j: seat.j, name });
    return reply({ id: seat.id });
  }
  const j = randomBytes(6).toString("base64url");
  for (let attempt = 0; attempt < 4; attempt++) {
    const all = Array.from({ length: MAX_PLAYERS }, (_, i) => i);
    const boxes = await loadBoxes(room.code, all);
    const mine = all.find((id) => boxes.get(id)?.j === j);
    const taken = (id: number) => {
      const box = boxes.get(id);
      return room.players.some((p) => p.id === id) || (!!box && box.tok !== tok && !box.leave && !room.banned.includes(box.j ?? box.tok));
    };
    const free = all.filter((id) => !taken(id));
    const id = mine ?? free[Math.floor(rnd() * free.length)];
    if (id === undefined) return fail("full", 409);
    await saveBox(room.code, id, { tok, j, name });
    // Двое могли выбрать одно место одновременно: проверяем, что осталась наша запись.
    await new Promise((done) => setTimeout(done, 150 + rnd() * 250));
    if ((await loadBox(room.code, id))?.j === j) return reply({ id });
  }
  return fail("slow", 503);
}

/** Другой телефон просит вернуть персонажа. Решает планшет, иначе чужие карты мог бы увидеть любой. */
async function claimSeat(body: Body, room: Room) {
  const raw = text(body.token);
  const c = text(body.claim);
  if (raw.length < 16 || !c) return fail("bad");
  const tok = hash(raw);
  const seat = room.players.find((p) => p.tok === tok);
  if (seat) return reply({ id: seat.id });
  const id = whole(body.id);
  if (room.phase === "lobby" || !room.players.some((p) => p.id === id)) return fail("lobby", 409);
  if (room.settled?.includes(c)) return fail("refused", 403);
  const now = Date.now();
  const current = await loadClaim(room.code);
  const busy = current && current.c !== c && now - current.at < 20_000 && !room.settled?.includes(current.c);
  if (!busy && (current?.c !== c || now - current.at > 12_000)) await saveClaim(room.code, { id, tok, c, at: now });
  return reply({ wait: true });
}

async function act(body: Body, room: Room) {
  const id = whole(body.id);
  const tok = hash(text(body.token));
  const seat = room.players.find((p) => p.id === id && p.tok === tok);
  if (!seat) return fail("seat", 403);
  if (body.kind === "leave") {
    if (room.phase !== "lobby") return fail("late", 409);
    await saveBox(room.code, id, { tok, j: seat.j, name: seat.name, leave: true });
    return reply({ ok: true });
  }
  // Ход относится к конкретной фазе. Опоздал — не считается.
  if (whole(body.key) !== room.key * 10 + room.step || room.paused !== null) return fail("late", 409);
  const k = room.key;
  const old = await loadBox(room.code, id);
  const box: Inbox = { ...(old?.tok === tok ? old : {}), tok, name: seat.name };
  if (body.kind === "ready") box.ready = { k };
  else if (body.kind === "work" && STATS.includes(body.post as Stat)) box.work = { k, post: body.post as Stat };
  else if (body.kind === "score") box.score = { k, stars: whole(body.to) };
  else if (body.kind === "night") box.night = { k, i: whole(body.to) };
  else if (body.kind === "vote") box.vote = { k, to: whole(body.to) };
  else if (body.kind === "item") box.item = { g: room.game, k };
  else if (body.kind === "ability") box.ability = { g: room.game, k, to: whole(body.to) >= 0 ? whole(body.to) : null };
  else return fail("bad");
  await saveBox(room.code, id, box);
  return reply({ ok: true });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  let body: Body;
  try {
    const raw = await request.text();
    if (raw.length > 2000) return fail("bad", 413);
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
    const room = await loadRoom(code, since, action === "state" ? 900 : 0);
    if (!room) return fail("room", 404);
    if (action === "tick") return await tick(body, room);
    if (action === "join") return await join(body, room);
    if (action === "claim") return await claimSeat(body, room);
    if (action === "act") return await act(body, room);
    if (action === "state") {
      const now = Date.now();
      if (room.v <= since) return reply({ same: true, now });
      return reply(playerView(room, whole(body.id), hash(text(body.token)), now));
    }
    return fail("bad", 404);
  } catch (error) {
    console.error("bunker", action, error);
    return fail("server", 500);
  }
}
