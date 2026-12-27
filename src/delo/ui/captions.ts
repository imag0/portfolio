import { CELLS } from "../board";
import { CARDS, HORSES, type CardKind } from "../content";
import { DUEL_NAMES, SPOT_NAMES, money } from "../engine";
import type { BetResult, DuelGame, Log } from "../types";
import type { PublicView } from "../view";
import type { Sound } from "./sound";

/** Что написать крупно, пока планшет показывает запись, и что при этом сыграть. */
export type Caption = { title: string; sub?: string; amount?: string; tone?: "good" | "bad"; paper?: boolean; badge?: string; /** подпись не с начала, а к развязке: иначе она выдаст итог */ after?: number };

const JOB_TONE = (win: unknown): Caption["tone"] => (win ? "good" : "bad");

export function captionFor(log: Log, view: PublicView): Caption | null {
  const d = log.data;
  const name = (id: unknown) => view.players.find((p) => p.id === id)?.name ?? "";
  switch (log.kind) {
    case "turn":
      return { title: log.text };
    case "roll": {
      return { title: (d.dice as number[]).join(" "), sub: (d.dice as number[]).length > 1 ? `${name(log.pid)}: ход на сумму двух любых` : `${name(log.pid)}: шины проколоты, кубик один`, after: 0.5 };
    }
    case "event":
      return { title: log.text, sub: String(d.text), paper: true, tone: d.good ? "good" : "bad" };
    case "news":
      return { title: log.text, sub: String(d.text), paper: true, badge: `${d.short}, два круга` };
    case "gift":
      return { title: log.text, sub: (d.cells as number[]).map((c) => CELLS[c].name).join(", "), tone: "good" };
    case "mission":
      return { title: `${name(log.pid)} выполняет поручение Дона`, sub: log.text, amount: `+${money(Number(d.amount))}`, tone: "good" };
    case "triple":
      return { title: log.text, amount: `+${money(Number(d.amount))}`, tone: "good" };
    case "pig":
      return d.put ? { title: log.text, sub: "Кто из чужих наступит, платит $250", tone: "bad" } : { title: log.text, amount: "−$250", tone: "bad" };
    case "lap":
      return { title: `${name(log.pid)}: круг пройден`, sub: d.washed ? `Зарплата ${money(Number(d.salary))}, отмыто ${money(Number(d.washed))}` : "Зарплата чистыми", amount: `+${money(Number(d.salary) + Number(d.washed))}`, tone: "good" };
    case "buy":
      return { title: log.text, amount: money(Number(d.amount)), tone: "good" };
    case "build":
      return { title: log.text, sub: Number(d.levels) > 1 ? `Этажей: ${d.levels}` : `Уровень ${d.level}`, amount: d.amount ? money(Number(d.amount)) : undefined, tone: "good" };
    case "toll":
      return { title: log.text, sub: `Платит тем, чьи точки объезжает: ${(d.tolls as { to: number; sum: number }[]).map((t) => `${name(t.to)} ${money(t.sum)}`).join(", ")}`, amount: money(Number(d.amount)) };
    case "ambush":
      return { title: log.text, sub: "Двойная дань. Ребята стояли тут не просто так", amount: money(Number(d.amount)), tone: "bad", after: 0.2 };
    case "caught":
      return { title: log.text, tone: "bad" };
    case "swap":
      return { title: log.text, sub: CARDS[(d.card as CardKind) ?? "swap"].title, tone: "bad" };
    case "split":
      return { title: log.text, amount: money(Number(d.amount)), tone: log.pid === null && Object.values(d.picks as object).every((x) => x === "share") ? "good" : "bad", after: 0.5 };
    case "lift":
      return { title: log.text, sub: d.results ? tally(d.results as BetResult[], name) : undefined, tone: d.crash ? "bad" : undefined, after: d.crash ? 0.45 : 0 };
    case "steal":
      return { title: log.text, sub: `Теперь здесь хозяйничает ${name(log.pid)}`, tone: "bad" };
    case "pay":
      return { title: `${name(log.pid)} платит. ${typeof d.to === "number" ? `Получает ${name(d.to)}` : d.to === "each" ? "Получают все остальные" : "Деньги уходят из игры"}`, sub: d.why ? `За что: ${String(d.why).replace(/^Дань: /, "дань, ")}` : undefined, amount: money(Number(d.amount)), tone: "bad" };
    case "loan":
      return d.collect ? { title: log.text, tone: "bad" } : { title: `${name(log.pid)} занимает у дяди Процента`, amount: money(Number(d.amount)), tone: "bad" };
    case "raid":
      return { title: "Облава!", sub: log.text, amount: d.amount ? `−${money(Number(d.amount))}` : undefined, tone: "bad" };
    case "duel": {
      const reason = d.reason as { kind: string; amount?: number; cell?: number };
      return { title: `${name(d.a)} против ${name(d.b)}`, sub: reason.kind === "rent" ? `Спорят из-за дани ${money(reason.amount!)}` : reason.kind === "steal" ? `${name(d.b)} защищает точку: ${CELLS[reason.cell!].name}` : `Спорят из-за долга ${money(reason.amount!)}, которого не было` };
    }
    case "duelwin":
      return { title: log.text, tone: "good", after: 0.55 };
    case "step":
      return { title: log.text, after: d.game === "arm" ? 0 : 0.5 };
    case "brawl":
      return { title: log.text, sub: String(d.text), amount: money(Number(d.pot)) };
    case "roulette":
      return { title: log.text, sub: tally(d.results as BetResult[], name), after: 0.74 };
    case "casino":
      return { title: log.text, sub: tally(d.results as BetResult[], name), after: 0.5 };
    case "race":
      if (d.stage === "half") return { title: log.text, sub: "Телефоны в руки: билет ещё можно спасти", after: 0.86 };
      return { title: log.text, sub: tally(d.results as BetResult[], name), tone: (d.results as BetResult[]).some((r) => r.back > r.stake) ? "good" : undefined, after: 0.72 };
    case "van":
      return { title: log.text, sub: Number(d.share) >= 95 ? "Чисто, как по учебнику" : Number(d.share) < 50 ? "Замок обиделся, половина денег порвалась" : `Унесли ${d.share}% из ${money(Number(d.cash))}`, amount: `+${money(Number(d.amount))}`, tone: "good", after: 0.15 };
    case "council":
      return { title: log.text, sub: "Две бумаги, один закон. Кто больше занесёт, тот и прав" };
    case "law": {
      const laws = d.laws as { title: string; text: string }[];
      return { title: laws[Number(d.won)].title, sub: d.tie ? `Поровну. Дон подбросил монетку. ${laws[Number(d.won)].text}` : laws[Number(d.won)].text, tone: "good", after: 0.58 };
    }
    case "job":
      return { title: String(d.title), sub: log.text, amount: d.small ? undefined : `${d.win ? "+" : "−"}${money(Number(d.amount))}`, tone: JOB_TONE(d.win), after: d.small ? 0 : 0.35 };
    case "broke":
      return { title: log.text, sub: "Но из Семьи не выгоняют: есть мелкая работа", tone: "bad" };
    case "back":
    case "undo":
    case "deal":
    case "auction":
    case "ride":
    case "final":
      return { title: log.text, tone: log.kind === "back" || log.kind === "deal" ? "good" : undefined };
    case "card":
      return { title: log.text, sub: d.card === "roof" ? "Карта «Крыша» сгорает" : d.card ? CARDS[d.card as CardKind].title : undefined, tone: d.card === "roof" ? "good" : "bad" };
    case "sell":
      return { title: log.text };
    case "note":
      return log.ms >= 700 && log.text ? { title: log.text } : null;
    default:
      return null;
  }
}

/** «Ваня +$100, Оля −$300»: кто сколько унёс от стола. */
function tally(results: BetResult[], name: (id: unknown) => string) {
  const jack = results.some((r) => r.jack) ? "Джекпот! " : "";
  const line = (r: BetResult) => {
    const diff = r.back + (r.jack ?? 0) - r.stake;
    return `${name(r.pid)} ${diff ? `${diff > 0 ? "+" : "−"}${money(Math.abs(diff))}` : "при своих"}`;
  };
  return jack + results.map(line).join(", ");
}

export function soundFor(log: Log): Sound | null {
  const d = log.data;
  switch (log.kind) {
    case "roll":
      return "roll";
    case "gift":
      return "buy";
    case "news":
      return "event";
    case "mission":
      return "win";
    case "triple":
      return "rain";
    case "pig":
      return "oink";
    case "lap":
      return "rain";
    case "buy":
      return "buy";
    case "build":
      return "build";
    case "pay":
      return "pay";
    case "event":
      return d.good ? "event" : "bad";
    case "raid":
      return "siren";
    case "toll":
      return "coins";
    case "ambush":
      return "ambush";
    case "caught":
      return "caught";
    case "swap":
      return "whoosh";
    case "split":
      return "split";
    case "lift":
      return d.crash ? "crash" : "lift";
    case "card":
      return d.card === "roof" ? "umbrella" : d.card === "tires" ? "hiss" : d.card === "wreck" ? "crash" : "trick";
    case "roulette":
      return "roulette";
    case "race":
      return d.stage === "half" ? "gallop" : "race";
    case "van":
      return "rain";
    case "council":
      return "gavel";
    case "law":
      return "law";
    case "duel":
    case "brawl":
      return "duel";
    case "step":
    case "duelwin":
    case "casino":
      return d.game === "ochko" ? "cards" : d.game === "dice" ? "roll" : log.kind === "duelwin" ? "win" : "tick";
    case "job":
      return d.win ? "rain" : "bad";
    case "broke":
      return "broke";
    case "back":
    case "final":
      return "win";
    case "auction":
      return "gavel";
    case "loan":
      return "loan";
    case "deal":
      return "buy";
    case "steal":
      return "duel";
    case "note":
      return d.bid ? "bid" : null;
    default:
      return null;
  }
}

/** Крупная строка, пока ждут решения всего стола. */
export function sceneText(view: PublicView): { title: string; sub: string; until: number } | null {
  const s = view.scene;
  const name = (id: number | null) => view.players.find((p) => p.id === id)?.name ?? "";
  switch (s.t) {
    case "choose": {
      const sums = [...new Set(s.ways.filter((w) => !w.alley).map((w) => w.sum))].sort((a, b) => a - b);
      return { title: `${name(s.pid)} выбирает: ${sums.length > 1 ? `${sums.slice(0, -1).join(", ")} или ${sums.at(-1)}` : sums[0]}`, sub: s.ways.some((w) => w.alley) ? "Серые стрелки ведут через переулок. Советовать можно" : "Советовать можно. Верить советам не обязательно", until: 0 };
    }
    case "auction":
      return { title: s.by === null ? `Торг: ${CELLS[s.cell].name}` : `${name(s.by)} даёт ${money(s.bid)}`, sub: s.by === null ? `Начинаем с ${money(s.bid + 100)}` : `${CELLS[s.cell].name}. Кто больше?`, until: s.until };
    case "duel": {
      const versus = `${name(s.a)} против ${name(s.b)}`;
      if (s.stage === "pick") return { title: versus, sub: `${s.stake}. ${name(s.picker)} выбирает игру`, until: 0 };
      if (s.stage === "bet") return { title: `${versus}: ${s.name}`, sub: "Остальные ставят $100 на победителя", until: s.until };
      return { title: s.name, sub: s.game === "tap" ? "Пять секунд, кто больше натапает" : s.game === "quick" ? "Кто первым нажмёт по сигналу. Поторопился и проиграл" : s.game === "stop" ? "Останови стрелку ближе к центру" : s.stake, until: 0 };
    }
    case "brawl":
      return { title: "Общая заварушка", sub: `${DUEL_NAMES[s.game as DuelGame][0]}. Банк ${money(s.pot)}`, until: 0 };
    case "races":
      return s.stage === "bet"
        ? { title: "Делайте ставки", sub: "На повороте билет можно будет продать или помочь своей лошади", until: s.until }
        : { title: `На повороте: ${HORSES[s.order[0]].name}`, sub: "Продать билет, дать морковку или бросить банан", until: s.until };
    case "van":
      return { title: `${name(s.pid)} вскрывает фургон`, sub: `Внутри ${money(s.cash)}`, until: 0 };
    case "council":
      return { title: "Семейный совет", sub: s.laws.map((x) => `${x.title}: ${x.text.toLowerCase()}`).join(". Или "), until: s.until };
    case "casino": {
      if (s.stage === "door" || s.stage === "again") return null;
      if (s.stage === "game") return { title: `${name(s.pid)} зовёт всех за стол`, sub: "Выбирает, во что играть", until: 0 };
      if (s.stage === "bet") return { title: `${s.name}: делайте ставки`, sub: s.bets.length ? s.bets.map((b) => `${name(b.pid)} ${money(b.stake)}${SPOT_NAMES[b.on] ? ` на ${SPOT_NAMES[b.on]}` : ""}`).join(", ") : "Ставят все, каждый на своём телефоне", until: s.until };
      if (s.stage === "throw") return { title: `${name(s.by)} ${s.game === "dice" ? "кидает за весь стол" : "крутит колесо"}`, sub: "Кто больше поставил, тот и бросает", until: s.until };
      return s.game === "lift" ? { title: `Этаж ${s.level}: выигрыш ×${String(s.pays).replace(".", ",")}`, sub: `В кабине: ${s.inside.map(name).join(", ")}`, until: s.until } : { title: s.name, sub: Object.entries(s.totals).map(([id, n]) => `${name(Number(id))} ${n > 21 ? "перебор" : n}`).join(", ") || "Карты на руках, считают до 21", until: s.until };
    }
    case "pay":
      return { title: `${name(s.pid)} платит ${money(s.amount)}`, sub: [s.why, s.to === "всем" ? "Делят все остальные" : s.to && `Получает ${s.to}`].filter(Boolean).join(". "), until: 0 };
    default:
      return null;
  }
}
