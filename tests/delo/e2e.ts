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
/** Кто ведёт партию: сам сайт или отдельный сервер из ops/family-games (тогда сайт собирают с тем же NEXT_PUBLIC_GAMES_API). */
const API = `${process.env.NEXT_PUBLIC_GAMES_API || "/api"}/delo/`;
const SPEED = process.env.DELO_SPEED ?? "5";
const SHOTS = process.env.SHOTS;
/** На какой карте играем: isles или hill. */
const BOARD = process.env.BOARD === "hill" ? "hill" : "isles";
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
    if (!r.url().startsWith(API.startsWith("/") ? URL + API : API)) return;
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
  // видеокарты в тесте нет: 3D на телефоне только у одного, остальные проверяют запасной вид с картинками
  if (name !== "Ваня") await context.addInitScript(() => localStorage.setItem("delo-plain", "1"));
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
    // открытый экран сам не закроется
    const out = page.locator(".errand .btn.quiet:enabled, .errand > .btn.main:enabled");
    if (!(await out.count())) return false;
    await out.first().click({ timeout: 500 });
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
  const owner = [...holds.keys()].length === 0 && Math.random() < 0.4 ? await page.evaluate(() => localStorage.getItem("delo-name")) : null;
  if (owner && what === "Засада") {
    // открыли и задумались: даже свой ход не должен выгнать отсюда
    holds.set(owner, { selector: ".errand h1", first: await firstLine(page, ".errand h1"), until: Date.now() + 7000 });
    return true;
  }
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
  } else if (await panel.locator(".codes").count()) {
    for (let i = 0; i < 4 && (await panel.locator(".codes button:enabled").count()); i++) {
      const open = panel.locator(".codes button:enabled");
      await open.nth(Math.floor((await open.count()) / 2)).click({ timeout: 600 });
      if (i === 1) await shot(page, "errand-code-half");
    }
    await shot(page, `errand-done-${name}`);
  } else {
    for (const i of [1, 4]) await panel.locator(".notes button").nth(i).click({ timeout: 600 });
    await shot(page, "errand-notes-half");
    await panel.locator(".give").click({ timeout: 600 });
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
/** Экран, который телефон обязан держать сам: что на нём и до какого времени проверяем. */
const holds = new Map<string, { selector: string; first: string; until: number }>();
let held = 0;
const firstLine = (page: Page, selector: string) => page.locator(selector).first().innerText({ timeout: 500 }).catch(() => "");
async function answer(phone: Phone): Promise<boolean> {
  const { page } = phone;
  const hold = holds.get(phone.name);
  if (hold) {
    if ((await firstLine(page, hold.selector)) !== hold.first && !page.isClosed() && (await page.locator(".phone.play").count().catch(() => 0))) {
      crashes.push(`${phone.name}: экран сменился сам, пока его читали: ${hold.first.slice(0, 80)}`);
      holds.delete(phone.name);
    } else if (Date.now() > hold.until) {
      held++;
      holds.delete(phone.name);
    } else return false;
  }
  const letters = page.locator(".ask.letters");
  if (await letters.count().catch(() => 0)) {
    await shot(page, `phone-letters-${phone.name}`, 8);
    if (Math.random() < 0.25) {
      const first = await firstLine(page, ".letters li");
      if (first) holds.set(phone.name, { selector: ".letters li", first, until: Date.now() + 5000 });
      return false;
    }
    return letters.locator(".btn").click({ timeout: 600 }).then(() => true, () => false);
  }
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
    } else if (kind === "guess") {
      const range = ask.locator("input");
      const [min, max] = [Number(await range.getAttribute("min")), Number(await range.getAttribute("max"))];
      await range.fill(String(Math.round(min + (max - min) * Math.random())));
      await ask.locator(".guess div button").last().click({ timeout: 800 });
      await shot(page, "phone-guess-set");
      await ask.locator(".btn.main").click({ timeout: 800 });
    } else if (kind === "order") {
      for (let i = 0; i < 4; i++) await ask.locator(".order [aria-pressed='false']").first().click({ timeout: 800 });
      await shot(page, "phone-order-set");
      await ask.locator(".btn.main").click({ timeout: 800 });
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
  phone.page.evaluate(async ([c, id, api]) => {
    const r = await fetch(`${api}state`, { method: "POST", body: JSON.stringify({ code: c, token: localStorage.getItem(`delo-${c}`), id, since: 0 }) });
    return r.json();
  }, [code, phone.id, API] as const) as Promise<Peek & { me: { id: number; clean: number; dirty: number; prompt: { key: string } | null } | null; round: number; style: string; log: { n: number; kind: string }[]; result: { ranking: { pid: number; worth: number }[] } | null }>;

/** Партия встала: показываем, что у кого на экране. */
async function stuck(phones: Phone[], tablet: Page) {
  for (const p of phones) say(`стоим. ${p.name} (ответов ${p.answers}): ${(await p.page.locator(".phone").innerText({ timeout: 800 }).catch(() => "нет экрана")).replace(/\s+/g, " ").slice(0, 260)} | держим: ${holds.get(p.name)?.first ?? "нет"}`);
  say(`планшет: ${(await tablet.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 260)}`);
}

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
  let count = -1;
  let since = Date.now();
  while (Date.now() < end) {
    await Promise.all(phones.map(answer));
    const now = phones.reduce((n, p) => n + p.answers, 0);
    if (now !== count) [count, since] = [now, Date.now()];
    else if (Date.now() - since > 60_000) {
      // партия встала: показываем, что у кого на экране
      since = Date.now();
      await stuck(phones, tablet);
    }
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
  // две карты: выбор помнит планшет, а в партии его видят и телефоны
  await tablet.click("[role='radio']:has-text('Кольцо')");
  await tablet.waitForSelector("[role='radio'][aria-checked='true']:has-text('Кольцо')");
  await pause(SHOTS ? 2500 : 300);
  await shot(tablet, "tablet-title-ring");
  await tablet.click(`[role='radio']:has-text('${BOARD === "isles" ? "Острова" : "Склон"}')`);
  await tablet.waitForSelector(`[role='radio'][aria-checked='true']:has-text('${BOARD === "isles" ? "Острова" : "Склон"}')`);
  await pause(SHOTS ? 2500 : 300);
  await shot(tablet, `tablet-title-${BOARD}`);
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
    p.id = await p.page.evaluate(async ([c, api]) => ((await (await fetch(`${api}join`, { method: "POST", body: JSON.stringify({ code: c, token: localStorage.getItem(`delo-${c}`) }) })).json()) as { id: number }).id, [code, API] as const);
  }
  assert.equal(new Set(phones.map((p) => p.id)).size, 4);

  const total = () => phones.reduce((n, p) => n + p.answers, 0);
  await play(tablet, phones, () => total() >= 40, 420_000);
  assert.ok(total() >= 40, "игра идёт");
  say(`сделано решений: ${total()}`);

  // обновление страницы: телефон сам возвращается на своё место с теми же деньгами
  const before = await state(phones[1], code);
  holds.clear();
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
  const caught = await play(tablet, phones, async () => ["duel", "brawl"].includes((await state(phones[0], code)).scene.t), 90_000);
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

  // сохранили и вышли, сыграли в другую, вернулись: первая на месте
  holds.clear();
  const kept = await state(phones[0], code);
  assert.equal(kept.phase, "play", "партия ещё идёт");
  await until("меню помощи", async () => {
    await tablet.click("[aria-label='Помощь и отмена']", { timeout: 12_000 }).catch(() => {});
    await pause(300);
    return (await tablet.locator("text=Сохранить и выйти").count()) > 0;
  }, 60_000);
  await shot(tablet, "tablet-help-save");
  await tablet.click("text=Сохранить и выйти");
  await tablet.waitForSelector("text=Партия сохранена");
  await shot(tablet, "tablet-saved");
  await phones[0].page.waitForSelector("text=Партия сохранена", { timeout: 15_000 });
  await shot(phones[0].page, "phone-saved");
  await tablet.click("text=Новая игра");
  await tablet.waitForSelector(".lobby");
  assert.notEqual(await codeOf(tablet), code);
  await tablet.click("text=Посадить подсадного");
  await tablet.waitForSelector(".seats li .piece");
  await tablet.reload();
  await tablet.click("text=Продолжить");
  await tablet.waitForSelector("text=Какую партию продолжим?");
  await shot(tablet, "tablet-saves");
  await tablet.click(".save:has-text('круг')");
  await tablet.waitForSelector("text=Играем");
  await shot(tablet, "tablet-welcome");
  await pause(3000);
  const back = await state(phones[0], code);
  assert.deepEqual([back.round, back.scene.t, back.players], [kept.round, kept.scene.t, kept.players], "пока не нажали «Играем», ничего не идёт");
  await tablet.click("text=Играем");
  await until("телефоны снова в игре", async () => (await phones[0].page.locator("text=Партия сохранена").count()) === 0);
  say("партию сохранили, начали другую и вернулись к первой");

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
  holds.clear();
  await phones[3].context.close();
  phones[3] = { ...phones[3], page: newer, context: spare };
  watch(newer, "Оля", () => phones[3].id);
  say("другой телефон пустили, старый отключился");

  // отмена ошибки и решение за отошедшего
  let told = Date.now();
  await until("есть что отменять", async () => {
    await Promise.all(phones.map(answer));
    if (Date.now() - told > 60_000) {
      told = Date.now();
      await stuck(phones, tablet);
    }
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

  // карту меняют посреди партии: деньги, клетки и вопросы остаются прежними
  assert.equal((await state(phones[0], code)).style, BOARD);
  // острова — другая доска, посреди партии их не меняют
  for (const [name, style] of BOARD === "isles" ? [] : ([["Кольцо", "ring"], ["Склон", "hill"]] as const)) {
    const was = await state(phones[0], code);
    await tablet.click("[aria-label='Помощь и отмена']");
    await tablet.click(`text=${name}`);
    await until(`на телефонах ${style}`, async () => (await state(phones[0], code)).style === style);
    const now = await state(phones[0], code);
    if (now.log.at(-1)?.n === was.log.at(-1)?.n) assert.deepEqual(now.players.map((p) => p.clean), was.players.map((p) => p.clean), "карта не трогает деньги");
    await pause(SHOTS ? 4000 : 800);
    await shot(tablet, `tablet-switch-${style}`);
    await shot(phones[0].page, `phone-switch-${style}`);
    await Promise.all(phones.map(answer));
  }
  say("карта сменилась посреди партии туда и обратно");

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
  say(`экран держали открытым, пока вокруг играли: ${held} раз, сам не сменился`);
  assert.ok(held > 0);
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
  // доску можно сменить и в прихожей, когда все уже сидят
  if (BOARD === "isles") {
    await tablet.click(".lobby [role='radio']:has-text('Острова')");
    await tablet.waitForSelector(".lobby [role='radio'][aria-checked='true']:has-text('Острова')");
    await until("доска сменилась", async () => (await state(phones[0], code)).style === "isles");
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
