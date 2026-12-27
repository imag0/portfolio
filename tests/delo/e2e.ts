import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { chromium, devices, type Browser, type BrowserContext, type Page } from "playwright-core";

/**
 * Автотест «планшет + телефоны»: настоящие страницы, настоящие касания.
 * Запуск: npm run build && npm run test:e2e
 * DELO_SPEED ускоряет часы партии, правила те же. SHOTS=папка сохраняет снимки экранов.
 */

const PORT = Number(process.env.PORT ?? 3210);
const URL = `http://localhost:${PORT}`;
const SPEED = process.env.DELO_SPEED ?? "5";
const SHOTS = process.env.SHOTS;
// снимки делаем в полном качестве, обычный прогон экономит процессор: видеокарты в тесте нет
const TABLE = SHOTS ? "/game?hq&test" : "/game?test";
const SCREEN = SHOTS ? { width: 1500, height: 960 } : { width: 1000, height: 640 };
const CHROME = process.env.CHROME ?? ["/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find((p) => existsSync(p));
const init = process.env.E2E_INIT ? readFileSync(process.env.E2E_INIT, "utf8") : "";

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const say = (text: string) => console.log(`${((Date.now() - began) / 1000).toFixed(0).padStart(4)} с  ${text}`);
const began = Date.now();
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// ---------- сервер ----------

let server: ChildProcess | null = null;
async function up() {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...process.env, DELO_SPEED: SPEED }, stdio: "ignore" });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${URL}/game`)).ok) return;
    } catch {}
    await pause(500);
  }
  throw new Error("сервер не поднялся");
}
async function down() {
  server?.kill("SIGKILL");
  await pause(700);
}

// ---------- проверка приватности ----------

type Json = Record<string, unknown>;
let answers = 0;
/** Во всём, что пришло на устройство, грязные бывают только в «me» владельца, в сумме облавы и в итогах. */
function inspect(who: string, data: unknown, path = "") {
  if (!data || typeof data !== "object") return;
  for (const [key, value] of Object.entries(data as Json)) {
    const here = `${path}.${key}`;
    if (/dirty/i.test(key) && !/^\.me\./.test(here) && !/^\.result\./.test(here)) {
      // у кнопки оплаты есть поле dirty: можно ли платить грязными; оно внутри собственного вопроса
      throw new Error(`утечка на ${who}: ${here} = ${JSON.stringify(value)}`);
    }
    if (who === "планшет" && (key === "me" || key === "key" || key === "prompt")) throw new Error(`планшету пришло лишнее: ${here}`);
    inspect(who, value, here);
  }
}
const leaks: string[] = [];
const crashes: string[] = [];
function watch(page: Page, who: string, id: () => number | null) {
  page.on("pageerror", (e) => crashes.push(`${who}: ${e.message}`));
  page.on("response", async (r) => {
    if (!r.url().includes("/api/delo/")) return;
    try {
      const data = (await r.json()) as Json;
      answers++;
      inspect(who, data);
      const me = data.me as { id: number } | null | undefined;
      if (me && id() !== null && me.id !== id()) leaks.push(`${who} видит чужое место ${me.id}`);
    } catch (e) {
      if (/утечка|лишнее/.test(String(e))) leaks.push(String(e));
    }
  });
}

// ---------- игроки ----------

type Phone = { name: string; page: Page; context: BrowserContext; id: number | null; answers: number; kinds: Set<string> };

async function open(context: BrowserContext, path: string) {
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  await page.goto(URL + path);
  return page;
}

async function seat(browser: Browser, code: string, name: string, piece: string): Promise<Phone> {
  const context = await browser.newContext({ ...devices["Pixel 7"], locale: "ru-RU", ...(name === "Миша" ? { viewport: { width: 360, height: 620 } } : {}) });
  const phone: Phone = { name, context, id: null, answers: 0, kinds: new Set(), page: null as unknown as Page };
  phone.page = await open(context, `/game/${code}`);
  watch(phone.page, name, () => phone.id);
  await phone.page.fill("#name", name);
  if (name === "Ваня") await shot(phone.page, "phone-name");
  await phone.page.click("text=Дальше");
  if (name === "Ваня") await shot(phone.page, "phone-piece");
  await phone.page.click(`.pieces button:has-text("${piece}")`);
  await phone.page.waitForSelector("text=ты в деле", { timeout: 20_000 });
  return phone;
}

let shots = 0;
const taken = new Map<string, number>();
async function shot(page: Page, name: string, limit = 1) {
  if (!SHOTS) return;
  const n = taken.get(name) ?? 0;
  if (n >= limit) return;
  taken.set(name, n + 1);
  shots++;
  await page.screenshot({ path: `${SHOTS}/${name}${n ? `-${n + 1}` : ""}.png` }).catch(() => {});
}

/** Что телефон сделал, пока ходили другие. */
const gigs = new Map<string, number>();
async function errands(page: Page) {
  const buttons = page.locator(".errands .btn:enabled");
  const n = await buttons.count();
  if (!n) {
    // вопрос перебил дело на полпути, а потом ушёл: закрываем панель
    if (!(await page.locator(".errand .btn.quiet:enabled").count())) return false;
    await page.locator(".errand .btn.quiet:enabled").first().click({ timeout: 500 });
    return true;
  }
  await shot(page, "phone-idle");
  if (Math.random() < 0.5) return false;
  const button = buttons.nth(Math.floor(Math.random() * n));
  const what = (await button.innerText()).split("\n")[0];
  await button.click({ timeout: 600 });
  if (what === "В крысу") return true;
  const panel = page.locator(".errand");
  await panel.waitFor({ timeout: 800 });
  const name = `${what} ${(await panel.locator("h1").innerText()).trim()}`;
  await shot(page, `errand-${name}`);
  if (what === "Засада") await panel.locator(".cells button").first().click({ timeout: 600 });
  else if (what === "Строить") {
    await panel.locator("button[aria-label^='Добавить этаж']:enabled").first().click({ timeout: 600 });
    await panel.locator(".stack.two .btn.main").click({ timeout: 600 });
  } else if (await panel.locator(".cups").count()) {
    await panel.locator(".cups").dispatchEvent("pointerdown");
    await panel.locator("strong", { hasText: "Где шарик" }).waitFor({ timeout: 9000 });
    await shot(page, "errand-cups-pick");
    await panel.locator(".cups-row button").first().dispatchEvent("pointerdown");
    await pause(500);
    await shot(page, "errand-cups-done");
  } else {
    const field = panel.locator(".speed");
    await field.dispatchEvent("pointerdown");
    if (await panel.locator(".speed.tap").count()) for (let i = 0; i < 12; i++) await field.dispatchEvent("pointerdown").catch(() => {});
    else await pause(700);
    await field.dispatchEvent("pointerdown").catch(() => {});
    await pause(300);
    await shot(page, `errand-done-${name}`);
  }
  gigs.set(name, (gigs.get(name) ?? 0) + 1);
  return true;
}
/** Тайные дела: выбрать что-нибудь, на кого или где, или передумать. */
async function sneak(page: Page) {
  const panel = page.locator(".ask.sly");
  const acts = panel.locator(".sly-list .stack .btn");
  const targets = panel.locator(".sly > .stack .btn, .sly > .cells button, :scope > .stack .btn, :scope > .cells button");
  await shot(page, "sly-menu", 2);
  if (await targets.count()) {
    await shot(page, "sly-pick", 2);
    await targets.first().click({ timeout: 600 });
  } else if ((await acts.count()) && Math.random() < 0.8) {
    const button = acts.nth(Math.floor(Math.random() * (await acts.count())));
    const what = (await button.innerText()).split("\n")[0];
    await button.click({ timeout: 600 });
    gigs.set(`тайком: ${what}`, (gigs.get(`тайком: ${what}`) ?? 0) + 1);
    await shot(page, "sly-done", 2);
  } else await panel.locator(":scope > .btn.quiet").click({ timeout: 600 });
  return true;
}

/** Что успело случиться в партии: по записям журнала. */
const seen = new Map<string, number>();
let lastLog = 0;

/** Отвечает на вопрос так, как это сделал бы человек: зажимает, смахивает, жмёт. */
async function answer(phone: Phone): Promise<boolean> {
  const { page } = phone;
  if (await page.locator(".ask.sly").count()) return sneak(page).catch(() => false);
  const table = page.locator(".ask.table-cards");
  if (await table.count()) {
    // карты на столе: пока ждём, смотреть можно, а итог закрывают сами
    const wait = await table.evaluate((el) => el.classList.contains("wait")).catch(() => true);
    await shot(page, wait ? "phone-cards-wait" : "phone-cards-over", 3);
    return wait ? false : table.locator(".btn").click({ timeout: 600 }).then(() => true, () => false);
  }
  const ask = page.locator(".ask:not(.sent):not(.errand)");
  if (!(await ask.count())) return errands(page).catch(() => false);
  try {
    const kind = ((await ask.getAttribute("class", { timeout: 500 })) ?? "").match(/kind-(\w+)/)?.[1] ?? "";
    const title = (await ask.locator("h1").innerText({ timeout: 500 })).slice(0, 26);
    phone.kinds.add(kind);
    if (phone.name === "Миша") await shot(page, `small-${kind}`, kind === "choice" ? 14 : 1);
    await shot(page, kind === "choice" ? `phone-choice ${title.replace(/[^\p{L}\d ]/gu, "")}` : `phone-${kind}`, kind === "choice" ? 1 : 2);
    if (kind === "roll" && Math.random() < 0.35 && (await ask.locator("button:has-text('Дела')").count())) {
      await ask.locator("button:has-text('Дела')").click({ timeout: 800 });
    } else if (kind === "roll" && Math.random() < 0.3 && (await ask.locator("button:has-text('В крысу')").count())) {
      await ask.locator("button:has-text('В крысу')").click({ timeout: 800 });
    } else if (kind === "go") {
      const tabs = ask.locator(".tabs button");
      const n = await tabs.count();
      if (n && Math.random() < 0.5) {
        await tabs.nth(Math.floor(Math.random() * n)).click({ timeout: 500 });
        await shot(page, `phone-go-${await ask.locator(".tabs [aria-selected=true]").innerText({ timeout: 500 })}`.replace(/[^\p{L}\- ]/gu, ""));
      }
      const ways = ask.locator(".way:enabled");
      await ways.nth(Math.floor(Math.random() * (await ways.count()))).click({ timeout: 800 });
    } else if (kind === "build") {
      await ask.locator("button:has-text('На все деньги')").click({ timeout: 800 });
      await shot(page, "phone-build-all");
      await ask.locator(".btn.main").click({ timeout: 800 });
    } else if (kind === "bet") {
      const chips = ask.locator(".chips button");
      await chips.nth(Math.floor(Math.random() * (await chips.count()))).click({ timeout: 500 });
      if (Math.random() < 0.2) await ask.locator(".btn.quiet").click({ timeout: 800 });
      else {
        const spots = ask.locator(".spots .btn");
        await spots.nth(Math.floor(Math.random() * (await spots.count()))).click({ timeout: 800 });
      }
    } else if (kind === "stop") {
      await ask.locator(".speed.ready").click({ timeout: 800 });
      await pause(300 + Math.random() * 900);
      await shot(page, "phone-stop-run");
      await ask.locator(".speed.run").click({ timeout: 800 });
    } else if (kind === "pay" && Math.random() < 0.4 && (await ask.locator(".stack .btn").count())) {
      await ask.locator(".stack .btn").first().click({ timeout: 800 });
    } else if (kind === "roll" || kind === "throw") {
      const box = (await ask.locator(".throw").boundingBox({ timeout: 800 }))!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await pause(120 + Math.random() * 200);
      if (kind === "roll") await shot(page, "phone-holding");
      await page.mouse.up();
    } else if (kind === "pay") {
      // именно касанием, а не мышью: только так видно, что телефон не прокручивает страницу вместо жеста
      const box = (await ask.locator(".pile").first().boundingBox({ timeout: 800 }))!;
      await swipeUp(page, box.x + box.width / 2, box.y + 40, 130);
    } else if (kind === "tap") {
      const key = await ask.locator(".speed").elementHandle({ timeout: 500 });
      for (let i = 0; i < 12; i++) {
        await ask.locator(".speed").click({ timeout: 400, force: true });
        await pause(150);
      }
      // пока тапаешь, соперник уже ответил: экран не должен начаться заново
      const now = page.locator(".ask .speed.tap");
      if ((await now.count()) && !(await now.evaluate((el, old) => el === old, key))) crashes.push(`${phone.name}: счёт касаний сбросился`);
      await shot(page, "phone-tap-run");
    } else if (kind === "quick") {
      await ask.locator(".speed.ready").click({ timeout: 800 });
      await shot(page, "phone-quick-wait");
      await ask.locator(".speed.go").waitFor({ timeout: 7000 });
      await shot(page, "phone-quick-go");
      await ask.locator(".speed.go").click({ timeout: 800 });
    } else if (kind === "deal") {
      await deal(phone);
    } else {
      const buttons = ask.locator("button:enabled");
      const n = await buttons.count();
      if (!n) return false;
      // из дел чаще возвращаемся к кубикам
      const back = title === "Дела" && Math.random() < 0.4 ? n - 1 : Math.floor(Math.random() * n);
      await buttons.nth(back).click({ timeout: 800 });
      // двойное нажатие: второе не должно ничего значить
      if (Math.random() < 0.3) await buttons.nth(back).click({ timeout: 60, force: true }).catch(() => {});
    }
    phone.answers++;
    return true;
  } catch {
    return false; // вопрос успел смениться
  }
}

async function swipeUp(page: Page, x: number, from: number, way: number) {
  const touch = await page.context().newCDPSession(page);
  const point = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x, y }] });
  await point("touchStart", from);
  for (let i = 1; i <= 6; i++) await point("touchMove", from - (way * i) / 6);
  await point("touchEnd");
  await touch.detach();
}

async function deal(phone: Phone) {
  const { page } = phone;
  const click = (sel: string) => page.locator(sel).first().click({ timeout: 800 });
  // экран помнит, на каком шаге остановились, поэтому смотрим, что на нём сейчас
  for (let guard = 0; guard < 6; guard++) {
    if (await page.locator("text=С кем договорились?").count()) {
      await shot(page, "phone-deal-who");
      await click(".stack:not(.two) .btn");
    } else if (await page.locator("text=Предложить").count()) {
      await shot(page, "phone-deal-sum");
      if (Math.random() < 0.8 && (await page.locator("button:has-text('Предложить'):enabled").count())) return click("text=Предложить");
      return click("text=Назад");
    } else {
      const taking = (await page.locator("text=Что берёшь").count()) > 0;
      if (await page.locator(".cells button").count()) await click(".cells button");
      if (!taking) await click("[aria-label='Больше на 50']").catch(() => {});
      await shot(page, taking ? "phone-deal-take" : "phone-deal-give");
      await click("text=Дальше");
    }
  }
}

type Peek = { phase: string; scene: { t: string }; step: string; players: { id: number; clean: number }[] };
/** Что на самом деле отвечает сервер этому телефону. */
const state = (phone: Phone, code: string) =>
  phone.page.evaluate(async ([c, id]) => {
    const r = await fetch("/api/delo/state", { method: "POST", body: JSON.stringify({ code: c, token: localStorage.getItem(`delo-${c}`), id, since: 0 }) });
    return r.json();
  }, [code, phone.id] as const) as Promise<Peek & { me: { id: number; clean: number; dirty: number; prompt: { key: string } | null } | null; round: number; log: { n: number; kind: string }[]; result: { ranking: { pid: number; worth: number }[] } | null }>;

async function until(what: string, test: () => Promise<boolean> | boolean, ms = 30_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await test()) return;
    await pause(150);
  }
  throw new Error(`не дождались: ${what}`);
}

let snapped = 0;
let noted = 0;
/** Записывает, что случилось, и следит, чтобы карточки не закрывали дорогу, пока выбирают ход. */
async function note(tablet: Page, phone: Phone) {
  const code = phone.page.url().split("?")[0].split("/").pop()!;
  const s = await state(phone, code).catch(() => null);
  for (const l of s?.log ?? []) if (l.n > lastLog) {
    lastLog = l.n;
    seen.set(l.kind, (seen.get(l.kind) ?? 0) + 1);
  }
  const bad = await tablet.evaluate(async () => {
    const covers = () => /выбирает: /.test(document.querySelector(".banner.calm h2")?.textContent ?? "") && getComputedStyle(document.querySelector(".cards")!).visibility !== "hidden";
    if (!covers()) return false;
    await new Promise((done) => setTimeout(done, 700));
    return covers();
  }).catch(() => false);
  if (bad) crashes.push("планшет: карточки закрывают карту во время хода");
}
async function play(tablet: Page, phones: Phone[], stop: () => Promise<boolean> | boolean, ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await Promise.all(phones.map(answer));
    if (SHOTS && Date.now() - snapped > 700) {
      snapped = Date.now();
      await snap(tablet);
    }
    if (await stop()) return true;
    if (Date.now() - noted > 900) {
      noted = Date.now();
      await note(tablet, phones[0]);
    }
    await pause(60);
  }
  return false;
}

/** Снимки планшета: по одному на каждый вид показа. */
async function snap(tablet: Page) {
  const kind = await tablet.evaluate(() => {
    const banner = document.querySelector(".banner, .paper");
    if (!banner) return "map";
    return banner.classList.contains("calm") ? `wait ${banner.querySelector("h2")?.textContent?.replace(/[^\p{L} ]/gu, "").slice(0, 14)}` : banner.classList.contains("paper") ? "event" : (banner.className.split("is-").at(-1) ?? "");
  }).catch(() => "");
  if (kind) await shot(tablet, `tablet-${kind}`, kind === "map" ? 3 : 1);
}

// ---------- сценарии ----------

async function table(browser: Browser) {
  const context = await browser.newContext({ viewport: SCREEN, locale: "ru-RU" });
  const page = await open(context, TABLE);
  watch(page, "планшет", () => null);
  return { context, page };
}
const codeOf = async (page: Page) => (await page.locator(".code b").first().innerText()).trim();

async function fullGame(browser: Browser) {
  let { page: tablet, context: tabletContext } = await table(browser);
  await tablet.waitForSelector("text=Новая игра");
  await pause(SHOTS ? 4000 : 500);
  await shot(tablet, "tablet-title");
  await tablet.click("text=Новая игра");
  await tablet.waitForSelector(".lobby");
  const code = await codeOf(tablet);
  await shot(tablet, "tablet-lobby-empty");
  const phones: Phone[] = [];
  for (const [name, piece] of [["Ваня", "Енот"], ["Тётя Зина", "Жаба"], ["Миша", "Голубь"], ["Оля", "Капибара"]]) phones.push(await seat(browser, code, name, piece));
  await tablet.waitForFunction(() => document.querySelectorAll(".seats li .piece").length === 4);
  await shot(tablet, "tablet-lobby-full");
  await shot(phones[0].page, "phone-lobby");
  say(`партия ${code}: вошли четверо`);

  // пятый не помещается
  const extra = await browser.newContext();
  const fifth = await open(extra, `/game/${code}`);
  await fifth.fill("#name", "Пятый");
  await fifth.click("text=Дальше");
  await fifth.waitForSelector(".pieces button:disabled");
  await fifth.click(".pieces button:enabled");
  await fifth.waitForSelector("text=Мест нет");
  await extra.close();

  await tablet.click("text=Быстрая партия");
  await tablet.waitForSelector(".cards .card");
  for (const p of phones) {
    await p.page.waitForSelector(".balances", { timeout: 20_000 });
    p.id = await p.page.evaluate(async (c) => ((await (await fetch("/api/delo/join", { method: "POST", body: JSON.stringify({ code: c, token: localStorage.getItem(`delo-${c}`) }) })).json()) as { id: number }).id, code);
  }
  assert.equal(new Set(phones.map((p) => p.id)).size, 4);

  const total = () => phones.reduce((n, p) => n + p.answers, 0);
  await play(tablet, phones, () => total() >= 40, 180_000);
  assert.ok(total() >= 40, "игра идёт");
  say(`сделано решений: ${total()}`);

  // обновление страницы: телефон сам возвращается на своё место с теми же деньгами
  const before = await state(phones[1], code);
  await phones[1].page.reload();
  await phones[1].page.waitForSelector(".balances", { timeout: 15_000 });
  const after = await state(phones[1], code);
  assert.equal(after.me!.id, before.me!.id);
  assert.equal(after.me!.dirty, before.me!.dirty);
  say("телефон обновили: вернулся сам, деньги на месте");

  // обрыв связи у телефона
  await phones[2].context.setOffline(true);
  await pause(3500);
  await shot(phones[2].page, "phone-offline");
  await phones[2].context.setOffline(false);
  await until("телефон снова на связи", async () => (await phones[2].page.locator(".offline").count()) === 0);
  say("обрыв связи: телефон вернулся сам");

  // планшет закрывают посреди разборки и открывают снова
  const caught = await play(tablet, phones, async () => ["duel", "brawl"].includes((await state(phones[0], code)).scene.t), 240_000);
  const saved = await state(phones[0], code);
  const storage = await tabletContext.storageState();
  await tabletContext.close();
  await pause(2500);
  const still = await state(phones[0], code);
  assert.deepEqual(still.players.map((p) => p.clean), saved.players.map((p) => p.clean), "без планшета ничего не меняется");
  tabletContext = await browser.newContext({ viewport: SCREEN, locale: "ru-RU", storageState: storage });
  tablet = await open(tabletContext, TABLE);
  watch(tablet, "планшет", () => null);
  await tablet.waitForSelector("text=Продолжить");
  await shot(tablet, "tablet-resume");
  await tablet.click("text=Продолжить");
  await tablet.waitForSelector(".cards .card", { state: "attached" });
  say(`планшет закрыли ${caught ? "посреди разборки" : "посреди хода"} и открыли: партия на том же месте`);

  // сервер забыл всё: партия собирается из копии на планшете и ключа с телефона
  const mark = total();
  await play(tablet, phones, () => total() > mark + 12, 90_000);
  await pause(1500);
  const wealth = (await state(phones[0], code)).players.map((p) => p.clean);
  await down();
  await up();
  await until("партия восстановлена", async () => {
    const s = await state(phones[0], code).catch(() => null);
    return !!s?.players;
  }, 60_000);
  assert.deepEqual((await state(phones[0], code)).players.map((p) => p.clean), wealth);
  say("сервер потерял партию: восстановлена из запечатанной копии");

  // новый телефон вместо севшего
  const spare = await browser.newContext({ ...devices["Pixel 7"], locale: "ru-RU" });
  const newer = await open(spare, `/game/${code}`);
  await newer.waitForSelector("text=Кто ты?");
  await shot(newer, "phone-who");
  await newer.click(`button:has-text("Оля")`);
  await tablet.waitForSelector("[aria-label='Другой телефон']", { timeout: 20_000 });
  await shot(newer, "phone-claim");
  await shot(tablet, "tablet-claim");
  assert.equal(await newer.locator(".balances").count(), 0, "до разрешения чужие деньги не видны");
  await tablet.click("button:text-is('Пустить')");
  await newer.waitForSelector(".balances", { timeout: 20_000 });
  await phones[3].page.waitForSelector("text=Кто ты?", { timeout: 20_000 });
  await phones[3].context.close();
  phones[3] = { ...phones[3], page: newer, context: spare };
  watch(newer, "Оля", () => phones[3].id);
  say("другой телефон пустили, старый отключился");

  // отмена ошибки и решение за отошедшего
  await until("есть что отменять", async () => {
    await Promise.all(phones.map(answer));
    await tablet.click("[aria-label='Помощь и отмена']");
    const ok = (await tablet.locator("text=Отменить ошибку").count()) > 0;
    if (!ok) await tablet.click("[aria-label='Закрыть']");
    return ok;
  }, 300_000); // после восстановления из копии отменять нечего до следующего хода
  await shot(tablet, "tablet-help");
  await tablet.click("text=Отменить ошибку");
  await until("ход отмотали", async () => (await state(phones[0], code)).log.some((l) => l.kind === "undo"));
  await until("решили за отошедшего", async () => {
    await tablet.click("[aria-label='Помощь и отмена']");
    const button = tablet.locator("button:has-text('Решить за игрока')").first();
    if (await button.count()) {
      await button.click();
      return true;
    }
    await tablet.click("[aria-label='Закрыть']");
    return false;
  }, 60_000);
  say("отмена хода и ход за отошедшего работают");

  const done = await play(tablet, phones, async () => (await tablet.locator(".final").count()) > 0, 1_500_000);
  assert.ok(done, "партия дошла до конца");
  await pause(1500);
  await shot(tablet, "tablet-final");
  const end = await state(phones[0], code);
  const best = end.result!.ranking[0];
  assert.ok(end.result!.ranking.every((r) => r.worth <= best.worth));
  for (const p of phones) await p.page.waitForSelector(".total", { timeout: 20_000 });
  const winner = phones.find((p) => p.id === best.pid)!;
  await winner.page.waitForSelector("text=Семья теперь твоя");
  await shot(winner.page, "phone-final-winner");
  await shot(phones.find((p) => p !== winner)!.page, "phone-final");
  assert.ok((await tablet.locator(".final h1").innerText()).includes(winner.name));
  say(`победа: ${winner.name}. Кругов: ${end.round}, решений с телефонов: ${total()}, виды вопросов: ${[...new Set(phones.flatMap((p) => [...p.kinds]))].join(", ")}`);
  say(`в чужой ход: ${[...gigs].map(([k, n]) => `${k} ${n}`).join(", ")}`);
  say(`показано: ${[...seen].map(([k, n]) => `${k} ${n}`).join(", ")}`);

  // ещё партию тем же составом, без нового входа
  await tablet.click("text=Ещё партию");
  await tablet.waitForSelector(".lobby");
  await phones[0].page.waitForSelector("text=ты в деле", { timeout: 20_000 });
  say("вторая партия тем же составом: снова в прихожей");
  for (const p of phones) await p.context.close();
  await tabletContext.close();
}

/** От одного до трёх человек. */
async function smallTable(browser: Browser, people: number, bots: number) {
  const { page: tablet, context } = await table(browser);
  await tablet.click("text=Новая игра");
  await tablet.waitForSelector(".lobby");
  const code = await codeOf(tablet);
  const phones: Phone[] = [];
  for (const [name, piece] of [["Ваня", "Туфля"], ["Зина", "Сапоги"], ["Миша", "Чемодан"]].slice(0, people)) phones.push(await seat(browser, code, name, piece));
  for (let i = 0; i < bots; i++) {
    const n = await tablet.locator(".seats li .piece").count();
    await tablet.click("text=Посадить подсадного");
    await tablet.waitForFunction((k) => document.querySelectorAll(".seats li .piece").length > k, n);
  }
  if (people === 1) await shot(tablet, `tablet-lobby-${people}-${bots}`);
  await tablet.click("text=Длинная");
  await tablet.waitForSelector(".cards .card");
  const seats = await tablet.locator(".cards .card").count();
  assert.equal(seats, Math.max(2, people + bots));
  const want = 14 * people;
  const ok = await play(tablet, phones, () => phones.reduce((n, p) => n + p.answers, 0) >= want, 240_000);
  assert.ok(ok, `${people} чел.: игра идёт`);
  await shot(tablet, `tablet-of${seats}`);
  await until("закончить партию", async () => {
    await tablet.click("[aria-label='Помощь и отмена']");
    await tablet.click("text=Закончить партию");
    await tablet.click("text=Точно закончить?");
    await tablet.waitForSelector(".final", { timeout: 20_000 });
    return true;
  });
  await shot(tablet, `tablet-final-of${seats}`);
  say(`${people} чел. и подсадных ${seats - people}: играется, «Закончить» подводит итоги`);
  for (const p of phones) await p.context.close();
  await context.close();
}

async function main() {
  await up();
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  try {
    if (process.env.ONLY !== "small") await fullGame(browser);
    if (process.env.ONLY !== "full") {
      await smallTable(browser, 1, 0);
      await smallTable(browser, 1, 3);
      await smallTable(browser, 2, 0);
      await smallTable(browser, 3, 0);
    }
    assert.deepEqual(crashes, [], "ошибок на страницах нет");
    assert.deepEqual(leaks, [], "чужие грязные деньги никуда не попали");
    say(`проверено ответов сервера: ${answers}, утечек нет, ошибок на страницах нет${SHOTS ? `, снимков: ${shots}` : ""}`);
  } finally {
    await browser.close();
    await down();
  }
}

main().catch((error) => {
  console.error(error, { crashes, leaks: leaks.slice(0, 5) });
  server?.kill("SIGKILL");
  process.exit(1);
});
