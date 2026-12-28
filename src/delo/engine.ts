import { ALLEYS, CASINO, CELLS, DISTRICTS, ISLES, ISLE_NAMES, MAX_LEVEL, TOWN, VOLCANO, alleyAt, before, boardOf, bypassed, cellsOf, dockOf, firstOf, isIsles, isLong, isleOf, moved, pointsOf } from "./board";
import { ALLEY_EVENTS, CARDS, CARD_PRICE, CREW_BONUS, EVENTS, FRIENDS, ERRANDS, HORSES, HORSE_PAYS, ISLES_DARK, ISLES_MISSIONS, JOBS, LAWS, MISHAPS, MISSIONS, NEWS, ODD_JOBS, PIECES, type CardKind, type GameEvent, type LawId, type MishapKind, type Mission, type MissionId, type NewsId, type PieceId } from "./content";
import type { MapStyle } from "./hill";
import { mistakes, ORDERS } from "./order";
import { QUIZ, type Question } from "./quiz";
import type { Action, Award, BetResult, Bets, CasinoGame, CellChoice, Claim, Contest, DuelGame, ErrandGame, Errands, Frame, Game, Hands, Law, Log, Lot, Mishap, Option, Player, PlayingCard, Plot, Sly, SlyAct, Prompt, RaceMove, Reason, Rng, Shown, Side, Source, TargetFor } from "./types";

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
/** После стольких кругов дань поднимается. */
export const HEAT_EVERY = 4;
export const BET = 100;
/** Новости приходят в начале каждого второго круга. */
export const NEWS_EVERY = 2;
export const PIG = 250;
export const SHAKE = 200;
/** Дубль на кубиках. */
export const DOUBLE = 100;
/** Дон отмывает за ход до четверти грязных и берёт себе пятую часть. */
export const DON = { share: 0.25, fee: 0.2, from: 100 };
/** Награда за поручение растёт с каждым кругом, но не больше чем вчетверо. */
export const MISSION_GROWTH = 0.2;
/** Паром: сколько хозяин Автострады получает с каждой поездки. */
export const FERRY_CUT = 100;
/** Номер нынешней карты. */
const MAP = 2;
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
/** Переулок: цена за каждую чужую точку, которую он обходит. По улице мимо чужих точек едут даром. */
export const TOLL = 50;
/** Потолок дани за остановку у каждой точки свой: во сколько раз больше её цены. Дорогая всегда берёт больше дешёвой. */
export const RENT_CAP = 4;
export const rentMax = (g: Game, cell: number) => priceOf(g, cell) * RENT_CAP;
/** На сколько кругов закрывает санэпидстанция. */
export const CLOSED_FOR = 1;
/** Острова: сколько отметок на площади до зарплаты, во сколько раз больше дань у вулкана и докуда он терпит. */
export const STAMPS = 3;
const VOLCANO_RENT = 1.5;
export const LAVA_MAX = 6;
/** Горячие камни для туристов: добыча того, кто встал на вулкан. */
const STONES = 200;
/** Во сколько раз дороже цены предлагают за чужую точку. Решает всё равно хозяин. */
export const TAKEOVER = 2;
export const POCKET = 300;
export const CHEAT_FINE = 200;
/** Халтура: сколько платят за чистую работу. */
export const ERRAND = 50;
/** Засада: во столько раз больше платит гость. */
export const AMBUSH = 2;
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

/** Записи, в которых главное слова: им время даём по длине текста. */
const READ = new Set(["note", "card", "news", "event", "raid", "caught", "swap", "sell", "split", "job", "step", "duelwin", "steal", "deal", "loan", "pig", "broke", "ambush", "gift", "brawl"]);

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
/** В каком районе этой доски выдают такую награду (DISTRICT_PERKS); -1, если ни в каком. */
const perkAt = (g: Game, perk: number) => boardOf(g).districts.find((d) => DISTRICTS[d].perk === perk) ?? -1;
const hasPerk = (g: Game, id: number, perk: number) => hasDistrict(g, id, perkAt(g, perk));
/** Точку нельзя ни отдать, ни отжать, пока у её хозяина в этом районе стоит ремонт. */
const loose = (g: Game, cell: number) => pointsOf(CELLS[cell].district).every((c) => !g.assets[c].level || ownerOf(g, c) !== ownerOf(g, cell));
const heldIn = (g: Game, id: number, district: number) => pointsOf(district).filter((c) => ownerOf(g, c) === id).length;
/** До какого этажа здесь можно строить: весь район до трёх, две точки из трёх до одного. */
const roofOf = (g: Game, id: number, cell: number) => (hasDistrict(g, id, CELLS[cell].district) ? MAX_LEVEL : heldIn(g, id, CELLS[cell].district) > 1 ? PART_MAX : 0);

// ---------- цены ----------

export const priceOf = (g: Game, cell: number) => g.prices[cell];
/** Каждый следующий этаж дороже: доля цены точки за первый, второй и третий. */
const BUILD = [0.3, 0.45, 0.6];
/** Цена этажа, который встанет поверх level уже построенных. */
export const buildCost = (g: Game, cell: number, level: number) => tens(priceOf(g, cell) * BUILD[Math.min(level, BUILD.length - 1)]);
/** Обычная дань точки, без домов и новостей. */
export const baseRent = (g: Game, cell: number) => Math.round((priceOf(g, cell) * 0.4) / 5) * 5;
/** Цены как в старых партиях: по порядку вдоль дороги. */
export const plainPrices = () => Object.fromEntries(TOWN.points.map((c) => [c, CELLS[c].price]));
/** Те же цены, но вразнобой: соседние точки и точки одного района стоят по-разному, а весь город столько же. */
export function dealPrices(rnd: Rng, { points, districts } = TOWN): Record<number, number> {
  const values = points.map((c) => CELLS[c].price);
  for (let guard = 0; ; guard++) {
    const deck = shuffle(values, rnd);
    const prices = Object.fromEntries(points.map((c, i) => [c, deck[i]]));
    const sums = districts.map((d) => pointsOf(d).reduce((n, c) => n + prices[c], 0));
    const even = districts.every((d) => {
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
  return Math.min(rentMax(g, cell), tens(full * wild(cell) * heat(g) * mood * (is(pl(g, owner), "toad") ? TOAD : 1)));
}
/** Во сколько раз больше обычной дань при таком числе домов у этого хозяина. */
const levelRent = (g: Game, owner: number, cell: number, level: number) => (hasDistrict(g, owner, CELLS[cell].district) ? RENT_LEVEL[level] : PART_LEVEL[Math.min(level, PART_MAX)]);
/** На острове с вулканом туристы платят за страх. */
const wild = (cell: number) => (isleOf(cell) === VOLCANO ? VOLCANO_RENT : 1);
const rentAt = (g: Game, owner: number, cell: number, level: number) => Math.min(rentMax(g, cell), tens(baseRent(g, cell) * levelRent(g, owner, cell, level) * wild(cell) * heat(g)));
const mult = (k: number) => `×${String(Math.round(k * 100) / 100).replace(".", ",")}`;
/** Точку теперь не обойти, дань платят чаще, поэтому и надбавка жабы, и скидка капибары скромные. */
export const TOAD = 1.2;
export const CAPYBARA = 3 / 4;
/** Из чего сложилась дань: гость видит, за что столько. */
export function rentParts(g: Game, p: Player, cell: number, amount: number): { name: string; sum: string }[] {
  const { owner, level } = g.assets[cell];
  if (owner === null) return [];
  const boss = pl(g, owner);
  const parts = [{ name: "Обычная дань этой точки", sum: money(baseRent(g, cell)) }];
  if (hasDistrict(g, owner, CELLS[cell].district)) parts.push({ name: level ? `У хозяина весь район, этажей здесь: ${level}` : "У хозяина весь район", sum: mult(RENT_LEVEL[level]) });
  else if (level) parts.push({ name: "Хозяин поставил здесь этаж", sum: mult(PART_LEVEL[PART_MAX]) });
  if (wild(cell) > 1) parts.push({ name: "Рядом вулкан: туристы платят за страх", sum: mult(VOLCANO_RENT) });
  if (heat(g) > 1) parts.push({ name: `Идёт ${g.round}-й круг, дань выросла`, sum: mult(heat(g)) });
  if (on(g, "hot")) parts.push({ name: "Новость: цены взбесились", sum: mult(1.5) });
  if (on(g, "fest", CELLS[cell].district)) parts.push({ name: "Гуляния в этом районе", sum: mult(2) });
  if (is(boss, "toad")) parts.push({ name: "Хозяйка точки жаба Зоя", sum: "на пятую часть больше" });
  if (is(p, "capybara")) parts.push({ name: "Капибаре скидка", sum: "на четверть меньше" });
  // остальное добавила засада: она уже сработала и снята
  if (amount > rentFor(g, p, cell)) parts.push({ name: "Ты попал в засаду", sum: mult(AMBUSH) });
  if (amount >= rentMax(g, cell)) parts.push({ name: "Больше четырёх цен точки не берут", sum: money(rentMax(g, cell)) });
  return parts.length > 1 ? parts : [];
}
/** Сколько эта точка возьмёт с этого гостя: капибаре все скидывают, а по уговору не берут вовсе. */
export const rentFor = (g: Game, p: Player, cell: number) => (letsPass(g, ownerOf(g, cell)!, p.id) ? 0 : tens(rentOf(g, cell) * (is(p, "capybara") ? CAPYBARA : 1)));

/** Закрыта ли точка санэпидстанцией. */
export const shut = (g: Game, cell: number) => (g.closed[cell] ?? 0) >= g.turnNo;
/** Действует ли сейчас городская новость. */
export const on = (g: Game, id: NewsId, district = -1) => g.news?.id === id && (id !== "fest" || g.news.district === district);
const is = (p: Player, piece: PieceId) => p.piece === piece;
const tens = (n: number) => Math.round(n / 10) * 10;
/** Цены с учётом новостей и свойства фигурки. */
export const priceNow = (g: Game, p: Player, cell: number) => tens(priceOf(g, cell) * (on(g, "sale") ? 0.7 : 1) * (is(p, "duck") ? 0.85 : 1) * (hasPerk(g, p.id, 2) ? 0.8 : 1));
export const buildNow = (g: Game, p: Player, cell: number, level = g.assets[cell].level) => tens(buildCost(g, cell, level) * (on(g, "bricks") ? 0.5 : 1) * (is(p, "boots") ? 0.75 : 1) * (hasPerk(g, p.id, 5) ? 0.75 : 1));
const feeNow = (g: Game) => (on(g, "kind") ? 0 : LOAN_FEE);
const bribeNow = (g: Game) => (on(g, "hunt") ? 400 : 150);
/** Добыча с дела: енот знает, где лежит ещё. */
const lootNow = (p: Player, job: number) => tens(JOBS[job].win * (is(p, "raccoon") ? 3 : 1));
const wageNow = (g: Game, p: Player) => (is(p, "pigeon") ? 2 : 1) * (hasPerk(g, p.id, 8) ? 3 : 1);
const chanceNow = (g: Game, p: Player, job: number, crew = false) => Math.min(95, JOBS[job].chance + (hasPerk(g, p.id, 9) ? 15 : 0) + (on(g, "luck") ? 15 : 0) + (crew ? CREW_BONUS : 0));
const count = (p: Player, key: string, n = 1) => (p.done[key] = (p.done[key] ?? 0) + n);

/** Город накаляется: с пятого круга дань в полтора раза выше. */
export const heat = (g: Game) => (g.round > HEAT_EVERY ? 1.5 : 1);

export const assetValue = (g: Game, cell: number) => priceOf(g, cell) + BUILD.slice(0, g.assets[cell].level).reduce((n, _, i) => n + buildCost(g, cell, i), 0);
export const propertyOf = (g: Game, id: number) => ownedBy(g, id).reduce((n, c) => n + assetValue(g, c), 0);
/** Чистый капитал: грязные не считаются никогда. */
export const worthOf = (g: Game, p: Player) => p.clean + propertyOf(g, p.id) - p.debt;
/** Сколько грязных бизнесы отмывают за круг. */
export const washOf = (g: Game, id: number) => ownedBy(g, id).reduce((n, c) => n + 40 + 40 * g.assets[c].level, 0) * (on(g, "laundry") ? 2 : 1) * (is(pl(g, id), "suitcase") ? 3 : 1) * (hasPerk(g, id, 4) ? 2 : 1);
const funds = (p: Player) => p.clean + p.dirty;

// ---------- личная книжка ----------

const BOOK = 14;
/** Записывает приход (плюс) или расход (минус): игрок всегда может посмотреть, куда делись деньги. */
/** hit: деньги забрали без спроса, телефон об этом расскажет. */
function book(g: Game, p: Player, sum: number, why: string, who: number | null = null, hit = false) {
  if (sum) p.book = [...p.book, { n: (p.book.at(-1)?.n ?? 0) + 1, sum: Math.round(sum), why, who, round: g.round, ...(hit ? { hit } : {}) }].slice(-BOOK);
}

// ---------- запись для планшета ----------

export function log(g: Game, kind: string, pid: number | null, text: string, data: Log["data"] = {}, ms = MS[kind] ?? 1200) {
  const at = Math.max(g.lastTick, g.busy);
  // надпись висит столько, сколько её читают вслух не торопясь; ставки на торгах мелькают, их повторяет экран торгов
  if (READ.has(kind) && ms >= 700 && !data.choice) ms = Math.max(ms, Math.min(9000, 1400 + 60 * (text.length + String(data.text ?? data.ask ?? "").length)));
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

export function createGame(code: string, host: string, session: string, key: string, now: number, style?: MapStyle): Game {
  return {
    ...(style && { style }),
    v: 1, code, host, session, key, phase: "lobby", mode: "fast", players: [], assets: {}, prices: plainPrices(), passes: [], round: 0, turnNo: 0, elapsed: 0, lastTick: now, lastRound: false,
    busy: 0, stack: [], step: 1, log: [], logN: 0, deck: { events: [], alleys: [], jobs: [], quiz: [], order: [] }, news: null, pigs: {}, plots: [], closed: {}, guard: {}, map: MAP, jackpot: JACK.from, hold: 0, betrayals: [], result: null, banned: [], saved: [], touched: now,
  };
}

export const cleanName = (name: unknown) => String(name ?? "").replace(/[\p{C}|{}<>]/gu, "").replace(/\s+/g, " ").trim().slice(0, 12);

/** Крысиные дела на следующий круг снова доступны. */
const slyOf = (n: number): Player["sly"] => ({ n, used: false, bought: false, notes: [] });
const note = (p: Player, title: string, text: string) => (p.sly.notes = [...p.sly.notes, { n: (p.sly.told = (p.sly.told ?? 0) + 1), title, text }].slice(-3));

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
    id: seat.id, tok: seat.tok, j: seat.j, name, piece, bot: !!seat.bot, clean: START_CLEAN, dirty: 0, debt: 0, at: boardOf(g).home, laps: 0, broke: false, cards: [], fresh: [], mission: null, grit: 1, don: false, flat: false, lost: false, shown: null, thefts: [], idle: restOf(0, seat.id), done: {}, book: [], raided: null,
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
  const board = boardOf(g);
  g.assets = Object.fromEntries(board.points.map((c) => [c, { owner: null, level: 0 }]));
  g.prices = dealPrices(rnd, board);
  if (isIsles(g.style)) g.isles = { guide: Math.floor(rnd() * 4), ship: Math.floor(rnd() * 4), lava: 0 };
  else delete g.isles;
  for (const p of g.players) Object.assign(p, { at: board.home, ...(isIsles(g.style) && { stamps: 0 }) });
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
  g.jackpot = JACK.from;
  g.hold = 0;
  inherit(g, rnd);
  for (const p of g.players) for (let i = is(p, "dumpling") ? 3 : 2; i > 0; i--) giveCard(g, p, rnd);
  beginTurn(g, 0, rnd);
  if (g.isles) for (const p of g.players) note(p, "Вы на островах", "Едем туда, куда показывает золотой Дон. Каждый третий раз на площади дают зарплату. Казино летает с острова на остров. У вулкана дань больше, но однажды он проснётся");
  settle(g, rnd);
}

/** Наследство: каждому по точке подешевле и подороже, чтобы дань и торг начались с первого круга. */
function inherit(g: Game, rnd: Rng) {
  const price = (a: number, b: number) => priceOf(g, a) - priceOf(g, b);
  const line = [...boardOf(g).points].sort(price);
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
  const theirs = foes.flatMap((x) => ownedBy(g, x.id));
  switch (card) {
    // перекупать можно, пока на торги есть что выставить
    case "outbid":
      return freePoints(g).length >= 3;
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
  if (card === "outbid") return !freePoints(g).length;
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

/** Партии, начатые до появления новых правил, продолжаются с пустыми новыми полями и переезжают на новую карту. */
export function upgrade(g: Game): Game {
  g.news ??= null;
  g.pigs ??= {};
  g.prices ??= Object.fromEntries(Object.entries(plainPrices()));
  g.passes ??= [];
  g.plots ??= [];
  g.closed ??= {};
  g.guard ??= {};
  g.jackpot ??= JACK.from;
  g.hold ??= 0;
  if (isIsles(g.style) && g.phase === "play") g.isles ??= { guide: 0, ship: 0, lava: 0 };
  for (const p of g.players) {
    p.fresh ??= [];
    p.mission ??= null;
    // поручение могли убрать из игры
    if (p.mission && !(p.mission.id in MISSIONS)) p.mission = null;
    p.done ??= {};
    p.book ??= [];
    p.grit ??= 1;
    p.don ??= false;
    p.flat ??= false;
    p.lost ??= false;
    p.shown ??= null;
    p.thefts ??= [];
    for (const t of p.thefts) t.due ??= 0;
    p.sly ??= slyOf(0);
    p.idle ??= restOf(0, p.id);
  }
  if (g.map !== MAP) resettle(g);
  g.deck.quiz ??= [];
  g.deck.order ??= [];
  // колоды тасовались под прежние списки событий
  if (g.deck.events.some((i) => i >= EVENTS.length)) g.deck.events = [];
  if (g.deck.alleys.some((i) => i >= ALLEY_EVENTS.length)) g.deck.alleys = [];
  // игры на скорость и судей убрали: начатую заменяем на новую, ставки остаются
  for (const f of g.stack) {
    if (f.t === "duel" && [f.game, ...f.options].some((x) => x !== null && !(x in DUEL_NAMES))) Object.assign(f, { stage: "pick", options: ["stash", "order"], game: null, picks: {}, tries: 0 });
    if (f.t === "brawl" && !(f.game in DUEL_NAMES)) Object.assign(f, { game: "order", quiz: 0, mix: [2, 0, 3, 1], picks: {}, tries: 0 });
  }
  for (const p of g.players) p.idle.job %= ERRANDS.length;
  return g;
}

/** Переезд со старой карты из 40 клеток: точки, фигурки и засады находят своё место по вывескам, начатый вопрос закрывается, ставки возвращаются. */
function resettle(g: Game) {
  g.map = MAP;
  const keyed = <T,>(old: Record<number, T>) => Object.fromEntries(Object.entries(old).map(([c, x]) => [moved(Number(c)), x]));
  const assets = g.assets as Record<number, { owner: number | null; level: number }>;
  const prices = Object.fromEntries(Object.entries(assets).filter(([c]) => CELLS[moved(Number(c))].kind === "point").map(([c]) => [moved(Number(c)), g.prices[Number(c)] ?? CELLS[moved(Number(c))].price]));
  for (const [c, a] of Object.entries(assets)) if (moved(Number(c)) === CASINO && a.owner !== null) {
    // казино больше не покупают: деньги назад
    pl(g, a.owner).clean += 700;
    book(g, pl(g, a.owner), 700, "Казино больше не продаётся: деньги вернули");
  }
  const own = keyed(assets);
  g.assets = Object.keys(assets).length ? Object.fromEntries(TOWN.points.map((c) => [c, own[c] ?? { owner: null, level: 0 }])) : {};
  g.prices = { ...plainPrices(), ...prices };
  g.closed = keyed(g.closed);
  g.pigs = keyed(g.pigs);
  for (const x of g.plots) if (x.cell !== undefined) x.cell = moved(x.cell);
  if (g.news && !(g.news.id in NEWS)) g.news = null;
  g.deck = { events: [], alleys: [], jobs: g.deck.jobs, quiz: [], order: [] };
  for (const p of g.players) {
    p.at = moved(p.at);
    if (p.idle.trap !== null) p.idle.trap = moved(p.idle.trap);
  }
  for (const f of g.stack) {
    const bets = "bets" in f ? Object.entries(f.bets) : [];
    for (const [id, bet] of bets) {
      const p = pl(g, Number(id));
      if (typeof bet === "number") {
        if (bet >= 0) p.dirty += BET;
      } else {
        const dirty = Math.min(bet.stake, bet.dirty ?? bet.stake);
        p.dirty += dirty;
        p.clean += bet.stake - dirty;
      }
    }
  }
  const turn = turnOf(g);
  if (turn) delete turn.loaded;
  g.stack = turn ? [turn] : g.phase === "play" ? [{ t: "turn", pid: g.players[0].id, stage: "end", n: ++g.step }] : [];
}

// ---------- поручения ----------

function progressOf(g: Game, p: Player, id: MissionId): number {
  const best = Math.max(0, ...boardOf(g).districts.map((d) => pointsOf(d).filter((c) => ownerOf(g, c) === p.id).length));
  return (MISSIONS[id] as Mission).own ? best : (p.done[id] ?? 0) - (p.mission?.from ?? 0);
}
/** Поручение словами этой доски. */
const missionText = (g: Game, id: MissionId): Mission => ({ ...(MISSIONS[id] as Mission), ...(isIsles(g.style) ? ISLES_MISSIONS[id] : undefined) });
/** Награда за поручение сейчас: с каждым кругом больше, а плату за переулки Дон возвращает. */
export const rewardOf = (g: Game, id: MissionId, spent = 0) => tens(MISSIONS[id].pay * Math.min(4, 1 + MISSION_GROWTH * Math.max(0, g.round - 1))) + spent;
export function missionOf(g: Game, p: Player) {
  if (!p.mission) return null;
  const m = missionText(g, p.mission.id);
  const now = Math.min(p.mission.goal, Math.max(0, progressOf(g, p, p.mission.id)));
  const shown = m.cash ? `${money(now)} из ${money(p.mission.goal)}` : p.mission.goal > 1 ? `${now} из ${p.mission.goal}` : "";
  return { text: m.text, pay: rewardOf(g, p.mission.id, p.mission.spent), progress: shown, now, goal: p.mission.goal };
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
    return true;
  });
}

/** Закрывает выполненные поручения и раздаёт новые. true, если что-то изменилось. */
function runMissions(g: Game, rnd: Rng): boolean {
  let moved = false;
  for (const p of g.players) {
    const m = missionOf(g, p);
    if (!m || p.broke || m.now < m.goal) continue;
    // стол об этом не узнаёт: ни записи на планшете, ни общего ожидания. Награда и новое поручение видны только на телефоне
    const black = p.mission!.id === "trick" || p.mission!.id === "sneak";
    p[black ? "dirty" : "clean"] += m.pay;
    book(g, p, m.pay, `Поручение Дона: ${m.text}`);
    const id = any(fitMissions(g, p), rnd);
    p.mission = { id, from: (MISSIONS[id] as Mission).own ? 0 : (p.done[id] ?? 0), goal: MISSIONS[id].goal };
    note(p, `Поручение выполнено: ${money(m.pay)} ${black ? "грязными" : "чистыми"}`, `Новое: ${missionText(g, id).text}`);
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
  log(g, "turn", p.id, `Ходит ${p.name}`);
  p.sly.notes = [];
  if (!p.broke) swapStale(g, p, rnd);
  push(g, { t: "turn", pid: p.id, stage: "start" });
  runPlots(g, rnd);
  for (const x of g.players) if (x.bot) botSly(g, x, rnd);
  // подсадные тоже не скучают
  for (const x of others(g, p.id)) if (x.bot && x.idle.free && rnd() < 0.4) botErrand(g, x, rnd);
}

function nextTurn(g: Game, pid: number, rnd: Rng) {
  // отходил: ребята с засады свободны, можно снова чем-нибудь заняться
  const done = pl(g, pid);
  done.idle = restOf(done.idle.n + 1, done.idle.job + 1 + Math.floor(rnd() * (ERRANDS.length - 1)));
  // что нашептали за ход, игрок дочитает, пока ходят другие
  done.sly = { ...slyOf(done.sly.n + 1), notes: done.sly.notes, told: done.sly.told };
  done.don = false;
  const index = g.players.findIndex((p) => p.id === pid) + 1;
  if (index < g.players.length) return beginTurn(g, index, rnd);
  g.round++;
  if (g.lastRound || (g.mode === "fast" && g.elapsed >= FAST_MS)) return finishGame(g);
  const council = g.round % COUNCIL_EVERY === 0;
  if (g.isles) {
    g.isles.ship = (g.isles.ship + 1) % ISLE_NAMES.length;
    warm(g, 1);
  }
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
  else if (g.round % 3 === 2) gamble(g, rnd);
}

/** Раз в три круга весь стол играет: по очереди скачки и казино. Клетки выбирать нельзя, поэтому азарт приходит сам. */
function gamble(g: Game, rnd: Rng) {
  if (g.round % 6 === 2) {
    if (!raceBettors(g).length) return;
    log(g, "note", null, "День скачек: ставят все", {}, 1800);
    return openRaces(g, rnd);
  }
  const host = [...gamblers(g)].sort((a, b) => worthOf(g, a) - worthOf(g, b))[0];
  if (!host) return;
  log(g, "note", null, `Вечер в казино. Игру выбирает самый бедный: ${host.name}`, {}, 2200);
  push(g, { t: "casino", pid: host.id, stage: "game", game: null, bets: {}, out: [], until: 0, plays: 0, hands: {}, deck: [], level: 0, gone: {}, picks: {} });
}

/** Новость словами этой доски. */
export const newsOf = (g: Game, id: NewsId) => (isIsles(g.style) && id === "dark" ? ISLES_DARK : NEWS[id]);
/** {d} в новости — название района. */
export const newsText = (g: Game, text: string) => text.replace("{d}", g.news && g.news.district >= 0 ? DISTRICTS[g.news.district].name : "");
/** last — прошлая новость: два раза подряд одно и то же не приходит. */
function breakNews(g: Game, rnd: Rng, last?: NewsId) {
  const id = any((Object.keys(NEWS) as NewsId[]).filter((x) => x !== last), rnd);
  // гуляния бывают там, где уже есть чья-то точка
  const busy = boardOf(g).districts.filter((d) => pointsOf(d).some((c) => ownerOf(g, c) !== null));
  g.news = { id, district: id !== "fest" ? -1 : any(busy.length ? busy : boardOf(g).districts, rnd) };
  g.hold = g.round + 2;
  log(g, "news", null, newsText(g, newsOf(g, id).title), { text: newsOf(g, id).text, short: newsText(g, newsOf(g, id).short), cells: id === "fest" ? pointsOf(g.news.district) : [] });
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
  const busy = shuffle(boardOf(g).districts.filter((d) => pointsOf(d).some((c) => ownerOf(g, c) !== null)), rnd);
  const all: Law[] = [...possible.map((id) => ({ id, district: -1 })), ...busy.slice(0, 3).map((district) => ({ id: "fest" as const, district }))];
  const first = any(all.filter((x) => LAWS[x.id].sharp), rnd);
  const second = any(all.filter((x) => x !== first), rnd);
  const laws: [Law, Law] = [first, second];
  log(g, "council", null, "Семейный совет", { laws: laws.map((x) => ({ title: lawText(x), text: LAWS[x.id].text })) });
  push(g, { t: "council", laws, bets: {}, out: [], until: deadline(g, 120) });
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

function receive(g: Game, to: number | "each" | null, from: number, amount: number, why: string, clean = false) {
  if (to === null) return;
  if (to === "each") {
    const list = others(g, from);
    for (const p of list) {
      p.dirty += Math.round(amount / list.length);
      book(g, p, Math.round(amount / list.length), why, from);
    }
  } else {
    // дань идёт через легальный бизнес: приходит уже чистой
    if (clean) pl(g, to).clean += amount;
    else pl(g, to).dirty += amount;
    book(g, pl(g, to), amount, clean ? `${why}. Чистыми` : why, from);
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
  const full = g.assets[cell].level ? buildCost(g, cell, g.assets[cell].level - 1) : priceOf(g, cell);
  return Math.round((full * SELL) / 10) * 10;
}
const sellable = (g: Game, id: number) => ownedBy(g, id).filter((c) => g.assets[c].level > 0 || loose(g, c));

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
  if (on(g, "calm")) return log(g, "note", p.id, "ФБР в отпуске: облава отменяется", { tell: true }, 1600);
  if (hasPerk(g, p.id, 7)) return log(g, "note", p.id, `У игрока ${p.name} весь район «${DISTRICTS[perkAt(g, 7)].name}»: Сухарев извиняется и уходит`, { tell: true }, 1800);
  // у туфли заначка в цементе: не выковырять
  const found = is(p, "shoe") ? 0 : p.dirty;
  p.dirty -= Math.min(p.dirty, found);
  book(g, p, -found, "Облава: ФБР забирает грязные");
  p.raided = found;
  log(g, "raid", p.id, found ? `${why} Нашли ${money(found)}` : `${why} Нашли только пыль`, { amount: found });
}

/** Вернулся домой. В городе это целый круг, на островах одна отметка из трёх. */
function comeHome(g: Game, p: Player, rnd: Rng) {
  if (g.isles) {
    p.stamps = (p.stamps ?? 0) + 1;
    if (p.stamps < STAMPS) return;
    p.stamps = 0;
  }
  passStart(g, p, rnd);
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
  if (hasPerk(g, p.id, 1)) {
    p.dirty += 200;
    book(g, p, 200, `Весь район твой: ${DISTRICTS[perkAt(g, 1)].name}`);
  }
  p.grit = 1;
  log(g, "lap", p.id, g.isles ? `${p.name}: три острова позади, Дон платит` : `${p.name}: круг пройден`);
  giveCard(g, p, rnd);
  if (is(p, "dumpling")) for (let i = 0; i < 2; i++) giveCard(g, p, rnd);
  if (hasPerk(g, p.id, 0)) giveCard(g, p, rnd);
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
const buildable = (g: Game, p: Player) => ownedBy(g, p.id).filter((c) => g.assets[c].level < roofOf(g, p.id, c));
const lotsOf = (g: Game, p: Player): Lot[] =>
  buildable(g, p).map((c) => {
    const level = g.assets[c].level;
    const left = roofOf(g, p.id, c) - level;
    return { id: c, name: CELLS[c].name, district: CELLS[c].district, level, max: level + left, costs: Array.from({ length: left }, (_, i) => buildNow(g, p, c, level + i)), rents: Array.from({ length: left + 1 }, (_, i) => rentAt(g, p.id, c, level + i)) };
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
    for (let i = 0; i < n; i++) cost += buildNow(g, p, c, g.assets[c].level + i);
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
    by.set(owner, (by.get(owner) ?? 0) + TOLL);
  }
  return [...by].map(([to, sum]) => ({ to, sum }));
}

/**
 * Клетки впереди (или позади). На островах с площади уходят туда, куда показывает золотой Дон, и он сразу
 * поворачивается к следующему острову. guide — куда он будет показывать после этого пути.
 */
function walk(g: Game, from: number, steps: number, back = false): { path: number[]; guide: number } {
  const path: number[] = [];
  const alley = back ? -1 : alleyAt(from);
  let guide = g.isles?.guide ?? 0;
  let at = from;
  for (let i = 0; i < steps; i++) {
    if (back) at = before(at, guide);
    else if (at === ISLES.home) {
      at = CELLS[at].next[guide];
      guide = (guide + 1) % ISLE_NAMES.length;
    } else at = CELLS[at].next[i === 0 && alley >= 0 ? 1 : 0];
    path.push(at);
  }
  return { path, guide };
}

/** Прямая дорога до клетки: на островах мимо указателя Дона, сразу на нужный остров. */
function wayTo(g: Game, from: number, to: number): number[] {
  const path: number[] = [];
  for (let at = from; (at !== to || !path.length) && path.length < CELLS.length; ) {
    const isle = isleOf(to);
    at = at === ISLES.home && isle >= 0 ? firstOf(isle) : CELLS[at].next[0];
    path.push(at);
  }
  return path;
}

/**
 * Дорогу не выбирают: куда вывели кубики, туда и пришёл. Кто остановился ровно на развилке, следующим ходом сворачивает в переулок.
 * back — указатели подменили, и ноги несут назад.
 */
export function routeOf(g: Game, p: Player, steps: number, back = false): { path: number[]; tolls: { to: number; sum: number }[]; guide: number } {
  const alley = back ? -1 : alleyAt(p.at);
  const { path, guide } = walk(g, p.at, steps, back);
  // за переулок берут, сколько есть: в долги из-за него не загоняют
  let left = funds(p);
  const tolls = (alley >= 0 ? tollsOf(g, p, alley) : []).map(({ to, sum }) => {
    const paid = Math.min(left, sum);
    left -= paid;
    return { to, sum: paid };
  }).filter((t) => t.sum > 0);
  return { path, tolls, guide };
}

/** Что ждёт на клетке: одна строка для того, кто крутит кубики. */
function cellNote(g: Game, p: Player, id: number): string {
  const cell = CELLS[id];
  const owner = ownerOf(g, id);
  if (cell.kind !== "point") return { start: g.isles ? "Сам повернёшь Дона" : "Зарплата", dock: g.isles?.ship === isleOf(id) ? "Здесь дирижабль: играют все" : "Темно", volcano: `Камни туристам: ${money(STONES)}. Вулкан накалится`, event: "Судьба: много даст или много возьмёт", transport: "Паром увезёт на другой берег", shark: "Занять или вернуть долг", casino: "Играют все", races: "Ставят все", job: "Озолотит или разорит", alley: "Темно", fbi: p.dirty ? `Под угрозой ${money(p.dirty)}` : "Искать у тебя нечего", point: "" }[cell.kind];
  if (owner === null) return `Свободно, ${money(priceNow(g, p, id))}`;
  if (owner === p.id) return "Твоя точка";
  return shut(g, id) ? "Закрыто, дани нет" : `Дань ${money(rentFor(g, p, id))}: ${pl(g, owner).name}`;
}

// ---------- движение ----------

/** Сперва хозяева переулка снимают плату, потом фигурка идёт. */
function go(g: Game, p: Player, steps: number, rnd: Rng, back = false) {
  const { path, tolls, guide } = routeOf(g, p, steps, back);
  const fees = tolls.reduce((n, t) => n + t.sum, 0);
  if (fees) {
    spend(p, fees, "mix");
    if (p.mission?.id === "alley") p.mission.spent = (p.mission.spent ?? 0) + fees;
    for (const t of tolls) {
      const boss = pl(g, t.to);
      boss.dirty += t.sum;
      book(g, boss, t.sum, "Объезд твоих точек переулком", p.id);
      book(g, p, -t.sum, "Переулок: объезд чужих точек", t.to, true);
    }
    log(g, "toll", p.id, `${p.name} срезает переулком`, { tolls, amount: fees });
  }
  // мосты и концы островов длиннее шага: на них время добавляем, чтобы фигурка шла, а не неслась
  const long = g.isles ? path.filter((c, i) => isLong(i ? path[i - 1] : p.at, c)).length : 0;
  p.at = path[path.length - 1];
  log(g, "move", p.id, "", { path }, 350 + path.length * 300 + long * 450);
  if (g.isles && !back) g.isles.guide = guide;
  if (!back && path.includes(boardOf(g).home)) comeHome(g, p, rnd);
  if (path.some((c) => CELLS[c].kind === "alley")) count(p, "alley");
  land(g, p, rnd);
}

function moveTo(g: Game, p: Player, cell: number, rnd: Rng, forward = true) {
  const path = forward && p.at !== cell ? wayTo(g, p.at, cell) : [];
  p.at = cell;
  log(g, "move", p.id, "", { path, fast: true }, 500 + Math.min(12, path.length) * 160);
  if (path.includes(boardOf(g).home)) comeHome(g, p, rnd);
  land(g, p, rnd);
}

/** Ближайшая впереди клетка такого вида. Казино на островах там, где сейчас дирижабль. */
function nextOfKind(g: Game, from: number, kind: string): number {
  if (g.isles && kind === "casino") return dockOf(g.isles.ship);
  const all = boardOf(g).cells.filter((c) => CELLS[c].kind === kind);
  return all.sort((a, b) => wayTo(g, from, a).length - wayTo(g, from, b).length)[0];
}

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
}

function arrive(g: Game, p: Player, rnd: Rng) {
  const cell = CELLS[p.at];
  const owner = ownerOf(g, cell.id);
  switch (cell.kind) {
    case "point":
      if (owner === null) return void push(g, { t: "buy", pid: p.id, cell: cell.id });
      if (owner === p.id) return;
      if (shut(g, cell.id)) {
        log(g, "note", p.id, "Закрыто санэпидстанцией. Дань не берут", { tell: true }, 1500);
        if (canTake(g, p, cell.id)) push(g, { t: "takeover", pid: p.id, cell: cell.id });
        return;
      }
      const host = pl(g, owner);
      if (letsPass(g, owner, p.id)) {
        log(g, "note", p.id, `Уговор есть уговор: ${host.name} дань не берёт`, { tell: true }, 1700);
        if (canTake(g, p, cell.id)) push(g, { t: "takeover", pid: p.id, cell: cell.id });
        return;
      }
      const trap = host.idle.trap === cell.id && !host.broke;
      const rent = Math.min(rentMax(g, cell.id), rentFor(g, p, cell.id) * (trap ? AMBUSH : 1));
      if (trap) {
        host.idle.trap = null;
        host.idle.note = `Засада сработала: ${cell.name}`;
        log(g, "ambush", p.id, `Засада! ${host.name} уже ждёт`, { cell: cell.id, owner, amount: rent });
      }
      push(g, { t: "rent", pid: p.id, cell: cell.id, amount: rent });
      return;
    case "event":
      return runEvent(g, p, "events", rnd);
    case "dock":
      if (g.isles?.ship === isleOf(cell.id)) return openCasino(g, p);
      count(p, "alley");
      return backstreet(g, p, rnd);
    case "alley":
      return backstreet(g, p, rnd);
    case "volcano":
      return poke(g, p);
    case "start":
      if (g.isles) push(g, { t: "guide", pid: p.id });
      return;
    case "casino":
      return openCasino(g, p);
    case "races":
      log(g, "note", p.id, `${cell.name}: ставят все`);
      return openRaces(g, rnd);
    case "shark":
      return void push(g, { t: "shark", pid: p.id });
    case "job":
      return void push(g, { t: "job", pid: p.id, job: draw(g, "jobs", JOBS.length, rnd) });
    case "transport":
      return ferry(g, p, rnd);
    case "fbi":
      if (on(g, "calm")) return log(g, "note", p.id, "ФБР в отпуске. На двери записка: «Не шалите»", { tell: true }, 1800);
      return void push(g, { t: "fbi", pid: p.id, bribe: bribeNow(g) });
    default:
      return;
  }
}

const openCasino = (g: Game, p: Player) => push(g, { t: "casino", pid: p.id, stage: "door", game: null, bets: {}, out: [], until: 0, plays: 0, hands: {}, deck: [], level: 0, gone: {}, picks: {} });
/** Тёмное место: переулок или причал, от которого дирижабль улетел. */
function backstreet(g: Game, p: Player, rnd: Rng) {
  if (on(g, "dark")) {
    p.dirty += 150;
    book(g, p, 150, g.isles ? "Новость: на пустых причалах платят" : "Новость: в переулках платят");
  }
  runEvent(g, p, "alleys", rnd);
}

/** Встал на вулкан: камни проданы, вулкан сердится. */
function poke(g: Game, p: Player) {
  p.dirty += STONES;
  book(g, p, STONES, "Горячие камни туристам");
  log(g, "note", p.id, `${p.name} отковыривает горячие камни для туристов. Вулкан это почувствовал`, { tell: true }, 2200);
  warm(g, 2);
}
/** Вулкан накаляется, а на пределе извергается. */
function warm(g: Game, n: number) {
  if (!g.isles) return;
  g.isles.lava = Math.min(LAVA_MAX, g.isles.lava + n);
  if (g.isles.lava >= LAVA_MAX) erupt(g);
}
/** Извержение: точки острова теряют по этажу и круг не работают, а все, кто там был, летят на площадь. */
function erupt(g: Game) {
  const burnt = cellsOf(VOLCANO).filter((c) => ownerOf(g, c) !== null);
  const floors = burnt.filter((c) => g.assets[c].level > 0);
  for (const c of floors) g.assets[c].level--;
  for (const c of burnt) g.closed[c] = g.turnNo + g.players.length * CLOSED_FOR;
  const thrown = g.players.filter((p) => isleOf(p.at) === VOLCANO);
  for (const p of thrown) p.at = ISLES.home;
  g.isles!.lava = 0;
  const text = [
    burnt.length ? "Точки у вулкана закрыты на круг" : "",
    floors.length ? `сгорело этажей: ${floors.length}` : "",
    thrown.length ? `до самой площади летят: ${thrown.map((p) => p.name).join(", ")}` : "",
  ].filter(Boolean).join(", ");
  log(g, "erupt", null, "Извержение! Вулкан проснулся", { text: text || "Никого не задело. Туристы в восторге", cells: burnt, places: Object.fromEntries(thrown.map((p) => [p.id, ISLES.home])) }, 6000);
}

/** Паром ходит от причала к причалу: бесплатно, но сойти нельзя. Сверху вниз он проплывает мимо старта, и зарплату платят. */
function ferry(g: Game, p: Player, rnd: Rng) {
  const from = p.at;
  const to = boardOf(g).ferry.find((c) => c !== from)!;
  // между островами паром ходит морем, мимо площади
  const path = g.isles ? [] : wayTo(g, from, to);
  p.at = to;
  log(g, "ride", p.id, `${p.name} плывёт на пароме: ${CELLS[to].name.split(", ")[1]}`, { from, to }, 3200);
  const boss = g.players.find((x) => hasPerk(g, x.id, 3));
  if (boss) {
    boss.clean += FERRY_CUT;
    book(g, boss, FERRY_CUT, `Весь район твой: ${DISTRICTS[perkAt(g, 3)].name}`);
  }
  if (path.includes(TOWN.home)) passStart(g, p, rnd);
}

function draw(g: Game, name: keyof Game["deck"], size: number, rnd: Rng): number {
  if (!g.deck[name].length) g.deck[name] = shuffle(Array.from({ length: size }, (_, i) => i), rnd);
  return g.deck[name].pop()!;
}

const LISTS = { events: EVENTS, alleys: ALLEY_EVENTS };
/** Разбирает код эффекта: «pay:250» → pay и 250. */
function readCode(code: string): { effect: string; value: number } {
  const number = /^([a-z]+?)([+:-])(\d+)$/.exec(code);
  return number ? { effect: number[1] + (number[2] === ":" ? "" : number[2]), value: Number(number[3]) } : { effect: code, value: 0 };
}
/** Самый богатый из соперников. */
const richest = (g: Game, id: number) => others(g, id).filter((x) => !x.broke).sort((a, b) => worthOf(g, b) - worthOf(g, a))[0];
/** Где у самого богатого соперника это можно провернуть: самая доходная точка первой. */
const richCell = (g: Game, p: Player, what: "close" | "wreck") => openable(g, p.id, what).filter((c) => ownerOf(g, c) === richest(g, p.id)?.id).sort((a, b) => rentOf(g, b) - rentOf(g, a))[0];
const freePoints = (g: Game) => boardOf(g).points.filter((c) => ownerOf(g, c) === null);

/** Изменит ли этот эффект сейчас хоть что-нибудь. */
function possible(g: Game, p: Player, code: string): boolean {
  if (code.startsWith("?")) return code.replace(/^\?\d+ /, "").split(" ~ ").every((x) => possible(g, p, x));
  if (code.includes("&")) return code.split("&").every((x) => possible(g, p, x));
  if (code.startsWith("go:")) return code !== "go:start" || p.at !== boardOf(g).home;
  const { effect, value } = readCode(code);
  const mine = ownedBy(g, p.id);
  switch (effect) {
    case "sell":
    case "seize":
      return traded(g, p.id).length > 0;
    case "swap":
      return traded(g, p.id).length > 0 && others(g, p.id).some((x) => !x.broke && traded(g, x.id).length > 0);
    case "gift":
      return freePoints(g).length > 0;
    case "taxi":
      return freePoints(g).length > 1;
    case "launder":
      return p.dirty >= 100;
    case "half":
      return p.dirty >= 200;
    case "tax":
      return p.clean >= 300;
    case "raid":
      return !on(g, "calm") && !hasPerk(g, p.id, 7);
    case "raidrich": {
      const rich = [...g.players].filter((x) => !x.broke).sort((x, y) => worthOf(g, y) - worthOf(g, x))[0];
      return !on(g, "calm") && !hasPerk(g, rich?.id ?? -1, 7);
    }
    case "raidall":
      return !on(g, "calm");
    case "cards":
      return p.cards.length <= MAX_CARDS - 2;
    case "card":
      return p.cards.length < MAX_CARDS;
    case "drop":
      return p.cards.length > 0;
    case "up":
      return buildable(g, p).length > 0;
    case "down":
      return mine.some((c) => g.assets[c].level > 0);
    case "point+":
    case "point-":
      return mine.length > 0;
    case "debt-":
      return p.debt > 0;
    case "close":
    case "wreck":
      return richCell(g, p, effect) !== undefined;
    case "safe":
      return others(g, p.id).some((x) => ownedBy(g, x.id).length > 1);
    case "rob":
      return (richest(g, p.id)?.clean ?? 0) >= value / 2;
    case "each+":
      return others(g, p.id).some((x) => x.clean >= value / 2);
    default:
      return true;
  }
}
/** Какие дороги открыты и есть ли из чего выбирать. */
const waysFor = (g: Game, p: Player, e: GameEvent) => e.ways.map((w, i) => ({ ...w, id: String(i) })).filter((w) => possible(g, p, w.code));
const sensible = (g: Game, p: Player, e: GameEvent) => (e.ways.length ? waysFor(g, p, e).length === e.ways.length : possible(g, p, e.code));

/** Верхнее событие колоды, от которого сейчас что-то изменится. Остальные ждут своего часа. */
function drawEvent(g: Game, p: Player, deck: "events" | "alleys", rnd: Rng): number {
  const list = LISTS[deck];
  const fit = () => g.deck[deck].findLastIndex((i) => sensible(g, p, list[i]));
  let at = fit();
  if (at < 0) {
    g.deck[deck] = shuffle(Array.from({ length: list.length }, (_, i) => i), rnd);
    at = fit();
  }
  return g.deck[deck].splice(Math.max(0, at), 1)[0];
}

function runEvent(g: Game, p: Player, deck: "events" | "alleys", rnd: Rng) {
  const index = drawEvent(g, p, deck, rnd);
  const event = LISTS[deck][index];
  const { effect } = readCode(event.code);
  // событие с выбором остаётся на планшете, пока игрок решает, поэтому сам показ короткий
  log(g, "event", p.id, event.title, { text: event.text, choice: event.ways.length > 0, good: event.ways.length > 0 || /^(cards|go|job)/.test(effect) });
  if (event.ways.length) push(g, { t: "fate", pid: p.id, deck, event: index });
  else effectOf(g, p, event, event.code, rnd);
}

/** Одна из дорог события: сразу один эффект, два подряд или как повезёт. */
function effectOf(g: Game, p: Player, event: Pick<GameEvent, "title" | "text">, code: string, rnd: Rng) {
  const risk = /^\?(\d+) (.+) ~ (.+)$/.exec(code);
  if (risk) {
    const lucky = rnd() * 100 < Number(risk[1]);
    log(g, "note", p.id, lucky ? `${p.name}: повезло!` : `${p.name}: не повезло`, { good: lucky }, 1600);
    return effectOf(g, p, event, risk[lucky ? 2 : 3], rnd);
  }
  for (const one of code.split("&")) applyEffect(g, p, event, one, rnd);
}

function applyEffect(g: Game, p: Player, event: Pick<GameEvent, "title" | "text">, code: string, rnd: Rng) {
  const go = /^go:(\w+)$/.exec(code);
  if (go) return moveTo(g, p, go[1] === "start" ? boardOf(g).home : nextOfKind(g, p.at, go[1]), rnd);
  const { effect, value } = readCode(code);
  const mine = ownedBy(g, p.id);
  const told = event.title;
  const bonus = (sum: number) => {
    p.clean += sum;
    book(g, p, sum, told);
  };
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
        book(g, x, -sum, told, p.id, true);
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
    case "cards":
      giveCard(g, p, rnd);
      giveCard(g, p, rnd);
      break;
    case "card":
      giveCard(g, p, rnd);
      break;
    case "sell":
      push(g, { t: "selloff", pid: p.id });
      break;
    case "gift": {
      const cell = any(freePoints(g), rnd);
      g.assets[cell].owner = p.id;
      count(p, "buy");
      log(g, "gift", p.id, `${p.name} получает точку даром`, { cells: [cell] });
      break;
    }
    case "seize": {
      const [cell] = traded(g, p.id).sort((a, b) => priceOf(g, a) - priceOf(g, b));
      const sum = tens(priceOf(g, cell) / 2);
      g.assets[cell].owner = null;
      p.clean += sum;
      book(g, p, sum, `${told} Город забирает: ${CELLS[cell].name}`);
      log(g, "sell", p.id, `Город забирает: ${CELLS[cell].name}`, { cell, amount: sum });
      break;
    }
    case "swap": {
      const mineLoose = traded(g, p.id);
      const foes = others(g, p.id).filter((x) => !x.broke && traded(g, x.id).length);
      const foe = any(foes, rnd);
      const [a, b] = [any(mineLoose, rnd), any(traded(g, foe.id), rnd)];
      g.assets[a].owner = foe.id;
      g.assets[b].owner = p.id;
      log(g, "deal", p.id, `${CELLS[b].name} теперь у игрока ${p.name}, ${CELLS[a].name} у игрока ${foe.name}`, { to: foe.id, cells: [a, b] }, 3600);
      break;
    }
    case "launder": {
      const sum = Math.min(value, p.dirty);
      p.dirty -= sum;
      p.clean += sum;
      p.stats.washed += sum;
      count(p, "wash", sum);
      note(p, `Отмыто ${money(sum)}`, event.title);
      break;
    }
    case "half": {
      const lost = tens(p.dirty / 2);
      p.dirty -= lost;
      book(g, p, -lost, told, null, true);
      break;
    }
    case "tax": {
      const lost = tens((p.clean * value) / 100);
      p.clean -= lost;
      book(g, p, -lost, told, null, true);
      break;
    }
    case "point-":
      push(g, { t: "pay", pid: p.id, to: null, amount: value * mine.length, why: event.title, about: event.text });
      break;
    case "point+":
      bonus(value * mine.length);
      break;
    case "up":
      build(g, p, { [any(buildable(g, p), rnd)]: 1 }, 0);
      break;
    case "down": {
      const cell = any(mine.filter((c) => g.assets[c].level > 0), rnd);
      g.assets[cell].level--;
      log(g, "sell", p.id, `${CELLS[cell].name}: на этаж меньше`, { cell, amount: 0 });
      break;
    }
    case "job":
      push(g, { t: "job", pid: p.id, job: draw(g, "jobs", JOBS.length, rnd) });
      break;
    case "debt-":
      p.debt = Math.max(0, p.debt - value);
      break;
    case "drop": {
      const card = any(p.cards, rnd);
      p.cards.splice(p.cards.indexOf(card), 1);
      note(p, `Отдана подлянка «${CARDS[card].title}»`, event.title);
      break;
    }
    case "taxi":
      push(g, { t: "taxi", pid: p.id });
      break;
    case "safe":
      for (const x of others(g, p.id)) if (!letsPass(g, x.id, p.id)) g.passes.push({ from: x.id, to: p.id, until: g.round + 1 });
      break;
    case "close": {
      const cell = richCell(g, p, "close");
      g.closed[cell] = g.turnNo + g.players.length * CLOSED_FOR;
      log(g, "card", null, `${CELLS[cell].name}: закрыто на круг`, { card: "close", victim: ownerOf(g, cell), cell });
      break;
    }
    case "wreck": {
      const cell = richCell(g, p, "wreck");
      g.assets[cell].level--;
      log(g, "card", null, `${CELLS[cell].name} теряет этаж`, { card: "wreck", victim: ownerOf(g, cell), cell });
      break;
    }
    case "rob": {
      const rich = richest(g, p.id);
      const sum = Math.min(value, rich.clean);
      rich.clean -= sum;
      p.clean += sum;
      book(g, rich, -sum, told, p.id, true);
      book(g, p, sum, told, rich.id);
      log(g, "note", p.id, `${rich.name} отдаёт деньги игроку ${p.name}`, {}, 1800);
      break;
    }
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

const RANKS: [string, number][] = [["2", 2], ["3", 3], ["4", 4], ["5", 5], ["6", 6], ["7", 7], ["8", 8], ["9", 9], ["10", 10], ["В", 2], ["Д", 3], ["К", 4], ["Т", 11]];
const freshDeck = (rnd: Rng): PlayingCard[] => shuffle(["♠", "♥", "♣", "♦"].flatMap((suit) => RANKS.map(([rank, value]) => ({ rank, suit, value }))), rnd);
/** Цифры цифрами, валет 2, дама 3, король 4, туз 11. Два туза сразу: тоже очко. */
export const total = (cards: PlayingCard[]) => (cards.length === 2 && cards.every((c) => c.rank === "Т") ? 21 : cards.reduce((n, c) => n + c.value, 0));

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

/** За точку играют только головой: ни удачи, ни скорости. */
const FOR_POINT: DuelGame[] = ["guess", "stash", "order"];
/** Сколько раз подряд надо обыграть хозяина и сколько платит тот, кто не смог. */
export const STEAL_WINS = 2;
export const STEAL_FEE = 200;
/** Игру выбирает тот, на кого напали, если на кону его точка. */
export const chooserOf = (d: { a: number; b: number; reason: Reason }) => (d.reason.kind === "steal" ? d.b : d.a);

function startDuel(g: Game, a: number, b: number, reason: Reason, rnd: Rng) {
  // одна игра на голову, одна на удачу: есть из чего выбрать. Монетки нет: в ней второй только смотрит. Игр на скорость нет: в них выигрывает возраст
  const skill: DuelGame[] = ["guess", "stash", "order", "rps"];
  const luck: DuelGame[] = ["dice", "ochko", "safes"];
  const options = reason.kind === "steal" ? shuffle(FOR_POINT, rnd).slice(0, 2) : [any(skill, rnd), any(luck, rnd)];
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
  openContest(g, d, [d.a, d.b], rnd);
}

/** Тайник: куда прячут. */
export const STASH: Record<string, string> = { stove: "в печке", bed: "под матрасом", fish: "в аквариуме" };
/** Сейфы: сколько их и сколько из них с сиреной. */
export const SAFES = 8;
export const SIRENS = 2;
/** Шанс, что следующий сейф завоет, если n уже вскрыты. */
export const siren = (n: number) => SIRENS / (SAFES - n);

function openContest(g: Game, f: Duel | Brawl, ids: number[], rnd: Rng) {
  if (f.game === "guess") f.quiz = draw(g, "quiz", QUIZ.length, rnd);
  if (f.game === "order") {
    f.quiz = draw(g, "order", ORDERS.length, rnd);
    const right = ORDERS[f.quiz].items.map((_, i) => i);
    const mix = shuffle(right, rnd);
    // готовый ответ на экране не показываем
    f.mix = mix.some((x, i) => x !== i) ? mix : [...right.slice(1), 0];
  }
  if (f.game === "safes") f.loot = Object.fromEntries(ids.map((id) => [id, { sum: 0, n: 0, done: false }]));
}
const isContest = (game: string | null): game is Contest => game === "guess" || game === "order" || game === "safes";
/** Числа с разрядами, а годы слитно. */
const figure = (n: number, q: Question) => (/^В каком году/.test(q.text) ? String(n) : n.toLocaleString("ru-RU").replace(/\s/g, " "));

/** Чем кончился раунд: кто лучше всех и что написать на планшете. null, пока отвечают. */
function contestResult(f: Duel | Brawl, ids: number[]): { best: number[]; text: string; data: Log["data"] } | null {
  if (f.game === "guess") {
    if (!ids.every((id) => f.picks[id])) return null;
    const q = QUIZ[f.quiz!];
    const off = (id: number) => Math.abs(Number(f.picks[id]) - q.answer);
    const least = Math.min(...ids.map(off));
    return { best: ids.filter((id) => off(id) === least), text: `правильный ответ ${figure(q.answer, q)}`, data: { ask: q.text, scores: Object.fromEntries(ids.map((id) => [id, figure(Number(f.picks[id]), q)])) } };
  }
  if (f.game === "order") {
    if (!ids.every((id) => f.picks[id])) return null;
    const q = ORDERS[f.quiz!];
    const off = (id: number) => mistakes(f.picks[id].split("").map(Number));
    const least = Math.min(...ids.map(off));
    return { best: ids.filter((id) => off(id) === least), text: least ? "ошибок меньше" : "всё на своих местах", data: { ask: `Верно так: ${q.items.join(", ")}`, scores: Object.fromEntries(ids.map((id) => [id, off(id) ? `ошибок: ${off(id)}` : "без ошибок"])) } };
  }
  if (f.game === "safes") {
    if (!f.loot || !ids.every((id) => f.loot![id].done)) return null;
    const most = Math.max(...ids.map((id) => f.loot![id].sum));
    return { best: ids.filter((id) => f.loot![id].sum === most), text: most ? `в мешке ${money(most)}` : "сирена у всех", data: { scores: Object.fromEntries(ids.map((id) => [id, f.loot![id].sum ? money(f.loot![id].sum) : "сирена"])) } };
  }
  return null;
}

/** Ответ в одной из новых игр. false, если так ответить нельзя. */
function contestAct(f: Duel | Brawl, p: Player, action: Action, id: string, rnd: Rng): boolean {
  if (f.game === "guess") {
    const q = QUIZ[f.quiz!];
    const n = Number(action.v);
    if (action.a !== "guess" || !Number.isSafeInteger(n) || n < q.min || n > q.max) return false;
    f.picks[p.id] = String(n);
    return true;
  }
  if (f.game === "order") {
    const at = action.v;
    const size = f.mix!.length;
    if (action.a !== "order" || !Array.isArray(at) || at.length !== size || !at.every((x) => Number.isInteger(x) && x >= 0 && x < size) || new Set(at).size !== size) return false;
    // телефон называет места в перемешанном списке, верного порядка он не знает
    f.picks[p.id] = at.map((x: number) => f.mix![x]).join("");
    return true;
  }
  const mine = f.loot?.[p.id];
  if (!mine || mine.done) return false;
  if (id === "stop" && mine.n) mine.done = true;
  else if (id === "open") {
    if (rnd() < siren(mine.n)) Object.assign(mine, { sum: 0, n: mine.n + 1, done: true });
    else {
      mine.n++;
      mine.sum += 50 + 10 * Math.floor(rnd() * 21);
      if (mine.n === SAFES - SIRENS) mine.done = true;
    }
  } else return false;
  return true;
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
  if (d.game === "stash" && [a, b].every((id) => d.picks[id]?.includes(">"))) {
    const [[hidA, seekA], [hidB, seekB]] = [a, b].map((id) => d.picks[id].split(">"));
    const [found, lost] = [seekA === hidB, seekB === hidA];
    const data = { scores: { [a]: STASH[hidA], [b]: STASH[hidB] } };
    if (found === lost) return again(found ? "Нашли друг у друга. Перепрятывают" : "Никто ничего не нашёл. Перепрятывают", data);
    return endDuel(g, d, found ? a : b, `тайник был ${STASH[found ? hidB : hidA]}`, data, rnd);
  }
  if (isContest(d.game)) {
    const end = contestResult(d, [a, b]);
    if (!end) return;
    const { best, text, data } = end;
    if (best.length > 1) return again(`Поровну, ${text}. Ещё раз`, data);
    return endDuel(g, d, best[0], text, data, rnd);
  }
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
    if (winner !== d.a) push(g, { t: "pay", rent: true, pid: d.a, to: d.b, amount: reason.amount * 2, why: "Разборка проиграна: дань вдвое", about: `${CELLS[reason.cell].name}. Платить отказались, а разборка не удалась` });
  } else if (winner === d.a) {
    g.assets[reason.cell].owner = d.a;
    w.stats.rat += 3;
    g.betrayals.push({ pid: d.a, victim: d.b, score: priceOf(g, reason.cell), text: `${w.name} отжимает точку «${CELLS[reason.cell].sign}» у игрока ${loser.name}` });
    log(g, "steal", d.a, `${CELLS[reason.cell].name} меняет хозяина`, { cell: reason.cell, from: d.b });
  } else push(g, { t: "pay", pid: d.a, to: d.b, amount: STEAL_FEE, why: "Точку отжать не вышло", about: "Хозяин отбился. Это ему за беспокойство" });
  void rnd;
}

function startBrawl(g: Game, rnd: Rng) {
  const game = any(["guess", "order", "safes", "guess", "order", "safes", "dice", "ochko", "coin"] as const, rnd);
  let pot = 200;
  for (const p of g.players) {
    // взнос с тех, у кого есть; остальных пускают из жалости
    if (spend(p, 100, "clean") || spend(p, 100, "mix")) {
      pot += 100;
      book(g, p, -100, "Взнос в общую заварушку", null, true);
    }
  }
  const names = { dice: "Кости: у кого больше", ochko: "«Очко»: кто ближе к 21", coin: "Монетка: ошибся и вылетел", guess: "На глаз: чей ответ ближе", order: "По порядку: у кого меньше ошибок", safes: "Сейфы: у кого мешок тяжелее" };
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
  openContest(g, f, f.alive, rnd);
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
  const end = isContest(f.game) ? contestResult(f, f.alive) : null;
  if (end) {
    left = end.best;
    text = end.text[0].toUpperCase() + end.text.slice(1);
    data = end.data;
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

/** Все, кто может сесть за стол. */
const gamblers = (g: Game) => g.players.filter(affordBet);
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
  // десятая часть проигрышей падает в джекпот, поэтому он растёт за счёт стола, а не из воздуха
  for (const x of results) if (x.back < x.stake) g.jackpot += Math.round((x.stake - x.back) * JACK.share);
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
    if (x.back > x.stake || x.jack) count(p, "casino");
  }
  promenade(g);
  f.stage = "again";
  f.plays++;
  return results;
}
/** Хозяин Променада кормится с каждой игры. */
function promenade(g: Game) {
  const boss = g.players.find((p) => hasPerk(g, p.id, 6));
  if (boss) {
    boss.dirty += 150;
    book(g, boss, 150, `Весь район твой: ${DISTRICTS[perkAt(g, 6)].name}`);
  }
}

function openTable(g: Game, f: Casino, game: CasinoGame) {
  Object.assign(f, { game, stage: "bet", bets: {}, out: [], hands: {}, deck: [], level: 0, gone: {}, picks: {}, until: deadline(g, 90) });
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
    f.until = deadline(g, 45);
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
    f.until = deadline(g, 90);
    finishCards(g, f);
  } else rideLift(g, f, rnd);
}

/** Двадцать одно на первых двух картах: за такое отдают джекпот. */
export const natural = (cards: PlayingCard[]) => cards.length === 2 && total(cards) === 21;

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
  f.until = deadline(g, 45);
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
const stealable = (g: Game, id: number) => Object.keys(g.assets).map(Number).filter((c) => g.assets[c].owner !== null && g.assets[c].owner !== id && loose(g, c) && (g.guard[g.assets[c].owner!] ?? 0) < g.turnNo && ownedBy(g, g.assets[c].owner!).length > 1);
const openable = (g: Game, id: number, what: "steal" | "close" | "wreck") =>
  what === "steal" ? stealable(g, id) : Object.keys(g.assets).map(Number).filter((c) => g.assets[c].owner !== null && g.assets[c].owner !== id && (what === "wreck" ? g.assets[c].level > 0 : !shut(g, c)));
/** На кого можно направить это действие. */
const targetsFor = (g: Game, p: Player, what: TargetFor | "swap" | "tires", cell?: number) =>
  others(g, p.id).filter((x) => !x.broke && (what !== "swap" || x.at !== p.at) && (what !== "blame" || x.id !== ownerOf(g, cell!)) && (what !== "tires" || !x.flat));
const sideText = (g: Game, s: Side) => [...s.cells.map((c) => CELLS[c].name), ...(s.money ? [`${money(s.money)} чистыми`] : []), ...(s.pass ? [`Проход без дани: ${PASS_FOR} круга`] : [])];

/** Что даст сделка игроку me: по ценам и по районам. Обе стороны видят одно и то же, спорить проще. */
export function dealFacts(g: Game, me: number, foe: number, get: Side, lose: Side): { text: string; good: boolean }[] {
  const sum = (s: Side) => s.cells.reduce((n, c) => n + priceOf(g, c), 0) + s.money;
  const after = (c: number) => (get.cells.includes(c) ? me : lose.cells.includes(c) ? foe : ownerOf(g, c));
  const facts = [{ text: `По ценам: получаешь на ${money(sum(get))}, отдаёшь на ${money(sum(lose))}`, good: sum(get) >= sum(lose) }];
  const touched = new Set([...get.cells, ...lose.cells].map((c) => CELLS[c].district));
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

/** Сколько Дон возьмёт сейчас и сколько вернёт чистыми. */
export const donDeal = (p: Player) => {
  const dirty = tens(Math.floor((p.dirty * DON.share) / 10) * 10);
  return { dirty, clean: tens(dirty * (1 - DON.fee)) };
};

function affairsOf(g: Game, p: Player): Option[] {
  const list: Option[] = [];
  const partner = others(g, p.id).some((x) => !x.broke);
  if (canBuild(g, p)) list.push({ id: "build", label: "Строить", sub: "Две точки района: по этажу. Весь район: до трёх", tone: "main" });
  if (partner && (traded(g, p.id).length || others(g, p.id).some((x) => traded(g, x.id).length))) list.push({ id: "deal", label: "Сделка", sub: "Точки, деньги или проход без дани" });
  const { dirty, clean } = donDeal(p);
  if (!p.don && dirty >= DON.from * DON.share) list.push({ id: "don", label: "Отмыть через Дона", sub: `${money(dirty)} грязных станут ${money(clean)} чистыми. Раз за ход`, tone: "dirty" });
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
  mom: "Тайно. Убежит домой, и без зарплаты",
  signs: "Тайно. В свой ход пойдёт назад",
  snatch: "Тайно. Его случайная подлянка станет твоей",
  tires: "Тайно. В свой ход бросит один кубик",
  close: "Тайно. Точка целый круг без дани",
  wreck: "Тайно. Минус один этаж",
  pig: `Тайно. Ляжет на его пути, наступит чужой: ${money(PIG)} тебе`,
};

/** Сколько вывесок могут обгадить голуби. */
const signsOf = (g: Game, id: number) => ownedBy(g, id).length;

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
    else if (card === "mom") pick = who(card, foes.filter((x) => x.at !== boardOf(g).home), (x) => `Стоит: ${CELLS[x.at].name}`);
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
      acts.push({
        id: "dice", label: "Подкрутить кубики", sub: `Сам решишь, сколько выпадет. Поймают 1 раз из 4: ${money(CHEAT_FINE)}`, tone: "dirty",
        pick: { title: "Сколько выпадет?", options: Array.from({ length: p.flat ? 6 : 11 }, (_, i) => i + (p.flat ? 1 : 2)).map((n): Option => {
          const cell = routeOf(g, p, n, p.lost).path[n - 1];
          return { id: String(n), label: `${n}: ${CELLS[cell].name}`, sub: cellNote(g, p, cell) };
        }) },
      });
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
      turn.loaded = Number(on);
      note(p, `Кубики с грузиком: выпадет ${on}`, "Бросай и делай честное лицо");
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
  if ((card === "mom" && victim.at === boardOf(g).home) || (card === "signs" && victim.lost) || (card === "birds" && !signsOf(g, victim.id))) return false;
  if ((card === "fake" && victim.clean < 100) || (card === "credit" && !canOwe(victim)) || (card === "snatch" && !victim.cards.length)) return false;
  if (card === "pig") {
    // на пути жертвы, в нескольких шагах впереди
    const ahead = walk(g, victim.at, TOWN.cells.length).path.filter((at, i, all) => i > 1 && CELLS[at].kind === "point" && g.pigs[at] === undefined && all.indexOf(at) === i);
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
      g.betrayals.push({ pid: by.id, victim: victim.id, score: 200 + buildCost(g, x.cell!, g.assets[x.cell!].level), text: `${by.name} подпиливает балку в точке «${CELLS[x.cell!].sign}» игрока ${victim.name}` });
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
      log(g, "card", null, `Кто-то перевернул указатели. ${victim.name} пойдёт назад`, { card: "signs", victim: victim.id });
      break;
    case "mom":
      victim.at = boardOf(g).home;
      log(g, "swap", null, `Мама зовёт есть суп: ${victim.name} бежит домой`, { card: "mom", victim: victim.id, places: { [victim.id]: victim.at } });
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
const noGrit = (p: Player) => (p.grit > 0 ? "" : ". Отказ уже потрачен, новый дадут с зарплатой");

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
  if (f.t === "brawl") return `${common}.${f.tries}.${stepIn(f, pid)}`;
  if (f.t === "duel" && f.stage !== "pick") return `${common}.${f.stage}${f.wins}-${f.tries}.${stepIn(f, pid)}`;
  return `${g.turnNo}.${g.step}`;
}

/** Который по счёту ответ внутри одной игры: карта, сейф или половина тайника. */
const stepIn = (f: Duel | Brawl, pid: number) => (f.hands[pid]?.cards.length ?? 0) + (f.loot?.[pid]?.n ?? 0) + (f.picks[pid] ? 1 : 0);
/** Кто уже доиграл этот раунд. */
export const readyIn = (f: Duel | Brawl): number[] =>
  f.game === "safes" ? Object.keys(f.loot ?? {}).map(Number).filter((id) => f.loot![id].done) : f.game === "stash" ? Object.keys(f.picks).map(Number).filter((id) => f.picks[id].includes(">")) : f.game === "dice" ? Object.keys(f.rolls).map(Number) : f.game === "ochko" ? Object.keys(f.hands).map(Number).filter((id) => f.hands[id].done) : Object.keys(f.picks).map(Number);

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
      return { kind: "roll", key, title: "Твой ход", text: p.lost ? "Указатели перевернули: этот ход идёшь назад" : p.flat ? "Шины проколоты: сегодня один кубик" : f.loaded ? `Кубики с грузиком: выпадет ${f.loaded}. Делай честное лицо` : alleyAt(p.at) >= 0 ? "Ты на развилке: пойдёшь переулком" : g.isles && p.at === ISLES.home ? `Дон показывает на остров «${ISLE_NAMES[g.isles.guide]}»` : "Два кубика, и куда вынесет", wait: "бросает кубики", affairs: affairsOf(g, p).length > 0 };
    case "selloff":
      if (f.pid !== pid) return null;
      return { kind: "cells", key, title: "Какую точку продаёшь?", text: "Платят полторы цены чистыми. Отказаться нельзя", back: false, wait: "продаёт точку", cells: traded(g, pid).map((c) => cellChoice(g, c, `Получишь ${money(tens(priceOf(g, c) * 1.5))}`)) };
    case "fate": {
      if (f.pid !== pid) return null;
      const event = LISTS[f.deck][f.event];
      return choice(event.title, waysFor(g, p, event).map(({ id, label, sub }, i) => ({ id, label, sub: g.isles && sub === "На старт, за зарплатой" ? "На площадь, за отметкой" : sub, tone: i ? undefined : ("main" as const) })), "решает, как быть", event.text);
    }
    case "guide":
      if (f.pid !== pid) return null;
      return choice("Куда повернуть Дона?", ISLE_NAMES.map((name, isle): Option => {
        const list = cellsOf(isle).filter((c) => CELLS[c].kind === "point").map((c) => ownerOf(g, c));
        const [mine, free] = [list.filter((o) => o === pid).length, list.filter((o) => o === null).length];
        return { id: String(isle), label: name, sub: `Твоих точек: ${mine}, чужих: ${list.length - mine - free}, свободных: ${free}` };
      }), "поворачивает золотого Дона", "Следующий, кто уйдёт с площади, поедет туда. Если никто не опередит, это ты");
    case "taxi":
      if (f.pid !== pid) return null;
      return { kind: "cells", key, title: "Куда едем?", text: "Приедешь и сразу сможешь купить", back: false, wait: "объясняет дорогу таксисту", cells: freePoints(g).map((c) => cellChoice(g, c, money(priceNow(g, p, c)))) };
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
      return choice("Поручение Дона", f.open[pid].map((id) => ({ id, label: missionText(g, id).text, sub: `Награда ${money(rewardOf(g, id))} ${id === "trick" || id === "sneak" ? "грязными" : "чистыми"}, с каждым кругом растёт` })), "выбирает поручение", "Выбери одно. Вслух не читай");
    case "fresh": {
      const cards = f.open[pid];
      if (!cards) return null;
      const [card] = cards;
      return { ...choice(cards.length > 1 ? (cards.length > 2 ? "Три подлянки" : "Две подлянки") : CARDS[card].title, [{ id: "ok", label: "Спрятать", tone: "main" }], "прячет что-то в карман", cards.map((c) => (cards.length > 1 ? `${CARDS[c].title}. ${CARDS[c].text}` : `Новая подлянка. ${CARDS[c].text}`)).join(" ")), cards } as Prompt;
    }
    case "target": {
      if (f.pid !== pid) return null;
      const [title, wait] = TARGET_WORDS[f.what];
      const sub = () => (f.what === "mate" ? `Шанс станет ${chanceNow(g, p, f.job!, true)}%` : undefined);
      return choice(title, [...targetsFor(g, p, f.what, f.cell).map((x) => ({ id: String(x.id), label: x.name, sub: sub(), tone: f.what === "mate" ? ("main" as const) : ("danger" as const) })), { id: "back", label: "Передумать", tone: "quiet" }], wait);
    }
    case "crew": {
      const job = JOBS[f.job];
      if (f.stage === "ask") {
        if (f.mate !== pid) return null;
        return choice(`${pl(g, f.pid).name} зовёт на дело`, [
          { id: "yes", label: "Я в доле", sub: `Шанс ${chanceNow(g, pl(g, f.pid), f.job, true)}%. Добыча ${money(job.win)} на двоих, провал: ${money(job.lose)} на двоих`, tone: "main" },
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
      return { kind: "pay", key, title: f.why, text: [f.about?.replace(/\.$/, ""), f.to === "each" ? "Делят все остальные поровну" : f.secret !== undefined ? "Получит тот, кто подложил" : f.to === null ? "Деньги уходят из игры" : `Получает ${to}`].filter(Boolean).join(". "), amount: f.amount, to, clean: p.clean >= f.amount, dirty: p.dirty >= f.amount, mix: p.clean < f.amount && p.dirty < f.amount, wait: "платит" };
    }
    case "note":
      if (f.pid !== pid) return null;
      return choice(f.title, [{ id: "ok", label: f.wait ? "Понятно" : "Спрятать", tone: "main" }], f.wait ?? "прячет что-то в карман", f.text);
    case "duel":
      return duelPrompt(g, f, p, key, choice);
    case "brawl": {
      if (!f.alive.includes(pid)) return null;
      if (f.game === "dice") return f.rolls[pid] ? null : { kind: "throw", key, title: "Заварушка: кидай!", text: `Банк ${money(f.pot)}`, wait: "кидает кости" };
      if (isContest(f.game)) return contestPrompt(f, pid, key, `Заварушка. Банк ${money(f.pot)}`);
      if (f.game === "coin") return f.picks[pid] ? null : choice("Орёл или решка?", [{ id: "heads", label: "Орёл" }, { id: "tails", label: "Решка" }], "гадает", `Ошибся и вылетел. Банк ${money(f.pot)}`);
      const hand = f.hands[pid];
      return hand.done ? null : { kind: "cards", key, title: "Заварушка: «очко»", hand: hand.cards, total: total(hand.cards), wait: "берёт карту" };
    }
    case "casino":
      return casinoPrompt(g, f, p, key, choice);
    case "races": {
      if (f.stage === "bet") {
        if (pid in f.bets || f.out.includes(pid) || !raceBettors(g).some((x) => x.id === pid)) return null;
        return { kind: "bet", key, title: "На кого ставишь?", text: "Шансы у всех равные. Выиграешь: получишь чистыми", until: f.until, wait: "ставит на лошадь", stakes: stakesFor(p), spots: f.field.map((h, i) => ({ id: String(i), label: HORSES[h].name, sub: `Дорожка ${i + 1}, выигрыш ×${times(HORSE_PAYS)}` })), pot: money(p.dirty), pass: "Не ставлю" };
      }
      const bet = f.bets[pid];
      if (!bet || f.picks[pid]) return null;
      const mine = Number(bet.on);
      const place = f.order.indexOf(mine) + 1;
      const fee = raceFee(bet.stake);
      const rival = rivalOf(f, mine);
      return choice(`${horseOf(f, mine)} ${place === 1 ? "впереди!" : `идёт ${["", "", "второй", "третьей", "последней"][place]}`}`, [
        { id: "hold", label: "Держу билет", sub: `Придёт первой: ${money(bet.stake * HORSE_PAYS)}`, tone: "main" },
        { id: "sell", label: `Продать билет за ${money(ticketPrice(f, pid))}`, sub: "Деньги сразу, гонка без тебя" },
        ...(funds(p) >= fee ? [
          { id: "whip", label: `Морковка за ${money(fee)}`, sub: "Твоя лошадь бодрее на треть" },
          { id: "banana", label: `Банан за ${money(fee)}`, sub: `Под ноги: ${horseOf(f, rival)}`, tone: "danger" as const },
        ] : []),
      ], "решает на повороте", `Шанс теперь ${f.chances[mine]}%`, f.until);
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
        { id: "go", label: "Пойти одному", sub: `Шанс ${chanceNow(g, p, f.job)}%: ${money(lootNow(p, f.job))} грязными. Сорвётся: минус ${money(job.lose)}${job.raid ? " и облава" : ""}`, tone: "danger" },
        ...(!f.alone && targetsFor(g, p, "mate").length ? [{ id: "crew", label: "Позвать в долю", sub: `Шанс ${chanceNow(g, p, f.job, true)}%, но мешок потом делить`, tone: "main" as const }] : []),
        { id: "pass", label: "Мимо", tone: "quiet" },
      ], "решается на крупное дело", job.text);
    }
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
  stash: ["Тайник", "Спрячь своё, найди чужое"],
  guess: ["На глаз", "Вопрос с числом: чей ответ ближе"],
  order: ["По порядку", "Расставь четыре: меньше ошибок"],
  safes: ["Сейфы", "Вскрывай, пока не завыло"],
};

function contestPrompt(f: Duel | Brawl, pid: number, key: string, text: string): Prompt | null {
  if (f.game === "guess") {
    const q = QUIZ[f.quiz!];
    return f.picks[pid] ? null : { kind: "guess", key, title: q.text, text: `${text}. Чей ответ ближе, тот и выиграл`, min: q.min, max: q.max, step: q.step, wait: "прикидывает на глаз" };
  }
  if (f.game === "order") {
    const q = ORDERS[f.quiz!];
    return f.picks[pid] ? null : { kind: "order", key, title: q.title, text: `${text}. Нажимай по очереди. У кого меньше ошибок, тот и выиграл`, items: f.mix!.map((i) => q.items[i]), wait: "расставляет по порядку" };
  }
  const mine = f.loot?.[pid];
  if (!mine || mine.done) return null;
  const left = SAFES - mine.n;
  return {
    kind: "choice", key, title: mine.n ? `В мешке ${money(mine.sum)}` : "Сейфы", wait: "вскрывает сейфы",
    text: `${text}. ${mine.n ? "Завоет сирена, и мешок пустой" : "Чей мешок тяжелее, тот и выиграл"}`,
    options: [
      { id: "open", label: mine.n ? "Вскрыть ещё" : "Вскрыть сейф", sub: `С сиреной ${SIRENS} из ${left}`, tone: "danger" },
      ...(mine.n ? [{ id: "stop", label: "Хватит", sub: "Мешок твой, ждём остальных", tone: "main" as const }] : []),
    ],
  };
}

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
    case "guess":
    case "order":
    case "safes":
      return contestPrompt(d, p.id, key, against);
    case "stash": {
      const pick = d.picks[p.id];
      if (pick?.includes(">")) return null;
      const places = Object.entries(STASH).map(([id, where]): Option => ({ id, label: where[0].toUpperCase() + where.slice(1) }));
      return pick ? choice(`Где тайник у игрока ${foe}?`, places, "ищет чужой тайник", `${against}. Найдёшь только ты: победа`) : choice("Где спрячешь своё?", places, "прячет своё", `${against}. Потом поищешь чужое`);
    }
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

const JACK_TEXT: Partial<Record<CasinoGame, string>> = { roulette: "на зеро его делит весь стол", dice: "на 1 и 1 или 6 и 6 его делит весь стол", ochko: "сразу 21 на двух картах, и он твой" };
const stakesFor = (p: Player) => [100, 300, 1000].filter((x) => funds(p) >= x);

function casinoPrompt(g: Game, f: Casino, p: Player, key: string, choice: Choice): Prompt | null {
  const wait = "в казино";
  const host = f.pid === p.id;
  if (f.stage === "door") {
    if (!host) return null;
    return choice(CELLS[CASINO].name, [
      ...(gamblers(g).length > 0 ? [{ id: "play", label: "За стол!", sub: "Ставить могут все, не только ты", tone: "main" as const }] : []),
      { id: "pass", label: "Мимо", tone: "quiet" },
    ], wait, "Крупье улыбается всем одинаково");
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
const QUIET = new Set(["turn", "affairs", "build", "shark", "job", "buy", "note"]);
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
    job: { game, title, text, pay: ERRAND * wageNow(g, p) },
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
  if (game === "change") return value === 1 ? ERRAND : value === 0 ? 10 : null;
  // сейф: с какой попытки подошёл код; пятая значит, что не подошёл
  const n = Number(value);
  return !Number.isInteger(n) || n < 1 || n > 5 ? null : n > 4 ? 10 : ERRAND;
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
    pay *= wageNow(g, p);
    p.dirty += pay;
    book(g, p, pay, "Подработка");
    count(p, "errand");
    p.idle.note = `Подработка: +${money(pay)} грязными`;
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
    errand(g, p.id, { key, a: "errand", v: 1 + Math.floor(rnd() * 5) });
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
  if (prompt.kind === "cells" && !(id === "back" && prompt.back) && !prompt.cells.some((c) => String(c.id) === id)) return false;
  if (prompt.kind === "pay" && action.a === "choose" && !prompt.extra?.some((o) => o.id === id)) return false;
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
      const count = p.flat ? 1 : 2;
      let dice = Array.from({ length: count }, () => die(rnd));
      const honest = !f.loaded;
      if (f.loaded) {
        const first = Math.max(1, f.loaded - 6);
        const a = first + Math.floor(rnd() * (Math.min(6, f.loaded - 1) - first + 1));
        dice = count === 1 ? [f.loaded] : [a, f.loaded - a];
      }
      const back = p.lost;
      p.flat = p.lost = false;
      f.stage = "end";
      delete f.loaded;
      log(g, "roll", p.id, `${p.name}: ${dice.join(" и ")}`, { dice, power: Math.min(1, Math.max(0, Number(action.v) || 0)) });
      if (honest && dice.length > 1 && dice[0] === dice[1]) {
        p.dirty += DOUBLE;
        book(g, p, DOUBLE, "Дубль на кубиках");
        log(g, "triple", p.id, `Дубль! ${p.name} подбирает ${money(DOUBLE)}`, { amount: DOUBLE });
      }
      // штраф ложится под клетку: сперва дойти, потом разбираться
      if (!honest && rnd() < 0.25) {
        push(g, { t: "pay", pid: p.id, to: "each", amount: CHEAT_FINE, why: "Поймали с подкрученными кубиками", about: "Каждому поровну" });
        log(g, "caught", p.id, `${p.name} кидает кубики с грузиком. И все это видят`, { what: "dice" });
      }
      if (back) log(g, "note", p.id, `Указатели врут: ${p.name} идёт назад`, { tell: true }, 1600);
      go(g, p, dice.reduce((n, x) => n + x, 0), rnd, back);
      return true;
    }
    case "selloff": {
      const cell = Number(id);
      const sum = tens(priceOf(g, cell) * 1.5);
      pop(g);
      g.assets[cell].owner = null;
      p.clean += sum;
      book(g, p, sum, `Продано по предложению, от которого не отказываются: ${CELLS[cell].name}`);
      log(g, "sell", p.id, `${p.name} продаёт: ${CELLS[cell].name}, ${money(sum)}`, { cell, amount: sum });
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
    case "fate": {
      const event = LISTS[f.deck][f.event];
      const way = event.ways[Number(id)];
      pop(g);
      log(g, "note", p.id, `${p.name}: ${way.label[0].toLowerCase()}${way.label.slice(1)}`, {}, 1300);
      effectOf(g, p, event, way.code, rnd);
      return true;
    }
    case "guide":
      pop(g);
      g.isles!.guide = Number(id);
      log(g, "guide", p.id, `${p.name} поворачивает Дона: ${ISLE_NAMES[g.isles!.guide]}`, { isle: g.isles!.guide }, 2000);
      return true;
    case "taxi":
      pop(g);
      moveTo(g, p, Number(id), rnd);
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
    case "affairs":
      pop(g);
      if (id === "deal") push(g, { t: "dealmake", pid: p.id });
      else if (id === "build") push(g, { t: "build", pid: p.id });
      else if (id === "repay") push(g, { t: "repay", pid: p.id });
      else if (id === "don") {
        const { dirty, clean } = donDeal(p);
        p.don = true;
        p.dirty -= dirty;
        p.clean += clean;
        p.stats.washed += clean;
        count(p, "wash", clean);
        book(g, p, clean - dirty, `Дон отмыл ${money(dirty)}: его доля`);
        log(g, "note", p.id, `${p.name} целует Дону руку`, {}, 1200);
      }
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
        push(g, { t: "auction", cell: f.cell, bid: base - 100, by: null, out: [], until: deadline(g, 60) });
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
        f.until = deadline(g, 45);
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
        settleBill(g, p, { rent: true, to, amount: f.amount, why }, source);
        if (canTake(g, p, f.cell)) push(g, { t: "takeover", pid: p.id, cell: f.cell });
        return true;
      }
      if (action.a !== "choose") return false;
      pop(g);
      if (id === "pay") push(g, { t: "pay", rent: true, pid: p.id, to, amount: f.amount, why });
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
      else if (isContest(f.game)) {
        if (!contestAct(f, p, action, id, rnd)) return false;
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
        spend(p, raceFee(bet.stake), "mix");
        book(g, p, -raceFee(bet.stake), move === "banana" ? "Скачки: банан под копыта" : "Скачки: морковка своей лошади");
      }
      if (move === "banana") p.stats.rat++;
      return true;
    }
    case "council":
      return placeBet(g, p, f, prompt, action, "Конверт для Семейного совета");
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
      const chance = chanceNow(g, p, f.job);
      const win = rnd() * 100 < chance;
      count(p, "job");
      log(g, "job", p.id, win ? job.yes : job.no, { win, title: job.title, chance }, 4200);
      if (win) {
        p.dirty += lootNow(p, f.job);
        book(g, p, lootNow(p, f.job), `Дело выгорело: ${job.title}`);
      } else {
        if (job.raid) raid(g, p, "Сухарев уже ждал за углом.");
        push(g, { t: "pay", pid: p.id, to: null, amount: job.lose, why: `Провал: ${job.title}`, about: job.no });
      }
      return true;
    }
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
        log(g, "job", p.id, `${p.name} честно зарабатывает. Непривычно`, { win: true, title: "Подработка", small: true }, 2200);
      } else if (rnd() < 0.2) {
        p.clean += 700;
        book(g, p, 700, "Выигрышный билет");
        log(g, "job", p.id, "Билет в чужом пальто оказался выигрышным", { win: true, title: "Повезло" }, 3200);
      } else log(g, "job", p.id, "Не повезло. Зато подышали воздухом", { win: false, title: "Не повезло", small: true }, 2200);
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
function settleBill(g: Game, p: Player, bill: { rent?: boolean; to: number | "each" | null; secret?: number; amount: number; why: string; about?: string; debt?: boolean }, source: Source) {
  spend(p, bill.amount, source);
  if (bill.secret !== undefined) {
    pl(g, bill.secret).dirty += bill.amount;
    book(g, pl(g, bill.secret), bill.amount, "Свинья сработала", p.id);
  }
  receive(g, bill.to, p.id, bill.amount, bill.why, bill.rent);
  book(g, p, -bill.amount, bill.about ? `${bill.why}. ${bill.about}` : bill.why, typeof bill.to === "number" ? bill.to : null);
  if (typeof bill.to === "number" && bill.rent) count(pl(g, bill.to), "tribute", bill.amount);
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
  push(g, { t: "pay", rent: true, pid: victim.id, to, amount: rent.amount, why: `Дань за другого: ${CELLS[rent.cell].name}`, about: "На тебя перевели стрелки: платишь ты, а гостил не ты" });
  return true;
}

/** Дело вдвоём: шанс выше, провал пополам, а добычу делят вслепую. */
function runCrew(g: Game, a: number, b: number, jobId: number, rnd: Rng) {
  const job = JOBS[jobId];
  const chance = chanceNow(g, pl(g, a), jobId, true);
  const win = rnd() * 100 < chance;
  const names = `${pl(g, a).name} и ${pl(g, b).name}`;
  for (const id of [a, b]) {
    count(pl(g, id), "job");
    count(pl(g, id), "crew");
  }
  log(g, "job", a, win ? job.yes : job.no, { win, title: `${names}: ${job.title}`, chance, mate: b }, 4200);
  if (win) return push(g, { t: "crew", pid: a, mate: b, job: jobId, stage: "split", picks: {} });
  for (const id of [b, a]) push(g, { t: "pay", pid: id, to: null, amount: Math.round(job.lose / 2), why: `Провал: ${job.title}`, about: job.no });
  if (job.raid) raid(g, pl(g, a), "Сухарев уже ждал за углом.");
}
function splitBag(g: Game, f: Extract<Frame, { t: "crew" }>) {
  pop(g);
  const amount = JOBS[f.job].win;
  const [a, b] = [pl(g, f.pid), pl(g, f.mate)];
  const greedy = [a, b].filter((p) => f.picks[p.id] === "grab");
  const data = { a: a.id, b: b.id, picks: f.picks };
  if (!greedy.length) {
    a.dirty += amount / 2;
    b.dirty += amount / 2;
    book(g, a, amount / 2, "Половина мешка с дела");
    book(g, b, amount / 2, "Половина мешка с дела");
    return log(g, "split", null, "Честность: мешок делят поровну", data);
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
      d.until = deadline(g, 60);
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
    case "guess":
    case "order":
    case "safes":
      if (!contestAct(d, p, action, id, rnd)) return false;
      break;
    case "stash":
      if (!(id in STASH)) return false;
      d.picks[p.id] = d.picks[p.id] ? `${d.picks[p.id]}>${id}` : id;
      break;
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
      else pop(g);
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
  book(g, p, -lost, "Пропало из заначки", null, true);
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
/** Цена вмешательства: в среднем она не окупается, выгодно оно только вовремя (см. тесты). */
export const raceFee = (stake: number) => tens(stake * 0.17);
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
  const weights = order.map((_, lane) => TURN[order.indexOf(lane)]);
  const all = weights.reduce((n, x) => n + x, 0);
  return weights.map((x) => (x / all) * 100);
}
const exact = (f: Races) => halfChances(f.order);
/** Банан летит под самого опасного соперника. */
const rivalOf = (f: Races, mine: number) => exact(f).map((x, i) => [i === mine ? -1 : x, i]).sort((a, b) => b[0] - a[0])[0][1];
const ticketPrice = (f: Races, pid: number) => {
  const { stake, on } = f.bets[pid];
  return Math.max(10, tens((stake * HORSE_PAYS * exact(f)[Number(on)] * TICKET) / 100));
};

const horseOf = (f: Races, lane: number) => HORSES[f.field[lane]].name;
/** Ставки открыты: на забег выходят четыре случайные лошади из двадцати. */
function openRaces(g: Game, rnd: Rng) {
  push(g, { t: "races", field: shuffle(HORSES.map((_, i) => i), rnd).slice(0, 4), stage: "bet", bets: {}, out: [], until: deadline(g, 90), order: [], chances: [], picks: {} });
}

/** Первая половина: кто впереди на повороте. */
function startRace(g: Game, f: Races, rnd: Rng) {
  if (!Object.keys(f.bets).length) {
    pop(g);
    log(g, "note", null, "Никто не поставил. Лошади расходятся по домам", {}, 1600);
    return;
  }
  // победить может любая из четырёх с шансом 25 %; кто впереди на повороте, выигрывает чаще, но далеко не всегда
  const best = Math.floor(rnd() * 4);
  const at = pick(TURN, rnd);
  const rest = shuffle([0, 1, 2, 3].filter((i) => i !== best), rnd);
  f.order = [...rest.slice(0, at), best, ...rest.slice(at)];
  f.chances = halfChances(f.order).map(Math.round);
  f.stage = "half";
  log(g, "race", null, `На повороте впереди ${horseOf(f, f.order[0])}`, { stage: "half", field: f.field, order: f.order, bets: openBets(f.bets) }, 6000);
  f.until = deadline(g, 75);
}

/** Что приключилось во второй половине: чаще всего с тем, кто был впереди и не выиграл. Победителю тоже достаётся. */
function mishapsOf(order: number[], winner: number, rnd: Rng): Mishap[] {
  const kinds = shuffle(Object.keys(MISHAPS) as MishapKind[], rnd);
  const losers = order.filter((x) => x !== winner);
  const first = losers[0] === order[0] && rnd() < 0.7 ? losers[0] : any(losers, rnd);
  const list: Mishap[] = rnd() < 0.85 ? [{ lane: first, kind: kinds.pop()! }] : [];
  if (rnd() < 0.25) list.push({ lane: winner, kind: any(kinds.filter((k) => !MISHAPS[k].out), rnd) ?? "tail" });
  else if (list.length && rnd() < 0.35) list.push({ lane: any(losers.filter((x) => x !== first), rnd), kind: kinds.pop()! });
  return shuffle(list, rnd);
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
  const mishaps = mishapsOf(f.order, winner, rnd);
  const out = mishaps.filter((m) => MISHAPS[m.kind].out).map((m) => m.lane);
  const rest = shuffle([0, 1, 2, 3].filter((i) => i !== winner && !out.includes(i)), rnd);
  const order = [winner, ...rest, ...out];
  const results: BetResult[] = Object.entries(f.bets).map(([id, bet]) => {
    const pid = Number(id);
    const sold = f.picks[pid] === "sell";
    const back = sold ? ticketPrice(f, pid) : Number(bet.on) === winner ? Math.round(bet.stake * HORSE_PAYS) : 0;
    if (!sold && back) {
      cashOut(g, pl(g, pid), bet, back, "Скачки: твоя лошадь первая, выигрыш чистыми", "Скачки: ставка вернулась");
      count(pl(g, pid), "horse");
    }
    return { pid, stake: bet.stake, on: bet.on, back };
  });
  promenade(g);
  const shared = { field: f.field, bets: openBets(f.bets) };
  mishaps.forEach((m, i) => log(g, "race", null, MISHAPS[m.kind].text.replace("{h}", horseOf(f, m.lane)), { stage: "mishap", ...shared, from: f.order, ...m, gone: mishaps.slice(0, i) }, 4200));
  log(g, "race", null, `${horseOf(f, winner)} приходит к финишу раньше всех`, { stage: "finish", ...shared, from: f.order, order, tricks, results, mishaps }, 7600);
}

/** Ставки для журнала, который видят все: сколько в них грязных, знает только хозяин. */
function openBets(bets: Bets): Bets {
  return Object.fromEntries(Object.entries(bets).map(([pid, b]) => [pid, { stake: b.stake, on: b.on }]));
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
