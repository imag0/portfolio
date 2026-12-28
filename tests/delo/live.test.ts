import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { PhoneView, PublicView } from "../../src/delo/view";

/** Свой сервер игр целиком, тот самый файл, который забирает VPS. */
const PORT = 4591;
const home = mkdtempSync(join(tmpdir(), "family-"));
let server: ChildProcess;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function up() {
  server = spawn(process.execPath, ["public/family/server.js"], { env: { ...process.env, PORT: String(PORT), DATA_DIR: home, DELO_SPEED: "20" }, stdio: "inherit" });
  for (let i = 0; i < 60; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.ok, () => false)) return;
    await pause(100);
  }
  throw new Error("сервер не поднялся");
}
async function down() {
  const gone = new Promise((done) => server.once("exit", done));
  server.kill("SIGTERM");
  await gone;
}

type Reply<T> = { status: number; ms: number; data: T & { same?: true; error?: string; live?: true } };
async function ask<T = PublicView>(action: string, body: object, signal?: AbortSignal): Promise<Reply<T>> {
  const at = Date.now();
  const r = await fetch(`http://127.0.0.1:${PORT}/delo/${action}`, { method: "POST", body: JSON.stringify(body), signal });
  return { status: r.status, data: (await r.json()) as Reply<T>["data"], ms: Date.now() - at };
}

const token = "t".repeat(24);
const phone = "p".repeat(24);
/** Партия из одного человека и подсадного, дошедшая до вопроса человеку. */
async function table() {
  const { code } = (await ask("create", { token })).data;
  const seat = { code, token, session: "a" };
  let v = (await ask("tick", { ...seat, since: 0, take: true })).data.v;
  const { id } = (await ask<{ id: number }>("join", { code, token: phone, name: "Оля" })).data;
  const beat = async (extra: object = {}) => {
    const r = await ask("tick", { ...seat, since: v, wait: 8000, ...extra });
    if (r.data.v) v = r.data.v;
    return r;
  };
  await beat();
  await beat({ action: { do: "bot" } });
  await beat({ action: { do: "start", mode: "long" } });
  const look = async (since = 0, wait = 0) => ask<PhoneView>("state", { code, token: phone, id, since, wait });
  for (let i = 0; i < 40; i++) {
    const p = (await look()).data;
    if (p.me?.prompt && Date.now() > p.busy + 100) return { code, id, seat, beat, look, version: () => v, prompt: p.me.prompt };
    await beat({ wait: 200 });
  }
  throw new Error("вопроса не дождались");
}
/** Ответ, который подходит к вопросу: первый вариант или бросок. */
type Asked = NonNullable<NonNullable<PhoneView["me"]>["prompt"]>;
const answer = (q: Asked) => (q.kind === "choice" ? { key: q.key, a: "pick", v: q.options[0].id } : { key: q.key, a: "roll" });

describe("Свой сервер: новости приходят сами", () => {
  before(async () => {
    assert.equal(spawnSync(process.execPath, ["ops/family-games/build.mjs"], { stdio: "ignore" }).status, 0);
    await up();
  });
  after(async () => {
    await down();
    rmSync(home, { recursive: true, force: true });
  });

  it("без новостей вопрос висит, а не возвращается сразу, но дольше восьми секунд не держится", async () => {
    const { code } = (await ask("create", { token })).data;
    const first = (await ask("tick", { code, token, session: "a", since: 0, take: true })).data;
    const r = await ask("tick", { code, token, session: "a", since: first.v, wait: 60_000 });
    assert.ok(r.data.same && r.data.live);
    assert.ok(r.ms > 7500 && r.ms < 9000, `${r.ms} мс`);
  });
  it("кто-то сел за стол: планшет узнаёт сразу", async () => {
    const { code } = (await ask("create", { token })).data;
    const { v } = (await ask("tick", { code, token, session: "a", since: 0, take: true })).data;
    const held = ask("tick", { code, token, session: "a", since: v, wait: 8000 });
    await pause(300);
    const at = Date.now();
    await ask("join", { code, token: phone, name: "Оля" });
    assert.equal((await held).data.players[0].name, "Оля");
    assert.ok(Date.now() - at < 150, `${Date.now() - at} мс`);
  });
  it("ответ телефона доходит до планшета и обратно на телефоны без опроса", async () => {
    const t = await table();
    const screen = t.beat();
    const other = t.look(t.version(), 8000);
    await pause(200);
    const at = Date.now();
    const sent = await ask("act", { code: t.code, token: phone, id: t.id, ...answer(t.prompt) });
    assert.equal(sent.status, 200, JSON.stringify([t.prompt, sent.data]));
    const [a, b] = [await screen, await other];
    assert.ok(Date.now() - at < 200, `${Date.now() - at} мс`);
    assert.ok(!a.data.same && !b.data.same);
    assert.notEqual(b.data.me?.prompt?.key, t.prompt.key);
  });
  it("кнопка на планшете срабатывает, пока его вопрос о новостях ещё висит", async () => {
    const t = await table();
    const held = t.beat();
    await pause(100);
    const r = await ask("tick", { ...t.seat, since: t.version(), action: { do: "save" } });
    assert.equal(r.data.parked, true);
    assert.ok(r.ms < 200, `${r.ms} мс`);
    assert.equal((await held).data.parked, true);
  });
  it("планшет ушёл: партия стоит, даже если телефон ответил", async () => {
    const t = await table();
    const gone = new AbortController();
    const held = ask("tick", { ...t.seat, since: t.version(), wait: 8000 }, gone.signal).catch(() => null);
    await pause(200);
    gone.abort();
    await held;
    await pause(100);
    const { v } = (await t.look()).data;
    await ask("act", { code: t.code, token: phone, id: t.id, ...answer(t.prompt) });
    await pause(1500);
    assert.equal((await t.look()).data.v, v);
    assert.ok((await t.beat()).data.v > v, "вернулся, и ответ засчитан");
  });
  it("партию открыли в другой вкладке: старая узнаёт об этом сразу", async () => {
    const t = await table();
    const old = t.beat();
    await pause(100);
    await ask("tick", { ...t.seat, session: "b", since: 0, take: true });
    const r = await old;
    assert.deepEqual([r.status, r.data.error], [409, "moved"]);
    assert.ok(r.ms < 400);
  });
  it("перезапуск сервера партию не теряет", async () => {
    const t = await table();
    const before = (await t.look()).data;
    await down();
    await up();
    const now = (await t.look()).data;
    assert.deepEqual([now.v, now.me], [before.v, before.me]);
  });
});
