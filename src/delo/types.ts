import type { CardKind, LawId, MissionId, NewsId, PieceId } from "./content";

export type Mode = "fast" | "long";
export type Source = "clean" | "dirty" | "mix";
export type DuelGame = "dice" | "ochko" | "rps" | "coin" | "stop" | "tap" | "quick";
export type CasinoGame = "roulette" | "dice" | "ochko" | "lift";
/** Итог одной ставки за общим столом. */
export type BetResult = { pid: number; stake: number; on: string; back: number; /** доля джекпота */ jack?: number };
/** dirty — сколько в ставке было грязных: не выиграл, они такими и вернутся */
export type Bets = Record<number, { stake: number; on: string; dirty?: number }>;
/** Закон на голосовании; район нужен только гуляниям. */
export type Law = { id: LawId; district: number };
/** Что сделать с билетом на повороте. */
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
  broke: boolean;
  cards: CardKind[];
  /** подлянки, о которых игроку ещё не сказали */
  fresh: CardKind[];
  /** тайное поручение Дона: видит только владелец */
  mission: { id: MissionId; from: number; goal: number } | null;
  /** сколько раз ещё можно отказаться платить: один отказ на круг */
  grit: number;
  /** шаг в сторону: один на круг */
  step: boolean;
  /** проколотые шины: следующий бросок одним кубиком */
  flat: boolean;
  /** подменили указатели: в следующий ход дорогу выбирает случай */
  lost: boolean;
  /** последняя доигранная раздача: чтобы человек увидел свои карты и чем кончилось */
  shown: Shown | null;
  /** что вытащили из заначки, пока хозяин не знает; due — с какого хода он может хватиться */
  thefts: { by: number; amount: number; due: number }[];
  /** тайные дела между своими ходами: одно крысиное и одна покупка. n растёт с каждым: второе нажатие не засчитается */
  sly: { n: number; used: boolean; bought: boolean; notes: Note[] };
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
export type Entry = { n: number; sum: number; why: string; who: number | null; round: number };

export type Reason = { kind: "rent"; cell: number; amount: number } | { kind: "steal"; cell: number } | { kind: "shake"; amount: number };

export type Hands = Record<number, { cards: PlayingCard[]; done: boolean }>;

export type Note = { title: string; text: string };

/** Подлянка, заказанная тайком или вне своего хода. Случится в начале хода с номером due или позже. */
export type Plot = { by: number; card: CardKind | "caught"; due: number; victim?: number; cell?: number; amount?: number };

/** Что можно провернуть с телефона, не показывая это столу. pick — второй шаг: на кого или где. */
export type SlyAct = { id: string; label: string; sub: string; tone?: "dirty" | "danger" | "black" | "main"; pick?: { title: string; options?: Option[]; cells?: CellChoice[] } };
export type Sly = { key: string; acts: SlyAct[]; planned: string[]; notes: Note[] };

/** n — номер вопроса: по нему отличают свежий ответ от старого. */
export type Frame = { n?: number } & (
  | { t: "turn"; pid: number; stage: "start" | "end"; collected?: boolean; /** кубики с грузиком */ loaded?: boolean }
  | { t: "choose"; pid: number; dice: number[]; loaded?: boolean }
  | { t: "van"; pid: number }
  | { t: "council"; laws: [Law, Law]; bets: Bets; out: number[]; until: number }
  | { t: "takeover"; pid: number; cell: number }
  | { t: "target"; pid: number; what: TargetFor; cell?: number; amount?: number; job?: number }
  | { t: "robbed"; pid: number; amount: number; by: number[] }
  | { t: "crew"; pid: number; mate: number; job: number; stage: "ask" | "split"; picks: Record<number, "share" | "grab"> }
  | { t: "mission"; open: Record<number, MissionId[]> }
  | { t: "fresh"; open: Record<number, CardKind[]> }
  | { t: "shaken"; pid: number; from: number; amount: number }
  | { t: "move"; pid: number; left: number; way?: number }
  | { t: "affairs"; pid: number }
  | { t: "dealmake"; pid: number; /** вторая сторона попросила больше: с этого продолжаем торг */ draft?: { to: number; give: Side; take: Side }; /** сколько раз уже просили добавить */ asked?: number }
  | { t: "dealwait"; from: number; to: number; give: Side; take: Side; asked?: number }
  | { t: "build"; pid: number }
  | { t: "buy"; pid: number; cell: number }
  | { t: "auction"; cell: number; bid: number; by: number | null; out: number[]; until: number }
  | { t: "rent"; pid: number; cell: number; amount: number }
  | { t: "pay"; pid: number; to: number | "each" | null; /** кто получит тайком, например за свинью */ secret?: number; amount: number; why: string; /** из-за чего это случилось, если по названию не понять */ about?: string; selling?: boolean; /** платёж гасит долг ростовщику */ debt?: boolean }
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
    }
  | { t: "brawl"; game: "dice" | "ochko" | "coin" | "tap" | "quick" | "stop"; pot: number; alive: number[]; rolls: Record<number, [number, number]>; picks: Record<number, string>; hands: Hands; deck: PlayingCard[]; tries: number }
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
  | { t: "races"; stage: "bet" | "half"; bets: Bets; out: number[]; until: number; /** порядок на повороте, первый впереди */ order: number[]; /** шанс каждой лошади после поворота, % */ chances: number[]; picks: Record<number, RaceMove> }
  | { t: "shark"; pid: number }
  | { t: "repay"; pid: number }
  | { t: "job"; pid: number; job: number; /** уже звал и получил отказ */ alone?: boolean }
  | { t: "ride"; pid: number; to: number }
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
  deck: { events: number[]; alleys: number[]; jobs: number[] };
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
  /** инкассаторский фургон: едет навстречу игрокам и копит деньги */
  van: { at: number; cash: number } | null;
  /** на каком ходу появится следующий */
  vanAt: number;
  /** общий джекпот казино */
  jackpot: number;
  /** до какого круга действует нынешняя новость или закон совета */
  hold: number;
  betrayals: { pid: number; victim: number; score: number; text: string }[];
  result: Result | null;
  banned: string[];
  claim?: Claim | null;
  settled?: string[];
  /** снимки начала последних ходов для отмены ошибки */
  saved: string[];
  touched: number;
};

export type Claim = { id: number; tok: string; c: string; at: number };
export type Rng = () => number;
export type Action = { a: string; v?: unknown };

export type Option = { id: string; label: string; sub?: string; tone?: "main" | "quiet" | "danger" | "dirty" | "black" };
export type CellChoice = { id: number; name: string; sub: string; district: number };
/** Куда можно прийти: прямо, на шаг в сторону за деньги или через переулок. */
export type Way = { id: string; via: "main" | "step" | "alley"; steps: number; cell: number; path: number[]; cost: number; tolls: { to: number; sum: number }[] };
export type WayChoice = { id: string; via: Way["via"]; steps: number; cell: number; district: number; name: string; sub: string; cost: number; tone?: Option["tone"] };
/** rents — дань на каждом уровне, начиная с нынешнего. */
export type Lot = { id: number; name: string; district: number; level: number; max: number; cost: number; rents: number[] };

type Base = { key: string; title: string; text?: string; until?: number; wait: string };
/** Один вопрос телефону. Всё, что в нём есть, видит только тот, кому он задан. */
export type Prompt = Base &
  (
    | { kind: "roll"; affairs: boolean }
    | { kind: "go"; at: number; ways: WayChoice[]; stepCost: number }
    | { kind: "build"; lots: Lot[]; clean: number }
    | { kind: "bet"; stakes: number[]; spots: Option[]; pot: string; /** подпись отказа */ pass?: string }
    | { kind: "throw"; label?: string }
    | { kind: "fork"; ways: { id: string; label: string; sub: string }[] }
    | { kind: "choice"; options: Option[] }
    | { kind: "cells"; cells: CellChoice[]; back: boolean }
    | { kind: "pay"; /** из чего сложилась сумма */ parts?: { name: string; sum: string }[]; amount: number; to: string; clean: boolean; dirty: boolean; mix: boolean; extra?: Option[] }
    | { kind: "deal"; partners: { id: number; name: string; clean: number; cells: CellChoice[] }[]; mine: CellChoice[]; clean: number; /** прошлое предложение, если просили добавить */ draft?: { to: number; give: Side; take: Side } }
    | { kind: "offer"; from: string; /** что достанется тому, кого спрашивают */ get: string[]; /** и что он отдаст */ lose: string[]; ok: boolean; /** что изменится, если согласиться */ facts: { text: string; good: boolean }[]; /** можно ли попросить добавить */ more: boolean }
    | { kind: "cards"; hand: PlayingCard[]; total: number; dealer?: PlayingCard[]; /** сколько доплатить, чтобы удвоить ставку */ double?: number }
    | { kind: "rps" }
    | { kind: "tap"; seconds: number }
    | { kind: "quick" }
    | { kind: "stop" }
  );

export type ErrandGame = "stop" | "quick" | "tap" | "cups";
/** Дела, пока ходят другие: их можно не замечать, партия никого не ждёт. Видит только сам игрок. */
export type Errands = { key: string; free: boolean; job: { game: ErrandGame; title: string; text: string; pay: number }; spots: CellChoice[]; trap: string | null; lots: Lot[]; clean: number; note: string };
