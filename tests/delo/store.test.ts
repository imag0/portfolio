import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { botAction } from "../../src/delo/bot";
import { act, expire, promptFor, settle, waiting } from "../../src/delo/engine";
import { tick } from "../../src/delo/tick";
import type { Game } from "../../src/delo/types";
import { publicView } from "../../src/delo/view";
import { openTable, unpack } from "../../src/lib/table";
import { newGame, seeded } from "./sim";

/** Кэш Vercel понарошку: считает прочитанное порциями по 8 КБ, как в счёте. */
const kv = new Map<string, string>();
let units = 0;
const cache = {
  get: async (key: string) => {
    const s = kv.get(key);
    units += Math.max(1, Math.ceil(Buffer.byteLength(s ?? "") / 8192));
    return s === undefined ? null : JSON.parse(s);
  },
  set: async (key: string, value: unknown) => void kv.set(key, JSON.stringify(value)),
};
(globalThis as Record<symbol, unknown>)[Symbol.for("@vercel/request-context")] = { get: () => ({ cache }) };

type Box = { a: string };
type Claim = { c: string };
let names = 0;
const open = () => openTable<Game, Box, Claim>({ prefix: `t${names}`, ttl: 1000, game: "g", box: "b", claim: "c" });
/** Другой сервер: кэш тот же, памяти нет. */
const elsewhere = () => {
  delete (globalThis as { __tables?: unknown }).__tables;
  return open();
};

/** Партия в разгаре вместе со снимками для отмены. */
function middle(n: number, style: "ring" | "isles", steps = 350): Game {
  const rnd = seeded(n);
  const g = newGame(n, rnd, "long", style);
  for (let i = 0; i < steps && g.phase === "play"; i++) {
    const [id] = waiting(g);
    if (id === undefined) {
      settle(g, rnd);
      continue;
    }
    g.lastTick = Math.max(g.busy, g.lastTick) + 100;
    const f = g.stack[0];
    if (g.stack.length === 1 && f.t === "turn" && f.stage === "start") g.saved = [...g.saved, JSON.stringify({ ...g, saved: [], log: [] })].slice(-3);
    if (!act(g, id, botAction(g, id, promptFor(g, id)!, rnd), rnd)) expire(g, g.lastTick, rnd);
  }
  g.touched = Date.now();
  return g;
}

describe("Хранилище: чтения не бесплатные", () => {
  beforeEach(() => {
    kv.clear();
    units = 0;
    names++;
  });
  it("партия в разгаре помещается в одну порцию и читается без потерь", async () => {
    for (const style of ["ring", "isles"] as const) {
      const g = middle(4, style);
      assert.ok(JSON.stringify(g).length > 5 * 8192, "партия и правда большая");
      await open().save(g);
      units = 0;
      assert.deepEqual(await elsewhere().load(g.code), JSON.parse(JSON.stringify(g)));
      assert.equal(units, 1, style);
    }
  });
  it("партии, записанные до сжатия, открываются", () => {
    const g = middle(2, "ring", 50);
    assert.equal(unpack<Game>(g), g);
    assert.equal(unpack(null), null);
    assert.equal(unpack(undefined), null);
  });
  it("телефон берёт свежую копию даром, но не старее той, что уже видел", async () => {
    const table = open();
    const g = middle(2, "ring", 50);
    await table.save(g);
    units = 0;
    assert.equal((await table.load(g.code, g.v, 900))!.v, g.v);
    assert.equal(units, 0);
    assert.equal((await table.load(g.code, 0))!.v, g.v);
    assert.equal(units, 1, "без спроса берём из кэша");
    const other = { ...g, v: g.v + 1 };
    await elsewhere().save(other);
    assert.equal((await table.load(g.code, g.v + 1, 900))!.v, g.v + 1);
  });
  it("планшет в тишине смотрит только на звонок, а ответ с другого сервера видит сразу", async () => {
    const tablet = open();
    const phone = elsewhere();
    await phone.saveBox("12345", 0, { a: "roll" });
    assert.equal((await tablet.loadMail("12345", [0, 1, 2, 3], true)).boxes.get(0)?.a, "roll");
    await new Promise((done) => setTimeout(done, 1050));
    await tablet.loadMail("12345", [0, 1, 2, 3], true);
    units = 0;
    for (let i = 0; i < 5; i++) assert.equal((await tablet.loadMail("12345", [0, 1, 2, 3], true)).boxes.size, 1);
    assert.equal(units, 5);
    await phone.saveBox("12345", 2, { a: "buy" });
    assert.equal((await tablet.loadMail("12345", [0, 1, 2, 3], true)).boxes.get(2)?.a, "buy");
    await phone.saveClaim("12345", { c: "пусти" });
    assert.equal((await tablet.loadMail("12345", [0, 1, 2, 3], true)).claim?.c, "пусти");
  });
  it("часы партии без игроков экран не меняют, поэтому брошенная партия засыпает", () => {
    const g = middle(2, "ring", 100);
    for (const p of g.players) p.bot = false;
    const rnd = seeded(3);
    if (!waiting(g).length) settle(g, rnd);
    const sight = () => JSON.stringify({ ...publicView(g, 0), v: 0, now: 0 });
    tick(g, new Map(), Math.max(g.busy, g.lastTick) + 200_000, null, rnd);
    const [v, before] = [g.v, sight()];
    for (let i = 1; i <= 10; i++) tick(g, new Map(), g.lastTick + 16_000, null, rnd);
    assert.ok(g.v > v, "часы записались");
    assert.equal(sight(), before);
  });
});
