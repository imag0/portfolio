import { CASINO, CELLS, DISTRICTS, MAX_LEVEL, buildCost, isAsset, pointsOf, priceOf } from "./board";
import { ALLEY_EVENTS, CARDS, EVENTS, FRIENDS, HORSES, JOBS, MISSIONS, NEWS, ODD_JOBS, PIECES, type CardKind, type GameEvent, type Mission, type MissionId, type NewsId, type PieceId } from "./content";
import type { Action, Award, CasinoGame, CellChoice, Claim, DuelGame, Frame, Game, Hands, Log, Option, Player, PlayingCard, Prompt, Reason, Rng, Side, Source } from "./types";

/**
 * Правила «Семейного дела»: чистые функции, без сети и часов.
 *
 * Партия — это стопка вопросов (stack). Верхний ждёт ответа; когда на него ответили, он уходит и открывает следующий.
 * Поэтому сохранение посреди разборки ничем не отличается от сохранения между ходами.
 * Деньги и случайность считаются только здесь.
 */

export const MAX_PLAYERS = 4;
export const START_CLEAN = 1500;
export const SALARY = 200;
export const FAST_MS = 45 * 60_000;
/** Раньше этого времени никто не разоряется: дядя Процент даёт в долг сверх меры. */
export const MERCY_MS = 15 * 60_000;
export const DEBT_CAP = 1000;
/** С таким долгом дядя Процент в конце хода приходит сам. */
export const COLLECT_FROM = 1000;
export const COLLECT = 500;
export const LOAN_FEE = 0.2;
export const INTEREST = 0.2;
export const COMEBACK = 300;
export const BRAWL_EVERY = 4;
export const BET = 100;
/** Новости приходят в начале каждого второго круга. */
export const NEWS_EVERY = 2;
export const PIG = 250;
export const SHAKE = 200;
export const JACKPOT = 300;
const MAX_CARDS = 4;
const SELL = 0.6;
const RENT_LEVEL = [2, 4, 7, 10];

/** Сколько планшет показывает каждую вещь. Телефон до конца показа не торопит. */
const MS: Record<string, number> = {
  turn: 800, roll: 2300, gift: 2600, news: 5200, mission: 3400, pig: 2300, triple: 2200, lap: 1700, buy: 2300, pay: 1700, event: 2600, raid: 4200, casino: 2600, roulette: 6200, race: 9000,
  duel: 2000, step: 1500, duelwin: 2600, brawl: 2600, build: 2200, steal: 2400, broke: 4600, back: 2600, loan: 1700, job: 3200, deal: 2000,
  auction: 1200, sold: 2200, card: 1600, ride: 1700, note: 600, sell: 1500, final: 3000,
};

/** Ускорение партии для автотеста: анимации короче, часы быстрее. В обычной игре всегда 1. */
export const pace = { k: 1 };

const any = <T,>(list: T[], rnd: Rng) => list[Math.floor(rnd() * list.length)];
const die = (rnd: Rng) => 1 + Math.floor(rnd() * 6);
const money = (n: number) => `$${Math.round(n).toLocaleString("ru-RU").replace(/\s/g, " ")}`;
export { money };

export function shuffle<T>(list: T[], rnd: Rng): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// ---------- люди и имущество ----------

export const pl = (g: Game, id: number) => g.players.find((p) => p.id === id)!;
const others = (g: Game, id: number) => g.players.filter((p) => p.id !== id);
export const ownedBy = (g: Game, id: number) => Object.keys(g.assets).map(Number).filter((c) => g.assets[c].owner === id);
const ownerOf = (g: Game, cell: number) => g.assets[cell]?.owner ?? null;
export const hasDistrict = (g: Game, id: number, district: number) => district >= 0 && pointsOf(district).every((c) => ownerOf(g, c) === id);
const districtLevel = (g: Game, district: number) => pointsOf(district).reduce((n, c) => n + g.assets[c].level, 0);
/** Точку из застроенного района нельзя ни отдать, ни отжать, пока не снесён ремонт. */
const loose = (g: Game, cell: number) => cell === CASINO || districtLevel(g, CELLS[cell].district) === 0;

export function rentOf(g: Game, cell: number): number {
  const { owner, level } = g.assets[cell];
  if (owner === null) return 0;
  const full = CELLS[cell].rent * (hasDistrict(g, owner, CELLS[cell].district) ? RENT_LEVEL[level] : 1);
  const mood = on(g, "hot") ? 1.5 : on(g, "fest", CELLS[cell].district) ? 2 : 1;
  return Math.round((full * heat(g) * mood) / 10) * 10;
}

/** Действует ли сейчас городская новость. */
export const on = (g: Game, id: NewsId, district = -1) => g.news?.id === id && (id !== "fest" || g.news.district === district);
const is = (p: Player, piece: PieceId) => p.piece === piece;
const tens = (n: number) => Math.round(n / 10) * 10;
/** Цены с учётом новостей и свойства фигурки. */
export const priceNow = (g: Game, p: Player, cell: number) => tens(CELLS[cell].price * (on(g, "sale") ? 0.7 : 1) * (is(p, "duck") ? 0.85 : 1));
export const buildNow = (g: Game, p: Player, cell: number) => tens(buildCost(cell) * (on(g, "bricks") ? 0.5 : 1) * (is(p, "boots") ? 0.7 : 1));
const feeNow = (g: Game) => (on(g, "kind") ? 0 : LOAN_FEE);
const bribeNow = (g: Game) => (on(g, "hunt") ? 400 : 150);
const chanceNow = (g: Game, job: number) => JOBS[job].chance + (on(g, "luck") ? 15 : 0);
const count = (p: Player, key: string, n = 1) => (p.done[key] = (p.done[key] ?? 0) + n);

/** Город накаляется: после каждой общей заварушки дань растёт на половину от начальной, но не больше чем втрое. */
export const heat = (g: Game) => Math.min(3, 1 + 0.5 * Math.floor(Math.max(0, g.round - 1) / BRAWL_EVERY));

export const assetValue = (g: Game, cell: number) => priceOf(cell) + g.assets[cell].level * (cell === CASINO ? 0 : buildCost(cell));
export const propertyOf = (g: Game, id: number) => ownedBy(g, id).reduce((n, c) => n + assetValue(g, c), 0);
/** Чистый капитал: грязные не считаются никогда. */
export const worthOf = (g: Game, p: Player) => p.clean + propertyOf(g, p.id) - p.debt;
/** Сколько грязных бизнесы отмывают за круг. */
export const washOf = (g: Game, id: number) => ownedBy(g, id).reduce((n, c) => n + (c === CASINO ? 150 : 40 + 40 * g.assets[c].level), 0) * (on(g, "laundry") ? 2 : 1) * (is(pl(g, id), "suitcase") ? 2 : 1);
const funds = (p: Player) => p.clean + p.dirty;

// ---------- запись для планшета ----------

export function log(g: Game, kind: string, pid: number | null, text: string, data: Log["data"] = {}, ms = MS[kind] ?? 1200) {
  const at = Math.max(g.lastTick, g.busy);
  ms = Math.round(ms / pace.k);
  g.log = [...g.log, { n: ++g.logN, kind, at, ms, pid, text, data }].slice(-24);
  g.busy = at + ms;
}

const push = (g: Game, ...frames: Frame[]) => {
  for (const frame of frames) g.stack.push({ ...frame, n: ++g.step });
};
const top = (g: Game) => g.stack[g.stack.length - 1];
const pop = (g: Game) => g.stack.pop();
/** Время на общий ответ отсчитывается с конца показа. */
const deadline = (g: Game, seconds: number) => Math.max(g.lastTick, g.busy) + seconds * 1000;

// ---------- начало ----------

export function createGame(code: string, host: string, session: string, key: string, now: number): Game {
  return {
    v: 1, code, host, session, key, phase: "lobby", mode: "fast", players: [], assets: {}, round: 0, turnNo: 0, elapsed: 0, lastTick: now, lastRound: false,
    busy: 0, stack: [], step: 1, log: [], logN: 0, deck: { events: [], alleys: [], jobs: [] }, news: null, pigs: {}, betrayals: [], result: null, banned: [], saved: [], touched: now,
  };
}

export const cleanName = (name: unknown) => String(name ?? "").replace(/[\p{C}|{}<>]/gu, "").replace(/\s+/g, " ").trim().slice(0, 12);

export function addPlayer(g: Game, seat: { id: number; tok: string; j?: string; name: string; piece?: PieceId; bot?: boolean }) {
  if (g.phase !== "lobby" || g.players.length >= MAX_PLAYERS || g.players.some((p) => p.id === seat.id)) return;
  const taken = g.players.map((p) => p.piece);
  const piece = seat.piece && !taken.includes(seat.piece) ? seat.piece : PIECES.find((x) => !taken.includes(x.id))!.id;
  const base = cleanName(seat.name) || "Инкогнито";
  let name = base;
  for (let n = 2; g.players.some((p) => p.name.toLowerCase() === name.toLowerCase()); n++) name = `${base} ${n}`;
  g.players.push({
    id: seat.id, tok: seat.tok, j: seat.j, name, piece, bot: !!seat.bot, clean: START_CLEAN, dirty: 0, debt: 0, at: 0, laps: 0, broke: false, cards: [], fresh: [], mission: null, done: {}, raided: null,
    stats: { borrowed: 0, rat: 0, duels: 0, broke: 0, washed: 0 },
  });
  g.players.sort((a, b) => a.id - b.id);
}

export function addBot(g: Game) {
  const id = [0, 1, 2, 3].find((i) => !g.players.some((p) => p.id === i));
  const name = FRIENDS.find((x) => !g.players.some((p) => p.name === x));
  if (id !== undefined && name) addPlayer(g, { id, tok: "", name, bot: true });
}

export function startGame(g: Game, rnd: Rng) {
  if (g.phase !== "lobby" || !g.players.length) return;
  while (g.players.length < 2) addBot(g);
  g.players = shuffle(g.players, rnd);
  g.phase = "play";
  g.assets = Object.fromEntries(CELLS.filter((c) => isAsset(c.id)).map((c) => [c.id, { owner: null, level: 0 }]));
  g.round = 1;
  g.turnNo = 0;
  g.elapsed = 0;
  g.lastRound = false;
  g.stack = [];
  g.result = null;
  g.betrayals = [];
  g.news = null;
  g.pigs = {};
  inherit(g, rnd);
  for (const p of g.players) giveCard(g, p, rnd);
  beginTurn(g, 0);
  settle(g, rnd);
}

/** Наследство: каждому по точке подешевле и подороже, чтобы дань и торг начались с первого круга. */
function inherit(g: Game, rnd: Rng) {
  const deck = (from: number) => shuffle(CELLS.filter((c) => c.kind === "point" && c.district >= from && c.district < from + 4).map((c) => c.id), rnd);
  const [cheap, rich] = [deck(0), deck(4)];
  // кто получил лучшую дешёвую, тому дорогая попроще
  const price = (a: number, b: number) => CELLS[a].price - CELLS[b].price;
  const low = cheap.slice(0, g.players.length).sort(price);
  const high = rich.slice(0, g.players.length).sort((a, b) => price(b, a));
  shuffle(g.players, rnd).forEach((p, i) => {
    const cells = [low[i], high[i]];
    for (const c of cells) g.assets[c].owner = p.id;
    log(g, "gift", p.id, `${p.name} получает наследство`, { cells });
  });
}

function giveCard(g: Game, p: Player, rnd: Rng) {
  if (p.cards.length >= MAX_CARDS) return;
  const kinds: CardKind[] = ["steal", "fbi", "outbid", "shake", "shake", "pig", "pig"];
  const card = any(kinds, rnd);
  p.cards.push(card);
  p.fresh.push(card);
}

/** Партии, начатые до появления новых правил, продолжаются с пустыми новыми полями. */
export function upgrade(g: Game): Game {
  g.news ??= null;
  g.pigs ??= {};
  for (const p of g.players) {
    p.fresh ??= [];
    p.mission ??= null;
    p.done ??= {};
  }
  return g;
}

// ---------- поручения ----------

function progressOf(g: Game, p: Player, id: MissionId): number {
  const best = Math.max(0, ...DISTRICTS.map((_, d) => pointsOf(d).filter((c) => ownerOf(g, c) === p.id).length));
  return (MISSIONS[id] as Mission).own ? best : (p.done[id] ?? 0) - (p.mission?.from ?? 0);
}
export function missionOf(g: Game, p: Player) {
  if (!p.mission) return null;
  const m = MISSIONS[p.mission.id] as Mission;
  const now = Math.min(p.mission.goal, Math.max(0, progressOf(g, p, p.mission.id)));
  const shown = m.cash ? `${money(now)} из ${money(p.mission.goal)}` : p.mission.goal > 1 ? `${now} из ${p.mission.goal}` : "";
  return { text: m.text, pay: m.pay, progress: shown, now, goal: p.mission.goal };
}

/** Закрывает выполненные поручения и раздаёт новые. true, если что-то изменилось. */
function runMissions(g: Game, rnd: Rng): boolean {
  let moved = false;
  for (const p of g.players) {
    const m = missionOf(g, p);
    if (!m || p.broke || m.now < m.goal) continue;
    p.clean += m.pay;
    p.mission = null;
    log(g, "mission", p.id, m.text, { amount: m.pay });
    moved = true;
  }
  if (g.stack.some((f) => f.t === "mission")) return moved;
  const idle = g.players.filter((p) => !p.mission && !p.broke);
  if (!idle.length) return moved;
  const open = Object.fromEntries(
    idle.map((p) => {
      const best = progressOf(g, p, "pair");
      const fit = (Object.keys(MISSIONS) as MissionId[]).filter((id) => {
        if (id === "pair") return best < 2;
        if (id === "district") return best < 3;
        if (id === "build") return best >= 3;
        if (id === "bet") return g.players.length > 2;
        return true;
      });
      return [p.id, shuffle(fit, rnd).slice(0, 2)];
    }),
  );
  push(g, { t: "mission", open });
  return true;
}

function beginTurn(g: Game, index: number) {
  const p = g.players[index];
  g.turnNo++;
  log(g, "turn", p.id, `Ходит ${p.name}`);
  push(g, { t: "turn", pid: p.id, stage: "start" });
}

function nextTurn(g: Game, pid: number, rnd: Rng) {
  const index = g.players.findIndex((p) => p.id === pid) + 1;
  if (index < g.players.length) return beginTurn(g, index);
  g.round++;
  if (g.lastRound || (g.mode === "fast" && g.elapsed >= FAST_MS)) return finishGame(g);
  if (g.round % NEWS_EVERY === 0) breakNews(g, rnd);
  beginTurn(g, 0);
  // общая заварушка идёт перед первым ходом нового круга
  if ((g.round - 1) % BRAWL_EVERY === 0) startBrawl(g, rnd);
}

/** {d} в новости — название района. */
export const newsText = (g: Game, text: string) => text.replace("{d}", g.news && g.news.district >= 0 ? DISTRICTS[g.news.district].name : "");
function breakNews(g: Game, rnd: Rng) {
  const id = any((Object.keys(NEWS) as NewsId[]).filter((x) => x !== g.news?.id), rnd);
  // гуляния бывают там, где уже есть чья-то точка
  const busy = DISTRICTS.map((_, d) => d).filter((d) => pointsOf(d).some((c) => ownerOf(g, c) !== null));
  g.news = { id, district: id === "fest" && busy.length ? any(busy, rnd) : id === "fest" ? 0 : -1 };
  log(g, "news", null, newsText(g, NEWS[id].title), { text: NEWS[id].text, short: newsText(g, NEWS[id].short), cells: id === "fest" ? pointsOf(g.news.district) : [] });
}

// ---------- деньги ----------

/** Снять деньги. Возвращает false и ничего не трогает, если не хватает. */
function spend(p: Player, amount: number, source: Source): boolean {
  if (source === "clean" && p.clean >= amount) p.clean -= amount;
  else if (source === "dirty" && p.dirty >= amount) p.dirty -= amount;
  else if (source === "mix" && funds(p) >= amount) {
    const dirty = Math.min(p.dirty, amount);
    p.dirty -= dirty;
    p.clean -= amount - dirty;
  } else return false;
  return true;
}

function receive(g: Game, to: number | "each" | null, from: number, amount: number) {
  if (to === null) return;
  if (to === "each") {
    const list = others(g, from);
    for (const p of list) p.dirty += Math.round(amount / list.length);
  } else pl(g, to).dirty += amount;
}

function lend(g: Game, p: Player, amount: number) {
  p.dirty += amount;
  p.debt += Math.round(amount * (1 + feeNow(g)));
  p.stats.borrowed += amount;
  log(g, "loan", p.id, `${p.name}: заём ${money(amount)} у дяди Процента`, { amount });
}

const canBorrow = (g: Game, p: Player, amount: number) => p.debt + amount * (1 + feeNow(g)) <= DEBT_CAP;
const missing = (p: Player, amount: number) => Math.ceil((amount - funds(p)) / 50) * 50;

/** Снести самый дорогой ремонт района или продать саму точку. */
export function sellPrice(g: Game, cell: number) {
  const full = cell !== CASINO && g.assets[cell].level ? buildCost(cell) : priceOf(cell);
  return Math.round((full * SELL) / 10) * 10;
}
const sellable = (g: Game, id: number) => ownedBy(g, id).filter((c) => c === CASINO || g.assets[c].level > 0 || loose(g, c));

function sell(g: Game, p: Player, cell: number) {
  const gain = sellPrice(g, cell);
  const asset = g.assets[cell];
  p.clean += gain;
  if (asset.level) {
    asset.level--;
    log(g, "sell", p.id, `${p.name} разбирает ремонт: ${CELLS[cell].name}, ${money(gain)}`, { cell, amount: gain });
  } else {
    asset.owner = null;
    log(g, "sell", p.id, `${p.name} продаёт: ${CELLS[cell].name}, ${money(gain)}`, { cell, amount: gain });
  }
}

function bankrupt(g: Game, p: Player, creditor: number | "each" | null) {
  receive(g, creditor, p.id, funds(p));
  p.clean = 0;
  p.dirty = 0;
  p.debt = 0;
  p.broke = true;
  p.cards = [];
  p.stats.broke++;
  for (const cell of ownedBy(g, p.id)) g.assets[cell] = { owner: null, level: 0 };
  log(g, "broke", p.id, `${p.name} теряет всё. И штаны`);
}

function raid(g: Game, p: Player, why: string) {
  if (on(g, "calm")) return log(g, "note", p.id, "ФБР в отпуске: облава отменяется", {}, 1600);
  // у туфли заначка в цементе: половину не выковыряли
  const found = is(p, "shoe") ? Math.ceil(p.dirty / 20) * 10 : p.dirty;
  p.dirty -= Math.min(p.dirty, found);
  p.raided = found;
  log(g, "raid", p.id, found ? `${why} Нашли ${money(found)}` : `${why} Нашли только пыль`, { amount: found });
}

function passStart(g: Game, p: Player, rnd: Rng) {
  p.laps++;
  const salary = (on(g, "salary") ? 400 : SALARY) + (is(p, "cadillac") ? 100 : 0);
  count(p, "lap");
  const washed = Math.min(p.dirty, washOf(g, p.id));
  p.dirty -= washed;
  p.clean += salary + washed;
  p.stats.washed += washed;
  count(p, "wash", washed);
  if (p.debt) p.debt += Math.ceil((p.debt * INTEREST) / 10) * 10;
  log(g, "lap", p.id, `${p.name}: круг пройден, ${money(salary + washed)} чистыми`, { salary, washed });
  giveCard(g, p, rnd);
  if (is(p, "dumpling")) giveCard(g, p, rnd);
}

function build(g: Game, p: Player, cell: number, free = false) {
  if (!free && !spend(p, buildNow(g, p, cell), "clean")) return;
  count(p, "build");
  g.assets[cell].level++;
  log(g, "build", p.id, `${p.name} строит: ${CELLS[cell].name}`, { cell, level: g.assets[cell].level });
}
const buildable = (g: Game, p: Player) => ownedBy(g, p.id).filter((c) => c !== CASINO && g.assets[c].level < MAX_LEVEL && hasDistrict(g, p.id, CELLS[c].district) && p.clean >= buildNow(g, p, c));

// ---------- выбор хода ----------

export type Landing = { sum: number; cell: number; path: number[]; fork: boolean };
/** Куда можно прийти: сумма любых двух кубиков из трёх. */
export function landings(p: Player, dice: number[]): Landing[] {
  const sums = new Set<number>();
  dice.forEach((a, i) => dice.forEach((b, j) => j > i && sums.add(a + b)));
  return [...sums].sort((a, b) => a - b).map((sum) => {
    const path: number[] = [];
    let at = p.at;
    let fork = false;
    for (let i = 0; i < sum; i++) {
      if (CELLS[at].next.length > 1) fork = true;
      at = CELLS[at].next[0];
      path.push(at);
    }
    return { sum, cell: at, path, fork };
  });
}

const PLACE: Record<string, string> = {
  start: "Зарплата", event: "Что-нибудь да случится", transport: "Можно уехать дальше", shark: "Занять или вернуть долг", casino: "Сыграть на грязные", races: "Ставят все", job: "Озолотит или разорит", alley: "Темно",
};
function landingText(g: Game, p: Player, l: Landing): Option {
  const cell = CELLS[l.cell];
  const owner = ownerOf(g, l.cell);
  let sub = PLACE[cell.kind] ?? "";
  let tone: Option["tone"];
  if (cell.kind === "point") {
    if (owner === null) {
      const price = priceNow(g, p, l.cell);
      sub = `Свободно, ${money(price)}`;
      if (p.clean >= price) tone = "main";
    } else if (owner === p.id) sub = "Твоя точка, отдыхай";
    else {
      sub = `Дань ${money(rentOf(g, l.cell))}: ${pl(g, owner).name}`;
      tone = "danger";
    }
  }
  if (cell.kind === "fbi") {
    sub = on(g, "calm") ? "ФБР в отпуске" : p.dirty ? `Облава: под угрозой ${money(p.dirty)}` : "Искать у тебя нечего";
    if (p.dirty && !on(g, "calm")) tone = "danger";
  }
  const extra = [
    g.pigs[l.cell] !== undefined && g.pigs[l.cell] !== p.id && `Свинья! Минус ${money(PIG)}`,
    others(g, p.id).some((x) => x.at === l.cell && !x.broke) && cell.kind !== "start" && !(cell.kind === "point" && owner !== null && owner !== p.id) && "Будет разборка",
    l.path.includes(0) && l.cell !== 0 && "и зарплата по пути",
    l.fork && "есть переулок",
  ].filter(Boolean);
  if (g.pigs[l.cell] !== undefined && g.pigs[l.cell] !== p.id) tone = "danger";
  return { id: String(l.sum), label: `${l.sum}: ${cell.name}`, sub: [sub, ...extra].filter(Boolean).join(". "), tone };
}

// ---------- движение ----------

function walk(g: Game, frame: Extract<Frame, { t: "move" }>, rnd: Rng) {
  const p = pl(g, frame.pid);
  const path: number[] = [];
  let lapped = false;
  while (frame.left > 0) {
    const ways = CELLS[p.at].next;
    if (ways.length > 1 && frame.way === undefined) break;
    p.at = ways[frame.way ?? 0];
    frame.way = undefined;
    frame.left--;
    path.push(p.at);
    if (p.at === 0) lapped = true;
  }
  if (path.length) log(g, "move", p.id, "", { path }, 350 + path.length * 300);
  if (lapped) passStart(g, p, rnd);
  count(p, "alley", path.filter((c) => CELLS[c].kind === "alley").length ? 1 : 0);
  if (frame.left === 0) {
    pop(g);
    land(g, p, rnd);
  }
}

function moveTo(g: Game, p: Player, cell: number, rnd: Rng, forward = true) {
  const path: number[] = [];
  let at = p.at;
  while (forward && at !== cell && path.length < CELLS.length) {
    at = CELLS[at].next[0];
    path.push(at);
  }
  p.at = cell;
  log(g, "move", p.id, "", { path, fast: true }, 500 + Math.min(12, path.length) * 160);
  if (path.includes(0)) passStart(g, p, rnd);
  land(g, p, rnd);
}

const nextOfKind = (from: number, kind: string) => {
  let at = from;
  for (let i = 0; i < CELLS.length; i++) {
    at = CELLS[at].next[0];
    if (CELLS[at].kind === kind) return at;
  }
  return from;
};

function land(g: Game, p: Player, rnd: Rng) {
  const cell = CELLS[p.at];
  const owner = ownerOf(g, cell.id);
  const rival = others(g, p.id).find((x) => x.at === p.at && !x.broke);
  const enemy = cell.kind === "point" && owner !== null && owner !== p.id;
  // сперва клетка ложится в стопку, потом поверх неё встреча: разборка решается раньше
  arrive(g, p, rnd);
  if (rival && cell.kind !== "start" && !enemy) startDuel(g, p.id, rival.id, { kind: "clash", stake: 100 }, rnd);
  const pig = g.pigs[p.at];
  if (pig !== undefined && pig !== p.id) {
    delete g.pigs[p.at];
    const owner = pl(g, pig);
    owner.stats.rat++;
    log(g, "pig", p.id, `${p.name} находит свинью. Привет передаёт ${owner.name}`, { cell: p.at });
    push(g, { t: "pay", pid: p.id, to: pig, amount: PIG, why: "Тебе подложили свинью" });
  }
}

function arrive(g: Game, p: Player, rnd: Rng) {
  const cell = CELLS[p.at];
  const owner = ownerOf(g, cell.id);
  switch (cell.kind) {
    case "point":
      if (owner === null) return void push(g, { t: "buy", pid: p.id, cell: cell.id });
      if (owner !== p.id) push(g, { t: "rent", pid: p.id, cell: cell.id, amount: rentOf(g, cell.id) });
      return;
    case "event":
      return runEvent(g, p, EVENTS[draw(g, "events", EVENTS.length, rnd)], rnd);
    case "alley":
      if (on(g, "dark")) p.dirty += 150;
      return runEvent(g, p, ALLEY_EVENTS[draw(g, "alleys", ALLEY_EVENTS.length, rnd)], rnd);
    case "casino":
      return void push(g, { t: "casino", pid: p.id, stage: "door", game: null, stake: 0, plays: 0, hands: {}, deck: [] });
    case "races":
      log(g, "note", p.id, "Ипподром «Подкова»: ставят все");
      return void push(g, { t: "races", bets: {}, until: deadline(g, 30) });
    case "shark":
      return void push(g, { t: "shark", pid: p.id });
    case "job":
      return void push(g, { t: "job", pid: p.id, job: draw(g, "jobs", JOBS.length, rnd) });
    case "transport":
      return void push(g, { t: "ride", pid: p.id, to: nextOfKind(p.at, "transport") });
    case "fbi":
      if (on(g, "calm")) return log(g, "note", p.id, "ФБР в отпуске. На двери записка: «Не шалите»", {}, 1800);
      return void push(g, { t: "fbi", pid: p.id, bribe: bribeNow(g) });
    default:
      return;
  }
}

function draw(g: Game, name: keyof Game["deck"], size: number, rnd: Rng): number {
  if (!g.deck[name].length) g.deck[name] = shuffle(Array.from({ length: size }, (_, i) => i), rnd);
  return g.deck[name].pop()!;
}

function runEvent(g: Game, p: Player, event: GameEvent, rnd: Rng) {
  const { effect, value } = event;
  const mine = ownedBy(g, p.id).filter((c) => c !== CASINO);
  log(g, "event", p.id, event.title, { text: event.text, effect: effect.replace(/[+:-]/, ""), good: /^(c|d|each|point|up|card)(\+|$)|^debt-|^poor/.test(effect), value }, 1500 + event.text.length * 38);
  switch (effect) {
    case "c+":
      p.clean += value;
      break;
    case "d+":
      p.dirty += value;
      break;
    case "pay":
      push(g, { t: "pay", pid: p.id, to: null, amount: value, why: event.title });
      break;
    case "each+":
      for (const x of others(g, p.id)) {
        const sum = Math.min(value, x.clean);
        x.clean -= sum;
        p.clean += sum;
      }
      break;
    case "each-":
      push(g, { t: "pay", pid: p.id, to: "each", amount: value * (g.players.length - 1), why: event.title });
      break;
    case "raid":
      raid(g, p, "Агент Сухарев заходит без стука.");
      break;
    case "raidrich": {
      const rich = [...g.players].filter((x) => !x.broke).sort((a, b) => worthOf(g, b) - worthOf(g, a))[0] ?? p;
      raid(g, rich, `${rich.name}, это к вам.`);
      break;
    }
    case "raidall":
      for (const x of g.players) if (!x.broke) raid(g, x, `${x.name}, руки на стол.`);
      break;
    case "card":
      giveCard(g, p, rnd);
      break;
    case "go": {
      const target = event.where === "start" ? 0 : nextOfKind(p.at, event.where);
      moveTo(g, p, target, rnd);
      break;
    }
    case "point-":
      if (mine.length) push(g, { t: "pay", pid: p.id, to: null, amount: value * mine.length, why: event.title });
      break;
    case "point+":
      p.clean += value * mine.length;
      break;
    case "up": {
      const free = mine.filter((c) => g.assets[c].level < MAX_LEVEL && hasDistrict(g, p.id, CELLS[c].district));
      if (free.length) build(g, p, any(free, rnd), true);
      else p.clean += 100;
      break;
    }
    case "down": {
      const built = mine.filter((c) => g.assets[c].level > 0);
      if (built.length) {
        const cell = any(built, rnd);
        g.assets[cell].level--;
        log(g, "sell", p.id, `${CELLS[cell].name}: ремонт насмарку`, { cell, amount: 0 });
      } else push(g, { t: "pay", pid: p.id, to: null, amount: 100, why: event.title });
      break;
    }
    case "debt+":
      p.debt += value;
      break;
    case "debt-":
      p.debt = Math.max(0, p.debt - value);
      break;
    case "poor+": {
      const poor = [...g.players].sort((a, b) => worthOf(g, a) - worthOf(g, b))[0];
      poor.clean += value;
      break;
    }
    case "rich": {
      const rich = [...g.players].filter((x) => !x.broke).sort((a, b) => worthOf(g, b) - worthOf(g, a))[0];
      if (rich) push(g, { t: "pay", pid: rich.id, to: null, amount: value, why: event.title });
      break;
    }
  }
}

// ---------- карты и «очко» ----------

const RANKS: [string, number][] = [["6", 6], ["7", 7], ["8", 8], ["9", 9], ["10", 10], ["В", 2], ["Д", 3], ["К", 4], ["Т", 11]];
const freshDeck = (rnd: Rng): PlayingCard[] => shuffle(["♠", "♥", "♣", "♦"].flatMap((suit) => RANKS.map(([rank, value]) => ({ rank, suit, value }))), rnd);
export const total = (cards: PlayingCard[]) => (cards.length === 2 && cards.every((c) => c.rank === "Т") ? 21 : cards.reduce((n, c) => n + c.value, 0));

function dealHands(ids: number[], deck: PlayingCard[]): Hands {
  return Object.fromEntries(ids.map((id) => [id, { cards: [deck.pop()!, deck.pop()!], done: false }]));
}
function hit(hand: Hands[number], deck: PlayingCard[]) {
  hand.cards.push(deck.pop()!);
  if (total(hand.cards) >= 21) hand.done = true;
}
const points21 = (cards: PlayingCard[]) => (total(cards) > 21 ? 0 : total(cards));

// ---------- разборки ----------

function startDuel(g: Game, a: number, b: number, reason: Reason, rnd: Rng) {
  const live = !pl(g, a).bot && !pl(g, b).bot;
  // одна игра на руки и голову, одна на удачу: есть из чего выбрать
  const skill: DuelGame[] = ["tap", "quick", "rps", "ttt", ...(live ? (["arm"] as const) : [])];
  const luck: DuelGame[] = ["dice", "ochko", "coin", "quick", "tap"];
  const first = any(skill, rnd);
  const options = [first, any(luck.filter((x) => x !== first), rnd)];
  const why = reason.kind === "rent" ? "не хочет платить" : reason.kind === "steal" ? "хочет отжать точку" : reason.kind === "shake" ? "не считает себя должником" : "не разойтись на тротуаре";
  log(g, "duel", a, `${pl(g, a).name} против ${pl(g, b).name}: ${why}`, { a, b, reason });
  push(g, { t: "duel", a, b, reason, stage: "pick", options, game: null, bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], board: ".........", mover: a });
}

type Duel = Extract<Frame, { t: "duel" }>;
type Brawl = Extract<Frame, { t: "brawl" }>;

function openPlay(g: Game, d: Duel, rnd: Rng) {
  d.stage = "play";
  d.rolls = {};
  d.picks = {};
  d.board = ".........";
  d.mover = d.tries % 2 ? d.b : d.a;
  if (d.game === "ochko") {
    d.deck = freshDeck(rnd);
    d.hands = dealHands([d.a, d.b], d.deck);
    for (const id of [d.a, d.b]) if (total(d.hands[id].cards) >= 21) d.hands[id].done = true;
    checkDuel(g, d, rnd);
  }
}

const RPS_BEATS: Record<string, string> = { rock: "scissors", scissors: "paper", paper: "rock" };
export const RPS_NAMES: Record<string, string> = { rock: "камень", scissors: "ножницы", paper: "бумага" };
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export const tttWinner = (board: string) => {
  const line = LINES.find(([a, b, c]) => board[a] !== "." && board[a] === board[b] && board[b] === board[c]);
  return line ? board[line[0]] : null;
};

function checkDuel(g: Game, d: Duel, rnd: Rng) {
  const { a, b } = d;
  const again = (text: string, data: Log["data"]) => {
    log(g, "step", null, text, { game: d.game, a, b, ...data }, 2200);
    d.tries++;
    // бесконечных ничьих не бывает
    if (d.tries >= 5) return endDuel(g, d, rnd() < 0.5 ? a : b, "Ничья надоела. Решила монетка", {}, rnd);
    openPlay(g, d, rnd);
  };
  if (d.game === "dice" && d.rolls[a] && d.rolls[b]) {
    const x = d.rolls[a][0] + d.rolls[a][1];
    const y = d.rolls[b][0] + d.rolls[b][1];
    const data = { rolls: { [a]: d.rolls[a], [b]: d.rolls[b] } };
    return x === y ? again(`По ${x}. Ещё раз`, data) : endDuel(g, d, x > y ? a : b, `${Math.max(x, y)} против ${Math.min(x, y)}`, data, rnd);
  }
  if (d.game === "rps" && d.picks[a] && d.picks[b]) {
    const data = { picks: { [a]: d.picks[a], [b]: d.picks[b] } };
    if (d.picks[a] === d.picks[b]) return again(`У обоих ${RPS_NAMES[d.picks[a]]}. Ещё раз`, data);
    const winner = RPS_BEATS[d.picks[a]] === d.picks[b] ? a : b;
    const loser = winner === a ? b : a;
    return endDuel(g, d, winner, `${RPS_NAMES[d.picks[winner]]} против ${RPS_NAMES[d.picks[loser]]}`, data, rnd);
  }
  if (d.game === "ochko" && d.hands[a]?.done && d.hands[b]?.done) {
    const x = points21(d.hands[a].cards);
    const y = points21(d.hands[b].cards);
    const data = { hands: { [a]: d.hands[a].cards, [b]: d.hands[b].cards } };
    if (x === y) return again(x ? `По ${x}. Пересдача` : "Перебор у обоих. Пересдача", data);
    const say = (n: number) => (n ? String(n) : "перебора");
    return endDuel(g, d, x > y ? a : b, `${Math.max(x, y)} против ${say(Math.min(x, y))}`, data, rnd);
  }
  if (d.game === "ttt") {
    const won = tttWinner(d.board);
    if (won) return endDuel(g, d, won === "X" ? a : b, "Три в ряд", { board: d.board }, rnd);
    if (!d.board.includes(".")) return again("Ничья. Новое поле", { board: d.board });
  }
  if ((d.game === "tap" || d.game === "quick") && d.picks[a] && d.picks[b]) {
    const [x, y] = [Number(d.picks[a]), Number(d.picks[b])];
    const data = { scores: { [a]: x, [b]: y } };
    if (x === y) return again(x === FALSE_START ? "Оба поторопились. Ещё раз" : "Ноздря в ноздрю. Ещё раз", data);
    const best = d.game === "tap" ? Math.max(x, y) : Math.min(x, y);
    const rest = best === x ? y : x;
    return endDuel(g, d, best === x ? a : b, `${scoreText(d.game, best)} против ${scoreText(d.game, rest, true)}`, data, rnd);
  }
  if (d.game === "arm" && d.picks[a] && d.picks[b]) {
    if (d.picks[a] === d.picks[b]) return endDuel(g, d, Number(d.picks[a]), "Рука на столе", {}, rnd);
    log(g, "step", null, "Показания расходятся. Кто победил на самом деле?", { game: "arm", a, b });
    d.picks = {};
    d.tries++;
  }
}

/** Фальстарт в игре на скорость. */
export const FALSE_START = 9999;
export const scoreText = (game: string, n: number, against = false) => (game === "tap" ? String(n) : n >= FALSE_START ? (against ? "фальстарта" : "фальстарт") : `${(n / 1000).toFixed(2).replace(".", ",")} с`);
/** Результат игры на скорость приходит с телефона, поэтому сервер режет невозможное. */
function readScore(game: string, value: unknown): string | null {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 0) return null;
  // быстрее десятой секунды человек не реагирует: это угадывание
  return String(game === "tap" ? Math.min(75, n) : n < 100 ? FALSE_START : Math.min(FALSE_START, n));
}

function endDuel(g: Game, d: Duel, winner: number, text: string, data: Log["data"], rnd: Rng) {
  const w = pl(g, winner);
  const loser = pl(g, winner === d.a ? d.b : d.a);
  pop(g);
  w.stats.duels++;
  count(w, "duels");
  w.dirty += (is(w, "goose") ? 150 : 0) + (on(g, "fight") ? 200 : 0);
  const right = Object.entries(d.bets).filter(([, on]) => on === winner).map(([id]) => Number(id));
  for (const id of right) {
    pl(g, id).dirty += BET * 2;
    count(pl(g, id), "bet");
  }
  log(g, "duelwin", winner, `${w.name} побеждает: ${text}`, { game: d.game, a: d.a, b: d.b, winner, right, ...data }, d.game === "coin" ? 3600 : 3000);
  const { reason } = d;
  if (reason.kind === "shake") {
    if (winner !== d.a) push(g, { t: "pay", pid: d.a, to: d.b, amount: reason.amount * 2, why: "Долг вдвойне" });
    return;
  }
  if (reason.kind === "rent") {
    if (winner !== d.a) push(g, { t: "pay", pid: d.a, to: d.b, amount: reason.amount * 2, why: "Дань вдвойне" });
  } else if (reason.kind === "clash") {
    push(g, { t: "pay", pid: loser.id, to: winner, amount: reason.stake, why: "За тротуар" });
  } else if (winner === d.a) {
    g.assets[reason.cell].owner = d.a;
    w.stats.rat += 3;
    g.betrayals.push({ pid: d.a, victim: d.b, score: CELLS[reason.cell].price, text: `${w.name} отжимает точку «${CELLS[reason.cell].sign}» у игрока ${loser.name}` });
    log(g, "steal", d.a, `${CELLS[reason.cell].name} меняет хозяина`, { cell: reason.cell });
  } else w.dirty += 100;
  void rnd;
}

function startBrawl(g: Game, rnd: Rng) {
  const game = any(["tap", "quick", "tap", "quick", "dice", "ochko", "coin"] as const, rnd);
  let pot = 200;
  for (const p of g.players) {
    // взнос с тех, у кого есть; остальных пускают из жалости
    if (spend(p, 100, "clean") || spend(p, 100, "mix")) pot += 100;
  }
  const names = { dice: "Кости: у кого больше", ochko: "«Очко»: кто ближе к 21", coin: "Монетка: ошибся и вылетел", tap: "Натапай: кто больше за 5 секунд", quick: "Бей по сигналу: кто быстрее" };
  log(g, "brawl", null, "Общая заварушка", { game, pot, text: `${names[game]}. На кону ${money(pot)}` });
  const f: Brawl = { t: "brawl", game, pot, alive: g.players.map((p) => p.id), rolls: {}, picks: {}, hands: {}, deck: [], tries: 0 };
  push(g, f);
  openBrawl(g, top(g) as Brawl, rnd);
}

function openBrawl(g: Game, f: Brawl, rnd: Rng) {
  f.rolls = {};
  f.picks = {};
  if (f.game === "ochko") {
    f.deck = freshDeck(rnd);
    f.hands = dealHands(f.alive, f.deck);
    for (const id of f.alive) if (total(f.hands[id].cards) >= 21) f.hands[id].done = true;
    checkBrawl(g, f, rnd);
  }
}

function checkBrawl(g: Game, f: Brawl, rnd: Rng) {
  let left: number[] | null = null;
  let text = "";
  let data: Log["data"] = {};
  if (f.game === "dice" && f.alive.every((id) => f.rolls[id])) {
    const sum = (id: number) => f.rolls[id][0] + f.rolls[id][1];
    const best = Math.max(...f.alive.map(sum));
    left = f.alive.filter((id) => sum(id) === best);
    text = `Больше всех: ${best}`;
    data = { rolls: f.rolls };
  }
  if (f.game === "ochko" && f.alive.every((id) => f.hands[id].done)) {
    const best = Math.max(...f.alive.map((id) => points21(f.hands[id].cards)));
    left = f.alive.filter((id) => points21(f.hands[id].cards) === best);
    text = best ? `Лучшая рука: ${best}` : "Перебор у всех";
    data = { hands: Object.fromEntries(f.alive.map((id) => [id, f.hands[id].cards])) };
  }
  if (f.game === "coin" && f.alive.every((id) => f.picks[id])) {
    const side = rnd() < 0.5 ? "heads" : "tails";
    const right = f.alive.filter((id) => f.picks[id] === side);
    left = right.length ? right : f.alive;
    text = `${side === "heads" ? "Орёл" : "Решка"}. ${right.length ? "Остальные вылетают" : "Никто не угадал"}`;
    data = { side, picks: f.picks };
  }
  if ((f.game === "tap" || f.game === "quick") && f.alive.every((id) => f.picks[id])) {
    const score = (id: number) => Number(f.picks[id]);
    const best = f.game === "tap" ? Math.max(...f.alive.map(score)) : Math.min(...f.alive.map(score));
    left = f.alive.filter((id) => score(id) === best);
    text = best === FALSE_START ? "Поторопились все" : `Лучший результат: ${scoreText(f.game, best)}`;
    data = { scores: Object.fromEntries(f.alive.map((id) => [id, score(id)])) };
  }
  if (!left) return;
  f.tries++;
  if (left.length > 1 && f.tries < 12) {
    log(g, "step", null, `${text}. Дальше: ${left.map((id) => pl(g, id).name).join(", ")}`, { game: f.game, brawl: true, left, ...data }, 2600);
    f.alive = left;
    return openBrawl(g, f, rnd);
  }
  const winner = left.length > 1 ? any(left, rnd) : left[0];
  pop(g);
  pl(g, winner).dirty += f.pot;
  log(g, "duelwin", winner, `${pl(g, winner).name} забирает банк ${money(f.pot)}`, { game: f.game, brawl: true, winner, pot: f.pot, ...data }, 3200);
}

// ---------- казино ----------

/** Выплата вместе со ставкой. Преимущество заведения: рулетка 5,3 %, кости 8,3 %, «очко» 6,7 % (см. тесты). */
export const PAYS = { color: 2, zero: 18, dice: 2.2, seven: 5.5, ochko: 2 };
const RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
export const colorOf = (n: number) => (n === 0 || n === 37 ? "green" : RED.includes(n) ? "red" : "black");

function settleCasino(g: Game, f: Extract<Frame, { t: "casino" }>, back: number) {
  const p = pl(g, f.pid);
  const owner = ownerOf(g, CASINO);
  p.dirty += back;
  if (back > f.stake) count(p, "casino");
  if (owner !== null && owner !== p.id) {
    const boss = pl(g, owner);
    // хозяин забирает проигрыши и платит выигрыши; если в кассе пусто, доплачивает заведение
    boss.dirty = Math.max(0, boss.dirty + f.stake - back);
  }
  f.stage = "again";
  f.plays++;
}

function spin(g: Game, f: Extract<Frame, { t: "casino" }>, bet: string, rnd: Rng) {
  const p = pl(g, f.pid);
  if (f.game === "roulette") {
    const n = Math.floor(rnd() * 38);
    const win = bet === "zero" ? colorOf(n) === "green" : colorOf(n) === bet;
    const back = win ? f.stake * (bet === "zero" ? PAYS.zero : PAYS.color) : 0;
    const names: Record<string, string> = { red: "красное", black: "чёрное", zero: "зеро" };
    log(g, "roulette", p.id, win ? `${p.name} выигрывает ${money(back)}` : `${p.name} проигрывает ${money(f.stake)}`, { n, bet, betName: names[bet], stake: f.stake, back });
    settleCasino(g, f, back);
  } else if (f.game === "dice") {
    const roll: [number, number] = [die(rnd), die(rnd)];
    const sum = roll[0] + roll[1];
    const win = bet === "seven" ? sum === 7 : bet === "low" ? sum < 7 : sum > 7;
    const back = win ? Math.round(f.stake * (bet === "seven" ? PAYS.seven : PAYS.dice)) : 0;
    log(g, "casino", p.id, win ? `${sum}. ${p.name} выигрывает ${money(back)}` : `${sum}. ${p.name} проигрывает ${money(f.stake)}`, { game: "dice", dice: roll, back, stake: f.stake }, 3800);
    settleCasino(g, f, back);
  }
}

/** Крупье берёт до 17. */
export function dealerPlays(cards: PlayingCard[], deck: PlayingCard[]) {
  while (total(cards) < 17) cards.push(deck.pop()!);
}

function finishCards(g: Game, f: Extract<Frame, { t: "casino" }>) {
  const p = pl(g, f.pid);
  const mine = f.hands[p.id].cards;
  const dealer = f.hands[-1].cards;
  if (points21(mine)) dealerPlays(dealer, f.deck);
  const x = points21(mine);
  const y = points21(dealer);
  const back = !x ? 0 : x > y ? f.stake * PAYS.ochko : x === y ? f.stake : 0;
  log(g, "casino", p.id, x && x === y ? `По ${x}. Ставка возвращается` : back ? `${x} против ${y || "перебора"}. ${p.name} выигрывает ${money(back)}` : `${x || "Перебор"}${x ? ` против ${y}` : ""}. ${p.name} проигрывает ${money(f.stake)}`, { game: "ochko", mine, dealer, back, stake: f.stake }, 3800);
  settleCasino(g, f, back);
}

// ---------- вопросы ----------

const cellChoice = (g: Game, id: number, sub: string): CellChoice => ({ id, name: CELLS[id].name, sub, district: CELLS[id].district });
const affordBet = (p: Player) => !p.broke && funds(p) >= BET;
const duelBettors = (g: Game, d: Duel) => g.players.filter((p) => p.id !== d.a && p.id !== d.b && affordBet(p));
const raceBettors = (g: Game) => g.players.filter(affordBet);
const canBid = (g: Game, f: Extract<Frame, { t: "auction" }>) =>
  g.players.filter((p) => !p.broke && p.id !== f.by && !f.out.includes(p.id) && (p.clean >= f.bid + 100 || (f.by !== null && p.cards.includes("outbid") && p.clean >= f.bid)));

const traded = (g: Game, id: number) => ownedBy(g, id).filter((c) => loose(g, c));
const stealable = (g: Game, id: number) => Object.keys(g.assets).map(Number).filter((c) => c !== CASINO && g.assets[c].owner !== null && g.assets[c].owner !== id && loose(g, c));
const sideText = (g: Game, s: Side) => [...s.cells.map((c) => CELLS[c].name), ...(s.money ? [`${money(s.money)} чистыми`] : [])];

/** Карты, которые можно сыграть прямо сейчас. */
function tricksOf(g: Game, p: Player): Option[] {
  const foes = others(g, p.id).some((x) => !x.broke);
  const can: Record<CardKind, boolean> = {
    steal: stealable(g, p.id).length > 0, fbi: foes && !on(g, "calm"), shake: foes, pig: CELLS[p.at].kind !== "start" && g.pigs[p.at] === undefined, outbid: false,
  };
  return (Object.keys(CARDS) as CardKind[]).filter((c) => can[c] && p.cards.includes(c)).map((c) => ({ id: c, label: CARDS[c].title, sub: CARDS[c].text, tone: "danger" }));
}
const playCard = (p: Player, card: CardKind) => {
  p.cards.splice(p.cards.indexOf(card), 1);
  count(p, "trick");
};

function affairsOf(g: Game, p: Player): Option[] {
  const list: Option[] = [];
  const partner = others(g, p.id).some((x) => !x.broke);
  if (partner && (traded(g, p.id).length || others(g, p.id).some((x) => traded(g, x.id).length))) list.push({ id: "deal", label: "Сделка", sub: "Обсудили вслух, теперь оформить" });
  if (buildable(g, p).length) list.push({ id: "build", label: "Строить", sub: "Твой район готов к ремонту" });
  if (tricksOf(g, p).length) list.push({ id: "trick", label: "Сделать подлянку", sub: tricksOf(g, p).map((o) => o.label).join(", "), tone: "danger" });
  if (p.debt > 0 && funds(p) > 0) list.push({ id: "repay", label: "Вернуть долг", sub: `Дядя Процент ждёт ${money(p.debt)}` });
  return list;
}

function repayOptions(p: Player): Option[] {
  const list: Option[] = [];
  const dirty = Math.min(p.debt, p.dirty);
  const clean = Math.min(p.debt, p.clean);
  if (dirty) list.push({ id: "dirty", label: `Вернуть ${money(dirty)}`, sub: "грязными", tone: "dirty" });
  if (clean) list.push({ id: "clean", label: `Вернуть ${money(clean)}`, sub: "чистыми" });
  return list;
}

/**
 * Метка вопроса. На личный вопрос отвечает один человек, и метка меняется после любого шага.
 * На общий отвечают сразу несколько: чужой ответ не должен сбрасывать мой, поэтому метка зависит только от моего продвижения.
 */
function keyOf(g: Game, f: Frame, pid: number): string {
  const common = `${g.turnNo}.f${f.n}`;
  if (f.t === "auction") return `${common}.${f.bid}`;
  if (f.t === "races") return common;
  if (f.t === "mission" || f.t === "fresh") return `${common}.${pid}`;
  if (f.t === "brawl") return `${common}.${f.tries}.${f.hands[pid]?.cards.length ?? 0}`;
  if (f.t === "duel" && f.stage !== "pick") return `${common}.${f.stage}${f.tries}.${f.hands[pid]?.cards.length ?? 0}.${f.board.replace(/\./g, "").length}`;
  return `${g.turnNo}.${g.step}`;
}

/** Пас на торгах считается, даже если цена успела вырасти. */
export const fits = (g: Game, pid: number, move: { key: string } & Action) => {
  const now = promptFor(g, pid)?.key;
  const f = top(g);
  return now === move.key || (!!now && f?.t === "auction" && move.v === "pass" && move.key.startsWith(`${g.turnNo}.f${f.n}.`));
};

/** Вопрос этому игроку прямо сейчас или null. */
export function promptFor(g: Game, pid: number): Prompt | null {
  if (g.phase !== "play") return null;
  const f = top(g);
  const p = g.players.find((x) => x.id === pid);
  if (!f || !p) return null;
  const key = keyOf(g, f, pid);
  const choice = (title: string, options: Option[], wait: string, text?: string, until?: number): Prompt => ({ kind: "choice", key, title, text, options, wait, until });

  switch (f.t) {
    case "turn":
      if (f.pid !== pid || f.stage === "end") return null;
      return { kind: "roll", key, title: "Твой ход", text: "Три кубика, ходишь суммой двух любых", wait: "бросает кубики", affairs: affairsOf(g, p).length > 0 };
    case "choose":
      if (f.pid !== pid) return null;
      return choice("Куда идём?", landings(p, f.dice).map((l) => landingText(g, p, l)), "выбирает, куда идти", `Выпало ${f.dice.join(", ")}. Возьми сумму двух`);
    case "mission":
      if (!f.open[pid]) return null;
      return choice("Поручение Дона", f.open[pid].map((id) => ({ id, label: MISSIONS[id].text, sub: `Награда ${money(MISSIONS[id].pay)} чистыми` })), "выбирает поручение", "Выбери одно. Вслух не читай");
    case "fresh": {
      const cards = f.open[pid];
      if (!cards) return null;
      const [card] = cards;
      return choice(cards.length > 1 ? "Две подлянки" : CARDS[card].title, [{ id: "ok", label: "Спрятать", tone: "main" }], "прячет что-то в карман", cards.map((c) => (cards.length > 1 ? `${CARDS[c].title}. ${CARDS[c].text}` : `Новая подлянка. ${CARDS[c].text}`)).join(" "));
    }
    case "trick":
      if (f.pid !== pid) return null;
      return choice("Какую подлянку?", [...tricksOf(g, p), { id: "back", label: "Передумать", tone: "quiet" }], "потирает руки");
    case "shake":
      if (f.pid !== pid) return null;
      return choice("С кого стрясти?", [...others(g, pid).filter((x) => !x.broke).map((x) => ({ id: String(x.id), label: x.name, tone: "danger" as const })), { id: "back", label: "Передумать", tone: "quiet" }], "вспоминает, кто ему должен");
    case "shaken":
      if (f.pid !== pid) return null;
      return choice(`${pl(g, f.from).name} трясёт долг`, [
        { id: "pay", label: `Отдать ${money(f.amount)}`, tone: "main" },
        { id: "duel", label: "Разборка", sub: `Выиграешь: ноль. Проиграешь: ${money(f.amount * 2)}`, tone: "danger" },
      ], "вспоминает, занимал ли", "Ты ничего не занимал. Но кого это волнует");
    case "move":
      if (f.pid !== pid) return null;
      return {
        kind: "fork", key, title: "Куда свернуть?", text: `Осталось шагов: ${f.left}`, wait: "выбирает дорогу",
        ways: CELLS[p.at].next.map((to, i) => ({ id: String(i), label: i ? "Переулок" : "Прямо", sub: i ? "Короче, темно, грязные деньги" : CELLS[to].name })),
      };
    case "affairs":
      if (f.pid !== pid) return null;
      return choice("Дела", [...affairsOf(g, p), { id: "back", label: "Назад к кубикам", tone: "quiet" }], "решает дела");
    case "dealmake":
      if (f.pid !== pid) return null;
      return {
        kind: "deal", key, title: "Сделка", wait: "готовит сделку", clean: p.clean, mine: traded(g, pid).map((c) => cellChoice(g, c, money(priceOf(c)))),
        partners: others(g, pid).filter((x) => !x.broke).map((x) => ({ id: x.id, name: x.name, clean: x.clean, cells: traded(g, x.id).map((c) => cellChoice(g, c, money(priceOf(c)))) })),
      };
    case "dealwait": {
      if (f.to !== pid) return null;
      const from = pl(g, f.from);
      return { kind: "offer", key, title: `${from.name} предлагает`, from: from.name, give: sideText(g, f.take), take: sideText(g, f.give), ok: p.clean >= f.take.money && from.clean >= f.give.money, wait: "думает над сделкой" };
    }
    case "build":
      if (f.pid !== pid) return null;
      return { kind: "cells", key, title: "Что строим?", back: true, wait: "выбирает стройку", cells: buildable(g, p).map((c) => cellChoice(g, c, `${money(buildNow(g, p, c))}, дань станет ${money(CELLS[c].rent * RENT_LEVEL[g.assets[c].level + 1] * heat(g))}`)) };
    case "steal":
      if (f.pid !== pid) return null;
      return { kind: "cells", key, title: "Какую точку отжать?", back: true, wait: "замышляет недоброе", cells: stealable(g, pid).map((c) => cellChoice(g, c, `Хозяин: ${pl(g, g.assets[c].owner!).name}`)) };
    case "sic":
      if (f.pid !== pid) return null;
      return choice("К кому пойдёт ФБР?", [...others(g, pid).filter((x) => !x.broke).map((x) => ({ id: String(x.id), label: x.name, tone: "danger" as const })), { id: "back", label: "Передумать", tone: "quiet" }], "звонит из автомата");
    case "buy": {
      if (f.pid !== pid) return null;
      const cell = CELLS[f.cell];
      const price = priceNow(g, p, f.cell);
      const can = p.clean >= price;
      return choice(cell.name, [
        ...(can ? [{ id: "buy", label: `Купить за ${money(price)}`, sub: `Дань: ${money(cell.rent * heat(g))} с каждого гостя`, tone: "main" as const }] : []),
        { id: "auction", label: "На аукцион", sub: can ? "Пусть торгуются все" : "Чистых не хватает, но можно торговаться", tone: "quiet" },
      ], "думает, покупать ли", `Свободная точка. ${DISTRICTS[cell.district].name}: у тебя ${pointsOf(cell.district).filter((c) => ownerOf(g, c) === pid).length} из 3`);
    }
    case "auction": {
      if (!canBid(g, f).some((x) => x.id === pid)) return null;
      const next = f.bid + 100;
      return choice(CELLS[f.cell].name, [
        ...(p.clean >= next ? [{ id: "bid", label: "+100", sub: `Твоя ставка: ${money(next)}`, tone: "main" as const }] : []),
        ...(f.by !== null && p.cards.includes("outbid") && p.clean >= f.bid ? [{ id: "outbid", label: `Перекупить за ${money(f.bid)}`, sub: "Карта подлянки, торг окончен", tone: "danger" as const }] : []),
        { id: "pass", label: "Пас", tone: "quiet" },
      ], "торгуется", f.by === null ? "Пока никто не поставил" : `${pl(g, f.by).name} даёт ${money(f.bid)}`, f.until);
    }
    case "rent": {
      if (f.pid !== pid) return null;
      const owner = pl(g, g.assets[f.cell].owner!);
      return choice(CELLS[f.cell].name, [
        { id: "pay", label: `Заплатить ${money(f.amount)}`, tone: "main" },
        { id: "duel", label: "Разборка", sub: `Выиграешь: ноль. Проиграешь: ${money(f.amount * 2)}`, tone: "danger" },
      ], "платит или дерётся", `Хозяин: ${owner.name}`);
    }
    case "pay": {
      if (f.pid !== pid) return null;
      const to = f.to === null ? "" : f.to === "each" ? "всем" : pl(g, f.to).name;
      if (f.selling) return { kind: "cells", key, title: "Что продать?", text: `Нужно ещё ${money(Math.max(0, f.amount - funds(p)))}`, back: true, wait: "продаёт имущество", cells: sellable(g, pid).map((c) => cellChoice(g, c, `${g.assets[c].level ? "Снести ремонт" : "Продать"}: ${money(sellPrice(g, c))}`)) };
      if (funds(p) < f.amount) {
        const gap = missing(p, f.amount);
        return choice(`Не хватает ${money(f.amount - funds(p))}`, [
          ...(sellable(g, pid).length ? [{ id: "sell", label: "Продать имущество", tone: "main" as const }] : []),
          ...(!f.debt && canBorrow(g, p, gap) ? [{ id: "loan", label: `Занять ${money(gap)}`, sub: `Вернёшь ${money(gap * (1 + feeNow(g)))} и проценты`, tone: "danger" as const }] : []),
        ], "ищет деньги", f.why);
      }
      return { kind: "pay", key, title: f.why, text: f.to === "each" ? "Каждому поровну" : f.to === null ? undefined : `Получает ${to}`, amount: f.amount, to, clean: p.clean >= f.amount, dirty: p.dirty >= f.amount, mix: p.clean < f.amount && p.dirty < f.amount, wait: "платит" };
    }
    case "note":
      if (f.pid !== pid) return null;
      return choice(f.title, [{ id: "ok", label: "Спрятать", tone: "main" }], "прячет что-то в карман", f.text);
    case "duel":
      return duelPrompt(g, f, p, key, choice);
    case "brawl": {
      if (!f.alive.includes(pid)) return null;
      if (f.game === "dice") return f.rolls[pid] ? null : { kind: "throw", key, title: "Заварушка: кидай!", text: `Банк ${money(f.pot)}`, wait: "кидает кости" };
      if (f.game === "tap" || f.game === "quick") return f.picks[pid] ? null : speedPrompt(f.game, key, `Заварушка. Банк ${money(f.pot)}`);
      if (f.game === "coin") return f.picks[pid] ? null : choice("Орёл или решка?", [{ id: "heads", label: "Орёл" }, { id: "tails", label: "Решка" }], "гадает", `Ошибся и вылетел. Банк ${money(f.pot)}`);
      const hand = f.hands[pid];
      return hand.done ? null : { kind: "cards", key, title: "Заварушка: «очко»", hand: hand.cards, total: total(hand.cards), wait: "берёт карту" };
    }
    case "casino":
      return f.pid === pid ? casinoPrompt(g, f, p, key, choice) : null;
    case "races": {
      if (pid in f.bets || !raceBettors(g).some((x) => x.id === pid)) return null;
      return choice("На кого ставишь $100?", [...HORSES.map((h, i) => ({ id: String(i), label: h.name, sub: `Шанс ${h.chance}%, вернётся ${money(BET * h.pays)}` })), { id: "pass", label: "Не ставлю", tone: "quiet" as const }], "ставит на лошадь", undefined, f.until);
    }
    case "shark":
      if (f.pid !== pid) return null;
      return choice("Дядя Процент", [
        ...(canBorrow(g, p, 500) ? [{ id: "loan", label: "Занять $500 грязными", sub: `Долг сразу ${money(500 * (1 + feeNow(g)))}, и плюс ${INTEREST * 100}% за каждый круг`, tone: "danger" as const }] : []),
        ...repayOptions(p),
        { id: "pass", label: "Уйти подобру", tone: "quiet" },
      ], "беседует с дядей Процентом", p.debt ? `Твой долг: ${money(p.debt)}` : "«Деньги нужны? Мне не жалко. Пока»");
    case "repay":
      return f.pid === pid ? choice("Вернуть долг", [...repayOptions(p), { id: "back", label: "Потом", tone: "quiet" }], "считает долги", `Долг: ${money(p.debt)}`) : null;
    case "job": {
      if (f.pid !== pid) return null;
      const job = JOBS[f.job];
      return choice(job.title, [
        { id: "go", label: "Взяться", sub: `Шанс ${chanceNow(g, f.job)}%: ${money(job.win)} грязными. Сорвётся: минус ${money(job.lose)}${job.raid ? " и облава" : ""}`, tone: "danger" },
        { id: "pass", label: "Мимо", tone: "quiet" },
      ], "решается на крупное дело", job.text);
    }
    case "ride":
      if (f.pid !== pid) return null;
      return choice(CELLS[p.at].name, [
        ...(funds(p) >= 50 ? [{ id: "ride", label: "Поехать за $50", sub: `До клетки «${CELLS[f.to].name}»`, tone: "main" as const }] : []),
        { id: "stay", label: "Остаться", tone: "quiet" },
      ], "решает, ехать ли");
    case "fbi":
      if (f.pid !== pid) return null;
      return choice("Агент Сухарев у двери", [
        ...(p.dirty >= f.bribe ? [{ id: "bribe", label: `Дать взятку ${money(f.bribe)}`, sub: "грязными", tone: "dirty" as const }] : []),
        { id: "open", label: "Пусть ищет", sub: p.dirty ? `Заберёт все грязные: ${money(p.dirty)}` : "У тебя всё равно пусто", tone: p.dirty ? "danger" : "main" },
      ], "говорит с ФБР");
    case "odd": {
      if (f.pid !== pid) return null;
      const boss = f.boss === null ? "Дон Батон" : pl(g, f.boss).name;
      return choice("Ты на подхвате", [
        { id: "work", label: "Подработать за $100", sub: ODD_JOBS[f.job].replace("{boss}", boss), tone: "main" },
        { id: "luck", label: "Рискнуть", sub: "Шанс 1 из 5: $700 и снова в деле", tone: "danger" },
      ], "ищет работу", `Накопишь ${money(COMEBACK)} и вернёшься в игру. Сейчас: ${money(p.clean)}`);
    }
  }
  return null;
}

type Choice = (title: string, options: Option[], wait: string, text?: string, until?: number) => Prompt;

export const DUEL_NAMES: Record<DuelGame, [string, string]> = {
  dice: ["Кости", "У кого больше"],
  ochko: ["«Очко»", "Кто ближе к 21"],
  rps: ["Камень, ножницы, бумага", "До первой победы"],
  ttt: ["Крестики-нолики", "Три в ряд"],
  coin: ["Орёл или решка", "Угадал и выиграл"],
  arm: ["Армрестлинг", "Живьём, на этом столе"],
  tap: ["Натапай", "Кто больше за 5 секунд"],
  quick: ["Бей по сигналу", "Кто быстрее нажмёт"],
};

const speedPrompt = (game: "tap" | "quick", key: string, text: string): Prompt =>
  game === "tap" ? { kind: "tap", key, title: "Натапай!", text, seconds: 5, wait: "тапает изо всех сил" } : { kind: "quick", key, title: "Бей по сигналу", text, wait: "ждёт сигнала" };

function duelPrompt(g: Game, d: Duel, p: Player, key: string, choice: Choice): Prompt | null {
  const a = pl(g, d.a);
  const b = pl(g, d.b);
  const inside = p.id === d.a || p.id === d.b;
  const foe = p.id === d.a ? b.name : a.name;
  if (d.stage === "pick") return p.id === d.a ? choice(`Разборка: ${b.name}`, d.options.map((x) => ({ id: x, label: DUEL_NAMES[x][0], sub: DUEL_NAMES[x][1] })), "выбирает, во что драться") : null;
  if (d.stage === "bet") {
    if (inside || p.id in d.bets || !duelBettors(g, d).some((x) => x.id === p.id)) return null;
    return choice("Кто победит? Ставка $100", [{ id: String(a.id), label: a.name }, { id: String(b.id), label: b.name }, { id: "pass", label: "Не ставлю", tone: "quiet" }], "делает ставку", DUEL_NAMES[d.game!][0], d.until);
  }
  if (!inside) return null;
  switch (d.game) {
    case "tap":
    case "quick":
      return d.picks[p.id] ? null : speedPrompt(d.game, key, `Против тебя ${foe}`);
    case "dice":
      return d.rolls[p.id] ? null : { kind: "throw", key, title: "Кидай кости", text: `Против тебя ${foe}`, wait: "кидает кости" };
    case "coin":
      return p.id === d.a ? choice("Орёл или решка?", [{ id: "heads", label: "Орёл" }, { id: "tails", label: "Решка" }], "выбирает сторону", `Против тебя ${foe}`) : null;
    case "rps":
      return d.picks[p.id] ? null : { kind: "rps", key, title: "Раз, два, три", text: `Против тебя ${foe}`, wait: "показывает руку" };
    case "ochko": {
      const hand = d.hands[p.id];
      return hand.done ? null : { kind: "cards", key, title: "«Очко»", text: `Против тебя ${foe}`, hand: hand.cards, total: total(hand.cards), wait: "берёт карту" };
    }
    case "ttt":
      return d.mover === p.id ? { kind: "ttt", key, title: "Твой ход", text: `Ты играешь: ${p.id === d.a ? "крестики" : "нолики"}`, board: d.board, mark: p.id === d.a ? "X" : "O", wait: "ставит знак" } : null;
    case "arm":
      return d.picks[p.id] ? null : choice("Кто победил?", [{ id: String(a.id), label: a.name }, { id: String(b.id), label: b.name }], "меряется силой", "Локти на стол. Потом оба честно жмут имя победителя");
  }
  return null;
}

function casinoPrompt(g: Game, f: Extract<Frame, { t: "casino" }>, p: Player, key: string, choice: Choice): Prompt {
  const owner = ownerOf(g, CASINO);
  const wait = "в казино";
  if (f.stage === "door") {
    if (owner === p.id) return choice("Твоё казино", [{ id: "pass", label: "Снять пенку: $100", sub: "грязными", tone: "main" }], wait, "Крупье встаёт, охрана улыбается");
    return choice(CELLS[CASINO].name, [
      ...(p.dirty >= 100 ? [{ id: "play", label: "Играть", sub: "Только на грязные", tone: "main" as const }] : []),
      ...(owner === null && p.clean >= priceOf(CASINO) ? [{ id: "own", label: `Купить казино за ${money(priceOf(CASINO))}`, sub: "Проигрыши твои, выигрыши тоже платишь ты" }] : []),
      { id: "pass", label: "Мимо", sub: p.dirty >= 100 ? undefined : "Грязных меньше $100, за стол не пустят", tone: "quiet" },
    ], wait, owner === null ? "Хозяина нет. Пока" : `Хозяин: ${pl(g, owner).name}`);
  }
  if (f.stage === "game") return choice("Во что играем?", [{ id: "roulette", label: "Рулетка" }, { id: "dice", label: "Кости" }, { id: "ochko", label: "«Очко»" }], wait);
  if (f.stage === "stake") {
    // кнопки «Всё» нет нарочно: ставка видна столу, и она выдала бы размер заначки
    return choice("Сколько ставишь?", [100, 300, 1000].filter((x) => p.dirty >= x).map((x) => ({ id: String(x), label: money(x), tone: x === 1000 ? ("danger" as const) : undefined })), wait, `Грязных: ${money(p.dirty)}`);
  }
  if (f.stage === "bet")
    return f.game === "roulette"
      ? choice("На что ставишь?", [{ id: "red", label: "Красное", sub: "Вдвое", tone: "danger" }, { id: "black", label: "Чёрное", sub: "Вдвое", tone: "black" }, { id: "zero", label: "Зеро", sub: "В 18 раз", tone: "main" }], wait, `Ставка ${money(f.stake)}`)
      : choice("Сколько выпадет?", [{ id: "low", label: "Меньше 7", sub: "В 2,2 раза" }, { id: "seven", label: "Ровно 7", sub: "В 5,5 раза", tone: "danger" }, { id: "high", label: "Больше 7", sub: "В 2,2 раза" }], wait, `Ставка ${money(f.stake)}`);
  if (f.stage === "cards") return { kind: "cards", key, title: `«Очко», ставка ${money(f.stake)}`, hand: f.hands[p.id].cards, total: total(f.hands[p.id].cards), dealer: [f.hands[-1].cards[0]], wait };
  return choice("Ещё раз?", [{ id: "more", label: "Ещё!", sub: `Грязных: ${money(p.dirty)}`, tone: "danger" }, { id: "pass", label: "Хватит", tone: "main" }], wait);
}

/** Кого сейчас ждут. */
export const waiting = (g: Game) => (g.phase === "play" ? g.players.filter((p) => promptFor(g, p.id)).map((p) => p.id) : []);

// ---------- ответы ----------

const side = (value: unknown): Side => {
  const s = (value ?? {}) as Partial<Side>;
  return { cells: Array.isArray(s.cells) ? [...new Set(s.cells.filter((c) => Number.isInteger(c)))] : [], money: Number.isInteger(s.money) && s.money! > 0 ? s.money! : 0 };
};

/** Применяет ответ. Возвращает false, если он не подходит к вопросу: тогда ничего не изменилось. */
export function act(g: Game, pid: number, action: Action, rnd: Rng): boolean {
  const prompt = promptFor(g, pid);
  const f = top(g);
  if (!prompt || !f) return false;
  const p = pl(g, pid);
  const id = String(action.v ?? "");
  if (prompt.kind === "choice" && !prompt.options.some((o) => o.id === id)) return false;
  if (prompt.kind === "cells" && id !== "back" && !prompt.cells.some((c) => String(c.id) === id)) return false;
  if (prompt.kind === "fork" && !prompt.ways.some((w) => w.id === id)) return false;
  if (!apply(g, f, p, prompt, action, id, rnd)) return false;
  g.step++;
  settle(g, rnd);
  return true;
}

function apply(g: Game, f: Frame, p: Player, prompt: Prompt, action: Action, id: string, rnd: Rng): boolean {
  switch (f.t) {
    case "turn": {
      if (action.a === "affairs") {
        if (!affairsOf(g, p).length) return false;
        push(g, { t: "affairs", pid: p.id });
        return true;
      }
      if (action.a !== "roll") return false;
      const dice = [die(rnd), die(rnd), die(rnd)];
      f.stage = "end";
      log(g, "roll", p.id, `${p.name}: ${dice.join(", ")}`, { dice, power: Math.min(1, Math.max(0, Number(action.v) || 0)) });
      if (dice.every((d) => d === dice[0])) {
        p.dirty += JACKPOT;
        log(g, "triple", p.id, `Три одинаковых! ${p.name} снимает банк`, { amount: JACKPOT });
      }
      push(g, { t: "choose", pid: p.id, dice });
      return true;
    }
    case "choose":
      pop(g);
      push(g, { t: "move", pid: p.id, left: Number(id) });
      return true;
    case "mission": {
      const mission = id as MissionId;
      p.mission = { id: mission, from: (MISSIONS[mission] as Mission).own ? 0 : (p.done[mission] ?? 0), goal: MISSIONS[mission].goal };
      delete f.open[p.id];
      return true;
    }
    case "fresh":
      delete f.open[p.id];
      return true;
    case "trick":
      pop(g);
      if (id === "steal") push(g, { t: "steal", pid: p.id });
      else if (id === "fbi") push(g, { t: "sic", pid: p.id });
      else if (id === "shake") push(g, { t: "shake", pid: p.id });
      else if (id === "pig") {
        playCard(p, "pig");
        g.pigs[p.at] = p.id;
        log(g, "pig", p.id, `${p.name} оставляет свинью: ${CELLS[p.at].name}`, { cell: p.at, put: true });
      }
      return true;
    case "shake":
      pop(g);
      if (id === "back") return true;
      playCard(p, "shake");
      p.stats.rat++;
      log(g, "card", p.id, `${p.name} трясёт долг с игрока ${pl(g, Number(id)).name}`, { victim: Number(id) });
      push(g, { t: "shaken", pid: Number(id), from: p.id, amount: SHAKE });
      return true;
    case "shaken":
      pop(g);
      if (id === "pay") push(g, { t: "pay", pid: p.id, to: f.from, amount: f.amount, why: "Долг, которого не было" });
      else startDuel(g, p.id, f.from, { kind: "shake", amount: f.amount }, rnd);
      return true;
    case "move":
      f.way = Number(id);
      return true;
    case "affairs":
      pop(g);
      if (id === "deal") push(g, { t: "dealmake", pid: p.id });
      else if (id === "build") push(g, { t: "build", pid: p.id });
      else if (id === "trick") push(g, { t: "trick", pid: p.id });
      else if (id === "repay") push(g, { t: "repay", pid: p.id });
      return true;
    case "dealmake": {
      if (action.a === "back") return !!pop(g);
      const v = (action.v ?? {}) as { to?: number; give?: unknown; take?: unknown };
      const partner = g.players.find((x) => x.id === v.to && x.id !== p.id && !x.broke);
      const give = side(v.give);
      const take = side(v.take);
      if (!partner || !fair(g, p, partner, give, take)) return false;
      pop(g);
      log(g, "note", p.id, `${p.name} предлагает сделку: ${partner.name}`, { give: sideText(g, give), take: sideText(g, take) }, 1000);
      push(g, { t: "dealwait", from: p.id, to: partner.id, give, take });
      return true;
    }
    case "dealwait": {
      const from = pl(g, f.from);
      if (action.a !== "yes" && action.a !== "no") return false;
      if (action.a === "yes") {
        if (!fair(g, from, p, f.give, f.take)) return false;
        from.clean += f.take.money - f.give.money;
        p.clean += f.give.money - f.take.money;
        for (const c of f.give.cells) g.assets[c].owner = p.id;
        for (const c of f.take.cells) g.assets[c].owner = from.id;
        log(g, "deal", from.id, `${from.name} и ${p.name} ударили по рукам`, { to: p.id, cells: [...f.give.cells, ...f.take.cells] });
      } else log(g, "note", p.id, `${p.name}: сделки не будет`, {}, 1200);
      pop(g);
      return true;
    }
    case "build":
      pop(g);
      if (id !== "back") build(g, p, Number(id));
      return true;
    case "steal": {
      pop(g);
      if (id === "back") return true;
      playCard(p, "steal");
      p.stats.rat++;
      startDuel(g, p.id, g.assets[Number(id)].owner!, { kind: "steal", cell: Number(id) }, rnd);
      return true;
    }
    case "sic": {
      pop(g);
      if (id === "back") return true;
      const victim = pl(g, Number(id));
      playCard(p, "fbi");
      p.stats.rat += 2;
      log(g, "card", p.id, `${p.name} звонит в Бюро: ${victim.name}`, { victim: victim.id });
      raid(g, victim, `${victim.name}, вам привет от друга.`);
      g.betrayals.push({ pid: p.id, victim: victim.id, score: 150 + (victim.raided ?? 0), text: `${p.name} натравливает ФБР: ${victim.name} теряет ${money(victim.raided ?? 0)}` });
      return true;
    }
    case "buy":
      pop(g);
      if (id === "buy") {
        const price = priceNow(g, p, f.cell);
        spend(p, price, "clean");
        count(p, "buy");
        g.assets[f.cell].owner = p.id;
        log(g, "buy", p.id, `${p.name} покупает: ${CELLS[f.cell].name}`, { cell: f.cell, amount: price });
      } else {
        const base = Math.round((CELLS[f.cell].price * 0.5) / 50) * 50;
        log(g, "auction", null, `Аукцион: ${CELLS[f.cell].name}`, { cell: f.cell });
        push(g, { t: "auction", cell: f.cell, bid: base - 100, by: null, out: [], until: deadline(g, 20) });
      }
      return true;
    case "auction":
      if (id === "pass") f.out.push(p.id);
      else if (id === "outbid") {
        const victim = f.by!;
        playCard(p, "outbid");
        p.stats.rat += 1;
        g.betrayals.push({ pid: p.id, victim, score: 120 + f.bid / 2, text: `${p.name} перекупает лот из-под носа: ${pl(g, victim).name} остаётся с открытым ртом` });
        f.by = p.id;
        log(g, "card", p.id, `${p.name} перекупает!`, { victim });
        f.out = g.players.map((x) => x.id);
      } else {
        f.bid += 100;
        f.by = p.id;
        f.until = deadline(g, 15);
        log(g, "note", p.id, `${p.name}: ${money(f.bid)}`, { bid: f.bid }, 300);
      }
      return true;
    case "rent":
      pop(g);
      if (id === "pay") push(g, { t: "pay", pid: p.id, to: g.assets[f.cell].owner, amount: f.amount, why: `Дань: ${CELLS[f.cell].name}` });
      else startDuel(g, p.id, g.assets[f.cell].owner!, { kind: "rent", cell: f.cell, amount: f.amount }, rnd);
      return true;
    case "pay": {
      if (f.selling) {
        f.selling = false;
        if (id !== "back") sell(g, p, Number(id));
        return true;
      }
      if (prompt.kind === "choice") {
        if (id === "sell") f.selling = true;
        else lend(g, p, missing(p, f.amount));
        return true;
      }
      const source = action.v as Source;
      if (action.a !== "pay" || prompt.kind !== "pay" || !(source === "clean" ? prompt.clean : source === "dirty" ? prompt.dirty : source === "mix" && prompt.mix)) return false;
      if (!spend(p, f.amount, source)) return false;
      pop(g);
      receive(g, f.to, p.id, f.amount);
      if (typeof f.to === "number" && f.why.startsWith("Дань")) count(pl(g, f.to), "tribute", f.amount);
      if (f.debt) p.debt = Math.max(0, p.debt - f.amount);
      log(g, "pay", p.id, `${p.name} платит ${money(f.amount)}`, { amount: f.amount, to: f.to });
      return true;
    }
    case "note":
      pop(g);
      return true;
    case "duel":
      return duelAct(g, f, p, action, id, rnd);
    case "brawl":
      if (f.game === "dice") f.rolls[p.id] = [die(rnd), die(rnd)];
      else if (f.game === "coin") f.picks[p.id] = id;
      else if (f.game === "tap" || f.game === "quick") {
        const score = readScore(f.game, action.v);
        if (score === null) return false;
        f.picks[p.id] = score;
      }
      else if (action.a === "hit") hit(f.hands[p.id], f.deck);
      else if (action.a === "stand") f.hands[p.id].done = true;
      else return false;
      checkBrawl(g, f, rnd);
      return true;
    case "casino":
      return casinoAct(g, f, p, action, id, rnd);
    case "races":
      if (id === "pass") f.bets[p.id] = -1;
      else {
        spend(p, BET, p.dirty >= BET ? "dirty" : "mix");
        f.bets[p.id] = Number(id);
      }
      return true;
    case "shark":
    case "repay":
      if (id === "loan") lend(g, p, 500);
      else if (id === "dirty" || id === "clean") {
        const sum = Math.min(p.debt, id === "dirty" ? p.dirty : p.clean);
        spend(p, sum, id);
        p.debt -= sum;
        log(g, "pay", p.id, `${p.name} возвращает дяде Проценту ${money(sum)}`, { amount: sum, to: null });
      }
      pop(g);
      return true;
    case "job": {
      pop(g);
      if (id === "pass") return true;
      const job = JOBS[f.job];
      const win = rnd() * 100 < chanceNow(g, f.job);
      count(p, "job");
      log(g, "job", p.id, win ? job.yes : job.no, { win, title: job.title, amount: win ? job.win : job.lose, chance: chanceNow(g, f.job) }, 4200);
      if (win) p.dirty += job.win;
      else {
        if (job.raid) raid(g, p, "Сухарев уже ждал за углом.");
        push(g, { t: "pay", pid: p.id, to: null, amount: job.lose, why: `Провал: ${job.title}` });
      }
      return true;
    }
    case "ride":
      pop(g);
      if (id === "ride") {
        spend(p, 50, p.dirty >= 50 ? "dirty" : "mix");
        const from = p.at;
        const path: number[] = [];
        for (let at = from; at !== f.to; ) path.push((at = CELLS[at].next[0]));
        p.at = f.to;
        log(g, "ride", p.id, `${p.name} едет: ${CELLS[f.to].name}`, { path, fast: true }, 2600);
        if (path.includes(0)) passStart(g, p, rnd);
      }
      return true;
    case "fbi":
      pop(g);
      if (id === "bribe") {
        spend(p, f.bribe, "dirty");
        log(g, "note", p.id, `Агент Сухарев находит в кармане конверт и уходит`, { bribe: f.bribe }, 1800);
      } else raid(g, p, "Сухарев надевает перчатки.");
      return true;
    case "odd":
      pop(g);
      if (id === "work") {
        p.clean += 100;
        log(g, "job", p.id, `${p.name} честно зарабатывает $100. Непривычно`, { win: true, title: "Подработка", amount: 100, small: true }, 2200);
      } else if (rnd() < 0.2) {
        p.clean += 700;
        log(g, "job", p.id, "Билет в чужом пальто оказался выигрышным", { win: true, title: "Повезло", amount: 700 }, 3200);
      } else log(g, "job", p.id, "Не повезло. Зато подышали воздухом", { win: false, title: "Не повезло", amount: 0, small: true }, 2200);
      if (p.clean >= COMEBACK) {
        p.broke = false;
        log(g, "back", p.id, `${p.name} снова в деле. И в штанах`);
      }
      return true;
  }
}

/** Сделка возможна: у обоих есть то, что они отдают. Пустой обмен не считается. */
function fair(g: Game, from: Player, to: Player, give: Side, take: Side) {
  const has = (p: Player, s: Side) => s.money <= p.clean && s.cells.every((c) => traded(g, p.id).includes(c));
  return has(from, give) && has(to, take) && give.cells.length + give.money + take.cells.length + take.money > 0;
}

function duelAct(g: Game, d: Duel, p: Player, action: Action, id: string, rnd: Rng): boolean {
  if (d.stage === "pick") {
    d.game = id as DuelGame;
    log(g, "note", p.id, `Играют: ${DUEL_NAMES[d.game][0]}`, { game: d.game }, 700);
    if (duelBettors(g, d).length) {
      d.stage = "bet";
      d.until = deadline(g, 20);
    } else openPlay(g, d, rnd);
    return true;
  }
  if (d.stage === "bet") {
    if (id === "pass") d.bets[p.id] = -1;
    else {
      spend(p, BET, p.dirty >= BET ? "dirty" : "mix");
      d.bets[p.id] = Number(id);
    }
    return true;
  }
  switch (d.game) {
    case "dice":
      d.rolls[p.id] = [die(rnd), die(rnd)];
      break;
    case "coin": {
      const side = rnd() < 0.5 ? "heads" : "tails";
      endDuel(g, d, id === side ? d.a : d.b, side === "heads" ? "выпал орёл" : "выпала решка", { side, pick: id }, rnd);
      return true;
    }
    case "rps":
      if (!(id in RPS_BEATS)) return false;
      d.picks[p.id] = id;
      break;
    case "arm":
      d.picks[p.id] = id;
      break;
    case "tap":
    case "quick": {
      const score = readScore(d.game, action.v);
      if (score === null) return false;
      d.picks[p.id] = score;
      break;
    }
    case "ochko":
      if (action.a === "hit") hit(d.hands[p.id], d.deck);
      else if (action.a === "stand") d.hands[p.id].done = true;
      else return false;
      break;
    case "ttt": {
      const at = Number(id);
      if (!Number.isInteger(at) || d.board[at] !== ".") return false;
      d.board = d.board.slice(0, at) + (p.id === d.a ? "X" : "O") + d.board.slice(at + 1);
      d.mover = p.id === d.a ? d.b : d.a;
      break;
    }
    default:
      return false;
  }
  checkDuel(g, d, rnd);
  return true;
}

function casinoAct(g: Game, f: Extract<Frame, { t: "casino" }>, p: Player, action: Action, id: string, rnd: Rng): boolean {
  switch (f.stage) {
    case "door":
      if (id === "play") f.stage = "game";
      else if (id === "own") {
        spend(p, priceOf(CASINO), "clean");
        g.assets[CASINO].owner = p.id;
        log(g, "buy", p.id, `${p.name} покупает казино!`, { cell: CASINO, amount: priceOf(CASINO) });
        pop(g);
      } else {
        if (ownerOf(g, CASINO) === p.id) p.dirty += 100;
        pop(g);
      }
      return true;
    case "game":
      f.game = id as CasinoGame;
      f.stage = "stake";
      return true;
    case "stake":
      f.stake = Number(id);
      spend(p, f.stake, "dirty");
      if (f.game === "ochko") {
        f.deck = freshDeck(rnd);
        f.hands = dealHands([p.id, -1], f.deck);
        f.stage = "cards";
        if (total(f.hands[p.id].cards) >= 21) finishCards(g, f);
      } else f.stage = "bet";
      return true;
    case "bet":
      spin(g, f, id, rnd);
      return true;
    case "cards":
      if (action.a === "hit") hit(f.hands[p.id], f.deck);
      else if (action.a === "stand") f.hands[p.id].done = true;
      else return false;
      if (f.hands[p.id].done) finishCards(g, f);
      return true;
    case "again":
      if (id === "more") Object.assign(f, { stage: "game", hands: {}, deck: [] });
      else pop(g);
      return true;
  }
}

// ---------- то, что происходит само ----------

/** Показывает новые подлянки сразу всем, кому они достались. */
function tellCards(g: Game): boolean {
  const lucky = g.players.filter((p) => p.fresh.length);
  if (!lucky.length) return false;
  const open = Object.fromEntries(lucky.filter((p) => !p.bot && !p.broke).map((p) => [p.id, p.fresh]));
  for (const p of lucky) p.fresh = [];
  if (Object.keys(open).length) push(g, { t: "fresh", open });
  return true;
}

/** Доводит партию до следующего вопроса. */
export function settle(g: Game, rnd: Rng) {
  for (let guard = 0; guard < 400 && g.phase === "play"; guard++) {
    if (runMissions(g, rnd) || tellCards(g)) continue;
    const f = top(g);
    if (!f) return;
    if (waiting(g).length) {
      if (f.t === "choose" && landings(pl(g, f.pid), f.dice).length === 1) {
        pop(g);
        push(g, { t: "move", pid: f.pid, left: f.dice[0] + f.dice[1] });
        continue;
      }
      // банкрот вместо броска ищет работу
      if (f.t === "turn" && f.stage === "start" && pl(g, f.pid).broke) {
        f.stage = "end";
        const rich = others(g, f.pid).filter((x) => !x.broke);
        push(g, { t: "odd", pid: f.pid, boss: rich.length ? any(rich, rnd).id : null, job: Math.floor(rnd() * ODD_JOBS.length) });
        continue;
      }
      if (f.t === "move" && (CELLS[pl(g, f.pid).at].next.length < 2 || f.way !== undefined || f.left === 0)) {
        walk(g, f, rnd);
        continue;
      }
      if (f.t === "pay" && stuck(g, f)) continue;
      if (f.t === "casino" && f.stage === "again" && (pl(g, f.pid).dirty < 100 || f.plays >= 3)) {
        pop(g);
        continue;
      }
      return;
    }
    // никто не должен отвечать: двигаем дальше сами
    switch (f.t) {
      case "turn": {
        const p = pl(g, f.pid);
        if (p.debt >= COLLECT_FROM && !p.broke && g.elapsed >= MERCY_MS && !f.collected) {
          f.collected = true;
          log(g, "loan", p.id, `Дядя Процент пришёл за долгом: ${p.name}`, { collect: true });
          push(g, { t: "pay", pid: p.id, to: null, amount: COLLECT, why: "Дядя Процент пришёл за своим", debt: true });
          break;
        }
        pop(g);
        nextTurn(g, f.pid, rnd);
        break;
      }
      case "auction":
        closeAuction(g, f);
        break;
      case "races":
        runRace(g, f, rnd);
        break;
      case "duel":
        if (f.stage === "bet") openPlay(g, f, rnd);
        else return;
        break;
      default:
        pop(g);
    }
  }
}

/** Платить нечем и продавать нечего. В первые минуты дядя Процент прощает лимит, потом это банкротство. */
function stuck(g: Game, f: Extract<Frame, { t: "pay" }>): boolean {
  const p = pl(g, f.pid);
  if (f.selling && !sellable(g, p.id).length) {
    f.selling = false;
    return true;
  }
  if (funds(p) >= f.amount) {
    if (!f.selling) return false;
    f.selling = false;
    return true;
  }
  if (sellable(g, p.id).length || (!f.debt && canBorrow(g, p, missing(p, f.amount)))) return false;
  if (g.elapsed < MERCY_MS) {
    lend(g, p, missing(p, f.amount));
    return true;
  }
  pop(g);
  bankrupt(g, p, f.to);
  return true;
}

function closeAuction(g: Game, f: Extract<Frame, { t: "auction" }>) {
  pop(g);
  if (f.by === null) return log(g, "note", null, "Никто не дал ни цента. Точка ждёт дальше", {}, 1600);
  const p = pl(g, f.by);
  spend(p, f.bid, "clean");
  count(p, "buy");
  g.assets[f.cell].owner = p.id;
  log(g, "buy", p.id, `Продано! ${p.name}: ${CELLS[f.cell].name}`, { cell: f.cell, amount: f.bid });
}

function runRace(g: Game, f: Extract<Frame, { t: "races" }>, rnd: Rng) {
  pop(g);
  let roll = rnd() * 100;
  let winner = 0;
  while (winner < HORSES.length - 1 && (roll -= HORSES[winner].chance) >= 0) winner++;
  const order = [winner, ...shuffle([0, 1, 2, 3].filter((i) => i !== winner), rnd)];
  const right = Object.entries(f.bets).filter(([, horse]) => horse === winner).map(([id]) => Number(id));
  for (const id of right) {
    pl(g, id).dirty += Math.round(BET * HORSES[winner].pays);
    count(pl(g, id), "horse");
  }
  log(g, "race", null, `Первым приходит ${HORSES[winner].name}`, { order, right, bets: f.bets, back: Math.round(BET * HORSES[winner].pays) });
}

/** Время вышло: кто не ответил на общий вопрос, тот пас. */
export function expire(g: Game, now: number, rnd: Rng): boolean {
  const f = top(g);
  if (g.phase !== "play" || !f || !("until" in f) || !f.until || now < f.until || !waiting(g).length) return false;
  if (f.t === "duel" && f.stage !== "bet") return false;
  for (const id of waiting(g)) {
    if (f.t === "auction") f.out.push(id);
    else (f as { bets: Record<number, number> }).bets[id] = -1;
  }
  g.step++;
  settle(g, rnd);
  return true;
}

// ---------- конец ----------

export function finishGame(g: Game) {
  const ranking = g.players
    .map((p) => ({ pid: p.id, worth: worthOf(g, p), clean: p.clean, property: propertyOf(g, p.id), debt: p.debt, dirty: p.dirty }))
    .sort((a, b) => b.worth - a.worth);
  const best = (score: (p: Player) => number) => [...g.players].sort((a, b) => score(b) - score(a))[0];
  const rat = best((p) => p.stats.rat);
  const debtor = best((p) => p.stats.borrowed);
  const betrayal = [...g.betrayals].sort((a, b) => b.score - a.score)[0];
  const awards: Award[] = [
    rat.stats.rat ? { title: "Главная крыса", pid: rat.id, text: "За подлянки, звонки в Бюро и чужие точки" } : { title: "Главная крыса", pid: null, text: "Никто никого не подставил. Очень подозрительно" },
    debtor.stats.borrowed ? { title: "Лучший друг ростовщика", pid: debtor.id, text: `Занято за вечер: ${money(debtor.stats.borrowed)}` } : { title: "Лучший друг ростовщика", pid: null, text: "Дядя Процент плачет: никто не занимал" },
    betrayal ? { title: "Самое подлое предательство", pid: betrayal.pid, text: betrayal.text } : { title: "Самое подлое предательство", pid: null, text: "Обошлось. В следующий раз не обойдётся" },
  ];
  g.stack = [];
  g.result = { ranking, awards };
  g.phase = "final";
  g.step++;
  log(g, "final", ranking[0].pid, `${pl(g, ranking[0].pid).name} возглавляет Семью`);
}

export type { Claim, Game };
