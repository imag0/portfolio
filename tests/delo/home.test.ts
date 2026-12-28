import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { beforeEach, describe, it } from "node:test";

/** Два дома понарошку: у каждого свои партии, любой можно выключить. */
const saved = new Map<string, string>();
const homes = { own: new Set<string>(), cloud: new Set<string>() };
let down: string[] = [];
let asked: string[] = [];
const world = globalThis as Record<string, unknown>;
world.location = { hostname: "echlon.dev" };
world.localStorage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) };
world.fetch = async (url: string, init: { body: string }) => {
  const home = url.startsWith("https://api.echlon.dev:20208/family-api/") ? "own" : "cloud";
  asked.push(home);
  if (down.includes(home)) throw new Error("не отвечает");
  const body = JSON.parse(init.body) as { code?: string };
  if (url.endsWith("/create")) {
    const code = home === "own" ? "12345" : "77777";
    homes[home].add(code);
    return Response.json({ code });
  }
  return homes[home].has(body.code!) ? Response.json({ home }) : Response.json({ error: "room" }, { status: 404 });
};

const load = createRequire(import.meta.url);
/** Свежая страница: память вкладки пуста, память браузера цела. */
const page = async () => {
  const path = load.resolve("../../src/lib/home.ts");
  delete load.cache[path];
  return (load(path) as typeof import("../../src/lib/home")).askGame;
};

describe("Где живёт партия", () => {
  beforeEach(() => {
    saved.clear();
    homes.own.clear();
    homes.cloud.clear();
    down = [];
    asked = [];
  });
  it("новая партия идёт на свой сервер, и Vercel не тревожат", async () => {
    const tablet = await page();
    assert.deepEqual(await tablet("delo", "create", {}), { data: { code: "12345" } });
    await tablet("delo", "tick", { code: "12345" });
    const phone = await page();
    saved.clear();
    assert.deepEqual(await phone("delo", "join", { code: "12345" }), { data: { home: "own" } });
    assert.deepEqual(asked, ["own", "own", "own"]);
  });
  it("свой сервер лежит: новая партия начинается на Vercel, и телефоны её находят", async () => {
    down = ["own"];
    const tablet = await page();
    assert.deepEqual(await tablet("delo", "create", {}), { data: { code: "77777" } });
    const phone = await page();
    saved.clear();
    asked = [];
    assert.deepEqual(await phone("delo", "join", { code: "77777" }), { data: { home: "cloud" } });
    assert.deepEqual(asked, ["cloud"]);
  });
  it("партию, начатую до переезда, находят на Vercel с любым кодом и дальше ходят прямо туда", async () => {
    homes.cloud.add("23456");
    const tablet = await page();
    assert.deepEqual(await tablet("delo", "tick", { code: "23456" }), { data: { home: "cloud" } });
    asked = [];
    await tablet("delo", "tick", { code: "23456" });
    await (await page())("delo", "tick", { code: "23456" });
    assert.deepEqual(asked, ["cloud", "cloud"]);
  });
  it("обрыв посреди партии не уводит её в другой дом", async () => {
    const tablet = await page();
    await tablet("bunker", "create", {});
    down = ["own"];
    assert.deepEqual(await tablet("bunker", "tick", { code: "12345" }), { error: "net" });
    down = [];
    assert.deepEqual(await tablet("bunker", "tick", { code: "12345" }), { data: { home: "own" } });
    assert.ok(!asked.includes("cloud"));
  });
  it("неверный код — это «такой партии нет», а не «нет связи»", async () => {
    assert.deepEqual(await (await page())("delo", "join", { code: "11111" }), { error: "room" });
    assert.deepEqual(await (await page())("delo", "join", { code: "99999" }), { error: "room" });
  });
});
