import { CELLS } from "../board";
import { HORSES } from "../content";
import { DUEL_NAMES, money } from "../engine";
import type { DuelGame, Log } from "../types";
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
      return { title: (d.dice as number[]).join(" "), sub: `${name(log.pid)}: ход на сумму двух любых`, after: 0.5 };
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
      return { title: log.text, sub: `Уровень ${d.level}`, tone: "good" };
    case "steal":
      return { title: log.text, sub: `Теперь здесь хозяйничает ${name(log.pid)}`, tone: "bad" };
    case "pay":
      return { title: log.text.replace(/ \$[\d ]+$/, ""), sub: typeof d.to === "number" ? `Получает ${name(d.to)}` : d.to === "each" ? "Получают все" : undefined, amount: money(Number(d.amount)), tone: "bad" };
    case "loan":
      return d.collect ? { title: log.text, tone: "bad" } : { title: `${name(log.pid)} занимает у дяди Процента`, amount: money(Number(d.amount)), tone: "bad" };
    case "raid":
      return { title: "Облава!", sub: log.text, amount: d.amount ? `−${money(Number(d.amount))}` : undefined, tone: "bad" };
    case "duel": {
      const reason = d.reason as { kind: string; amount?: number; cell?: number };
      return { title: `${name(d.a)} против ${name(d.b)}`, sub: reason.kind === "rent" ? `Спорят из-за дани ${money(reason.amount!)}` : reason.kind === "steal" ? `Спорят за точку: ${CELLS[reason.cell!].name}` : reason.kind === "shake" ? `Спорят из-за долга ${money(reason.amount!)}, которого не было` : "Не разойтись на тротуаре" };
    }
    case "duelwin":
      return { title: log.text, tone: "good", after: 0.55 };
    case "step":
      return { title: log.text, after: d.game === "arm" ? 0 : 0.5 };
    case "brawl":
      return { title: log.text, sub: String(d.text), amount: money(Number(d.pot)) };
    case "roulette":
      return { title: log.text, sub: `Выпало ${Number(d.n) === 37 ? "00" : d.n}, ставка на ${d.betName}`, tone: d.back ? "good" : "bad", after: 0.74 };
    case "casino":
      return { title: log.text, tone: d.back ? "good" : "bad", after: 0.5 };
    case "race": {
      const right = (d.right as number[]).map(name);
      return { title: log.text, sub: right.length ? `Угадали: ${right.join(", ")}. Каждому ${money(Number(d.back))}` : "Никто не угадал. Лошади довольны", tone: right.length ? "good" : undefined, after: 0.8 };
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
    case "card":
    case "final":
      return { title: log.text, tone: log.kind === "back" || log.kind === "deal" ? "good" : undefined };
    case "sell":
      return { title: log.text };
    case "note":
      return log.ms >= 700 && log.text ? { title: log.text } : null;
    default:
      return null;
  }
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
    case "roulette":
      return "roulette";
    case "race":
      return "race";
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
      const sums = s.ways.map((w) => w.sum);
      return { title: `${name(s.pid)} выбирает: ${sums.length > 1 ? `${sums.slice(0, -1).join(", ")} или ${sums.at(-1)}` : sums[0]}`, sub: "Советовать можно. Верить советам не обязательно", until: 0 };
    }
    case "auction":
      return { title: s.by === null ? `Торг: ${CELLS[s.cell].name}` : `${name(s.by)} даёт ${money(s.bid)}`, sub: s.by === null ? `Начинаем с ${money(s.bid + 100)}` : `${CELLS[s.cell].name}. Кто больше?`, until: s.until };
    case "duel": {
      const versus = `${name(s.a)} против ${name(s.b)}`;
      if (s.stage === "pick") return { title: versus, sub: `${s.stake}. ${name(s.a)} выбирает игру`, until: 0 };
      if (s.stage === "bet") return { title: `${versus}: ${s.name}`, sub: "Остальные ставят $100 на победителя", until: s.until };
      return { title: s.name, sub: s.game === "tap" ? "Пять секунд, кто больше натапает" : s.game === "quick" ? "Кто первым нажмёт по сигналу. Поторопился и проиграл" : s.game === "arm" ? "Локти на стол! Потом оба отмечают победителя" : s.stake, until: 0 };
    }
    case "brawl":
      return { title: "Общая заварушка", sub: `${DUEL_NAMES[s.game as DuelGame][0]}. Банк ${money(s.pot)}`, until: 0 };
    case "races":
      return { title: "Делайте ставки", sub: HORSES.map((h) => h.name).join(", "), until: s.until };
    case "casino":
      return s.stage === "door" ? null : { title: `${name(s.pid)} в казино`, sub: s.game === "ochko" ? "Крупье сдаёт" : "Ставки на столе", until: 0 };
    case "pay":
      return { title: `${name(s.pid)} платит ${money(s.amount)}`, sub: s.to ? `Получает ${s.to}` : "", until: 0 };
    default:
      return null;
  }
}
