import type { MapStyle } from "./hill";
import type { CardKind, LawId, MishapKind, MissionId, NewsId, PieceId } from "./content";

export type Mode = "fast" | "long";
export type Source = "clean" | "dirty" | "mix";
/** Игры, где скорость не важна. guess: чей ответ ближе; order: расставить по порядку; safes: вскрывай, пока не завыло. */
export type Contest = "guess" | "order" | "safes";
export type DuelGame = "dice" | "ochko" | "rps" | "coin" | "stash" | Contest;
/** Сейфы одного игрока: сколько набрал, сколько вскрыл. */
export type Loot = { sum: number; n: number; done: boolean };
export type CasinoGame = "roulette" | "dice" | "ochko" | "lift";
/** Итог одной ставки за общим столом. */
export type BetResult = { pid: number; stake: number; on: string; back: number; /** доля джекпота */ jack?: number };
/** dirty — сколько в ставке было грязных: не выиграл, они такими и вернутся */
export type Bets = Record<number, { stake: number; on: string; dirty?: number }>;
/** Закон на голосовании; район нужен только гуляниям. */
export type Law = { id: LawId; district: number };
/** Что сделать с билетом на повороте. */
/** Что приключилось с лошадью на дорожке lane. */
export type Mishap = { lane: number; kind: MishapKind };
export type RaceMove = "hold" | "sell" | "whip" | "banana";
export type PlayingCard = { rank: string; suit: string; value: number };

export type Player = {
  id: number;
  name: string;
  tok: string;
  j?: string;
  piece: PieceId;
  bot: boolean;
  clean: number;
  dirty: number;
  debt: number;
  at: number;
  laps: number;
  /** острова: сколько отметок на площади с прошлой зарплаты */
  stamps?: number;
  broke: boolean;
  cards: CardKind[];
  /** подлянки, о которых игроку ещё не сказали */
  fresh: CardKind[];
  /** тайное поручение Дона: видит только владелец */
  mission: { id: MissionId; from: number; goal: number; /** сколько ушло на переулки: вернут вместе с наградой */ spent?: number } | null;
  /** сколько раз ещё можно отказаться платить: один отказ на круг */
  grit: number;
  /** Дон уже отмывал ему в этом ходу */
  don: boolean;
  /** проколотые шины: следующий бросок одним кубиком */
  flat: boolean;
  /** подменили указатели: следующий ход пойдёт назад */
  lost: boolean;
  /** последняя доигранная раздача: чтобы человек увидел свои карты и чем кончилось */
  shown: Shown | null;
  /** что вытащили из заначки, пока хозяин не знает; due — с какого хода он может хватиться */
  thefts: { by: number; amount: number; due: number }[];
  /** тайные дела между своими ходами: одно крысиное и одна покупка. n растёт с каждым: второе нажатие не засчитается */
  sly: { n: number; used: boolean; bought: boolean; notes: Note[]; /** счётчик записок */ told?: number };
  /** чем занят, пока ходят другие: одно дело между своими ходами. n растёт с каждым делом: второе нажатие не засчитается */
  idle: { n: number; free: boolean; job: number; /** своя точка, где ждут ребята */ trap: number | null; note: string };
  /** счётчики для поручений */
  done: Record<string, number>;
  /** сколько нашли при последней облаве: единственный раз, когда грязные видны всем */
  /** последние приходы и расходы, видит только сам игрок */
  book: Entry[];
  raided: number | null;
  stats: { borrowed: number; rat: number; duels: number; broke: number; washed: number };
};

export type Asset = { owner: number | null; level: number };
/** pass — уступка: три круга не брать дань со второй стороны. */
export type Side = { cells: number[]; money: number; pass?: boolean };
/** Уговор о бесплатном проходе: from не берёт дань с to до конца круга until. */
export type Pass = { from: number; to: number; until: number };

/** Карты на столе глазами одного игрока. verdict: wait — его рука сыграна, остальные ещё играют. */
export type Shown = { n: number; title: string; cards: PlayingCard[]; total: number; foes: { name: string; cards: PlayingCard[]; total: number }[]; verdict: "wait" | "win" | "lose" | "draw"; text: string };

/** Строчка в личной книжке: сколько пришло или ушло, за что, от кого или кому. */
export type Entry = { n: number; sum: number; why: string; who: number | null; round: number; /** забрали без спроса */ hit?: boolean };

export type Reason = { kind: "rent"; cell: number; amount: number } | { kind: "steal"; cell: number } | { kind: "shake"; amount: number };

export type Hands = Record<number, { cards: PlayingCard[]; done: boolean }>;

export type Note = { n?: number; title: string; text: string };

/** Подлянка, заказанная тайком или вне своего хода. Случится в начале хода с номером due или позже. */
export type Plot = { by: number; card: CardKind | "caught"; due: number; victim?: number; cell?: number; amount?: number };

/** Что можно провернуть с телефона, не показывая это столу. pick — второй шаг: на кого или где. */
export type SlyAct = { id: string; label: string; sub: string; tone?: "dirty" | "danger" | "black" | "main"; pick?: { title: string; options?: Option[]; cells?: CellChoice[] } };
export type Sly = { key: string; acts: SlyAct[]; planned: string[]; notes: Note[] };

/** n — номер вопроса: по нему отличают свежий ответ от старого. */
export type Frame = { n?: number } & (
  | { t: "turn"; pid: number; stage: "start" | "end"; collected?: boolean; /** кубики с грузиком: сколько на них выпадет */ loaded?: number }
  | { t: "selloff"; pid: number }
  | { t: "fate"; pid: number; /** событие с выбором: из какой колоды и какое */ deck: "events" | "alleys"; event: number }
  | { t: "taxi"; pid: number }
  | { t: "guide"; pid: number }
  | { t: "council"; laws: [Law, Law]; bets: Bets; out: number[]; until: number }
  | { t: "takeover"; pid: number; cell: number }
  | { t: "target"; pid: number; what: TargetFor; cell?: number; amount?: number; job?: number }
  | { t: "robbed"; pid: number; amount: number; by: number[] }
  | { t: "crew"; pid: number; mate: number; job: number; stage: "ask" | "split"; picks: Record<number, "share" | "grab"> }
  | { t: "mission"; open: Record<number, MissionId[]> }
  | { t: "fresh"; open: Record<number, CardKind[]> }
  | { t: "shaken"; pid: number; from: number; amount: number }
  | { t: "affairs"; pid: number }
  | { t: "dealmake"; pid: number; /** вторая сторона попросила больше: с этого продолжаем торг */ draft?: { to: number; give: Side; take: Side }; /** сколько раз уже просили добавить */ asked?: number }
  | { t: "dealwait"; from: number; to: number; give: Side; take: Side; asked?: number }
  | { t: "build"; pid: number }
  | { t: "buy"; pid: number; cell: number }
  | { t: "auction"; cell: number; bid: number; by: number | null; out: number[]; until: number }
  | { t: "rent"; pid: number; cell: number; amount: number }
  | { t: "pay"; /** дань: хозяину придёт чистыми */ rent?: boolean; pid: number; to: number | "each" | null; /** кто получит тайком, например за свинью */ secret?: number; amount: number; why: string; /** из-за чего это случилось, если по названию не понять */ about?: string; selling?: boolean; /** платёж гасит долг ростовщику */ debt?: boolean }
  | { t: "note"; pid: number; title: string; text: string; /** что видит стол вместо «прячет что-то в карман» */ wait?: string }
  | {
      t: "duel";
      a: number;
      b: number;
      reason: Reason;
      stage: "pick" | "bet" | "play";
      options: DuelGame[];
      game: DuelGame | null;
      bets: Record<number, number>;
      until: number;
      tries: number;
      rolls: Record<number, [number, number]>;
      picks: Record<number, string>;
      hands: Hands;
      deck: PlayingCard[];
      /** сколько раз подряд нападающий уже выиграл, когда на кону точка */
      wins: number;
      /** вопрос для «На глаз» */
      /** номер вопроса «На глаз» или задачи «По порядку» */
      quiz?: number;
      /** «По порядку»: как перемешаны вещи на телефонах */
      mix?: number[];
      loot?: Record<number, Loot>;
    }
  | { t: "brawl"; game: "dice" | "ochko" | "coin" | Contest; quiz?: number; mix?: number[]; loot?: Record<number, Loot>; pot: number; alive: number[]; rolls: Record<number, [number, number]>; picks: Record<number, string>; hands: Hands; deck: PlayingCard[]; tries: number }
  | {
      /** общий стол: ставят все, кто хочет; pid — кто привёл */
      t: "casino";
      pid: number;
      stage: "door" | "game" | "bet" | "throw" | "play" | "again";
      game: CasinoGame | null;
      bets: Bets;
      out: number[];
      until: number;
      plays: number;
      hands: Hands;
      deck: PlayingCard[];
      /** этаж лифта */
      level: number;
      /** кто вышел из лифта и на каком этаже */
      gone: Record<number, number>;
      picks: Record<number, "up" | "exit">;
      /** кто бросает за весь стол: самая большая ставка */
      by?: number;
    }
  | { t: "races"; /** четыре лошади из двадцати; ставят на номер дорожки */ field: number[]; stage: "bet" | "half"; bets: Bets; out: number[]; until: number; /** порядок на повороте, первый впереди */ order: number[]; /** шанс каждой лошади после поворота, % */ chances: number[]; picks: Record<number, RaceMove> }
  | { t: "shark"; pid: number }
  | { t: "repay"; pid: number }
  | { t: "job"; pid: number; job: number; /** уже звал и получил отказ */ alone?: boolean }
  | { t: "fbi"; pid: number; bribe: number }
  | { t: "odd"; pid: number; boss: number | null; job: number }
);

export type TargetFor = "blame" | "mate";

/** Запись для планшета: что показать и сколько это длится. */
export type Log = { n: number; kind: string; at: number; ms: number; pid: number | null; text: string; data: Record<string, unknown> };

export type Award = { title: string; pid: number | null; text: string };
export type Result = { ranking: { pid: number; worth: number; clean: number; property: number; debt: number; dirty: number }[]; awards: Award[] };

export type Game = {
  v: number;
  code: string;
  host: string;
  session: string;
  /** ключ запечатанной копии: уходит только на телефоны */
  key: string;
  phase: "lobby" | "play" | "final";
  mode: Mode;
  players: Player[];
  assets: Record<number, Asset>;
  /** цены точек: в каждой партии раздаются заново */
  prices: Record<number, number>;
  /** кто с кого не берёт дань по уговору */
  passes: Pass[];
  round: number;
  turnNo: number;
  /** время игры без пауз, мс */
  elapsed: number;
  lastTick: number;
  lastRound: boolean;
  /** до этого момента планшет показывает анимации */
  busy: number;
  stack: Frame[];
  /** растёт с каждым сделанным ходом: ответ на старый вопрос не засчитывается */
  step: number;
  log: Log[];
  logN: number;
  deck: { events: number[]; alleys: number[]; jobs: number[]; quiz: number[]; order: number[] };
  /** городская новость: меняет правила на два круга */
  news: { id: NewsId; district: number } | null;
  /** подложенные свиньи: клетка → чья */
  pigs: Record<number, number>;
  /** заказанные тайком подлянки, ещё не случившиеся */
  plots: Plot[];
  /** закрытые точки: клетка → номер хода, до которого закрыта */
  closed: Record<number, number>;
  /** чьи точки сейчас не отжать: недавно уже пробовали. Игрок и ход, до которого он в покое */
  guard: Record<number, number>;
  /** доска и её вид: кольцо и склон — один город, их меняют посреди партии; острова — другая доска */
  style?: MapStyle;
  /** острова: куда показывает золотой Дон, над каким островом дирижабль с казино, насколько накалился вулкан */
  isles?: { guide: number; ship: number; lava: number };
  /** версия карты: партии со старой переезжают в upgrade */
  map: number;
  /** общий джекпот казино */
  jackpot: number;
  /** до какого круга действует нынешняя новость или закон совета */
  hold: number;
  betrayals: { pid: number; victim: number; score: number; text: string }[];
  result: Result | null;
  banned: string[];
  claim?: Claim | null;
  settled?: string[];
  /** партию сохранили и ушли: часы стоят, пока планшет не нажмёт «Играем» */
  parked?: boolean;
  /** снимки начала последних ходов для отмены ошибки */
  saved: string[];
  touched: number;
};

export type Claim = { id: number; tok: string; c: string; at: number };
export type Rng = () => number;
export type Action = { a: string; v?: unknown };

export type Option = { id: string; label: string; sub?: string; tone?: "main" | "quiet" | "danger" | "dirty" | "black" };
export type CellChoice = { id: number; name: string; sub: string; district: number };
/** rents — дань на каждом уровне, начиная с нынешнего; costs — цена каждого следующего этажа, и она растёт. */
export type Lot = { id: number; name: string; district: number; level: number; max: number; costs: number[]; rents: number[] };

type Base = { key: string; title: string; text?: string; until?: number; wait: string };
/** Один вопрос телефону. Всё, что в нём есть, видит только тот, кому он задан. */
export type Prompt = Base &
  (
    | { kind: "roll"; affairs: boolean }
    | { kind: "build"; lots: Lot[]; clean: number }
    | { kind: "bet"; stakes: number[]; spots: Option[]; pot: string; /** подпись отказа */ pass?: string }
    | { kind: "throw"; label?: string }
    | { kind: "choice"; options: Option[]; /** подлянки, которые только что достались: телефон рисует их картами */ cards?: CardKind[] }
    | { kind: "cells"; cells: CellChoice[]; back: boolean }
    | { kind: "pay"; /** из чего сложилась сумма */ parts?: { name: string; sum: string }[]; amount: number; to: string; clean: boolean; dirty: boolean; mix: boolean; extra?: Option[] }
    | { kind: "deal"; partners: { id: number; name: string; clean: number; cells: CellChoice[] }[]; mine: CellChoice[]; clean: number; /** прошлое предложение, если просили добавить */ draft?: { to: number; give: Side; take: Side } }
    | { kind: "offer"; from: string; /** что достанется тому, кого спрашивают */ get: string[]; /** и что он отдаст */ lose: string[]; ok: boolean; /** что изменится, если согласиться */ facts: { text: string; good: boolean }[]; /** можно ли попросить добавить */ more: boolean }
    | { kind: "cards"; hand: PlayingCard[]; total: number; dealer?: PlayingCard[]; /** сколько доплатить, чтобы удвоить ставку */ double?: number }
    | { kind: "rps" }
    | { kind: "guess"; min: number; max: number; step: number }
    | { kind: "order"; items: string[] }
  );

export type ErrandGame = "safe" | "change" | "cups";
/** Дела, пока ходят другие: их можно не замечать, партия никого не ждёт. Видит только сам игрок. */
export type Errands = { key: string; free: boolean; job: { game: ErrandGame; title: string; text: string; pay: number }; spots: CellChoice[]; trap: string | null; lots: Lot[]; clean: number; note: string };
