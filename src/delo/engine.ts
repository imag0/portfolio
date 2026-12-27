import { ALLEYS, CASINO, CASINO_PRICE, CELLS, DISTRICTS, MAX_LEVEL, POINTS, RING_SIZE, alleyAt, bypassed, isAsset, pointsOf } from "./board";
import { ALLEY_EVENTS, CARDS, CARD_PRICE, CREW_BONUS, EVENTS, FRIENDS, ERRANDS, HORSES, JOBS, LAWS, MISSIONS, NEWS, ODD_JOBS, PIECES, type CardKind, type GameEvent, type LawId, type Mission, type MissionId, type NewsId, type PieceId } from "./content";
import type { Action, Award, BetResult, Bets, CasinoGame, CellChoice, Claim, DuelGame, ErrandGame, Errands, Frame, Game, Hands, Law, Log, Lot, Option, Player, PlayingCard, Plot, Sly, SlyAct, Prompt, RaceMove, Reason, Rng, Shown, Side, Source, TargetFor, Way, WayChoice } from "./types";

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
export const BRAWL_EVERY = 3;
/** Каждые столько кругов дань растёт. */
export const HEAT_EVERY = 4;
export const BET = 100;
/** Новости приходят в начале каждого второго круга. */
export const NEWS_EVERY = 2;
export const PIG = 250;
export const SHAKE = 200;
export const JACKPOT = 300;
const MAX_CARDS = 6;
/** Каждые столько кругов Семья раздаёт всем по подлянке. */
export const DEAL_EVERY = 2;
/** Голуби: мойка одной вывески. Фальшивки, заём на чужое имя, банкет: сколько с каждого. */
export const BIRDS = 50;
export const FAKE = 300;
export const CREDIT = 300;
export const BANQUET = 80;
/** На сколько кругов уговор не брать дань. */
export const PASS_FOR = 3;
/** Сколько раз за одну сделку можно попросить добавить. */
const HAGGLE = 3;
/** Переулок: твёрдая цена за каждую чужую точку, которую объезжаешь, и за точку с домом. По улице мимо чужих точек едут даром. */
export const TOLL = 50;
export const TOLL_BUILT = 100;
/** Больше этого за одну остановку не берут никогда: ни с домами, ни с новостями, ни с засадой. */
export const RENT_MAX = 1200;
/** На сколько кругов закрывает санэпидстанция. */
export const CLOSED_FOR = 1;
/** Во сколько раз дороже цены предлагают за чужую точку. Решает всё равно хозяин. */
export const TAKEOVER = 2;
export const POCKET = 300;
export const STEP = 100;
export const CHEAT_FINE = 200;
/** Халтура: сколько платят за чистую работу. */
export const ERRAND = 50;
/** Засада: во столько раз больше платит гость. */
export const AMBUSH = 2;
/** Фургон: с чего начинает, сколько добавляет за ход и сколько в него влезает. */
export const VAN = { from: 200, add: 40, max: 1000 };
/** Даже при самом кривом взломе из фургона выпадает эта доля. */
export const VAN_MIN = 0.3;
/** Совет собирается каждый третий круг, заварушка на следующий. */
export const COUNCIL_EVERY = 3;
/** Голос без конверта тоже чего-то стоит. */
export const VOICE = 50;
/** Джекпот казино: с чего начинается, какая доля проигрышей в него падает, сколько натекает за круг и предел. */
export const JACK = { from: 300, share: 0.1, round: 50, max: 2000 };
const SELL = 0.6;
const RENT_LEVEL = [2, 3, 4, 5];
/** Две точки из трёх уже дают поставить по одному этажу; с таким этажом дань вдвое. */
const PART_MAX = 1;
const PART_LEVEL = [1, 2];

/** Сколько планшет показывает каждую вещь. Телефон до конца показа не торопит. */
const MS: Record<string, number> = {
  turn: 800, roll: 2300, gift: 2600, news: 5200, mission: 3400, pig: 2300, triple: 2200, lap: 1700, buy: 2300, pay: 1700, event: 2600, raid: 4200, casino: 2600, roulette: 6200, race: 9000,
  duel: 2000, step: 1500, duelwin: 2600, brawl: 2600, build: 2200, steal: 2400, broke: 4600, back: 2600, loan: 1700, job: 3200, deal: 2000,
  auction: 1200, sold: 2200, card: 2400, toll: 2000, caught: 2800, split: 4200, crew: 1600, lift: 2200, swap: 2400, ride: 1700, van: 3600, ambush: 3000, council: 3000, law: 6200, note: 600, sell: 1500, final: 3000,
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
/** Точку нельзя ни отдать, ни отжать, пока у её хозяина в этом районе стоит ремонт. */
const loose = (g: Game, cell: number) => cell === CASINO || pointsOf(CELLS[cell].district).every((c) => !g.assets[c].level || ownerOf(g, c) !== ownerOf(g, cell));
const heldIn = (g: Game, id: number, district: number) => pointsOf(district).filter((c) => ownerOf(g, c) === id).length;
/** До какого этажа здесь можно строить: весь район до трёх, две точки из трёх до одного. */
const roofOf = (g: Game, id: number, cell: number) => (hasDistrict(g, id, CELLS[cell].district) ? MAX_LEVEL : heldIn(g, id, CELLS[cell].district) > 1 ? PART_MAX : 0);

// ---------- цены ----------

export const priceOf = (g: Game, cell: number) => (cell === CASINO ? CASINO_PRICE : g.prices[cell]);
export const buildCost = (g: Game, cell: number) => tens(priceOf(g, cell) * 0.4);
/** Обычная дань точки, без домов и новостей. */
export const baseRent = (g: Game, cell: number) => tens(priceOf(g, cell) * 0.4);
/** Цены как в старых партиях: по порядку вдоль дороги. */
export const plainPrices = () => Object.fromEntries(POINTS.map((c) => [c, CELLS[c].price]));
/** Те же цены, но вразнобой: соседние точки и точки одного района стоят по-разному, а весь город столько же. */
export function dealPrices(rnd: Rng): Record<number, number> {
  const values = POINTS.map((c) => CELLS[c].price);
  for (let guard = 0; ; guard++) {
    const deck = shuffle(values, rnd);
    const prices = Object.fromEntries(POINTS.map((c, i) => [c, deck[i]]));
    const sums = DISTRICTS.map((_, d) => pointsOf(d).reduce((n, c) => n + prices[c], 0));
    const even = DISTRICTS.every((_, d) => {
      const three = pointsOf(d).map((c) => prices[c]);
      return Math.max(...three) - Math.min(...three) >= 60;
    });
    // ни совсем нищих, ни совсем золотых районов, и ни одного с тремя одинаковыми ценами
    if ((even && Math.min(...sums) >= 480 && Math.max(...sums) <= 1100) || guard > 200) return prices;
  }
}

// ---------- уговоры ----------

/** Хозяин обещал этому гостю не брать дань. */
export const letsPass = (g: Game, owner: number, guest: number) => g.passes.some((x) => x.from === owner && x.to === guest && x.until >= g.round);

export function rentOf(g: Game, cell: number): number {
  const { owner, level } = g.assets[cell];
  if (owner === null || shut(g, cell)) return 0;
  const full = baseRent(g, cell) * levelRent(g, owner, cell, level);
  const mood = on(g, "hot") ? 1.5 : on(g, "fest", CELLS[cell].district) ? 2 : 1;
  // жаба жадная: с её точек берут больше
  return Math.min(RENT_MAX, tens(full * heat(g) * mood * (is(pl(g, owner), "toad") ? 1.5 : 1)));
}
/** Во сколько раз больше обычной дань при таком числе домов у этого хозяина. */
const levelRent = (g: Game, owner: number, cell: number, level: number) => (hasDistrict(g, owner, CELLS[cell].district) ? RENT_LEVEL[level] : PART_LEVEL[Math.min(level, PART_MAX)]);
const rentAt = (g: Game, owner: number, cell: number, level: number) => Math.min(RENT_MAX, tens(baseRent(g, cell) * levelRent(g, owner, cell, level) * heat(g)));
const mult = (k: number) => `×${String(Math.round(k * 100) / 100).replace(".", ",")}`;
/** Из чего сложилась дань: гость видит, за что столько. */
export function rentParts(g: Game, p: Player, cell: number, amount: number): { name: string; sum: string }[] {
  const { owner, level } = g.assets[cell];
  if (owner === null) return [];
  const boss = pl(g, owner);
  const parts = [{ name: "Обычная дань этой точки", sum: money(baseRent(g, cell)) }];
  if (hasDistrict(g, owner, CELLS[cell].district)) parts.push({ name: level ? `У хозяина весь район, этажей здесь: ${level}` : "У хозяина весь район", sum: mult(RENT_LEVEL[level]) });
  else if (level) parts.push({ name: "Хозяин поставил здесь этаж", sum: mult(PART_LEVEL[PART_MAX]) });
  if (heat(g) > 1) parts.push({ name: `Идёт ${g.round}-й круг, дань выросла`, sum: mult(heat(g)) });
  if (on(g, "hot")) parts.push({ name: "Новость: цены взбесились", sum: mult(1.5) });
  if (on(g, "fest", CELLS[cell].district)) parts.push({ name: "Гуляния в этом районе", sum: mult(2) });
  if (is(boss, "toad")) parts.push({ name: "Хозяйка точки жаба Зоя", sum: mult(1.5) });
  if (is(p, "capybara")) parts.push({ name: "Капибаре скидка", sum: mult(0.5) });
  // остальное добавила засада: она уже сработала и снята
  if (amount > rentFor(g, p, cell)) parts.push({ name: "Ты попал в засаду", sum: mult(AMBUSH) });
  if (amount >= RENT_MAX) parts.push({ name: "Больше за одну остановку не берут", sum: money(RENT_MAX) });
  return parts.length > 1 ? parts : [];
}
/** Сколько эта точка возьмёт с этого гостя: капибаре все скидывают, а по уговору не берут вовсе. */
export const rentFor = (g: Game, p: Player, cell: number) => (letsPass(g, ownerOf(g, cell)!, p.id) ? 0 : tens(rentOf(g, cell) * (is(p, "capybara") ? 0.5 : 1)));

/** Закрыта ли точка санэпидстанцией. */
export const shut = (g: Game, cell: number) => (g.closed[cell] ?? 0) >= g.turnNo;
/** Действует ли сейчас городская новость. */
export const on = (g: Game, id: NewsId, district = -1) => g.news?.id === id && (id !== "fest" || g.news.district === district);
const is = (p: Player, piece: PieceId) => p.piece === piece;
const tens = (n: number) => Math.round(n / 10) * 10;
/** Цены с учётом новостей и свойства фигурки. */
export const priceNow = (g: Game, p: Player, cell: number) => tens(priceOf(g, cell) * (on(g, "sale") ? 0.7 : 1) * (is(p, "duck") ? 0.85 : 1) * (hasDistrict(g, p.id, 2) ? 0.8 : 1));
export const buildNow = (g: Game, p: Player, cell: number) => tens(buildCost(g, cell) * (on(g, "bricks") ? 0.5 : 1) * (is(p, "boots") ? 0.75 : 1) * (hasDistrict(g, p.id, 5) ? 0.75 : 1));
/** Цена шага в сторону: растёт вместе с данью. */
export const stepNow = (g: Game, p: Player) => (on(g, "skate") || hasDistrict(g, p.id, 3) ? 0 : STEP * Math.round(heat(g)));
const feeNow = (g: Game) => (on(g, "kind") ? 0 : LOAN_FEE);
const bribeNow = (g: Game) => (on(g, "hunt") ? 400 : 150);
/** Добыча с дела: енот знает, где лежит ещё. */
const lootNow = (p: Player, job: number) => tens(JOBS[job].win * (is(p, "raccoon") ? 2 : 1));
const wageNow = (p: Player) => (is(p, "pigeon") ? 2 : 1);
const chanceNow = (g: Game, job: number, crew = false) => Math.min(95, JOBS[job].chance + (on(g, "luck") ? 15 : 0) + (crew ? CREW_BONUS : 0));
const count = (p: Player, key: string, n = 1) => (p.done[key] = (p.done[key] ?? 0) + n);

/** Город накаляется: каждые четыре круга дань растёт на половину от начальной, но не больше чем вдвое. */
export const heat = (g: Game) => Math.min(2, 1 + 0.5 * Math.floor(Math.max(0, g.round - 1) / HEAT_EVERY));

export const assetValue = (g: Game, cell: number) => priceOf(g, cell) + g.assets[cell].level * (cell === CASINO ? 0 : buildCost(g, cell));
export const propertyOf = (g: Game, id: number) => ownedBy(g, id).reduce((n, c) => n + assetValue(g, c), 0);
/** Чистый капитал: грязные не считаются никогда. */
export const worthOf = (g: Game, p: Player) => p.clean + propertyOf(g, p.id) - p.debt;
/** Сколько грязных бизнесы отмывают за круг. */
export const washOf = (g: Game, id: number) => ownedBy(g, id).reduce((n, c) => n + (c === CASINO ? 150 : 40 + 40 * g.assets[c].level), 0) * (on(g, "laundry") ? 2 : 1) * (is(pl(g, id), "suitcase") ? 2 : 1) * (hasDistrict(g, id, 4) ? 2 : 1);
const funds = (p: Player) => p.clean + p.dirty;

// ---------- личная книжка ----------

const BOOK = 14;
/** Записывает приход (плюс) или расход (минус): игрок всегда может посмотреть, куда делись деньги. */
function book(g: Game, p: Player, sum: number, why: string, who: number | null = null) {
  if (sum) p.book = [...p.book, { n: (p.book.at(-1)?.n ?? 0) + 1, sum: Math.round(sum), why, who, round: g.round }].slice(-BOOK);
}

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
    v: 1, code, host, session, key, phase: "lobby", mode: "fast", players: [], assets: {}, prices: plainPrices(), passes: [], round: 0, turnNo: 0, elapsed: 0, lastTick: now, lastRound: false,
    busy: 0, stack: [], step: 1, log: [], logN: 0, deck: { events: [], alleys: [], jobs: [] }, news: null, pigs: {}, plots: [], closed: {}, guard: {}, van: null, vanAt: 0, jackpot: JACK.from, hold: 0, betrayals: [], result: null, banned: [], saved: [], touched: now,
  };
}

export const cleanName = (name: unknown) => String(name ?? "").replace(/[\p{C}|{}<>]/gu, "").replace(/\s+/g, " ").trim().slice(0, 12);

/** Крысиные дела на следующий круг снова доступны. */
const slyOf = (n: number): Player["sly"] => ({ n, used: false, bought: false, notes: [] });
const note = (p: Player, title: string, text: string) => (p.sly.notes = [...p.sly.notes, { title, text }].slice(-3));

/** Новое дело на время ожидания. */
const restOf = (n: number, job: number): Player["idle"] => ({ n, free: true, job: job % ERRANDS.length, trap: null, note: "" });

export function addPlayer(g: Game, seat: { id: number; tok: string; j?: string; name: string; piece?: PieceId; bot?: boolean }) {
  if (g.phase !== "lobby" || g.players.length >= MAX_PLAYERS || g.players.some((p) => p.id === seat.id)) return;
  const taken = g.players.map((p) => p.piece);
  const piece = seat.piece && !taken.includes(seat.piece) ? seat.piece : PIECES.find((x) => !taken.includes(x.id))!.id;
  const base = cleanName(seat.name) || "Инкогнито";
  let name = base;
  for (let n = 2; g.players.some((p) => p.name.toLowerCase() === name.toLowerCase()); n++) name = `${base} ${n}`;
  g.players.push({
    id: seat.id, tok: seat.tok, j: seat.j, name, piece, bot: !!seat.bot, clean: START_CLEAN, dirty: 0, debt: 0, at: 0, laps: 0, broke: false, cards: [], fresh: [], mission: null, grit: 1, step: true, flat: false, lost: false, shown: null, thefts: [], idle: restOf(0, seat.id), done: {}, book: [], raided: null,
    stats: { borrowed: 0, rat: 0, duels: 0, broke: 0, washed: 0 },
    sly: slyOf(0),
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
  g.prices = dealPrices(rnd);
  g.passes = [];
  g.round = 1;
  g.turnNo = 0;
  g.elapsed = 0;
  g.lastRound = false;
  g.stack = [];
  g.result = null;
  g.betrayals = [];
  g.news = null;
  g.pigs = {};
  g.plots = [];
  g.closed = {};
  g.guard = {};
  g.van = null;
  g.vanAt = g.players.length + 1;
  g.jackpot = JACK.from;
  g.hold = 0;
  inherit(g, rnd);
  for (const p of g.players) for (let i = is(p, "dumpling") ? 3 : 2; i > 0; i--) giveCard(g, p, rnd);
  beginTurn(g, 0, rnd);
  settle(g, rnd);
}

/** Наследство: каждому по точке подешевле и подороже, чтобы дань и торг начались с первого круга. */
function inherit(g: Game, rnd: Rng) {
  const price = (a: number, b: number) => priceOf(g, a) - priceOf(g, b);
  const line = [...POINTS].sort(price);
  const half = line.length / 2;
  let low: number[] = [];
  let high: number[] = [];
  // кто получил лучшую дешёвую, тому дорогая попроще; две в одном районе сразу никому
  do {
    low = shuffle(line.slice(0, half), rnd).slice(0, g.players.length).sort(price);
    high = shuffle(line.slice(half), rnd).slice(0, g.players.length).sort((a, b) => price(b, a));
  } while (low.some((c, i) => CELLS[c].district === CELLS[high[i]].district));
  shuffle(g.players, rnd).forEach((p, i) => {
    const cells = [low[i], high[i]];
    for (const c of cells) g.assets[c].owner = p.id;
    log(g, "gift", p.id, `${p.name} получает наследство`, { cells });
  });
}

/** Есть ли сейчас смысл в такой подлянке у этого игрока. */
function handy(g: Game, p: Player, card: CardKind): boolean {
  const foes = others(g, p.id).filter((x) => !x.broke);
  const theirs = foes.flatMap((x) => ownedBy(g, x.id)).filter((c) => c !== CASINO);
  switch (card) {
    // перекупать можно, пока на торги есть что выставить
    case "outbid":
      return POINTS.filter((c) => ownerOf(g, c) === null).length >= 3;
    case "steal":
      return stealable(g, p.id).length > 0;
    case "wreck":
      return theirs.some((c) => g.assets[c].level > 0);
    case "close":
    case "birds":
      return theirs.length > 0;
    case "hang":
      return p.debt > 0;
    // стрелки переводят на третьего, а третий есть не всегда
    case "blame":
      return foes.length > 1 && theirs.length > 0;
    case "credit":
      return foes.some((x) => canOwe(x));
    case "roof":
      return !p.cards.includes("roof");
    default:
      return true;
  }
}
/** Повесят ли на него ещё один заём: дядя Процент даёт не всем. */
const canOwe = (x: Player) => x.debt + CREDIT * (1 + LOAN_FEE) <= DEBT_CAP;
/** Подлянка протухла: пользы от неё больше не дождаться. */
function stale(g: Game, p: Player, card: CardKind): boolean {
  if (card === "outbid") return !POINTS.some((c) => ownerOf(g, c) === null);
  return ["wreck", "hang", "blame"].includes(card) && !handy(g, p, card);
}
/** В начале своего хода бесполезные подлянки меняются на годные. */
function swapStale(g: Game, p: Player, rnd: Rng) {
  for (const old of p.cards.filter((c) => stale(g, p, c))) {
    p.cards.splice(p.cards.indexOf(old), 1);
    const card = giveCard(g, p, rnd, true);
    if (card) note(p, `Вместо «${CARDS[old].title}» теперь «${CARDS[card].title}»`, `Старая больше ни на что не годилась. ${CARDS[card].text}`);
  }
}

/** quiet — без объявления за столом: купил тайком, читает тоже тайком. */
function giveCard(g: Game, p: Player, rnd: Rng, quiet = false): CardKind | null {
  if (p.cards.length >= MAX_CARDS) return null;
  // только то, что сейчас пригодится, и по возможности не вторую такую же
  const kinds = (Object.keys(CARDS) as CardKind[]).filter((k) => handy(g, p, k));
  const fresh = kinds.filter((k) => !p.cards.includes(k));
  const card = any(fresh.length ? fresh : kinds, rnd);
  p.cards.push(card);
  if (!quiet) p.fresh.push(card);
  return card;
}

/** Партии, начатые до появления новых правил, продолжаются с пустыми новыми полями. */
export function upgrade(g: Game): Game {
  g.news ??= null;
  g.pigs ??= {};
  g.prices ??= plainPrices();
  g.passes ??= [];
  g.plots ??= [];
  g.closed ??= {};
  g.guard ??= {};
  g.van ??= null;
  g.vanAt ??= g.turnNo + 2;
  g.jackpot ??= JACK.from;
  g.hold ??= 0;
  for (const p of g.players) {
    p.fresh ??= [];
    p.mission ??= null;
    // поручение могли убрать из игры
    if (p.mission && !(p.mission.id in MISSIONS)) p.mission = null;
    p.done ??= {};
    p.book ??= [];
    p.grit ??= 1;
    p.step ??= true;
    p.flat ??= false;
    p.lost ??= false;
    p.shown ??= null;
    p.thefts ??= [];
    for (const t of p.thefts) t.due ??= 0;
    p.sly ??= slyOf(0);
    p.idle ??= restOf(0, p.id);
  }
  g.stack = g.stack.flatMap((frame): Frame[] => {
    const f = frame as unknown as { t: string; pid: number; stage?: string; stake?: number; bets?: unknown; options?: string[]; game?: string; picks?: object };
    // за старым столом играл один: ставку возвращаем, игра закрывается
    if (f.t === "casino" && !f.bets) {
      if (f.stage === "bet" || f.stage === "cards") pl(g, f.pid).dirty += f.stake ?? 0;
      return [];
    }
    // старая дань могла быть выше нынешнего потолка
    if (frame.t === "rent") frame.amount = Math.min(RENT_MAX, frame.amount);
    if (frame.t === "mission") for (const id in frame.open) frame.open[id] = frame.open[id].filter((m) => m in MISSIONS);
    // меню подлянок переехало в телефон: незаконченный выбор просто закрывается, карта остаётся на руках
    if (["rat", "trick", "spot", "sic", "shake", "steal"].includes(f.t)) return [];
    if (frame.t === "target" && frame.what !== "blame" && frame.what !== "mate") return [];
    if (frame.t === "casino" || frame.t === "races") for (const bet of Object.values(frame.bets)) if (typeof bet === "object") bet.dirty ??= bet.stake;
    // раньше на скачках ставили ровно сотню и смотрели гонку целиком
    if (f.t === "races" && !f.stage) {
      const old = Object.entries(f.bets as Record<string, number>);
      return [{ t: "races", stage: "bet", bets: Object.fromEntries(old.filter(([, x]) => x >= 0).map(([id, x]) => [id, { stake: BET, on: String(x) }])), out: old.filter(([, x]) => x < 0).map(([id]) => Number(id)), until: (frame as { until: number }).until, order: [], chances: [], picks: {}, n: frame.n }];
    }
    // армрестлинга больше нет
    if (f.t === "duel" && f.options?.includes("arm")) {
      f.options = f.options.map((x) => (x === "arm" ? "stop" : x));
      if (f.game === "arm") Object.assign(f, { game: "stop", picks: {} });
    }
    // на одной клетке больше не дерутся: начатую стычку закрываем, ставки возвращаем
    if (frame.t === "duel" && (frame.reason.kind as string) === "clash") {
      for (const id in frame.bets) if (frame.bets[id] >= 0) pl(g, Number(id)).dirty += BET;
      return [];
    }
    // крестиков-ноликов больше нет
    if (f.t === "duel" && f.options?.includes("ttt")) {
      f.options = [...new Set(f.options.map((x) => (x === "ttt" ? "stop" : x)))];
      if (f.game === "ttt") Object.assign(f, { game: "stop", picks: {}, tries: 0 });
    }
    if (frame.t === "duel") {
      frame.wins ??= 0;
      // за точку больше не бросают монетку: начатый по-старому спор предлагают заново, уже хозяину
      if (frame.reason.kind === "steal" && (frame.stage === "pick" ? frame.options.some((x) => !FOR_POINT.includes(x)) : !FOR_POINT.includes(frame.game!))) {
        for (const id in frame.bets) if (frame.bets[id] >= 0) pl(g, Number(id)).dirty += BET;
        Object.assign(frame, { stage: "pick", options: FOR_POINT.slice(0, 2), game: null, bets: {}, picks: {}, rolls: {}, hands: {}, deck: [], tries: 0 });
      }
    }
    return [frame];
  });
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

/** Поручения, которые этому игроку сейчас по силам. */
function fitMissions(g: Game, p: Player): MissionId[] {
  const best = progressOf(g, p, "pair");
  return (Object.keys(MISSIONS) as MissionId[]).filter((id) => {
    if (id === "pair") return best < 2;
    if (id === "district") return best < 3;
    if (id === "build") return best >= 2;
    if (id === "swap") return others(g, p.id).some((x) => !x.broke && traded(g, x.id).length > 0);
    if (id === "bet") return g.players.length > 2;
    if (id === "toll") return ALLEYS.some((_, k) => bypassed(k).some((c) => ownerOf(g, c) === p.id));
    return true;
  });
}

/** Закрывает выполненные поручения и раздаёт новые. true, если что-то изменилось. */
function runMissions(g: Game, rnd: Rng): boolean {
  let moved = false;
  for (const p of g.players) {
    const m = missionOf(g, p);
    if (!m || p.broke || m.now < m.goal) continue;
    if (p.mission!.id === "trick" || p.mission!.id === "sneak") {
      p.dirty += m.pay;
      book(g, p, m.pay, `Поручение: ${m.text}`);
      const id = any(fitMissions(g, p), rnd);
      p.mission = { id, from: (MISSIONS[id] as Mission).own ? 0 : (p.done[id] ?? 0), goal: MISSIONS[id].goal };
      note(p, `Поручение выполнено: ${money(m.pay)} грязными`, `Новое: ${MISSIONS[id].text}`);
      moved = true;
      continue;
    }
    p.clean += m.pay;
    book(g, p, m.pay, `Поручение: ${m.text}`);
    p.mission = null;
    log(g, "mission", p.id, m.text, { amount: m.pay });
    moved = true;
  }
  if (g.stack.some((f) => f.t === "mission")) return moved;
  const idle = g.players.filter((p) => !p.mission && !p.broke);
  if (!idle.length) return moved;
  const open = Object.fromEntries(idle.map((p) => [p.id, shuffle(fitMissions(g, p), rnd).slice(0, 2)]));
  push(g, { t: "mission", open });
  return true;
}

function beginTurn(g: Game, index: number, rnd: Rng) {
  const p = g.players[index];
  g.turnNo++;
  driveVan(g, rnd);
  log(g, "turn", p.id, `Ходит ${p.name}`);
  if (!p.broke) swapStale(g, p, rnd);
  push(g, { t: "turn", pid: p.id, stage: "start" });
  runPlots(g, rnd);
  for (const x of g.players) if (x.bot) botSly(g, x, rnd);
  // подсадные тоже не скучают
  for (const x of others(g, p.id)) if (x.bot && x.idle.free && rnd() < 0.4) botErrand(g, x, rnd);
}

/** Фургон едет навстречу фигуркам, на клетку-другую за ход, и по дороге собирает выручку. */
function driveVan(g: Game, rnd: Rng) {
  if (g.van) {
    g.van.at = (g.van.at - 1 - Math.floor(rnd() * 3) + RING_SIZE) % RING_SIZE || RING_SIZE - 1;
    g.van.cash = Math.min(VAN.max, g.van.cash + VAN.add);
  } else if (g.turnNo >= g.vanAt) {
    // появляется там, где рядом никого: чтобы за ним пришлось погоняться
    const far = (c: number) => Math.min(...g.players.map((p) => (c - p.at + RING_SIZE) % RING_SIZE));
    const cells = Array.from({ length: RING_SIZE - 1 }, (_, i) => i + 1).filter((c) => far(c) > 7);
    g.van = { at: any(cells.length ? cells : [RING_SIZE - 1], rnd), cash: VAN.from };
  }
}

function nextTurn(g: Game, pid: number, rnd: Rng) {
  // отходил: ребята с засады свободны, можно снова чем-нибудь заняться
  const done = pl(g, pid);
  done.idle = restOf(done.idle.n + 1, done.idle.job + 1 + Math.floor(rnd() * (ERRANDS.length - 1)));
  done.sly = slyOf(done.sly.n + 1);
  const index = g.players.findIndex((p) => p.id === pid) + 1;
  if (index < g.players.length) return beginTurn(g, index, rnd);
  g.round++;
  if (g.lastRound || (g.mode === "fast" && g.elapsed >= FAST_MS)) return finishGame(g);
  const council = g.round % COUNCIL_EVERY === 0;
  g.jackpot = Math.min(JACK.max, g.jackpot + JACK.round);
  g.passes = g.passes.filter((x) => x.until >= g.round);
  // Семья подкидывает всем по подлянке через круг
  if (g.round % DEAL_EVERY === 1) for (const p of g.players) if (!p.broke) giveCard(g, p, rnd);
  const last = g.news?.id;
  if (g.round >= g.hold) g.news = null;
  if (g.round % NEWS_EVERY === 0 && !g.news && !council) breakNews(g, rnd, last);
  beginTurn(g, 0, rnd);
  // общее дело идёт перед первым ходом нового круга
  if (council) startCouncil(g, rnd);
  else if ((g.round - 1) % BRAWL_EVERY === 0) startBrawl(g, rnd);
}

/** {d} в новости — название района. */
export const newsText = (g: Game, text: string) => text.replace("{d}", g.news && g.news.district >= 0 ? DISTRICTS[g.news.district].name : "");
/** last — прошлая новость: два раза подряд одно и то же не приходит. */
function breakNews(g: Game, rnd: Rng, last?: NewsId) {
  const id = any((Object.keys(NEWS) as NewsId[]).filter((x) => x !== last), rnd);
  // гуляния бывают там, где уже есть чья-то точка
  const busy = DISTRICTS.map((_, d) => d).filter((d) => pointsOf(d).some((c) => ownerOf(g, c) !== null));
  g.news = { id, district: id === "fest" && busy.length ? any(busy, rnd) : id === "fest" ? 0 : -1 };
  g.hold = g.round + 2;
  log(g, "news", null, newsText(g, NEWS[id].title), { text: NEWS[id].text, short: newsText(g, NEWS[id].short), cells: id === "fest" ? pointsOf(g.news.district) : [] });
}

// ---------- семейный совет ----------

export const lawText = (law: Law) => LAWS[law.id].title.replace("{d}", law.district >= 0 ? DISTRICTS[law.district].name : "");
const levelsOf = (g: Game, id: number) => ownedBy(g, id).reduce((n, c) => n + g.assets[c].level, 0);

/** Две бумаги на выбор. Одна обязательно кому-то выгодна, а кому-то нет. */
function startCouncil(g: Game, rnd: Rng) {
  const alive = g.players.filter((p) => !p.broke);
  const possible = (Object.keys(LAWS) as LawId[]).filter((id) => {
    if (id === "robin") return alive.length > 1;
    if (id === "floors") return g.players.some((p) => levelsOf(g, p.id) > 0);
    if (id === "amnesty") return g.players.some((p) => p.debt > 0);
    if (id === "bricks") return g.players.some((p) => buildable(g, p).length > 0);
    return id !== "fest";
  });
  const busy = shuffle(DISTRICTS.map((_, d) => d).filter((d) => pointsOf(d).some((c) => ownerOf(g, c) !== null)), rnd);
  const all: Law[] = [...possible.map((id) => ({ id, district: -1 })), ...busy.slice(0, 3).map((district) => ({ id: "fest" as const, district }))];
  const first = any(all.filter((x) => LAWS[x.id].sharp), rnd);
  const second = any(all.filter((x) => x !== first), rnd);
  const laws: [Law, Law] = [first, second];
  log(g, "council", null, "Семейный совет", { laws: laws.map((x) => ({ title: lawText(x), text: LAWS[x.id].text })) });
  push(g, { t: "council", laws, bets: {}, out: [], until: deadline(g, 45) });
}

/** Конверты вскрыты: побеждает сторона, которая занесла больше. Деньги остаются у Дона в любом случае. */
function passLaw(g: Game, f: Extract<Frame, { t: "council" }>, rnd: Rng) {
  pop(g);
  const sum = (on: string) => Object.values(f.bets).filter((x) => x.on === on).reduce((n, x) => n + Math.max(VOICE, x.stake), 0);
  const sums = [sum("0"), sum("1")];
  const tie = sums[0] === sums[1];
  const won = tie ? Math.floor(rnd() * 2) : sums[0] > sums[1] ? 0 : 1;
  const law = f.laws[won];
  const votes = Object.entries(f.bets).map(([pid, x]) => ({ pid: Number(pid), on: Number(x.on), stake: x.stake }));
  log(g, "law", null, lawText(law), { laws: f.laws.map((x) => ({ title: lawText(x), text: LAWS[x.id].text })), won, tie, votes, sums, cells: law.id === "fest" ? pointsOf(law.district) : [] });
  const by = [...g.players].filter((p) => !p.broke).sort((a, b) => worthOf(g, b) - worthOf(g, a));
  switch (law.id) {
    case "robin":
      if (by.length > 1) push(g, { t: "pay", pid: by[0].id, to: by[by.length - 1].id, amount: 400, why: "Новый закон: богатый делится с бедным" });
      break;
    case "floors":
      for (const p of by) if (levelsOf(g, p.id)) push(g, { t: "pay", pid: p.id, to: null, amount: levelsOf(g, p.id) * 60, why: "Новый закон: налог на дома" , about: "По $60 за каждый этаж" });
      break;
    case "amnesty":
      for (const p of g.players) p.debt = Math.max(0, p.debt - 500);
      break;
    case "purge":
      for (const p of by) raid(g, p, `${p.name}, руки на стол.`);
      break;
    default:
      g.news = { id: law.id, district: law.district };
      g.hold = g.round + 2;
  }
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

function receive(g: Game, to: number | "each" | null, from: number, amount: number, why: string) {
  if (to === null) return;
  if (to === "each") {
    const list = others(g, from);
    for (const p of list) {
      p.dirty += Math.round(amount / list.length);
      book(g, p, Math.round(amount / list.length), why, from);
    }
  } else {
    pl(g, to).dirty += amount;
    book(g, pl(g, to), amount, why, from);
  }
}

function lend(g: Game, p: Player, amount: number) {
  p.dirty += amount;
  p.debt += Math.round(amount * (1 + feeNow(g)));
  book(g, p, amount, "Заём у дяди Процента");
  p.stats.borrowed += amount;
  log(g, "loan", p.id, `${p.name}: заём ${money(amount)} у дяди Процента`, { amount });
}

const canBorrow = (g: Game, p: Player, amount: number) => p.debt + amount * (1 + feeNow(g)) <= DEBT_CAP;
const missing = (p: Player, amount: number) => Math.ceil((amount - funds(p)) / 50) * 50;

/** Снести самый дорогой ремонт района или продать саму точку. */
export function sellPrice(g: Game, cell: number) {
  const full = cell !== CASINO && g.assets[cell].level ? buildCost(g, cell) : priceOf(g, cell);
  return Math.round((full * SELL) / 10) * 10;
}
const sellable = (g: Game, id: number) => ownedBy(g, id).filter((c) => c === CASINO || g.assets[c].level > 0 || loose(g, c));

function sell(g: Game, p: Player, cell: number) {
  const gain = sellPrice(g, cell);
  const asset = g.assets[cell];
  p.clean += gain;
  book(g, p, gain, `Продано: ${CELLS[cell].name}`);
  if (asset.level) {
    asset.level--;
    log(g, "sell", p.id, `${p.name} разбирает ремонт: ${CELLS[cell].name}, ${money(gain)}`, { cell, amount: gain });
  } else {
    asset.owner = null;
    log(g, "sell", p.id, `${p.name} продаёт: ${CELLS[cell].name}, ${money(gain)}`, { cell, amount: gain });
  }
}

function bankrupt(g: Game, p: Player, creditor: number | "each" | null) {
  receive(g, creditor, p.id, funds(p), `${p.name} банкрот: остатки тебе`);
  book(g, p, -funds(p), "Банкротство");
  p.clean = 0;
  p.dirty = 0;
  p.debt = 0;
  p.broke = true;
  p.cards = [];
  p.thefts = [];
  p.flat = false;
  p.lost = false;
  p.stats.broke++;
  for (const cell of ownedBy(g, p.id)) g.assets[cell] = { owner: null, level: 0 };
  log(g, "broke", p.id, `${p.name} теряет всё. И штаны`);
}

function raid(g: Game, p: Player, why: string) {
  if (on(g, "calm")) return log(g, "note", p.id, "ФБР в отпуске: облава отменяется", {}, 1600);
  if (hasDistrict(g, p.id, 7)) return log(g, "note", p.id, `${p.name} живёт на Холме: Сухарев извиняется и уходит`, {}, 1800);
  // у туфли заначка в цементе: остальное не выковыряли
  const found = is(p, "shoe") ? Math.ceil(p.dirty / 40) * 10 : p.dirty;
  p.dirty -= Math.min(p.dirty, found);
  book(g, p, -found, "Облава: ФБР забирает грязные");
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
  book(g, p, salary, washed ? `Зарплата за круг. Ещё ${money(washed)} отмылись` : "Зарплата за круг");
  p.stats.washed += washed;
  count(p, "wash", washed);
  if (p.debt) p.debt += Math.ceil((p.debt * INTEREST) / 10) * 10;
  if (hasDistrict(g, p.id, 1)) {
    p.dirty += 200;
    book(g, p, 200, `Весь район твой: ${DISTRICTS[1].name}`);
  }
  p.grit = 1;
  p.step = true;
  log(g, "lap", p.id, `${p.name}: круг пройден, ${money(salary + washed)} чистыми`, { salary, washed });
  giveCard(g, p, rnd);
  if (is(p, "dumpling")) giveCard(g, p, rnd);
  if (hasDistrict(g, p.id, 0)) giveCard(g, p, rnd);
  // отстающему ещё одна в утешение
  const last = [...g.players].sort((a, b) => worthOf(g, a) - worthOf(g, b))[0];
  if (last === p) giveCard(g, p, rnd);
}

/** plan: точка → сколько уровней добавить. Деньги уже проверены. */
function build(g: Game, p: Player, plan: Record<number, number>, cost: number) {
  const cells = Object.keys(plan).map(Number).filter((c) => plan[c] > 0);
  if (!cells.length) return;
  p.clean -= cost;
  book(g, p, -cost, "Стройка");
  for (const c of cells) g.assets[c].level += plan[c];
  const levels = cells.reduce((n, c) => n + plan[c], 0);
  count(p, "build", levels);
  log(g, "build", p.id, cells.length > 1 ? `${p.name} строит сразу в ${cells.length} местах` : `${p.name} строит: ${CELLS[cells[0]].name}`, { cell: cells[0], cells, levels, level: g.assets[cells[0]].level, amount: cost }, 1500 + cells.length * 700);
}
const buildable = (g: Game, p: Player) => ownedBy(g, p.id).filter((c) => c !== CASINO && g.assets[c].level < roofOf(g, p.id, c));
const lotsOf = (g: Game, p: Player): Lot[] =>
  buildable(g, p).map((c) => {
    const level = g.assets[c].level;
    return { id: c, name: CELLS[c].name, district: CELLS[c].district, level, max: roofOf(g, p.id, c), cost: buildNow(g, p, c), rents: Array.from({ length: roofOf(g, p.id, c) - level + 1 }, (_, i) => rentAt(g, p.id, c, level + i)) };
  });
/** План стройки с телефона: что и сколько. null, если так построить нельзя. */
function planOf(g: Game, p: Player, value: unknown): { plan: Record<number, number>; cost: number } | null {
  if (!value || typeof value !== "object") return null;
  const plan: Record<number, number> = {};
  let cost = 0;
  for (const [key, count] of Object.entries(value as Record<string, unknown>)) {
    const c = Number(key);
    const n = Number(count);
    if (!n) continue;
    if (!buildable(g, p).includes(c) || !Number.isInteger(n) || n < 0 || g.assets[c].level + n > roofOf(g, p.id, c)) return null;
    plan[c] = n;
    cost += buildNow(g, p, c) * n;
  }
  return cost && cost <= p.clean ? { plan, cost } : null;
}
const canBuild = (g: Game, p: Player) => buildable(g, p).some((c) => p.clean >= buildNow(g, p, c));

// ---------- выбор хода ----------

/** Кому и сколько платить за проход переулком: твёрдая цена за каждую чужую точку, которую он обходит. */
export function tollsOf(g: Game, p: Player, alley: number): { to: number; sum: number }[] {
  const by = new Map<number, number>();
  for (const c of bypassed(alley)) {
    const owner = ownerOf(g, c);
    if (owner === null || owner === p.id || !rentOf(g, c) || letsPass(g, owner, p.id)) continue;
    by.set(owner, (by.get(owner) ?? 0) + (g.assets[c].level ? TOLL_BUILT : TOLL));
  }
  return [...by].map(([to, sum]) => ({ to, sum }));
}

/**
 * Куда можно прийти. Прямо: сумма любых двух кубиков из трёх. За деньги: на шаг ближе или дальше.
 * Переулком: те же суммы, но со сворачиванием и платой за проход.
 */
export function waysOf(g: Game, p: Player, dice: number[], loaded = false): Way[] {
  const sums = new Set<number>();
  if (loaded) for (let n = 2; n <= 12; n++) sums.add(n);
  else if (dice.length < 2) sums.add(dice[0]);
  else dice.forEach((a, i) => dice.forEach((b, j) => j > i && sums.add(a + b)));
  const list = [...sums].sort((a, b) => a - b);
  const walkFrom = (from: number, n: number) => {
    const path: number[] = [];
    let at = from;
    for (let i = 0; i < n; i++) path.push((at = CELLS[at].next[0]));
    return path;
  };
  const ways: Way[] = [];
  const add = (id: string, via: Way["via"], path: number[], extra: number, alley: Way["tolls"] = []) => {
    const by = new Map<number, number>();
    for (const t of alley) by.set(t.to, (by.get(t.to) ?? 0) + t.sum);
    // за переулок берут, сколько есть: в долги из-за него не загоняют
    let left = funds(p) - extra;
    const tolls = [...by].map(([to, sum]) => {
      const paid = Math.min(left, sum);
      left -= paid;
      return { to, sum: paid };
    }).filter((t) => t.sum > 0);
    ways.push({ id, via, steps: path.length, cell: path[path.length - 1], path, cost: extra + tolls.reduce((n, t) => n + t.sum, 0), tolls });
  };
  for (const n of list) add(`${n}`, "main", walkFrom(p.at, n), 0);
  // в казино и на ипподром можно завернуть по дороге: там играют все
  const longest = walkFrom(p.at, list[list.length - 1]);
  longest.forEach((cell, i) => {
    if ((CELLS[cell].kind === "casino" || CELLS[cell].kind === "races") && !sums.has(i + 1)) add(`v${i + 1}`, "main", longest.slice(0, i + 1), 0);
  });
  ways.sort((a, b) => a.steps - b.steps);
  const step = stepNow(g, p);
  if (funds(p) >= step && (p.step || !step))
    for (const n of [...new Set(list.flatMap((x) => [x - 1, x + 1]))].sort((a, b) => a - b)) if (n > 0 && !ways.some((w) => w.steps === n)) add(`s${n}`, "step", walkFrom(p.at, n), step);
  for (const n of list) {
    const straight = [p.at, ...walkFrom(p.at, n)];
    for (let i = 0; i < n; i++) {
      const alley = alleyAt(straight[i]);
      if (alley < 0) continue;
      const tolls = tollsOf(g, p, alley);
      if (funds(p) < tolls.reduce((sum, t) => sum + t.sum, 0)) continue;
      const first = CELLS[straight[i]].next[1];
      add(`a${n}.${alley}`, "alley", [...straight.slice(1, i + 1), first, ...walkFrom(first, n - i - 1)], 0, tolls);
    }
  }
  return ways;
}

const PLACE: Record<string, string> = {
  start: "Зарплата", event: "Что-нибудь да случится", transport: "Можно уехать дальше", shark: "Занять или вернуть долг", casino: "Играют все", races: "Ставят все", job: "Озолотит или разорит", alley: "Темно",
};
function wayText(g: Game, p: Player, l: Way): WayChoice {
  const cell = CELLS[l.cell];
  const owner = ownerOf(g, l.cell);
  let sub = PLACE[cell.kind] ?? "";
  let tone: Option["tone"];
  if (cell.kind === "point") {
    if (owner === null) {
      const price = priceNow(g, p, l.cell);
      const mine = pointsOf(cell.district).filter((c) => ownerOf(g, c) === p.id).length;
      sub = `Свободно, ${money(price)}${mine ? `. В районе уже ${mine} из 3` : ""}`;
      if (p.clean >= price) tone = "main";
    } else if (owner === p.id) sub = "Твоя точка, отдыхай";
    else if (shut(g, l.cell)) sub = "Закрыто санэпидстанцией, дани нет";
    else if (letsPass(g, owner, p.id)) sub = `По уговору ${pl(g, owner).name} дань не берёт`;
    else {
      sub = `Дань ${money(rentFor(g, p, l.cell))}: ${pl(g, owner).name}${canTake(g, p, l.cell) ? `. Можно предложить ${money(priceOf(g, l.cell) * TAKEOVER)} за неё` : ""}${pl(g, owner).idle.trap !== null ? ". У хозяина где-то засада: может быть вдвое" : ""}`;
      tone = "danger";
    }
  }
  if (cell.kind === "fbi") {
    const safe = on(g, "calm") || hasDistrict(g, p.id, 7);
    sub = safe ? "Сегодня не страшно" : p.dirty ? `Облава: под угрозой ${money(p.dirty)}` : "Искать у тебя нечего";
    if (p.dirty && !safe) tone = "danger";
  }
  const pig = g.pigs[l.cell] !== undefined && g.pigs[l.cell] !== p.id;
  const extra = [
    l.id.startsWith("v") && "Можно завернуть",
    g.van?.at === l.cell && `Фургон: до ${money(g.van.cash)}`,
    pig && `Свинья! Минус ${money(PIG)}`,
    l.path.includes(0) && l.cell !== 0 && "По пути зарплата",
    l.tolls.length > 0 && `За переулок платишь: ${l.tolls.map((t) => `${pl(g, t.to).name} ${money(t.sum)}`).join(", ")}`,
  ].filter(Boolean);
  if (pig) tone = "danger";
  else if (g.van?.at === l.cell) tone = "main";
  return { id: l.id, via: l.via, steps: l.steps, cell: l.cell, district: cell.district, name: cell.name, sub: [sub, ...extra].filter(Boolean).join(". "), cost: l.cost, tone };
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

/** Сначала дядя Гриша снимает плату, потом фигурка идёт. */
function go(g: Game, p: Player, way: Way, rnd: Rng) {
  if (way.via === "step" && stepNow(g, p)) p.step = false;
  if (way.cost) spend(p, way.cost, "mix");
  const fees = way.tolls.reduce((n, t) => n + t.sum, 0);
  book(g, p, fees - way.cost, "Шаг в сторону от выпавшего числа");
  if (way.tolls.length) {
    for (const t of way.tolls) {
      const boss = pl(g, t.to);
      boss.dirty += t.sum;
      book(g, boss, t.sum, "Объезд твоих точек переулком", p.id);
      book(g, p, -t.sum, "Переулок: объезд чужих точек", t.to);
      count(boss, "toll", t.sum);
      count(boss, "tribute", t.sum);
    }
    log(g, "toll", p.id, `${p.name} срезает переулком`, { tolls: way.tolls, amount: way.cost });
  }
  p.at = way.cell;
  log(g, "move", p.id, "", { path: way.path }, 350 + way.path.length * 300);
  if (way.path.includes(0)) passStart(g, p, rnd);
  if (way.path.some((c) => CELLS[c].kind === "alley")) count(p, "alley");
  land(g, p, rnd);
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
  arrive(g, p, rnd);
  const pig = g.pigs[p.at];
  if (pig !== undefined && pig !== p.id) {
    delete g.pigs[p.at];
    const owner = pl(g, pig);
    owner.stats.rat++;
    log(g, "pig", p.id, `${p.name} находит свинью. Кто подложил, не признаётся`, { cell: p.at });
    push(g, { t: "pay", pid: p.id, to: null, secret: pig, amount: PIG, why: "Наступил на свинью", about: "Её сюда подложили, чтобы ты заплатил" });
  }
  if (g.van?.at === p.at) push(g, { t: "van", pid: p.id });
}

function arrive(g: Game, p: Player, rnd: Rng) {
  const cell = CELLS[p.at];
  const owner = ownerOf(g, cell.id);
  switch (cell.kind) {
    case "point":
      if (owner === null) return void push(g, { t: "buy", pid: p.id, cell: cell.id });
      if (owner === p.id) return;
      if (shut(g, cell.id)) {
        log(g, "note", p.id, "Закрыто санэпидстанцией. Дань не берут", {}, 1500);
        if (canTake(g, p, cell.id)) push(g, { t: "takeover", pid: p.id, cell: cell.id });
        return;
      }
      const host = pl(g, owner);
      if (letsPass(g, owner, p.id)) {
        log(g, "note", p.id, `Уговор есть уговор: ${host.name} дань не берёт`, {}, 1700);
        if (canTake(g, p, cell.id)) push(g, { t: "takeover", pid: p.id, cell: cell.id });
        return;
      }
      const trap = host.idle.trap === cell.id && !host.broke;
      const rent = Math.min(RENT_MAX, rentFor(g, p, cell.id) * (trap ? AMBUSH : 1));
      if (trap) {
        host.idle.trap = null;
        host.idle.note = `Засада сработала: ${cell.name}`;
        log(g, "ambush", p.id, `Засада! ${host.name} уже ждёт`, { cell: cell.id, owner, amount: rent });
      }
      push(g, { t: "rent", pid: p.id, cell: cell.id, amount: rent });
      return;
    case "event":
      return runEvent(g, p, EVENTS[draw(g, "events", EVENTS.length, rnd)], rnd);
    case "alley":
      if (on(g, "dark")) {
        p.dirty += 150;
        book(g, p, 150, "Новость: в переулках платят");
      }
      return runEvent(g, p, ALLEY_EVENTS[draw(g, "alleys", ALLEY_EVENTS.length, rnd)], rnd);
    case "casino":
      return void push(g, { t: "casino", pid: p.id, stage: "door", game: null, bets: {}, out: [], until: 0, plays: 0, hands: {}, deck: [], level: 0, gone: {}, picks: {} });
    case "races":
      log(g, "note", p.id, "Ипподром «Подкова»: ставят все");
      return void push(g, { t: "races", stage: "bet", bets: {}, out: [], until: deadline(g, 35), order: [], chances: [], picks: {} });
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
  log(g, "event", p.id, event.title, { text: event.text, effect: effect.replace(/[+:-]/, ""), good: /^(c|d|each|point|up|card|job)(\+|$)|^debt-|^poor/.test(effect), value }, 1500 + event.text.length * 38);
  const told = `${event.title}. ${event.text}`;
  switch (effect) {
    case "c+":
      p.clean += value;
      book(g, p, value, told);
      break;
    case "d+":
      p.dirty += value;
      book(g, p, value, told);
      break;
    case "pay":
      push(g, { t: "pay", pid: p.id, to: null, amount: value, why: event.title, about: event.text });
      break;
    case "each+":
      for (const x of others(g, p.id)) {
        const sum = Math.min(value, x.clean);
        x.clean -= sum;
        p.clean += sum;
        book(g, x, -sum, told, p.id);
        book(g, p, sum, told, x.id);
      }
      break;
    case "each-":
      push(g, { t: "pay", pid: p.id, to: "each", amount: value * (g.players.length - 1), why: event.title, about: event.text });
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
      if (mine.length) push(g, { t: "pay", pid: p.id, to: null, amount: value * mine.length, why: event.title, about: event.text });
      break;
    case "point+":
      p.clean += value * mine.length;
      book(g, p, value * mine.length, told);
      break;
    case "up": {
      const free = buildable(g, p);
      if (free.length) build(g, p, { [any(free, rnd)]: 1 }, 0);
      else {
        p.clean += 100;
        book(g, p, 100, told);
      }
      break;
    }
    case "down": {
      const built = mine.filter((c) => g.assets[c].level > 0);
      if (built.length) {
        const cell = any(built, rnd);
        g.assets[cell].level--;
        log(g, "sell", p.id, `${CELLS[cell].name}: ремонт насмарку`, { cell, amount: 0 });
      } else push(g, { t: "pay", pid: p.id, to: null, amount: 100, why: event.title, about: event.text });
      break;
    }
    case "job":
      push(g, { t: "job", pid: p.id, job: draw(g, "jobs", JOBS.length, rnd) });
      break;
    case "debt+":
      p.debt += value;
      break;
    case "debt-":
      p.debt = Math.max(0, p.debt - value);
      break;
    case "poor+": {
      const poor = [...g.players].sort((a, b) => worthOf(g, a) - worthOf(g, b))[0];
      poor.clean += value;
      book(g, poor, value, told);
      break;
    }
    case "rich": {
      const rich = [...g.players].filter((x) => !x.broke).sort((a, b) => worthOf(g, b) - worthOf(g, a))[0];
      if (rich) push(g, { t: "pay", pid: rich.id, to: null, amount: value, why: event.title, about: event.text });
      break;
    }
  }
}

// ---------- карты и «очко» ----------

const RANKS: [string, number][] = [["2", 2], ["3", 3], ["4", 4], ["5", 5], ["6", 6], ["7", 7], ["8", 8], ["9", 9], ["10", 10], ["J", 10], ["Q", 10], ["K", 10], ["A", 11]];
const freshDeck = (rnd: Rng): PlayingCard[] => shuffle(["♠", "♥", "♣", "♦"].flatMap((suit) => RANKS.map(([rank, value]) => ({ rank, suit, value }))), rnd);
/** Туз считается за 11, а если с ним перебор, то за 1. */
export const total = (cards: PlayingCard[]) => {
  let sum = cards.reduce((n, c) => n + c.value, 0);
  for (let aces = cards.filter((c) => c.rank === "A").length; aces > 0 && sum > 21; aces--) sum -= 10;
  return sum;
};

function dealHands(ids: number[], deck: PlayingCard[]): Hands {
  return Object.fromEntries(ids.map((id) => [id, { cards: [deck.pop()!, deck.pop()!], done: false }]));
}
function hit(hand: Hands[number], deck: PlayingCard[]) {
  hand.cards.push(deck.pop()!);
  if (total(hand.cards) >= 21) hand.done = true;
}
const points21 = (cards: PlayingCard[]) => (total(cards) > 21 ? 0 : total(cards));

/** Раздача кончилась: каждый увидит на телефоне свои карты, чужие и чем всё кончилось. */
function showHands(g: Game, title: string, hands: Hands, tell: (id: number) => Pick<Shown, "verdict" | "text">, dealer?: PlayingCard[]) {
  const ids = Object.keys(hands).map(Number).filter((id) => id >= 0);
  const hand = (name: string, cards: PlayingCard[]) => ({ name, cards: [...cards], total: total(cards) });
  for (const id of ids) {
    const foes = dealer ? [hand("Крупье", dealer)] : ids.filter((x) => x !== id).map((x) => hand(pl(g, x).name, hands[x].cards));
    pl(g, id).shown = { n: ++g.step, title, cards: [...hands[id].cards], total: total(hands[id].cards), foes, ...tell(id) };
  }
}
/** Что показать в телефоне, пока своя рука сыграна, а чужие ещё нет; иначе последняя доигранная раздача. */
export function tableFor(g: Game, pid: number): Shown | null {
  const p = pl(g, pid);
  const f = top(g);
  const hand = f && (f.t === "duel" || f.t === "brawl" || f.t === "casino") && f.game === "ochko" && (f.t === "brawl" || f.stage === "play") ? f.hands[pid] : undefined;
  if (!hand?.done || !f || !("hands" in f)) return p.shown;
  const sum = total(hand.cards);
  const casino = f.t === "casino";
  return {
    n: f.n ?? 0, title: "«Очко»", cards: hand.cards, total: sum, verdict: "wait",
    foes: casino ? [{ name: "Крупье", cards: [f.hands[-1].cards[0]], total: f.hands[-1].cards[0].value }] : [],
    text: sum > 21 ? (casino ? "Перебор, ставка сгорела. Остальные ещё играют" : "Перебор. Но и соперник может перебрать") : sum === 21 ? "Ровно 21! Ждём остальных" : "Ждём остальных",
  };
}

// ---------- разборки ----------

/** За точку играют только руками: никакой удачи. */
const FOR_POINT: DuelGame[] = ["tap", "quick", "stop"];
/** Сколько раз подряд надо обыграть хозяина и сколько платит тот, кто не смог. */
export const STEAL_WINS = 2;
export const STEAL_FEE = 200;
/** Игру выбирает тот, на кого напали, если на кону его точка. */
export const chooserOf = (d: { a: number; b: number; reason: Reason }) => (d.reason.kind === "steal" ? d.b : d.a);

function startDuel(g: Game, a: number, b: number, reason: Reason, rnd: Rng) {
  // одна игра на руки и голову, одна на удачу: есть из чего выбрать. Монетки нет: в ней второй только смотрит
  const skill: DuelGame[] = ["tap", "quick", "stop", "rps"];
  const luck: DuelGame[] = ["dice", "ochko", "stop"];
  const first = any(skill, rnd);
  const options = reason.kind === "steal" ? shuffle(FOR_POINT, rnd).slice(0, 2) : [first, any(luck.filter((x) => x !== first), rnd)];
  const why = reason.kind === "rent" ? "не хочет платить" : reason.kind === "steal" ? "хочет отжать точку" : "не считает себя должником";
  log(g, "duel", a, `${pl(g, a).name} против ${pl(g, b).name}: ${why}`, { a, b, reason });
  push(g, { t: "duel", a, b, reason, stage: "pick", options, game: null, bets: {}, until: 0, tries: 0, rolls: {}, picks: {}, hands: {}, deck: [], wins: 0 });
}

type Duel = Extract<Frame, { t: "duel" }>;
type Brawl = Extract<Frame, { t: "brawl" }>;

function openPlay(g: Game, d: Duel, rnd: Rng) {
  d.stage = "play";
  d.rolls = {};
  d.picks = {};
  if (d.game === "ochko") {
    d.deck = freshDeck(rnd);
    d.hands = dealHands([d.a, d.b], d.deck);
    for (const id of [d.a, d.b]) if (total(d.hands[id].cards) >= 21) d.hands[id].done = true;
    checkDuel(g, d, rnd);
  }
}

const RPS_BEATS: Record<string, string> = { rock: "scissors", scissors: "paper", paper: "rock" };
export const RPS_NAMES: Record<string, string> = { rock: "камень", scissors: "ножницы", paper: "бумага" };

function checkDuel(g: Game, d: Duel, rnd: Rng) {
  const { a, b } = d;
  const again = (text: string, data: Log["data"]) => {
    log(g, "step", null, text, { game: d.game, a, b, ...data }, 2200);
    d.tries++;
    // ничья в споре за точку в пользу хозяина
    if (d.reason.kind === "steal" && d.tries >= 3) return endDuel(g, d, b, "Три ничьи. Точка остаётся у хозяина", data, rnd);
    // бесконечных ничьих не бывает
    if (d.tries >= 3) return endDuel(g, d, rnd() < 0.5 ? a : b, "Ничья надоела. Решила монетка", data, rnd);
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
    showHands(g, "«Очко»", d.hands, (id) => {
      const [mine, theirs] = id === a ? [x, y] : [y, x];
      if (mine === theirs) return { verdict: "draw", text: mine ? "Поровну" : "Перебор у обоих" };
      return mine > theirs ? { verdict: "win", text: theirs ? "Ты ближе к 21" : "У соперника перебор" } : { verdict: "lose", text: mine ? "Соперник ближе к 21" : "У тебя перебор" };
    });
    if (x === y) return again(x ? `По ${x}. Пересдача` : "Перебор у обоих. Пересдача", data);
    const say = (n: number) => (n ? String(n) : "перебора");
    return endDuel(g, d, x > y ? a : b, `${Math.max(x, y)} против ${say(Math.min(x, y))}`, data, rnd);
  }
  if ((d.game === "tap" || d.game === "quick" || d.game === "stop") && d.picks[a] && d.picks[b]) {
    const [x, y] = [Number(d.picks[a]), Number(d.picks[b])];
    const data = { scores: { [a]: x, [b]: y } };
    if (x === y) return again(x === FALSE_START ? "Оба поторопились. Ещё раз" : "Ноздря в ноздрю. Ещё раз", data);
    const best = d.game === "tap" ? Math.max(x, y) : Math.min(x, y);
    const rest = best === x ? y : x;
    return endDuel(g, d, best === x ? a : b, `${scoreText(d.game, best)} против ${scoreText(d.game, rest, true)}`, data, rnd);
  }
}

/** Фальстарт в игре на скорость. */
export const FALSE_START = 9999;
export const scoreText = (game: string, n: number, against = false) =>
  game === "tap" ? String(n) : game === "stop" ? `${((1000 - n) / 10).toFixed(1).replace(".", ",")}%` : n >= FALSE_START ? (against ? "фальстарта" : "фальстарт") : `${(n / 1000).toFixed(2).replace(".", ",")} с`;
/** Результат игры на скорость приходит с телефона. Для «Взлома» это промах от центра: 0 — точно в цель, 1000 — край. */
function readScore(game: string, value: unknown): string | null {
  const n = Math.round(Number(value));
  if (!Number.isSafeInteger(n) || n < 0) return null;
  if (game === "tap") return String(n);
  if (game === "stop") return String(Math.min(1000, n));
  // быстрее десятой секунды человек не реагирует: это угадывание
  return String(n < 100 ? FALSE_START : Math.min(FALSE_START, n));
}

function endDuel(g: Game, d: Duel, winner: number, text: string, data: Log["data"], rnd: Rng) {
  const w = pl(g, winner);
  const loser = pl(g, winner === d.a ? d.b : d.a);
  if (d.reason.kind === "steal" && winner === d.a && ++d.wins < STEAL_WINS) {
    log(g, "step", null, `${w.name}: первая победа. Нужна ещё одна подряд`, { game: d.game, a: d.a, b: d.b, ...data }, 2600);
    d.tries = 0;
    return openPlay(g, d, rnd);
  }
  pop(g);
  w.stats.duels++;
  count(w, "duels");
  const prize = (is(w, "goose") ? 300 : 0) + (on(g, "fight") ? 200 : 0);
  w.dirty += prize;
  book(g, w, prize, "Премия за разборку");
  const right = Object.entries(d.bets).filter(([, on]) => on === winner).map(([id]) => Number(id));
  for (const id of right) {
    pl(g, id).dirty += BET * 2;
    book(g, pl(g, id), BET * 2, "Ставка на разборку сыграла");
    count(pl(g, id), "bet");
  }
  log(g, "duelwin", winner, `${w.name} побеждает: ${text}`, { game: d.game, a: d.a, b: d.b, winner, right, ...data }, d.game === "coin" ? 3600 : 3000);
  const { reason } = d;
  if (reason.kind === "steal") g.guard[d.b] = g.turnNo + g.players.length * GUARD_FOR;
  if (reason.kind === "shake") {
    if (winner !== d.a) push(g, { t: "pay", pid: d.a, to: d.b, amount: reason.amount * 2, why: "Разборка проиграна: долг вдвое", about: "Можно было отдать сразу, но дошло до разборки" });
    return;
  }
  if (reason.kind === "rent") {
    if (winner !== d.a) push(g, { t: "pay", pid: d.a, to: d.b, amount: reason.amount * 2, why: "Разборка проиграна: дань вдвое", about: `${CELLS[reason.cell].name}. Платить отказались, а разборка не удалась` });
  } else if (winner === d.a) {
    g.assets[reason.cell].owner = d.a;
    w.stats.rat += 3;
    g.betrayals.push({ pid: d.a, victim: d.b, score: priceOf(g, reason.cell), text: `${w.name} отжимает точку «${CELLS[reason.cell].sign}» у игрока ${loser.name}` });
    log(g, "steal", d.a, `${CELLS[reason.cell].name} меняет хозяина`, { cell: reason.cell });
  } else push(g, { t: "pay", pid: d.a, to: d.b, amount: STEAL_FEE, why: "Точку отжать не вышло", about: "Хозяин отбился. Это ему за беспокойство" });
  void rnd;
}

function startBrawl(g: Game, rnd: Rng) {
  const game = any(["tap", "quick", "stop", "tap", "quick", "stop", "dice", "ochko", "coin"] as const, rnd);
  let pot = 200;
  for (const p of g.players) {
    // взнос с тех, у кого есть; остальных пускают из жалости
    if (spend(p, 100, "clean") || spend(p, 100, "mix")) {
      pot += 100;
      book(g, p, -100, "Взнос в общую заварушку");
    }
  }
  const names = { dice: "Кости: у кого больше", ochko: "«Очко»: кто ближе к 21", coin: "Монетка: ошибся и вылетел", tap: "Натапай: кто больше за 5 секунд", quick: "Бей по сигналу: кто быстрее", stop: "Взлом сейфа: кто точнее" };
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
    const top = left;
    showHands(g, "Заварушка: «очко»", Object.fromEntries(f.alive.map((id) => [id, f.hands[id]])), (id) =>
      !top.includes(id) ? { verdict: "lose", text: points21(f.hands[id].cards) ? `Лучшая рука за столом: ${best}` : "У тебя перебор" } : top.length > 1 ? { verdict: "draw", text: "Лучшая рука не только у тебя. Играем дальше" } : { verdict: "win", text: `Банк твой: ${money(f.pot)}` });
  }
  if (f.game === "coin" && f.alive.every((id) => f.picks[id])) {
    const side = rnd() < 0.5 ? "heads" : "tails";
    const right = f.alive.filter((id) => f.picks[id] === side);
    left = right.length ? right : f.alive;
    text = `${side === "heads" ? "Орёл" : "Решка"}. ${right.length ? "Остальные вылетают" : "Никто не угадал"}`;
    data = { side, picks: f.picks };
  }
  if ((f.game === "tap" || f.game === "quick" || f.game === "stop") && f.alive.every((id) => f.picks[id])) {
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
  book(g, pl(g, winner), f.pot, "Банк общей заварушки");
  log(g, "duelwin", winner, `${pl(g, winner).name} забирает банк ${money(f.pot)}`, { game: f.game, brawl: true, winner, pot: f.pot, ...data }, 3200);
}

// ---------- казино ----------

/** Выплата вместе со ставкой. Преимущество заведения: рулетка 5,3 %, кости 8,3 %, «очко» 6,7 %, лифт около 5 % (см. тесты). */
export const PAYS = { color: 2, zero: 18, dozen: 3, dice: 2.2, seven: 5.5, double: 5.5, ochko: 2 };
const RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
export const colorOf = (n: number) => (n === 0 || n === 37 ? "green" : RED.includes(n) ? "red" : "black");
/** Лифт: выигрыш на каждом этаже и шанс, что трос лопнет по дороге на следующий. */
export const LIFT = [1, 1.2, 1.5, 1.85, 2.3, 2.9, 3.6, 4.5, 5.6];
export const LIFT_CRASH = 0.2;

type Casino = Extract<Frame, { t: "casino" }>;
export const SPOT_NAMES: Record<string, string> = { red: "красное", black: "чёрное", zero: "зеро", d1: "от 1 до 12", d2: "от 13 до 24", d3: "от 25 до 36", low: "меньше 7", seven: "ровно 7", high: "больше 7", double: "дубль", in: "" };

export function rouletteBack(on: string, n: number) {
  if (on === "zero") return colorOf(n) === "green" ? PAYS.zero : 0;
  if (on === "red" || on === "black") return colorOf(n) === on ? PAYS.color : 0;
  return n > 0 && n < 37 && `d${Math.ceil(n / 12)}` === on ? PAYS.dozen : 0;
}
export function diceBack(on: string, [a, b]: [number, number]) {
  const sum = a + b;
  if (on === "double") return a === b ? PAYS.double : 0;
  if (on === "seven") return sum === 7 ? PAYS.seven : 0;
  return (on === "low" ? sum < 7 : sum > 7) ? PAYS.dice : 0;
}

/** Все, кто может сесть за стол. Хозяин не играет: он держит банк. */
const gamblers = (g: Game) => g.players.filter((p) => affordBet(p) && ownerOf(g, CASINO) !== p.id);
const inGame = (f: Casino) => Object.keys(f.bets).map(Number);

/** Ставка уходит из кармана, сперва грязные. Возвращает, сколько в ней было грязных. */
function stakeFrom(p: Player, sum: number): number {
  const dirty = Math.min(p.dirty, sum);
  spend(p, sum, "mix");
  return dirty;
}
/** Выигрыш выдают чистыми: так и отмывают. Не выиграл: вернувшееся остаётся таким, каким принесли. */
function cashOut(g: Game, p: Player, bet: { stake: number; dirty?: number }, back: number, won: string, returned: string) {
  const dirty = bet.dirty ?? bet.stake;
  if (back > bet.stake) {
    p.clean += back;
    book(g, p, back, won);
    if (dirty) {
      p.stats.washed += dirty;
      count(p, "wash", dirty);
    }
  } else {
    const stays = Math.min(back, dirty);
    p.dirty += stays;
    p.clean += back - stays;
    book(g, p, back, returned);
  }
}

/** Раздаёт выигрыши: back[i] — сколько вернулось игроку вместе со ставкой. */
function payTable(g: Game, f: Casino, back: Record<number, number>, lucky: number[] = []): BetResult[] {
  const results: BetResult[] = inGame(f).map((pid) => ({ pid, stake: f.bets[pid].stake, on: f.bets[pid].on, back: Math.round(back[pid] ?? 0) }));
  const owner = ownerOf(g, CASINO);
  let bank = 0;
  // десятая часть проигрышей падает в джекпот, поэтому он растёт за счёт стола, а не из воздуха
  for (const x of results) {
    const saved = x.back < x.stake ? Math.round((x.stake - x.back) * JACK.share) : 0;
    g.jackpot += saved;
    bank -= saved;
  }
  if (lucky.length) {
    const share = Math.floor(g.jackpot / lucky.length / 10) * 10;
    for (const x of results) if (lucky.includes(x.pid)) {
      x.jack = share;
      pl(g, x.pid).clean += share;
      book(g, pl(g, x.pid), share, "Джекпот казино чистыми");
    }
    g.jackpot = JACK.from;
  }
  for (const x of results) {
    const p = pl(g, x.pid);
    cashOut(g, p, f.bets[x.pid], x.back, "Казино: выигрыш чистыми", "Казино: ставка вернулась");
    bank += x.stake - x.back;
    if (x.back > x.stake || x.jack) count(p, "casino");
  }
  // хозяин забирает проигрыши и платит выигрыши; если в кассе пусто, доплачивает заведение
  if (owner !== null) {
    const boss = pl(g, owner);
    const was = boss.dirty;
    boss.dirty = Math.max(0, was + bank);
    book(g, boss, boss.dirty - was, "Твоё казино: касса за игру");
  }
  promenade(g);
  f.stage = "again";
  f.plays++;
  return results;
}
/** Хозяин Променада кормится с каждой игры. */
function promenade(g: Game) {
  const boss = g.players.find((p) => hasDistrict(g, p.id, 6));
  if (boss) {
    boss.dirty += 150;
    book(g, boss, 150, `Весь район твой: ${DISTRICTS[6].name}`);
  }
}

function openTable(g: Game, f: Casino, game: CasinoGame) {
  Object.assign(f, { game, stage: "bet", bets: {}, out: [], hands: {}, deck: [], level: 0, gone: {}, picks: {}, until: deadline(g, 30) });
}

/** Ставки сделаны: крутим, бросаем, сдаём или едем. */
function startTable(g: Game, f: Casino, rnd: Rng, power = 0.7) {
  if (!inGame(f).length) {
    pop(g);
    log(g, "note", null, "Никто не поставил. Крупье пожимает плечами", {}, 1400);
    return;
  }
  // колесо и кости крутит рука того, кто рискнул больше всех
  if ((f.game === "roulette" || f.game === "dice") && f.stage === "bet") {
    f.stage = "throw";
    f.by = inGame(f).sort((a, b) => f.bets[b].stake - f.bets[a].stake || Number(b === f.pid) - Number(a === f.pid))[0];
    f.until = deadline(g, 15);
    return;
  }
  f.stage = "play";
  if (f.game === "roulette") {
    const n = Math.floor(rnd() * 38);
    const results = payTable(g, f, Object.fromEntries(inGame(f).map((id) => [id, f.bets[id].stake * rouletteBack(f.bets[id].on, n)])), colorOf(n) === "green" ? inGame(f) : []);
    log(g, "roulette", null, `Выпало ${n === 37 ? "00" : n}, ${{ red: "красное", black: "чёрное", green: "зеро" }[colorOf(n)]}`, { n, results, power });
  } else if (f.game === "dice") {
    const roll: [number, number] = [die(rnd), die(rnd)];
    const results = payTable(g, f, Object.fromEntries(inGame(f).map((id) => [id, f.bets[id].stake * diceBack(f.bets[id].on, roll)])), [2, 12].includes(roll[0] + roll[1]) ? inGame(f) : []);
    log(g, "casino", null, `Выпало ${roll[0] + roll[1]}${roll[0] === roll[1] ? ", дубль" : ""}`, { game: "dice", dice: roll, results, power }, 4600);
  } else if (f.game === "ochko") {
    // две колоды: одной на весь стол может не хватить
    f.deck = shuffle([...freshDeck(rnd), ...freshDeck(rnd)], rnd);
    f.hands = dealHands([...inGame(f), -1], f.deck);
    for (const id of inGame(f)) if (total(f.hands[id].cards) >= 21) f.hands[id].done = true;
    f.until = deadline(g, 40);
    finishCards(g, f);
  } else rideLift(g, f, rnd);
}

/** Туз и десятка или картинка одной масти сразу на руках: за такое отдают джекпот. */
export const natural = (cards: PlayingCard[]) => cards.length === 2 && total(cards) === 21 && cards[0].suit === cards[1].suit;

/** Крупье берёт до 17. */
export function dealerPlays(cards: PlayingCard[], deck: PlayingCard[]) {
  while (total(cards) < 17) cards.push(deck.pop()!);
}

function finishCards(g: Game, f: Casino) {
  if (!inGame(f).every((id) => f.hands[id].done)) return;
  const dealer = f.hands[-1].cards;
  if (inGame(f).some((id) => points21(f.hands[id].cards))) dealerPlays(dealer, f.deck);
  const y = points21(dealer);
  const results = payTable(g, f, Object.fromEntries(inGame(f).map((id) => {
    const x = points21(f.hands[id].cards);
    return [id, f.bets[id].stake * (!x ? 0 : x > y ? PAYS.ochko : x === y ? 1 : 0)];
  })), inGame(f).filter((id) => natural(f.hands[id].cards)));
  showHands(g, "«Очко» против крупье", Object.fromEntries(inGame(f).map((id) => [id, f.hands[id]])), (id) => {
    const r = results.find((x) => x.pid === id)!;
    const jack = r.jack ? `. И джекпот: ${money(r.jack)}!` : "";
    if (r.back > r.stake) return { verdict: "win", text: `Твои ${money(r.back)} чистыми${jack}` };
    if (r.back === r.stake) return { verdict: "draw", text: `Поровну, ставка вернулась${jack}` };
    return { verdict: "lose", text: `${points21(f.hands[id].cards) ? "Крупье ближе к 21" : "У тебя перебор"}. Минус ${money(r.stake)}` };
  }, dealer);
  log(g, "casino", null, y ? `У крупье ${y}` : "У крупье перебор", { game: "ochko", dealer, hands: Object.fromEntries(results.map((x) => [x.pid, f.hands[x.pid].cards])), results }, 4200);
}

const riders = (f: Casino) => inGame(f).filter((id) => f.gone[id] === undefined);
/** Один перегон лифта: вышедшие забирают своё, остальные едут дальше или падают. */
function rideLift(g: Game, f: Casino, rnd: Rng) {
  const left = riders(f).filter((id) => f.picks[id] === "exit" || f.level === LIFT.length - 1);
  for (const id of left) f.gone[id] = f.level;
  const inside = riders(f);
  const crash = inside.length > 0 && rnd() < LIFT_CRASH;
  if (inside.length && !crash) f.level++;
  f.picks = {};
  const data = { game: "lift", level: f.level, crash, inside, left, pays: LIFT[f.level] };
  if (crash || !inside.length) {
    const results = payTable(g, f, Object.fromEntries(inGame(f).map((id) => [id, f.gone[id] === undefined ? 0 : f.bets[id].stake * LIFT[f.gone[id]]])));
    log(g, "lift", null, crash ? "Трос лопнул!" : "Все вышли. Лифт обиделся", { ...data, results, over: true }, 4200);
    return;
  }
  f.until = deadline(g, 15);
  log(g, "lift", null, `Этаж ${f.level}: выигрыш ×${String(LIFT[f.level]).replace(".", ",")}`, data);
}

// ---------- вопросы ----------

const cellChoice = (g: Game, id: number, sub: string): CellChoice => ({ id, name: CELLS[id].name, sub, district: CELLS[id].district });
const affordBet = (p: Player) => !p.broke && funds(p) >= BET;
const duelBettors = (g: Game, d: Duel) => g.players.filter((p) => p.id !== d.a && p.id !== d.b && affordBet(p));
const raceBettors = (g: Game) => g.players.filter(affordBet);
const canBid = (g: Game, f: Extract<Frame, { t: "auction" }>) =>
  g.players.filter((p) => !p.broke && p.id !== f.by && !f.out.includes(p.id) && (p.clean >= f.bid + 100 || (f.by !== null && p.cards.includes("outbid") && p.clean >= f.bid)));

/** Сколько кругов после разборки за точку хозяина не трогают. */
const GUARD_FOR = 2;

/** Можно ли предложить выкуп: в районе уже есть своя, ремонта нет, денег хватает. */
export const canTake = (g: Game, p: Player, cell: number) => {
  const owner = ownerOf(g, cell);
  return CELLS[cell].kind === "point" && owner !== null && owner !== p.id && loose(g, cell) && !p.broke && p.clean >= priceOf(g, cell) * TAKEOVER && pointsOf(CELLS[cell].district).some((c) => ownerOf(g, c) === p.id);
};
const traded = (g: Game, id: number) => ownedBy(g, id).filter((c) => loose(g, c));
const stealable = (g: Game, id: number) => Object.keys(g.assets).map(Number).filter((c) => c !== CASINO && g.assets[c].owner !== null && g.assets[c].owner !== id && loose(g, c) && (g.guard[g.assets[c].owner!] ?? 0) < g.turnNo && ownedBy(g, g.assets[c].owner!).length > 1);
const openable = (g: Game, id: number, what: "steal" | "close" | "wreck") =>
  what === "steal" ? stealable(g, id) : Object.keys(g.assets).map(Number).filter((c) => c !== CASINO && g.assets[c].owner !== null && g.assets[c].owner !== id && (what === "wreck" ? g.assets[c].level > 0 : !shut(g, c)));
/** На кого можно направить это действие. */
const targetsFor = (g: Game, p: Player, what: TargetFor | "swap" | "tires", cell?: number) =>
  others(g, p.id).filter((x) => !x.broke && (what !== "swap" || x.at !== p.at) && (what !== "blame" || x.id !== ownerOf(g, cell!)) && (what !== "tires" || !x.flat));
const sideText = (g: Game, s: Side) => [...s.cells.map((c) => CELLS[c].name), ...(s.money ? [`${money(s.money)} чистыми`] : []), ...(s.pass ? [`Проход без дани: ${PASS_FOR} круга`] : [])];

/** Что даст сделка игроку me: по ценам и по районам. Обе стороны видят одно и то же, спорить проще. */
export function dealFacts(g: Game, me: number, foe: number, get: Side, lose: Side): { text: string; good: boolean }[] {
  const sum = (s: Side) => s.cells.reduce((n, c) => n + priceOf(g, c), 0) + s.money;
  const after = (c: number) => (get.cells.includes(c) ? me : lose.cells.includes(c) ? foe : ownerOf(g, c));
  const facts = [{ text: `По ценам: получаешь на ${money(sum(get))}, отдаёшь на ${money(sum(lose))}`, good: sum(get) >= sum(lose) }];
  const touched = new Set([...get.cells, ...lose.cells].filter((c) => c !== CASINO).map((c) => CELLS[c].district));
  for (const d of touched) {
    const count = (id: number) => pointsOf(d).filter((c) => after(c) === id).length;
    const [mine, theirs] = [count(me), count(foe)];
    const name = `«${DISTRICTS[d].name}»`;
    if (mine === 3 && heldIn(g, me, d) < 3) facts.push({ text: `Весь район ${name} твой: дань вдвое, дома до трёх этажей`, good: true });
    else if (mine === 2 && heldIn(g, me, d) < 2) facts.push({ text: `В районе ${name} станет две твоих из трёх: можно строить по этажу`, good: true });
    if (heldIn(g, me, d) === 3 && mine < 3) facts.push({ text: `Целый район ${name} перестанет быть твоим`, good: false });
    if (theirs === 3 && heldIn(g, foe, d) < 3) facts.push({ text: `${pl(g, foe).name} соберёт весь район ${name}`, good: false });
  }
  return facts;
}

/** Карты, которые можно сыграть прямо сейчас. */
const playCard = (p: Player, card: CardKind) => {
  p.cards.splice(p.cards.indexOf(card), 1);
  count(p, "trick");
};
/** Крыша жертвы ловит подлянку: карта сгорает у обоих. */
function roofed(g: Game, victim: Player): boolean {
  const at = victim.cards.indexOf("roof");
  if (at < 0) return false;
  victim.cards.splice(at, 1);
  log(g, "card", victim.id, `У игрока ${victim.name} есть крыша. Подлянка отскакивает`, { card: "roof", victim: victim.id });
  return true;
}

const turnOf = (g: Game) => g.stack.find((f) => f.t === "turn") as Extract<Frame, { t: "turn" }> | undefined;

function affairsOf(g: Game, p: Player): Option[] {
  const list: Option[] = [];
  const partner = others(g, p.id).some((x) => !x.broke);
  if (canBuild(g, p)) list.push({ id: "build", label: "Строить", sub: "Две точки района: по этажу. Весь район: до трёх", tone: "main" });
  if (partner && (traded(g, p.id).length || others(g, p.id).some((x) => traded(g, x.id).length))) list.push({ id: "deal", label: "Сделка", sub: "Точки, деньги или проход без дани" });
  if (p.debt > 0 && funds(p) > 0) list.push({ id: "repay", label: "Вернуть долг", sub: `Дядя Процент ждёт ${money(p.debt)}` });
  return list;
}

// ---------- подлянки тайком ----------

/** В этом порядке подлянки стоят в телефоне. */
const TRICKS: CardKind[] = ["steal", "shake", "swap", "hang", "fbi", "fake", "credit", "birds", "banquet", "mom", "signs", "tires", "snatch", "close", "wreck", "pig"];
/** Эти случаются позже и без имени. Остальные не спрячешь: деньги или место меняются у всех на глазах. */
const SECRET = new Set<CardKind>(["fbi", "fake", "credit", "birds", "banquet", "mom", "signs", "tires", "snatch", "close", "wreck", "pig"]);
/** Открывают вопрос за столом, поэтому такие начинаем по одной за ход. */
const FRAMED = new Set<Plot["card"]>(["steal", "shake", "caught", "birds", "banquet"]);
const SLY_TEXT: Partial<Record<CardKind, string>> = {
  steal: `Все увидят. Две победы подряд, и точка твоя. Не вышло: минус ${money(STEAL_FEE)}`,
  shake: `Все увидят. Отдаст ${money(SHAKE)} или пойдёт в разборку`,
  swap: "Все увидят. Поменяетесь местами",
  hang: "Все увидят. До $300 твоего долга станут его долгом",
  fbi: "Тайно. Сухарев заберёт все его грязные",
  fake: `Тайно. До ${money(FAKE)} его чистых станут грязными`,
  credit: `Тайно. Тебе ${money(CREDIT)} грязными, а долг ему`,
  birds: `Тайно. По ${money(BIRDS)} за мойку каждой его точки`,
  banquet: `Тайно. Заплатит по ${money(BANQUET)} каждому из остальных`,
  mom: "Тайно. Убежит на старт, и без зарплаты",
  signs: "Тайно. В свой ход пойдёт куда попало",
  snatch: "Тайно. Его случайная подлянка станет твоей",
  tires: "Тайно. В свой ход бросит один кубик",
  close: "Тайно. Точка целый круг без дани",
  wreck: "Тайно. Минус один этаж",
  pig: `Тайно. Ляжет на его пути, наступит чужой: ${money(PIG)} тебе`,
};

/** Сколько вывесок могут обгадить голуби. */
const signsOf = (g: Game, id: number) => ownedBy(g, id).filter((c) => c !== CASINO).length;

const tricksFor = (g: Game, p: Player) => {
  const foes = others(g, p.id).filter((x) => !x.broke);
  const mine = g.plots.filter((x) => x.by === p.id);
  const who = (card: CardKind, list: Player[], sub?: (x: Player) => string) => ({
    title: CARDS[card].title,
    options: list.filter((x) => !mine.some((m) => m.card === card && m.victim === x.id)).map((x): Option => ({ id: String(x.id), label: x.name, sub: sub?.(x), tone: "danger" })),
  });
  const where = (card: "steal" | "close" | "wreck", title: string) => ({
    title,
    cells: openable(g, p.id, card)
      .filter((c) => !mine.some((m) => m.card === card && m.cell === c))
      .map((c) => cellChoice(g, c, `${pl(g, g.assets[c].owner!).name}, ${card === "wreck" ? `уровень ${g.assets[c].level}` : `дань ${money(rentOf(g, c))}`}`)),
  });
  return TRICKS.filter((card) => p.cards.includes(card)).flatMap((card): SlyAct[] => {
    let pick: NonNullable<SlyAct["pick"]> | null = null;
    if (card === "steal") pick = funds(p) >= STEAL_FEE ? where(card, "Какую точку отжать?") : null;
    else if (card === "close") pick = where(card, "Что закрываем?");
    else if (card === "wreck") pick = where(card, "Где подпилить?");
    else if (card === "shake") pick = who(card, foes);
    else if (card === "swap") pick = who(card, targetsFor(g, p, "swap"), (x) => `Стоит: ${CELLS[x.at].name}`);
    else if (card === "hang") pick = p.debt > 0 ? who(card, foes) : null;
    else if (card === "fbi") pick = on(g, "calm") ? null : who(card, foes);
    else if (card === "tires") pick = who(card, targetsFor(g, p, "tires"));
    else if (card === "signs") pick = who(card, foes.filter((x) => !x.lost));
    else if (card === "mom") pick = who(card, foes.filter((x) => x.at !== 0), (x) => `Стоит: ${CELLS[x.at].name}`);
    else if (card === "birds") pick = who(card, foes.filter((x) => signsOf(g, x.id)), (x) => `Точек: ${signsOf(g, x.id)}, это ${money(signsOf(g, x.id) * BIRDS)}`);
    else if (card === "fake") pick = who(card, foes.filter((x) => x.clean >= 100));
    else if (card === "credit") pick = who(card, foes.filter(canOwe), (x) => (x.debt ? `Уже должен ${money(x.debt)}` : "Пока никому не должен"));
    else pick = who(card, foes);
    if (!pick || !(pick.options?.length || pick.cells?.length)) return [];
    return [{ id: card, label: CARDS[card].title, sub: SLY_TEXT[card]!, tone: SECRET.has(card) ? "black" : "danger", pick }];
  });
};

/**
 * Что игрок может провернуть с телефона прямо сейчас, в свой ход или в чужой. Планшет об этом не знает.
 * null — нечем и некогда: не играет или на мели.
 */
export function slyFor(g: Game, pid: number): Sly | null {
  const p = g.players.find((x) => x.id === pid);
  const turn = turnOf(g);
  if (g.phase !== "play" || !p || p.broke || !turn) return null;
  const acts: SlyAct[] = tricksFor(g, p);
  const foes = others(g, pid).filter((x) => !x.broke);
  if (!p.sly.used && foes.length) {
    const who = (title: string) => ({ title, options: foes.map((x): Option => ({ id: String(x.id), label: x.name, tone: "danger" })) });
    acts.push({ id: "pocket", label: "Залезть в чужую заначку", sub: `Тайно. До ${money(POCKET)}, хватится не сразу`, tone: "dirty", pick: who("Чья заначка?") });
    acts.push({ id: "peek", label: "Подслушать", sub: "Чужие подлянки и поручение", tone: "dirty", pick: who("Кого слушаем?") });
    if (turn.pid === pid && turn.stage === "start" && top(g) === turn && !turn.loaded)
      acts.push({ id: "dice", label: "Подкрутить кубики", sub: `Любая клетка в 2–12 шагах. Поймают 1 раз из 4: ${money(CHEAT_FINE)}`, tone: "dirty" });
    const sum = Math.min(300, p.dirty);
    if (sum >= 100) acts.push({ id: "wash", label: "Отмыть налево", sub: `Было ${money(sum)}, станет ${money(tens(sum * 0.7))}. Облава 1 раз из 5`, tone: "dirty" });
  }
  if (!p.sly.bought && p.dirty >= CARD_PRICE && p.cards.length < MAX_CARDS) acts.push({ id: "buy", label: `Купить подлянку за ${money(CARD_PRICE)}`, sub: "Какую дадут. Платишь грязными" });
  const planned = g.plots.filter((x) => x.by === pid && x.card !== "caught").map((x) => `${CARDS[x.card as CardKind].title}: ${x.cell !== undefined ? CELLS[x.cell].name : pl(g, x.victim!).name}`);
  return { key: `s${pid}.${p.sly.n}`, acts, planned, notes: p.sly.notes };
}

/** Тайное дело с телефона. Открытое на своём ходу случается сразу, остальное ждёт своего часа. */
export function sly(g: Game, pid: number, move: { key: string } & Action, rnd: Rng): boolean {
  const menu = slyFor(g, pid);
  if (!menu || move.key !== menu.key) return false;
  const v = (move.v ?? {}) as { do?: unknown; on?: unknown };
  const act = menu.acts.find((a) => a.id === v.do);
  if (!act) return false;
  const on = String(v.on ?? "");
  if (act.pick && !act.pick.options?.some((o) => o.id === on) && !act.pick.cells?.some((c) => String(c.id) === on)) return false;
  const p = pl(g, pid);
  const turn = turnOf(g)!;
  p.sly.n++;
  p.sly.notes = [];
  if (act.id === "buy") {
    p.sly.bought = true;
    p.dirty -= CARD_PRICE;
    book(g, p, -CARD_PRICE, "Куплена подлянка");
    const card = giveCard(g, p, rnd, true)!;
    note(p, `Куплено: ${CARDS[card].title}`, CARDS[card].text);
    return true;
  }
  if (["pocket", "peek", "dice", "wash"].includes(act.id)) {
    p.sly.used = true;
    count(p, "sneak");
    p.stats.rat++;
    if (act.id === "dice") {
      turn.loaded = true;
      note(p, "Кубики с грузиком", "Бросай и делай честное лицо");
    } else if (act.id === "wash") {
      const sum = Math.min(300, p.dirty);
      const out = tens(sum * 0.7);
      p.dirty -= sum;
      p.clean += out;
      book(g, p, out - sum, `Отмыто налево ${money(sum)}: комиссия прачечной`);
      p.stats.washed += out;
      count(p, "wash", out);
      note(p, `Отмыто: ${money(out)}`, "Уже чистые");
      if (rnd() < 0.2) raid(g, p, "Прачечная оказалась подставной.");
    } else if (act.id === "peek") {
      const victim = pl(g, Number(on));
      const mission = missionOf(g, victim);
      const cards = victim.cards.map((c) => CARDS[c].title).join(", ");
      note(p, `${victim.name}: чужие секреты`, `${cards ? `Подлянки: ${cards}` : "Подлянок нет"}. ${mission ? `Поручение: ${mission.text}` : "Поручения нет"}.`);
    } else pickPocket(g, p, pl(g, Number(on)), rnd);
    return true;
  }
  const card = act.id as CardKind;
  playCard(p, card);
  p.stats.rat++;
  const plot: Plot = { by: pid, card, due: g.turnNo + 1 };
  if (act.pick!.cells) plot.cell = Number(on);
  else plot.victim = Number(on);
  if (SECRET.has(card)) {
    // когда именно, не знает никто: иначе видно, кто только что тыкал в телефон
    plot.due += Math.floor(rnd() * g.players.filter((x) => !x.broke).length);
    g.plots.push(plot);
    note(p, "Заказано", "Сработает позже, на одном из следующих ходов. Имя не назовут");
  } else if (turn.pid === pid && turn.stage === "start" && top(g) === turn) {
    // свой ход и прятаться не от кого: сразу
    g.step++;
    if (!hatch(g, plot, rnd)) fizzle(g, plot);
  } else {
    g.plots.push(plot);
    note(p, "Заказано", "Начнётся в начале следующего хода");
  }
  return true;
}

function pickPocket(g: Game, p: Player, victim: Player, rnd: Rng) {
  const inside = victim.dirty - victim.thefts.reduce((n, t) => n + t.amount, 0);
  const amount = Math.max(0, Math.min(inside, tens(80 + rnd() * (POCKET - 80))));
  if (!amount) return note(p, "В заначке пусто", "Только фантик и записка «Ха»");
  p.dirty += amount;
  book(g, p, amount, "Из чужой заначки", victim.id);
  const alive = g.players.filter((x) => !x.broke).length;
  // вдвоём гадать не на кого, поэтому могут поймать за руку
  if (alive < 3 && rnd() < 1 / 3) g.plots.push({ by: p.id, card: "caught", victim: victim.id, amount, due: g.turnNo + 1 });
  // хозяин хватится не обязательно в ближайший свой ход: по времени вора не вычислить
  else victim.thefts.push({ by: p.id, amount, due: g.turnNo + 1 + Math.floor(rnd() * alive) });
  note(p, `Вытащил: ${money(amount)}`, "Никто не видел. Хозяин хватится не сразу");
}

/** Подлянка не удалась: пока ждала, всё переменилось. Карта возвращается. */
function fizzle(g: Game, x: Plot) {
  const by = pl(g, x.by);
  if (by.broke || x.card === "caught") return;
  if (by.cards.length < MAX_CARDS) by.cards.push(x.card);
  note(by, `${CARDS[x.card].title}: не вышло`, "Пока ждали, всё переменилось. Карта снова у тебя");
}

/** Подлянка случается. false — уже не к кому или не к чему. */
function hatch(g: Game, x: Plot, rnd: Rng): boolean {
  const by = pl(g, x.by);
  const victim = x.cell !== undefined ? (g.assets[x.cell].owner === null ? null : pl(g, g.assets[x.cell].owner!)) : pl(g, x.victim!);
  if (by.broke || !victim || victim.broke || victim.id === by.id) return false;
  const card = x.card;
  if (card === "caught") {
    const taken = Math.min(victim.dirty, x.amount!);
    victim.dirty -= taken;
    book(g, victim, -taken, "Вытащили из заначки", by.id);
    log(g, "caught", by.id, `${by.name} попадается с рукой в чужой заначке!`, { what: "pocket", by: victim.id });
    push(g, { t: "pay", pid: by.id, to: victim.id, amount: x.amount! * 2, why: "Поймали на краже из заначки", about: "Возвращаешь вдвое больше" });
    return true;
  }
  if ((card === "steal" || card === "close" || card === "wreck") && !openable(g, by.id, card).includes(x.cell!)) return false;
  if (card === "steal" && funds(by) < STEAL_FEE) return false;
  if (card === "swap" && by.at === victim.at) return false;
  if (card === "hang" && by.debt <= 0) return false;
  if (card === "fbi" && on(g, "calm")) return false;
  if ((card === "mom" && victim.at === 0) || (card === "signs" && victim.lost) || (card === "birds" && !signsOf(g, victim.id))) return false;
  if ((card === "fake" && victim.clean < 100) || (card === "credit" && !canOwe(victim)) || (card === "snatch" && !victim.cards.length)) return false;
  if (card === "pig") {
    // на пути жертвы, в нескольких шагах впереди
    const ahead: number[] = [];
    for (let at = victim.at, step = 1; step <= RING_SIZE; step++) {
      at = CELLS[at].next[0];
      if (step >= 3 && CELLS[at].kind === "point" && g.pigs[at] === undefined) ahead.push(at);
    }
    if (!ahead.length) return false;
    const cell = any(ahead.slice(0, 6), rnd);
    g.pigs[cell] = by.id;
    log(g, "pig", null, `Кто-то подкладывает свинью: ${CELLS[cell].name}`, { cell, put: true });
    return true;
  }
  if (roofed(g, victim)) return true;
  switch (card) {
    case "steal":
      startDuel(g, by.id, victim.id, { kind: "steal", cell: x.cell! }, rnd);
      break;
    case "close":
      g.closed[x.cell!] = g.turnNo + g.players.length * CLOSED_FOR;
      log(g, "card", null, `Кто-то вызывает санэпидстанцию: ${CELLS[x.cell!].name} закрывают на круг`, { card: "close", victim: victim.id, cell: x.cell });
      break;
    case "wreck":
      g.assets[x.cell!].level--;
      log(g, "card", null, `Кто-то подпиливает балку: ${CELLS[x.cell!].name} теряет этаж`, { card: "wreck", victim: victim.id, cell: x.cell });
      // имя всплывёт только в наградах, когда игра кончится
      g.betrayals.push({ pid: by.id, victim: victim.id, score: 200 + buildCost(g, x.cell!), text: `${by.name} подпиливает балку в точке «${CELLS[x.cell!].sign}» игрока ${victim.name}` });
      break;
    case "fbi":
      log(g, "card", null, `Кто-то звонит в Бюро: ${victim.name}`, { card: "fbi", victim: victim.id });
      victim.raided = null;
      raid(g, victim, `${victim.name}, вам привет от друга.`);
      g.betrayals.push({ pid: by.id, victim: victim.id, score: 150 + (victim.raided ?? 0), text: `${by.name} натравливает ФБР: ${victim.name} теряет ${money(victim.raided ?? 0)}` });
      break;
    case "tires":
      victim.flat = true;
      log(g, "card", null, `Кто-то прокалывает шины. ${victim.name} пойдёт на одном кубике`, { card: "tires", victim: victim.id });
      break;
    case "signs":
      victim.lost = true;
      log(g, "card", null, `Кто-то меняет указатели. ${victim.name} пойдёт куда попало`, { card: "signs", victim: victim.id });
      break;
    case "mom":
      victim.at = 0;
      log(g, "swap", null, `Мама зовёт есть суп: ${victim.name} бежит домой`, { card: "mom", victim: victim.id, places: { [victim.id]: 0 } });
      break;
    case "birds": {
      const sum = signsOf(g, victim.id) * BIRDS;
      log(g, "card", null, `Кто-то прикормил голубей. ${victim.name} моет вывески`, { card: "birds", victim: victim.id });
      push(g, { t: "pay", pid: victim.id, to: null, amount: sum, why: "Голуби обгадили твои вывески", about: `Мойка по ${money(BIRDS)} за каждую точку. Кто их прикормил, неизвестно` });
      break;
    }
    case "fake": {
      const sum = Math.min(FAKE, victim.clean);
      victim.clean -= sum;
      victim.dirty += sum;
      log(g, "card", null, `Кто-то подсунул фальшивки. ${victim.name}: ${money(sum)} чистых стали грязными`, { card: "fake", victim: victim.id });
      break;
    }
    case "credit":
      victim.debt += Math.round(CREDIT * (1 + LOAN_FEE));
      by.dirty += CREDIT;
      book(g, by, CREDIT, "Заём на чужое имя", victim.id);
      g.betrayals.push({ pid: by.id, victim: victim.id, score: CREDIT, text: `${by.name} берёт заём ${money(CREDIT)}, а отдавать его должен ${victim.name}` });
      note(by, `Деньги у тебя: ${money(CREDIT)}`, `А должен за них ${victim.name}`);
      log(g, "card", null, `Кто-то занял у дяди Процента, а записал на чужое имя: ${victim.name}, долг ${money(CREDIT * (1 + LOAN_FEE))}`, { card: "credit", victim: victim.id });
      break;
    case "banquet":
      log(g, "card", null, `Кто-то заказал банкет на имя: ${victim.name}`, { card: "banquet", victim: victim.id });
      push(g, { t: "pay", pid: victim.id, to: "each", amount: BANQUET * (g.players.length - 1), why: "На твоё имя заказали банкет", about: `Угощаешь всех: по ${money(BANQUET)} каждому` });
      break;
    case "snatch": {
      const [card] = victim.cards.splice(Math.floor(rnd() * victim.cards.length), 1);
      if (by.cards.length < MAX_CARDS) by.cards.push(card);
      note(by, `Вытащил подлянку: ${CARDS[card].title}`, CARDS[card].text);
      log(g, "card", null, `Кто-то обчистил карманы. ${victim.name} не досчитывается подлянки`, { card: "snatch", victim: victim.id });
      break;
    }
    case "shake":
      log(g, "card", by.id, `${by.name} трясёт долг с игрока ${victim.name}`, { card: "shake", victim: victim.id });
      push(g, { t: "shaken", pid: victim.id, from: by.id, amount: SHAKE });
      break;
    case "swap":
      [by.at, victim.at] = [victim.at, by.at];
      log(g, "swap", by.id, `${by.name} и ${victim.name} меняются местами`, { card: "swap", victim: victim.id, places: { [by.id]: by.at, [victim.id]: victim.at } });
      break;
    case "hang": {
      const sum = Math.min(300, by.debt);
      by.debt -= sum;
      victim.debt += sum;
      log(g, "card", by.id, `${by.name} вешает долг ${money(sum)} на игрока ${victim.name}`, { card: "hang", victim: victim.id });
      break;
    }
  }
  return true;
}

/** Начало хода: всё, чему пришло время. */
export function runPlots(g: Game, rnd: Rng) {
  let framed = false;
  const queue = g.plots;
  g.plots = [];
  for (const x of queue) {
    if (x.due > g.turnNo || (framed && FRAMED.has(x.card))) g.plots.push(x);
    else {
      framed ||= FRAMED.has(x.card);
      if (!hatch(g, x, rnd)) fizzle(g, x);
    }
  }
}

/** Подсадные пакостят так же тихо, как люди. */
export function botSly(g: Game, p: Player, rnd: Rng) {
  const menu = slyFor(g, p.id);
  if (!menu?.acts.length) return;
  const mine = turnOf(g)?.pid === p.id;
  const tricks = menu.acts.filter((a) => a.id in CARDS);
  const deeds = menu.acts.filter((a) => !(a.id in CARDS) && (a.id !== "buy" || p.dirty >= 500));
  const act = tricks.length && rnd() < (mine ? 0.5 : 0.15) ? any(tricks, rnd) : deeds.length && rnd() < (mine ? 0.3 : 0.05) ? any(deeds, rnd) : null;
  if (!act) return;
  const ids = [...(act.pick?.options?.map((o) => o.id) ?? []), ...(act.pick?.cells?.map((c) => String(c.id)) ?? [])];
  sly(g, p.id, { key: menu.key, a: "sly", v: { do: act.id, on: ids.length ? any(ids, rnd) : undefined } }, rnd);
}

/** Чем можно ответить на требование денег: отказ один на круг. */
function dodges(g: Game, p: Player, amount: number, cell?: number): Option[] {
  const list: Option[] = [];
  if (p.grit > 0) list.push({ id: "duel", label: "Отказаться", sub: `Разборка: ноль или ${money(amount * 2)}`, tone: "danger" });
  if (cell !== undefined && p.cards.includes("blame") && targetsFor(g, p, "blame", cell).length) list.push({ id: "blame", label: "Перевести стрелки", sub: "Заплатит кто-то другой", tone: "danger" });
  return list;
}
const noGrit = (p: Player) => (p.grit > 0 ? "" : ". Отказ уже потрачен, новый дадут на старте");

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
  if (f.t === "races") return `${common}.${f.stage}`;
  if (f.t === "council") return common;
  if (f.t === "crew" && f.stage === "split") return `${common}.${pid}`;
  if (f.t === "casino" && (f.stage === "bet" || f.stage === "play")) return `${common}.${f.stage}${f.plays}.${f.level}.${f.hands[pid]?.cards.length ?? 0}`;
  if (f.t === "mission" || f.t === "fresh") return `${common}.${pid}`;
  if (f.t === "brawl") return `${common}.${f.tries}.${f.hands[pid]?.cards.length ?? 0}`;
  if (f.t === "duel" && f.stage !== "pick") return `${common}.${f.stage}${f.wins}-${f.tries}.${f.hands[pid]?.cards.length ?? 0}`;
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
      return { kind: "roll", key, title: "Твой ход", text: p.lost ? "Указатели подменили: куда идти, решит случай" : p.flat ? "Шины проколоты: сегодня один кубик" : f.loaded ? "Кубики с грузиком. Делай честное лицо" : "Бросаешь три кубика, идёшь на сумму двух любых", wait: "бросает кубики", affairs: affairsOf(g, p).length > 0 };
    case "choose":
      if (f.pid !== pid) return null;
      return { kind: "go", key, title: "Куда идём?", text: f.loaded ? "Кубики твои, иди куда хочешь" : `Выпало ${f.dice.join(", ")}`, wait: "выбирает, куда идти", at: p.at, stepCost: stepNow(g, p), ways: waysOf(g, p, f.dice, f.loaded).map((w) => wayText(g, p, w)) };
    case "takeover": {
      if (f.pid !== pid) return null;
      const owner = pl(g, ownerOf(g, f.cell)!);
      const mine = pointsOf(CELLS[f.cell].district).filter((c) => ownerOf(g, c) === pid).length;
      return choice(CELLS[f.cell].name, [
        { id: "take", label: `Предложить ${money(priceOf(g, f.cell) * TAKEOVER)}`, sub: `Это двойная цена. ${owner.name} может отказаться`, tone: "main" },
        { id: "pass", label: "Не сейчас", tone: "quiet" },
      ], "думает, предложить ли выкуп", `Точка игрока ${owner.name}. ${DISTRICTS[CELLS[f.cell].district].name}: у тебя ${mine} из 3`);
    }
    case "robbed":
      if (f.pid !== pid) return null;
      return choice(`Из заначки пропало ${money(f.amount)}`, [
        ...(g.players.filter((x) => !x.broke).length > 2 ? others(g, pid).filter((x) => !x.broke).map((x) => ({ id: String(x.id), label: `Это ${x.name}!`, tone: "danger" as const })) : []),
        { id: "pass", label: "Запомнить обиду", tone: "quiet" },
      ], "пересчитывает деньги", g.players.filter((x) => !x.broke).length > 2 ? `Угадаешь вора: вернёт вдвойне. Ошибёшься: с тебя ${money(BET)}` : "Подозреваемый, в общем, один");
    case "mission":
      if (!f.open[pid]) return null;
      return choice("Поручение Дона", f.open[pid].map((id) => ({ id, label: MISSIONS[id].text, sub: `Награда ${money(MISSIONS[id].pay)} чистыми` })), "выбирает поручение", "Выбери одно. Вслух не читай");
    case "fresh": {
      const cards = f.open[pid];
      if (!cards) return null;
      const [card] = cards;
      return choice(cards.length > 1 ? (cards.length > 2 ? "Три подлянки" : "Две подлянки") : CARDS[card].title, [{ id: "ok", label: "Спрятать", tone: "main" }], "прячет что-то в карман", cards.map((c) => (cards.length > 1 ? `${CARDS[c].title}. ${CARDS[c].text}` : `Новая подлянка. ${CARDS[c].text}`)).join(" "));
    }
    case "target": {
      if (f.pid !== pid) return null;
      const [title, wait] = TARGET_WORDS[f.what];
      const sub = () => (f.what === "mate" ? `Шанс станет ${chanceNow(g, f.job!, true)}%` : undefined);
      return choice(title, [...targetsFor(g, p, f.what, f.cell).map((x) => ({ id: String(x.id), label: x.name, sub: sub(), tone: f.what === "mate" ? ("main" as const) : ("danger" as const) })), { id: "back", label: "Передумать", tone: "quiet" }], wait);
    }
    case "crew": {
      const job = JOBS[f.job];
      if (f.stage === "ask") {
        if (f.mate !== pid) return null;
        return choice(`${pl(g, f.pid).name} зовёт на дело`, [
          { id: "yes", label: "Я в доле", sub: `Шанс ${chanceNow(g, f.job, true)}%. Добыча ${money(job.win)} на двоих, провал: ${money(job.lose)} на двоих`, tone: "main" },
          { id: "no", label: "Без меня", tone: "quiet" },
        ], "думает, идти ли на дело", job.title);
      }
      if ((f.pid !== pid && f.mate !== pid) || f.picks[pid]) return null;
      const other = pl(g, f.pid === pid ? f.mate : f.pid).name;
      return choice(`В мешке ${money(job.win)}`, [
        { id: "share", label: "Поделить честно", sub: `По ${money(job.win / 2)}, если ${other} тоже честно`, tone: "main" },
        { id: "grab", label: "Кинуть", sub: "Заберёшь всё, если тебе поверили. Кинете оба: мешок уплывёт", tone: "danger" },
      ], "делит мешок", `Дело сделано. ${other} сейчас выбирает то же самое`);
    }
    case "shaken":
      if (f.pid !== pid) return null;
      return choice(`${pl(g, f.from).name} трясёт долг`, [
        { id: "pay", label: `Отдать ${money(f.amount)}`, tone: "main" },
        ...dodges(g, p, f.amount),
      ], "вспоминает, занимал ли", `Ты ничего не занимал. Но кого это волнует${noGrit(p)}`);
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
        kind: "deal", key, title: f.draft ? `${pl(g, f.draft.to).name} хочет больше` : "Сделка", wait: "готовит сделку", clean: p.clean, mine: traded(g, pid).map((c) => cellChoice(g, c, money(priceOf(g, c)))),
        draft: f.draft,
        partners: others(g, pid).filter((x) => !x.broke).map((x) => ({ id: x.id, name: x.name, clean: x.clean, cells: traded(g, x.id).map((c) => cellChoice(g, c, money(priceOf(g, c)))) })),
      };
    case "dealwait": {
      if (f.to !== pid) return null;
      const from = pl(g, f.from);
      return { kind: "offer", key, title: `${from.name} предлагает`, from: from.name, get: sideText(g, f.give), lose: sideText(g, f.take), ok: p.clean >= f.take.money && from.clean >= f.give.money, facts: dealFacts(g, pid, f.from, f.give, f.take), more: (f.asked ?? 0) < HAGGLE, wait: "думает над сделкой" };
    }
    case "build":
      if (f.pid !== pid) return null;
      return {
        kind: "build", key, title: "Что строим?", text: "Сколько угодно за один раз", wait: "выбирает стройку", clean: p.clean,
        lots: lotsOf(g, p),
      };
    case "buy": {
      if (f.pid !== pid) return null;
      const cell = CELLS[f.cell];
      const price = priceNow(g, p, f.cell);
      const can = p.clean >= price;
      return choice(cell.name, [
        ...(can ? [{ id: "buy", label: `Купить за ${money(price)}`, sub: `Дань ${money(tens(baseRent(g, cell.id) * heat(g)))} с гостя${ALLEYS.some((_, k) => bypassed(k).includes(cell.id)) ? `, ${money(TOLL)} с каждого, кто объедет её переулком` : ""}`, tone: "main" as const }] : []),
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
      const extra = dodges(g, p, f.amount, f.cell);
      const text = `Остановка на чужой точке: ${CELLS[f.cell].name}${noGrit(p)}`;
      if (funds(p) < f.amount) return choice(`Дань ${money(f.amount)}. Получает ${owner.name}`, [{ id: "pay", label: "Искать деньги", sub: "Продать что-нибудь или занять", tone: "main" }, ...extra], "ищет деньги на дань", text);
      return { kind: "pay", key, title: `Дань. Получает ${owner.name}`, text, parts: rentParts(g, p, f.cell, f.amount), amount: f.amount, to: owner.name, clean: p.clean >= f.amount, dirty: p.dirty >= f.amount, mix: p.clean < f.amount && p.dirty < f.amount, extra, wait: "платит или спорит" };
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
        ], "ищет деньги", [f.why, f.about, to && f.to !== "each" ? `Получает ${to}` : ""].filter(Boolean).join(". "));
      }
      return { kind: "pay", key, title: f.why, text: [f.about, f.to === "each" ? "Делят все остальные поровну" : f.secret !== undefined ? "Получит тот, кто подложил" : f.to === null ? "Деньги уходят из игры" : `Получает ${to}`].filter(Boolean).join(". "), amount: f.amount, to, clean: p.clean >= f.amount, dirty: p.dirty >= f.amount, mix: p.clean < f.amount && p.dirty < f.amount, wait: "платит" };
    }
    case "note":
      if (f.pid !== pid) return null;
      return choice(f.title, [{ id: "ok", label: f.wait ? "Понятно" : "Спрятать", tone: "main" }], f.wait ?? "прячет что-то в карман", f.text);
    case "duel":
      return duelPrompt(g, f, p, key, choice);
    case "brawl": {
      if (!f.alive.includes(pid)) return null;
      if (f.game === "dice") return f.rolls[pid] ? null : { kind: "throw", key, title: "Заварушка: кидай!", text: `Банк ${money(f.pot)}`, wait: "кидает кости" };
      if (f.game === "tap" || f.game === "quick" || f.game === "stop") return f.picks[pid] ? null : speedPrompt(f.game, key, `Заварушка. Банк ${money(f.pot)}`);
      if (f.game === "coin") return f.picks[pid] ? null : choice("Орёл или решка?", [{ id: "heads", label: "Орёл" }, { id: "tails", label: "Решка" }], "гадает", `Ошибся и вылетел. Банк ${money(f.pot)}`);
      const hand = f.hands[pid];
      return hand.done ? null : { kind: "cards", key, title: "Заварушка: «очко»", hand: hand.cards, total: total(hand.cards), wait: "берёт карту" };
    }
    case "casino":
      return casinoPrompt(g, f, p, key, choice);
    case "races": {
      if (f.stage === "bet") {
        if (pid in f.bets || f.out.includes(pid) || !raceBettors(g).some((x) => x.id === pid)) return null;
        return { kind: "bet", key, title: "На кого ставишь?", text: "Выиграешь: получишь чистыми. На повороте билет можно продать", until: f.until, wait: "ставит на лошадь", stakes: stakesFor(p), spots: HORSES.map((h, i) => ({ id: String(i), label: h.name, sub: `Шанс ${h.chance}%, выигрыш ×${times(h.pays)}` })), pot: money(p.dirty), pass: "Не ставлю" };
      }
      const bet = f.bets[pid];
      if (!bet || f.picks[pid]) return null;
      const mine = Number(bet.on);
      const place = f.order.indexOf(mine) + 1;
      const fee = raceFee(bet.stake, mine);
      const rival = rivalOf(f, mine);
      return choice(`${HORSES[mine].name} ${place === 1 ? "впереди!" : `идёт ${["", "", "второй", "третьей", "последней"][place]}`}`, [
        { id: "hold", label: "Держу билет", sub: `Придёт первой: ${money(bet.stake * HORSES[mine].pays)}`, tone: "main" },
        { id: "sell", label: `Продать билет за ${money(ticketPrice(f, pid))}`, sub: "Деньги сразу, гонка без тебя" },
        ...(funds(p) >= fee ? [
          { id: "whip", label: `Морковка за ${money(fee)}`, sub: "Твоя лошадь бодрее на треть" },
          { id: "banana", label: `Банан за ${money(fee)}`, sub: `Под ноги: ${HORSES[rival].name}`, tone: "danger" as const },
        ] : []),
      ], "решает на повороте", `Шанс теперь ${f.chances[mine]}%`, f.until);
    }
    case "van": {
      if (f.pid !== pid || !g.van) return null;
      return { kind: "stop", key, title: "Фургон с деньгами!", text: `Внутри ${money(g.van.cash)}. Чем точнее вскроешь, тем больше унесёшь`, wait: "вскрывает фургон" };
    }
    case "council": {
      if (f.bets[pid] || f.out.includes(pid)) return null;
      return { kind: "bet", key, title: "Семейный совет", text: "Победит бумага, за которую занесут больше. Конверты не возвращают", until: f.until, wait: "думает над конвертом", stakes: [0, 100, 300, 500].filter((x) => funds(p) >= x), spots: f.laws.map((x, i) => ({ id: String(i), label: lawText(x), sub: LAWS[x.id].text, tone: i ? undefined : ("main" as const) })), pot: money(p.dirty), pass: "Мне всё равно" };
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
        { id: "go", label: "Пойти одному", sub: `Шанс ${chanceNow(g, f.job)}%: ${money(lootNow(p, f.job))} грязными. Сорвётся: минус ${money(job.lose)}${job.raid ? " и облава" : ""}`, tone: "danger" },
        ...(!f.alone && targetsFor(g, p, "mate").length ? [{ id: "crew", label: "Позвать в долю", sub: `Шанс ${chanceNow(g, f.job, true)}%, но мешок потом делить`, tone: "main" as const }] : []),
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

const TARGET_WORDS: Record<TargetFor, [string, string]> = {
  blame: ["Кто заплатит за тебя?", "ищет, на кого свалить"],
  mate: ["Кого берёшь на дело?", "ищет напарника"],
};

type Choice = (title: string, options: Option[], wait: string, text?: string, until?: number) => Prompt;

export const DUEL_NAMES: Record<DuelGame, [string, string]> = {
  dice: ["Кости", "У кого больше"],
  ochko: ["«Очко»", "Кто ближе к 21"],
  rps: ["Камень, ножницы, бумага", "До первой победы"],
  coin: ["Орёл или решка", "Угадал и выиграл"],
  stop: ["Взлом сейфа", "Останови стрелку в центре"],
  tap: ["Натапай", "Кто больше за 5 секунд"],
  quick: ["Бей по сигналу", "Кто быстрее нажмёт"],
};

const speedPrompt = (game: "tap" | "quick" | "stop", key: string, text: string): Prompt =>
  game === "tap"
    ? { kind: "tap", key, title: "Натапай!", text, seconds: 5, wait: "тапает изо всех сил" }
    : game === "stop"
      ? { kind: "stop", key, title: "Взлом сейфа", text, wait: "крутит замок" }
      : { kind: "quick", key, title: "Бей по сигналу", text, wait: "ждёт сигнала" };

function duelPrompt(g: Game, d: Duel, p: Player, key: string, choice: Choice): Prompt | null {
  const a = pl(g, d.a);
  const b = pl(g, d.b);
  const inside = p.id === d.a || p.id === d.b;
  const foe = p.id === d.a ? b.name : a.name;
  const steal = d.reason.kind === "steal" ? CELLS[d.reason.cell].name : "";
  const against = !steal ? `Против тебя ${foe}` : p.id === b.id ? `Защищаешь: ${steal}. Выиграй хоть раз, и точка твоя` : d.wins ? "Одна победа есть. Ещё одна, и точка твоя" : `Нужны две победы подряд. Против тебя ${foe}`;
  if (d.stage === "pick") return p.id === chooserOf(d) ? choice(steal ? `${foe} отжимает твою точку!` : `Разборка: ${foe}`, d.options.map((x) => ({ id: x, label: DUEL_NAMES[x][0], sub: DUEL_NAMES[x][1] })), "выбирает, во что драться", steal ? `${steal}. Игру выбираешь ты. Выиграешь хоть раз, и точка остаётся у тебя` : undefined) : null;
  if (d.stage === "bet") {
    if (inside || p.id in d.bets || !duelBettors(g, d).some((x) => x.id === p.id)) return null;
    return choice("Кто победит? Ставка $100", [{ id: String(a.id), label: a.name }, { id: String(b.id), label: b.name }, { id: "pass", label: "Не ставлю", tone: "quiet" }], "делает ставку", DUEL_NAMES[d.game!][0], d.until);
  }
  if (!inside) return null;
  switch (d.game) {
    case "tap":
    case "quick":
    case "stop":
      return d.picks[p.id] ? null : speedPrompt(d.game, key, against);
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
  }
  return null;
}

export const CASINO_GAMES: Record<CasinoGame, [string, string]> = {
  roulette: ["Рулетка", "Цвет, дюжина или зеро: до ×18"],
  dice: ["Кости", "Больше, меньше, семь или дубль"],
  ochko: ["«Очко»", "Каждый против крупье"],
  lift: ["Лифт", "Едет вверх, выигрыш растёт. Успей выйти"],
};
const SPOTS: Record<CasinoGame, Option[]> = {
  roulette: [
    { id: "red", label: "Красное", sub: "×2", tone: "danger" }, { id: "black", label: "Чёрное", sub: "×2", tone: "black" }, { id: "zero", label: "Зеро", sub: "×18", tone: "main" },
    { id: "d1", label: "1–12", sub: "×3" }, { id: "d2", label: "13–24", sub: "×3" }, { id: "d3", label: "25–36", sub: "×3" },
  ],
  dice: [{ id: "low", label: "Меньше 7", sub: "×2,2" }, { id: "high", label: "Больше 7", sub: "×2,2" }, { id: "seven", label: "Ровно 7", sub: "×5,5", tone: "danger" }, { id: "double", label: "Дубль", sub: "×5,5", tone: "main" }],
  ochko: [{ id: "in", label: "Сдавай!", sub: "Выигрыш ×2", tone: "main" }],
  lift: [{ id: "in", label: "Захожу", sub: "Каждый этаж дороже. Трос рвётся 1 раз из 5", tone: "main" }],
};

const JACK_TEXT: Partial<Record<CasinoGame, string>> = { roulette: "на зеро его делит весь стол", dice: "на 1 и 1 или 6 и 6 его делит весь стол", ochko: "сразу 21 двумя картами одной масти, и он твой" };
const stakesFor = (p: Player) => [100, 300, 1000].filter((x) => funds(p) >= x);

function casinoPrompt(g: Game, f: Casino, p: Player, key: string, choice: Choice): Prompt | null {
  const owner = ownerOf(g, CASINO);
  const wait = "в казино";
  const host = f.pid === p.id;
  if (f.stage === "door") {
    if (!host) return null;
    const crowd = gamblers(g).length > 0;
    if (owner === p.id)
      return choice("Твоё казино", [
        ...(crowd ? [{ id: "play", label: "Открыть стол", sub: "Остальные играют против твоей кассы", tone: "main" as const }] : []),
        { id: "pass", label: "Снять пенку: $100", sub: "грязными" },
      ], wait, "Крупье встаёт, охрана улыбается");
    return choice(CELLS[CASINO].name, [
      ...(crowd ? [{ id: "play", label: "За стол!", sub: "Ставить могут все, не только ты", tone: "main" as const }] : []),
      ...(owner === null && p.clean >= priceOf(g, CASINO) ? [{ id: "own", label: `Купить казино за ${money(priceOf(g, CASINO))}`, sub: "Чужие проигрыши твои, выигрыши тоже платишь ты" }] : []),
      { id: "pass", label: "Мимо", tone: "quiet" },
    ], wait, owner === null ? "Хозяина нет. Пока" : `Хозяин: ${pl(g, owner).name}`);
  }
  if (f.stage === "game") return host ? choice("Во что играет стол?", (Object.keys(CASINO_GAMES) as CasinoGame[]).map((id) => ({ id, label: CASINO_GAMES[id][0], sub: CASINO_GAMES[id][1] })), "выбирает игру") : null;
  if (f.stage === "bet") {
    if (f.bets[p.id] || f.out.includes(p.id) || !gamblers(g).some((x) => x.id === p.id)) return null;
    return { kind: "bet", key, title: CASINO_GAMES[f.game!][0], text: JACK_TEXT[f.game!] ? `Джекпот ${money(g.jackpot)}: ${JACK_TEXT[f.game!]}. Выигрыш чистыми` : "Сначала уходят грязные. Выигрыш выдают чистыми", until: f.until, wait: "делает ставку", stakes: stakesFor(p), spots: SPOTS[f.game!], pot: money(p.dirty) };
  }
  if (f.stage === "throw") {
    if (f.by !== p.id) return null;
    return { kind: "throw", key, title: f.game === "dice" ? "Кидай за весь стол!" : "Крути колесо!", text: "Самая большая ставка твоя, тебе и бросать", label: "Зажми и отпусти", until: f.until, wait: f.game === "dice" ? "трясёт кости" : "крутит колесо" };
  }
  if (f.stage === "play") {
    if (!f.bets[p.id]) return null;
    const stake = f.bets[p.id].stake;
    if (f.game === "ochko") {
      const hand = f.hands[p.id];
      return hand.done ? null : { kind: "cards", key, title: `«Очко», ставка ${money(stake)}`, hand: hand.cards, total: total(hand.cards), dealer: [f.hands[-1].cards[0]], double: hand.cards.length === 2 && funds(p) >= stake ? stake : undefined, until: f.until, wait: "берёт карту" };
    }
    if (f.game !== "lift" || f.gone[p.id] !== undefined || f.picks[p.id]) return null;
    return choice(`Этаж ${f.level}: ${money(stake * LIFT[f.level])}`, [
      { id: "exit", label: `Выйти с ${money(stake * LIFT[f.level])}`, tone: "main" },
      { id: "up", label: "Едем выше", sub: `Дальше ${money(stake * LIFT[f.level + 1])}. Трос рвётся 1 раз из 5`, tone: "danger" },
    ], "решает, выходить ли", riders(f).length > 1 ? `В кабине ещё ${riders(f).length - 1}` : "Больше в кабине никого", f.until);
  }
  if (!host) return null;
  return choice("Ещё раз?", [
    { id: "more", label: "Ещё раз", sub: CASINO_GAMES[f.game!][0], tone: "danger" },
    { id: "other", label: "Другая игра" },
    { id: "pass", label: "Хватит", tone: "main" },
  ], wait);
}

// ---------- пока ходят другие ----------

/** Строить чужим ходом можно, только пока ничьи ставки, торги и платежи не считаются: чтобы деньги не ушли из-под них. */
const QUIET = new Set(["turn", "choose", "affairs", "build", "shark", "job", "buy", "note"]);
const calm = (g: Game) => g.stack.every((f) => QUIET.has(f.t));
/** Где есть смысл ждать гостей. */
const trapSpots = (g: Game, id: number) => ownedBy(g, id).filter((c) => rentOf(g, c) > 0);

/** Чем заняться, пока ходят другие. Никого не задерживает: не выбрал, и ладно. */
export function errandsFor(g: Game, pid: number): Errands | null {
  const p = g.players.find((x) => x.id === pid);
  const turn = turnOf(g);
  if (g.phase !== "play" || !p || p.broke || !turn || turn.pid === pid) return null;
  const { game, title, text } = ERRANDS[p.idle.job];
  return {
    key: `i${pid}.${p.idle.n}`,
    free: p.idle.free,
    job: { game, title, text, pay: ERRAND * wageNow(p) },
    spots: p.idle.free ? trapSpots(g, pid).map((c) => cellChoice(g, c, `Дань ${money(rentOf(g, c))}, с засадой ${money(rentOf(g, c) * AMBUSH)}`)) : [],
    trap: p.idle.trap === null ? null : CELLS[p.idle.trap].name,
    lots: canBuild(g, p) && calm(g) && !promptFor(g, pid) ? lotsOf(g, p) : [],
    clean: p.clean,
    note: p.idle.note,
  };
}

/** Сколько платят за халтуру: null, если такого результата не бывает. */
export function wage(game: ErrandGame, value: unknown): number | null {
  if (game === "cups") return value === 1 ? ERRAND : value === 0 ? 10 : null;
  const read = readScore(game, value);
  if (read === null) return null;
  const n = Number(read);
  if (game === "stop") return Math.max(10, tens(ERRAND * (1 - n / 700)));
  if (game === "tap") return Math.min(ERRAND, Math.max(10, tens((n / 30) * ERRAND)));
  return n >= FALSE_START ? 0 : n <= 320 ? ERRAND : n <= 420 ? 40 : n <= 550 ? 30 : 20;
}

const ERRAND_MOVES = ["errand", "ambush", "raise"];
export const isErrand = (a: string) => ERRAND_MOVES.includes(a);

/** Дело на стороне. Номер вопроса не растёт: у того, кто ходит, ничего не сбивается. */
export function errand(g: Game, pid: number, move: { key: string } & Action): boolean {
  const p = g.players.find((x) => x.id === pid);
  // халтуру засчитываем, даже если пока играл, дошла очередь отвечать
  if (g.phase !== "play" || !p || p.broke || move.key !== `i${pid}.${p.idle.n}`) return false;
  if (move.a === "raise") {
    const order = errandsFor(g, pid)?.lots.length ? planOf(g, p, move.v) : null;
    if (!order) return false;
    build(g, p, order.plan, order.cost);
    p.idle.n++;
    return true;
  }
  if (!p.idle.free) return false;
  if (move.a === "errand") {
    let pay = wage(ERRANDS[p.idle.job].game, move.v);
    if (pay === null) return false;
    pay *= wageNow(p);
    p.dirty += pay;
    book(g, p, pay, "Подработка");
    count(p, "errand");
    p.idle.note = pay ? `Подработка: +${money(pay)} грязными` : "Фальстарт. Сегодня без денег";
  } else if (move.a === "ambush") {
    const cell = Number(move.v);
    if (!trapSpots(g, pid).includes(cell) || turnOf(g)?.pid === pid) return false;
    p.idle.trap = cell;
    p.idle.note = "";
  } else return false;
  p.idle.free = false;
  p.idle.n++;
  return true;
}

function botErrand(g: Game, p: Player, rnd: Rng) {
  const key = `i${p.id}.${p.idle.n}`;
  const spots = trapSpots(g, p.id);
  if (spots.length && rnd() < 0.5) errand(g, p.id, { key, a: "ambush", v: any(spots, rnd) });
  else {
    p.idle.job = 0;
    errand(g, p.id, { key, a: "errand", v: Math.floor(rnd() * 500) });
  }
}

/** Кого сейчас ждут. */
export const waiting = (g: Game) => (g.phase === "play" ? g.players.filter((p) => promptFor(g, p.id)).map((p) => p.id) : []);

// ---------- ответы ----------

const side = (value: unknown): Side => {
  const s = (value ?? {}) as Partial<Side>;
  return { cells: Array.isArray(s.cells) ? [...new Set(s.cells.filter((c) => Number.isInteger(c)))] : [], money: Number.isInteger(s.money) && s.money! > 0 ? s.money! : 0, ...(s.pass === true ? { pass: true } : {}) };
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
  if (prompt.kind === "go" && !prompt.ways.some((w) => w.id === id)) return false;
  if (prompt.kind === "pay" && action.a === "choose" && !prompt.extra?.some((o) => o.id === id)) return false;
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
      const dice = p.flat ? [die(rnd)] : [die(rnd), die(rnd), die(rnd)];
      p.flat = false;
      f.stage = "end";
      log(g, "roll", p.id, `${p.name}: ${dice.join(", ")}`, { dice, power: Math.min(1, Math.max(0, Number(action.v) || 0)) });
      if (dice.length > 1 && dice.every((d) => d === dice[0])) {
        p.dirty += JACKPOT;
        book(g, p, JACKPOT, "Три одинаковых на кубиках");
        log(g, "triple", p.id, `Три одинаковых! ${p.name} снимает банк`, { amount: JACKPOT });
      }
      if (p.lost) {
        p.lost = false;
        const way = any(waysOf(g, p, dice).filter((w) => w.via === "main"), rnd);
        log(g, "note", p.id, `Указатели врут: ${p.name} идёт на ${way.steps}`, {}, 1800);
        go(g, p, way, rnd);
        return true;
      }
      push(g, { t: "choose", pid: p.id, dice, loaded: f.loaded });
      return true;
    }
    case "choose": {
      const way = waysOf(g, p, f.dice, f.loaded).find((w) => w.id === id)!;
      const honest = !f.loaded || waysOf(g, p, f.dice).some((w) => w.cell === way.cell && w.via !== "step");
      pop(g);
      // штраф ложится под клетку: сперва дойти, потом разбираться
      if (!honest && rnd() < 0.25) {
        push(g, { t: "pay", pid: p.id, to: "each", amount: CHEAT_FINE, why: "Поймали с подкрученными кубиками", about: "Каждому поровну" });
        log(g, "caught", p.id, `${p.name} кидает кубики с грузиком. И все это видят`, { what: "dice" });
      }
      go(g, p, way, rnd);
      return true;
    }
    case "takeover":
      pop(g);
      if (id === "take" && canTake(g, p, f.cell)) {
        const owner = pl(g, ownerOf(g, f.cell)!);
        const amount = priceOf(g, f.cell) * TAKEOVER;
        // это обычная сделка: деньги и точка переходят, только если хозяин согласен
        log(g, "note", p.id, `${p.name} предлагает ${money(amount)} за точку: ${CELLS[f.cell].name}`, {}, 1200);
        push(g, { t: "dealwait", from: p.id, to: owner.id, give: { cells: [], money: amount }, take: { cells: [f.cell], money: 0 } });
      }
      return true;
    case "robbed": {
      pop(g);
      if (id === "pass") return true;
      const thief = pl(g, Number(id));
      if (f.by.includes(thief.id)) {
        log(g, "caught", thief.id, `${p.name} угадывает: в заначку лазил игрок ${thief.name}!`, { what: "pocket", by: p.id });
        push(g, { t: "pay", pid: thief.id, to: p.id, amount: f.amount * 2, why: "Поймали на краже из заначки", about: "Возвращаешь вдвое больше" });
      } else {
        log(g, "note", p.id, `${p.name} обвиняет зря: ${thief.name} тут ни при чём`, {}, 2200);
        push(g, { t: "pay", pid: p.id, to: thief.id, amount: BET, why: "Обвинение мимо", about: "Этот игрок в твою заначку не лазил. Плати за клевету" });
      }
      return true;
    }
    case "mission": {
      const mission = id as MissionId;
      p.mission = { id: mission, from: (MISSIONS[mission] as Mission).own ? 0 : (p.done[mission] ?? 0), goal: MISSIONS[mission].goal };
      delete f.open[p.id];
      return true;
    }
    case "fresh":
      delete f.open[p.id];
      return true;
    case "target":
      return targetAct(g, f, p, id);
    case "crew": {
      if (f.stage === "ask") {
        pop(g);
        if (id === "no") {
          log(g, "note", p.id, `${p.name}: без меня`, {}, 1200);
          push(g, { t: "job", pid: f.pid, job: f.job, alone: true });
        } else runCrew(g, f.pid, f.mate, f.job, rnd);
        return true;
      }
      f.picks[p.id] = id as "share" | "grab";
      if (f.picks[f.pid] && f.picks[f.mate]) splitBag(g, f);
      return true;
    }
    case "shaken":
      pop(g);
      if (id === "pay") push(g, { t: "pay", pid: p.id, to: f.from, amount: f.amount, why: "Подлянка: стрясли долг", about: "Долга не было, но спорить ты не стал" });
      else {
        p.grit--;
        startDuel(g, p.id, f.from, { kind: "shake", amount: f.amount }, rnd);
      }
      return true;
    case "move":
      f.way = Number(id);
      return true;
    case "affairs":
      pop(g);
      if (id === "deal") push(g, { t: "dealmake", pid: p.id });
      else if (id === "build") push(g, { t: "build", pid: p.id });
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
      push(g, { t: "dealwait", from: p.id, to: partner.id, give, take, asked: f.asked });
      return true;
    }
    case "dealwait": {
      const from = pl(g, f.from);
      if (action.a === "more" && (f.asked ?? 0) < HAGGLE) {
        // торг: предложение возвращается тому, кто его сделал, с того же места
        pop(g);
        log(g, "note", p.id, `${p.name}: мало, добавь`, {}, 1200);
        push(g, { t: "dealmake", pid: from.id, draft: { to: p.id, give: f.give, take: f.take }, asked: (f.asked ?? 0) + 1 });
        return true;
      }
      if (action.a !== "yes" && action.a !== "no") return false;
      if (action.a === "yes") {
        if (!fair(g, from, p, f.give, f.take)) return false;
        from.clean += f.take.money - f.give.money;
        p.clean += f.give.money - f.take.money;
        book(g, from, f.take.money - f.give.money, "Сделка", p.id);
        book(g, p, f.give.money - f.take.money, "Сделка", from.id);
        for (const c of f.give.cells) g.assets[c].owner = p.id;
        for (const c of f.take.cells) g.assets[c].owner = from.id;
        if (f.give.pass) promise(g, from.id, p.id);
        if (f.take.pass) promise(g, p.id, from.id);
        if (f.give.cells.length + f.take.cells.length) for (const x of [from, p]) count(x, "swap");
        log(g, "deal", from.id, `${from.name} и ${p.name} ударили по рукам`, { to: p.id, cells: [...f.give.cells, ...f.take.cells] });
      } else log(g, "note", p.id, `${p.name}: сделки не будет`, {}, 1200);
      pop(g);
      return true;
    }
    case "build": {
      if (action.a === "back") return !!pop(g);
      if (action.a !== "build" || !action.v || typeof action.v !== "object") return false;
      const order = planOf(g, p, action.v);
      if (!order) return false;
      pop(g);
      build(g, p, order.plan, order.cost);
      return true;
    }
    case "buy":
      pop(g);
      if (id === "buy") {
        const price = priceNow(g, p, f.cell);
        spend(p, price, "clean");
        book(g, p, -price, `Куплено: ${CELLS[f.cell].name}`);
        count(p, "buy");
        g.assets[f.cell].owner = p.id;
        log(g, "buy", p.id, `${p.name} покупает: ${CELLS[f.cell].name}`, { cell: f.cell, amount: price });
      } else {
        const base = Math.round((priceOf(g, f.cell) * 0.5) / 50) * 50;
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
        log(g, "card", p.id, `${p.name} перекупает!`, { card: "outbid", victim });
        f.out = g.players.map((x) => x.id);
      } else {
        f.bid += 100;
        f.by = p.id;
        f.until = deadline(g, 15);
        log(g, "note", p.id, `${p.name}: ${money(f.bid)}`, { bid: f.bid }, 300);
      }
      return true;
    case "rent": {
      const to = g.assets[f.cell].owner!;
      const why = `Дань: ${CELLS[f.cell].name}`;
      if (prompt.kind === "pay" && action.a === "pay") {
        const source = payable(prompt, action.v);
        if (!source) return false;
        pop(g);
        settleBill(g, p, { to, amount: f.amount, why }, source);
        if (canTake(g, p, f.cell)) push(g, { t: "takeover", pid: p.id, cell: f.cell });
        return true;
      }
      if (action.a !== "choose") return false;
      pop(g);
      if (id === "pay") push(g, { t: "pay", pid: p.id, to, amount: f.amount, why });
      else if (id === "blame") push(g, f, { t: "target", pid: p.id, what: "blame", cell: f.cell, amount: f.amount });
      else {
        p.grit--;
        startDuel(g, p.id, to, { kind: "rent", cell: f.cell, amount: f.amount }, rnd);
      }
      return true;
    }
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
      const source = action.a === "pay" ? payable(prompt, action.v) : null;
      if (!source) return false;
      pop(g);
      settleBill(g, p, f, source);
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
      else if (f.game === "tap" || f.game === "quick" || f.game === "stop") {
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
      return casinoAct(g, f, p, prompt, action, id, rnd);
    case "races": {
      if (f.stage === "bet") return placeBet(g, p, f, prompt, action, "Ставка на скачках");
      const move = id as RaceMove;
      const bet = f.bets[p.id];
      f.picks[p.id] = move;
      if (move === "sell") {
        // продать билет ещё не выиграть: грязная доля остаётся грязной
        const price = ticketPrice(f, p.id);
        const dirty = Math.round((price * (bet.dirty ?? bet.stake)) / bet.stake);
        p.dirty += dirty;
        p.clean += price - dirty;
        book(g, p, price, "Скачки: билет продан на повороте");
      } else if (move !== "hold") {
        spend(p, raceFee(bet.stake, Number(bet.on)), "mix");
        book(g, p, -raceFee(bet.stake, Number(bet.on)), move === "banana" ? "Скачки: банан под копыта" : "Скачки: морковка своей лошади");
      }
      if (move === "banana") p.stats.rat++;
      return true;
    }
    case "council":
      return placeBet(g, p, f, prompt, action, "Конверт для Семейного совета");
    case "van": {
      const score = action.a === "score" ? readScore("stop", action.v) : null;
      if (score === null || !g.van) return false;
      const { cash, at } = g.van;
      const share = 1 - (Number(score) / 1000) * (1 - VAN_MIN);
      const sum = tens(cash * share);
      pop(g);
      p.dirty += sum;
      book(g, p, sum, "Фургон с деньгами");
      g.van = null;
      g.vanAt = g.turnNo + g.players.length * 2;
      log(g, "van", p.id, `${p.name} вскрывает фургон`, { cell: at, amount: sum, cash, share: Math.round(share * 100) });
      return true;
    }
    case "shark":
    case "repay":
      if (id === "loan") lend(g, p, 500);
      else if (id === "dirty" || id === "clean") {
        const sum = Math.min(p.debt, id === "dirty" ? p.dirty : p.clean);
        spend(p, sum, id);
        book(g, p, -sum, "Долг дяде Проценту возвращён");
        p.debt -= sum;
        log(g, "pay", p.id, `${p.name} возвращает дяде Проценту ${money(sum)}`, { amount: sum, to: null });
      }
      pop(g);
      return true;
    case "job": {
      pop(g);
      if (id === "pass") return true;
      if (id === "crew") {
        push(g, f, { t: "target", pid: p.id, what: "mate", job: f.job });
        return true;
      }
      const job = JOBS[f.job];
      const chance = chanceNow(g, f.job);
      const win = rnd() * 100 < chance;
      count(p, "job");
      log(g, "job", p.id, win ? job.yes : job.no, { win, title: job.title, amount: win ? lootNow(p, f.job) : job.lose, chance }, 4200);
      if (win) {
        p.dirty += lootNow(p, f.job);
        book(g, p, lootNow(p, f.job), `Дело выгорело: ${job.title}`);
      } else {
        if (job.raid) raid(g, p, "Сухарев уже ждал за углом.");
        push(g, { t: "pay", pid: p.id, to: null, amount: job.lose, why: `Провал: ${job.title}`, about: job.no });
      }
      return true;
    }
    case "ride":
      pop(g);
      if (id === "ride") {
        spend(p, 50, p.dirty >= 50 ? "dirty" : "mix");
        book(g, p, -50, "Билет на транспорт");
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
        book(g, p, -f.bribe, "Взятка агенту ФБР");
        log(g, "note", p.id, `Агент Сухарев находит в кармане конверт и уходит`, { bribe: f.bribe }, 1800);
      } else raid(g, p, "Сухарев надевает перчатки.");
      return true;
    case "odd":
      pop(g);
      if (id === "work") {
        p.clean += 100;
        book(g, p, 100, "Честная подработка");
        log(g, "job", p.id, `${p.name} честно зарабатывает $100. Непривычно`, { win: true, title: "Подработка", amount: 100, small: true }, 2200);
      } else if (rnd() < 0.2) {
        p.clean += 700;
        book(g, p, 700, "Выигрышный билет");
        log(g, "job", p.id, "Билет в чужом пальто оказался выигрышным", { win: true, title: "Повезло", amount: 700 }, 3200);
      } else log(g, "job", p.id, "Не повезло. Зато подышали воздухом", { win: false, title: "Не повезло", amount: 0, small: true }, 2200);
      if (p.clean >= COMEBACK) {
        p.broke = false;
        log(g, "back", p.id, `${p.name} снова в деле. И в штанах`);
      }
      return true;
  }
}

/** Чем человек платит, если так можно. */
function payable(prompt: Prompt, value: unknown): Source | null {
  if (prompt.kind !== "pay") return null;
  const source = value as Source;
  return (source === "clean" ? prompt.clean : source === "dirty" ? prompt.dirty : source === "mix" && prompt.mix) ? source : null;
}
function settleBill(g: Game, p: Player, bill: { to: number | "each" | null; secret?: number; amount: number; why: string; about?: string; debt?: boolean }, source: Source) {
  spend(p, bill.amount, source);
  if (bill.secret !== undefined) {
    pl(g, bill.secret).dirty += bill.amount;
    book(g, pl(g, bill.secret), bill.amount, "Свинья сработала", p.id);
  }
  receive(g, bill.to, p.id, bill.amount, bill.why);
  book(g, p, -bill.amount, bill.about ? `${bill.why}. ${bill.about}` : bill.why, typeof bill.to === "number" ? bill.to : null);
  if (typeof bill.to === "number" && /дань/i.test(bill.why)) count(pl(g, bill.to), "tribute", bill.amount);
  if (bill.debt) p.debt = Math.max(0, p.debt - bill.amount);
  log(g, "pay", p.id, `${p.name} платит ${money(bill.amount)}`, { amount: bill.amount, to: bill.to, why: bill.why }, 2600);
}

/** Цель выбрана: напарник или тот, на кого перевести дань. */
function targetAct(g: Game, f: Extract<Frame, { t: "target" }>, p: Player, id: string): boolean {
  pop(g);
  if (id === "back") return true;
  const victim = pl(g, Number(id));
  if (f.what === "mate") {
    // под этим вопросом лежит само дело: оно ждёт ответа напарника
    pop(g);
    push(g, { t: "crew", pid: p.id, mate: victim.id, job: f.job!, stage: "ask", picks: {} });
    return true;
  }
  // под этим вопросом лежит сама дань
  const rent = pop(g) as Extract<Frame, { t: "rent" }>;
  p.stats.rat++;
  playCard(p, "blame");
  if (roofed(g, victim)) {
    push(g, rent);
    return true;
  }
  const to = g.assets[rent.cell].owner!;
  log(g, "card", p.id, `${p.name} переводит стрелки: платит ${victim.name}`, { card: "blame", victim: victim.id });
  g.betrayals.push({ pid: p.id, victim: victim.id, score: rent.amount, text: `${p.name} вешает свою дань ${money(rent.amount)} на игрока ${victim.name}` });
  push(g, { t: "pay", pid: victim.id, to, amount: rent.amount, why: `Дань за другого: ${CELLS[rent.cell].name}`, about: "На тебя перевели стрелки: платишь ты, а гостил не ты" });
  return true;
}

/** Дело вдвоём: шанс выше, провал пополам, а добычу делят вслепую. */
function runCrew(g: Game, a: number, b: number, jobId: number, rnd: Rng) {
  const job = JOBS[jobId];
  const chance = chanceNow(g, jobId, true);
  const win = rnd() * 100 < chance;
  const names = `${pl(g, a).name} и ${pl(g, b).name}`;
  for (const id of [a, b]) {
    count(pl(g, id), "job");
    count(pl(g, id), "crew");
  }
  log(g, "job", a, win ? job.yes : job.no, { win, title: `${names}: ${job.title}`, amount: win ? job.win : job.lose, chance, mate: b }, 4200);
  if (win) return push(g, { t: "crew", pid: a, mate: b, job: jobId, stage: "split", picks: {} });
  for (const id of [b, a]) push(g, { t: "pay", pid: id, to: null, amount: Math.round(job.lose / 2), why: `Провал: ${job.title}`, about: job.no });
  if (job.raid) raid(g, pl(g, a), "Сухарев уже ждал за углом.");
}
function splitBag(g: Game, f: Extract<Frame, { t: "crew" }>) {
  pop(g);
  const amount = JOBS[f.job].win;
  const [a, b] = [pl(g, f.pid), pl(g, f.mate)];
  const greedy = [a, b].filter((p) => f.picks[p.id] === "grab");
  const data = { a: a.id, b: b.id, picks: f.picks, amount };
  if (!greedy.length) {
    a.dirty += amount / 2;
    b.dirty += amount / 2;
    book(g, a, amount / 2, "Половина мешка с дела");
    book(g, b, amount / 2, "Половина мешка с дела");
    return log(g, "split", null, `Честность: по ${money(amount / 2)} каждому`, data);
  }
  if (greedy.length > 1) return log(g, "split", null, "Кинули оба. Пока дрались, мешок уплыл", data);
  const [rat] = greedy;
  const fool = rat === a ? b : a;
  rat.dirty += amount;
  book(g, rat, amount, "Весь мешок с дела");
  rat.stats.rat += 3;
  g.betrayals.push({ pid: rat.id, victim: fool.id, score: amount, text: `${rat.name} уходит с мешком ${money(amount)}, а ${fool.name} ещё считает, сколько это на двоих` });
  log(g, "split", rat.id, `${rat.name} забирает весь мешок. ${fool.name} машет вслед`, data);
}

/** Уговор вступает в силу сразу и держится ещё несколько кругов. */
function promise(g: Game, from: number, to: number) {
  g.passes = [...g.passes.filter((x) => x.from !== from || x.to !== to), { from, to, until: g.round + PASS_FOR }];
}

/** Сделка возможна: у обоих есть то, что они отдают. Пустой обмен не считается. */
function fair(g: Game, from: Player, to: Player, give: Side, take: Side) {
  const has = (p: Player, s: Side) => s.money <= p.clean && s.cells.every((c) => traded(g, p.id).includes(c));
  return has(from, give) && has(to, take) && give.cells.length + give.money + take.cells.length + take.money + Number(!!give.pass) + Number(!!take.pass) > 0;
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
      book(g, p, -BET, "Ставка на чужую разборку");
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
    case "tap":
    case "stop":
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
    default:
      return false;
  }
  checkDuel(g, d, rnd);
  return true;
}

/** Ставка с телефона: сумма и место из тех, что предлагали. Общая для казино, скачек и совета. */
function placeBet(g: Game, p: Player, f: { bets: Bets; out: number[] }, prompt: Prompt, action: Action, why: string): boolean {
  if (action.a === "pass") {
    f.out.push(p.id);
    return true;
  }
  const v = (action.v ?? {}) as { stake?: unknown; on?: unknown };
  const stake = Number(v.stake);
  const on = String(v.on);
  if (action.a !== "bet" || prompt.kind !== "bet" || !prompt.stakes.includes(stake) || !prompt.spots.some((x) => x.id === on)) return false;
  const dirty = stake ? stakeFrom(p, stake) : 0;
  book(g, p, -stake, why);
  f.bets[p.id] = { stake, on, dirty };
  return true;
}

function casinoAct(g: Game, f: Casino, p: Player, prompt: Prompt, action: Action, id: string, rnd: Rng): boolean {
  switch (f.stage) {
    case "door":
      if (id === "play") f.stage = "game";
      else if (id === "own") {
        spend(p, priceOf(g, CASINO), "clean");
        book(g, p, -priceOf(g, CASINO), "Куплено казино");
        g.assets[CASINO].owner = p.id;
        log(g, "buy", p.id, `${p.name} покупает казино!`, { cell: CASINO, amount: priceOf(g, CASINO) });
        pop(g);
      } else {
        if (ownerOf(g, CASINO) === p.id) {
          p.dirty += 100;
          book(g, p, 100, "Касса твоего казино");
        }
        pop(g);
      }
      return true;
    case "game":
      openTable(g, f, id as CasinoGame);
      return true;
    case "bet":
      return placeBet(g, p, f, prompt, action, "Ставка в казино");
    case "throw":
      if (action.a !== "throw") return false;
      startTable(g, f, rnd, Math.min(1, Math.max(0, Number(action.v) || 0)));
      return true;
    case "play":
      if (f.game === "lift") {
        f.picks[p.id] = id as "up" | "exit";
        return true;
      }
      if (action.a === "hit") hit(f.hands[p.id], f.deck);
      else if (action.a === "stand") f.hands[p.id].done = true;
      else if (action.a === "double") {
        // удвоил: ровно одна карта, и руки на стол
        const { stake } = f.bets[p.id];
        const dirty = Math.min(p.dirty, stake);
        if (f.hands[p.id].cards.length !== 2 || !spend(p, stake, "mix")) return false;
        book(g, p, -stake, "Удвоенная ставка в казино");
        f.bets[p.id] = { ...f.bets[p.id], stake: stake * 2, dirty: (f.bets[p.id].dirty ?? stake) + dirty };
        hit(f.hands[p.id], f.deck);
        f.hands[p.id].done = true;
      } else return false;
      finishCards(g, f);
      return true;
    case "again":
      if (id === "more") openTable(g, f, f.game!);
      else if (id === "other") f.stage = "game";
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
      // пропажу обнаруживают в начале своего хода
      if (f.t === "turn" && f.stage === "start" && pl(g, f.pid).thefts.some((t) => t.due <= g.turnNo)) {
        missMoney(g, pl(g, f.pid));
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
      if (f.t === "casino" && f.stage === "again" && (!gamblers(g).length || f.plays >= 3)) {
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
          push(g, { t: "pay", pid: p.id, to: null, amount: COLLECT, why: "Дядя Процент пришёл за долгом", about: "Эти деньги гасят твой долг", debt: true });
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
        if (f.stage === "bet") startRace(g, f, rnd);
        else endRace(g, f, rnd);
        break;
      case "council":
        passLaw(g, f, rnd);
        break;
      case "duel":
        if (f.stage === "bet") openPlay(g, f, rnd);
        else return;
        break;
      case "casino":
        if (f.stage === "bet") startTable(g, f, rnd);
        else if (f.stage === "throw") startTable(g, f, rnd);
        else if (f.stage === "play" && f.game === "lift") rideLift(g, f, rnd);
        else pop(g);
        break;
      default:
        pop(g);
    }
  }
}

/** Деньги пропали, пока хозяин не смотрел. Кто именно взял, он не знает. */
function missMoney(g: Game, p: Player) {
  const due = p.thefts.filter((t) => t.due <= g.turnNo);
  const sum = due.reduce((n, t) => n + t.amount, 0);
  const by = [...new Set(due.map((t) => t.by))];
  p.thefts = p.thefts.filter((t) => t.due > g.turnNo);
  const lost = Math.min(p.dirty, sum);
  p.dirty -= lost;
  book(g, p, -lost, "Пропало из заначки");
  if (lost && !p.broke) push(g, { t: "robbed", pid: p.id, amount: lost, by });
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
  book(g, p, -f.bid, `Аукцион: ${CELLS[f.cell].name}`);
  count(p, "buy");
  g.assets[f.cell].owner = p.id;
  log(g, "buy", p.id, `Продано! ${p.name}: ${CELLS[f.cell].name}`, { cell: f.cell, amount: f.bid });
}

// ---------- ипподром ----------

type Races = Extract<Frame, { t: "races" }>;
/** Где победитель чаще всего бежит на повороте: первым, вторым, третьим или последним. */
const TURN = [0.5, 0.27, 0.15, 0.08];
/** Во что морковка превращает свой шанс, а банан чужой. */
export const WHIP = 1.33;
export const BANANA = 0.6;
/** Цена вмешательства: растёт вместе с выигрышем, поэтому выгодно оно только вовремя, а в среднем нет (см. тесты). */
export const raceFee = (stake: number, horse: number) => tens(stake * (0.08 + 0.025 * HORSES[horse].pays));
/** За билет на повороте дают чуть меньше, чем он стоит. */
export const TICKET = 0.9;
const times = (n: number) => String(n).replace(".", ",");

const pick = (weights: number[], rnd: Rng) => {
  let roll = rnd() * weights.reduce((n, x) => n + x, 0);
  let i = 0;
  while (i < weights.length - 1 && (roll -= weights[i]) >= 0) i++;
  return i;
};
/** Настоящий шанс каждой лошади, если на повороте такой порядок. */
export function halfChances(order: number[]): number[] {
  const weights = HORSES.map((h, i) => h.chance * TURN[order.indexOf(i)]);
  const all = weights.reduce((n, x) => n + x, 0);
  return weights.map((x) => (x / all) * 100);
}
const exact = (f: Races) => halfChances(f.order);
/** Банан летит под самого опасного соперника. */
const rivalOf = (f: Races, mine: number) => exact(f).map((x, i) => [i === mine ? -1 : x, i]).sort((a, b) => b[0] - a[0])[0][1];
const ticketPrice = (f: Races, pid: number) => {
  const { stake, on } = f.bets[pid];
  return Math.max(10, tens((stake * HORSES[Number(on)].pays * exact(f)[Number(on)] * TICKET) / 100));
};

/** Первая половина: кто впереди на повороте. */
function startRace(g: Game, f: Races, rnd: Rng) {
  if (!Object.keys(f.bets).length) {
    pop(g);
    log(g, "note", null, "Никто не поставил. Лошади расходятся по домам", {}, 1600);
    return;
  }
  // сначала решаем, кто победил бы без помех, потом честно прячем это за порядком на повороте
  const best = pick(HORSES.map((h) => h.chance), rnd);
  const at = pick(TURN, rnd);
  const rest = shuffle(HORSES.map((_, i) => i).filter((i) => i !== best), rnd);
  f.order = [...rest.slice(0, at), best, ...rest.slice(at)];
  f.chances = halfChances(f.order).map(Math.round);
  f.stage = "half";
  log(g, "race", null, `На повороте первой идёт ${HORSES[f.order[0]].name}`, { stage: "half", order: f.order, bets: f.bets }, 6000);
  f.until = deadline(g, 25);
}

/** Вторая половина: победителя тянут заново из шансов на повороте, с поправкой на морковки и бананы. */
function endRace(g: Game, f: Races, rnd: Rng) {
  pop(g);
  const weights = exact(f);
  const tricks: { pid: number; kind: RaceMove; horse: number }[] = [];
  for (const [id, kind] of Object.entries(f.picks)) {
    const mine = Number(f.bets[Number(id)].on);
    const horse = kind === "banana" ? rivalOf(f, mine) : mine;
    if (kind === "whip") weights[horse] *= WHIP;
    if (kind === "banana") weights[horse] *= BANANA;
    if (kind !== "hold") tricks.push({ pid: Number(id), kind, horse });
  }
  const winner = pick(weights, rnd);
  const order = [winner, ...shuffle(HORSES.map((_, i) => i).filter((i) => i !== winner), rnd)];
  const results: BetResult[] = Object.entries(f.bets).map(([id, bet]) => {
    const pid = Number(id);
    const sold = f.picks[pid] === "sell";
    const back = sold ? ticketPrice(f, pid) : Number(bet.on) === winner ? Math.round(bet.stake * HORSES[winner].pays) : 0;
    if (!sold && back) {
      cashOut(g, pl(g, pid), bet, back, "Скачки: твоя лошадь первая, выигрыш чистыми", "Скачки: ставка вернулась");
      count(pl(g, pid), "horse");
    }
    return { pid, stake: bet.stake, on: bet.on, back };
  });
  promenade(g);
  log(g, "race", null, `Первым приходит ${HORSES[winner].name}`, { stage: "finish", from: f.order, order, bets: f.bets, tricks, results }, 7600);
}

/** Время вышло: кто не ответил на общий вопрос, тот пас. */
export function expire(g: Game, now: number, rnd: Rng): boolean {
  const f = top(g);
  if (g.phase !== "play" || !f || !("until" in f) || !f.until || now < f.until || !waiting(g).length) return false;
  if (f.t === "duel" && f.stage !== "bet") return false;
  if (f.t === "casino" && !["bet", "throw", "play"].includes(f.stage)) return false;
  for (const id of waiting(g)) {
    if (f.t === "auction" || f.t === "council") f.out.push(id);
    else if (f.t === "races") {
      if (f.stage === "bet") f.out.push(id);
      else f.picks[id] = "hold";
    }
    else if (f.t === "casino") {
      if (f.stage === "bet") f.out.push(id);
      else if (f.stage === "throw") f.by = undefined;
      else if (f.game === "lift") f.picks[id] = "exit";
      else f.hands[id].done = true;
    }
    else (f as { bets: Record<number, number> }).bets[id] = -1;
  }
  if (f.t === "casino" && f.stage === "play" && f.game === "ochko") finishCards(g, f);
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
