import type { BetResult, Log } from "../types";
import type { PhoneView } from "../view";
import { captionFor } from "./captions";
import { money } from "../engine";

/** Письмо игроку: что случилось лично с ним. Висит, пока не нажмут «Понятно». */
export type Letter = { key: string; title: string; text: string; sum: number; bad: boolean };
/** Об этих деньгах уже сказано отдельной запиской или на экране подработки. */
const TOLD = /^(Подработка$|Поручение Дона|Из чужой заначки|Заём на чужое имя)/;
/** Докуда уже прочитано. */
export type Mark = { log: number; book: number; note: number };

export const markOf = (view: PhoneView): Mark => ({
  log: view.log.at(-1)?.n ?? 0,
  book: view.me?.book[0]?.n ?? 0,
  note: Math.max(0, ...(view.me?.sly?.notes ?? []).map((x) => x.n ?? 0)),
});

/** Касается ли запись планшета этого игрока так, что её стоит прочитать не спеша. */
function mine(log: Log, id: number): boolean {
  const d = log.data;
  const both = d.a === id || d.b === id;
  switch (log.kind) {
    case "news":
    case "law":
    case "erupt":
      return true;
    case "event":
      // события с выбором читают прямо в вопросе
      return log.pid === id && !d.choice;
    case "raid":
    case "gift":
    case "broke":
      return log.pid === id;
    case "loan":
      return log.pid === id && !!d.collect;
    case "job":
      return log.pid === id || d.mate === id;
    case "card":
      return d.victim === id || (d.card === "roof" && log.pid === id);
    case "swap":
      return log.pid !== id && String(id) in ((d.places as object | undefined) ?? {});
    case "caught":
      return log.pid === id || d.by === id;
    case "sell":
      return log.pid === id && d.amount === 0;
    case "deal":
      // обмен по ошибке нотариуса, а не по уговору
      return (log.pid === id || d.to === id) && log.text.includes("теперь у игрока");
    case "split":
    case "step":
      return both;
    case "duelwin":
      return both || !!d.brawl;
    case "steal":
      return d.from === id;
    case "race":
    case "roulette":
    case "casino":
    case "lift":
      // итог «Очка» и так лежит на экране вместе с картами
      return d.game !== "ochko" && ((d.results as BetResult[] | undefined) ?? []).some((r) => r.pid === id);
    case "note":
      return log.pid === id && (d.tell === true || d.good !== undefined);
    default:
      return false;
  }
}

/** Всё новое с прошлого раза, в том порядке, в каком случилось. */
export function lettersSince(view: PhoneView, id: number, mark: Mark): Letter[] {
  const me = view.me;
  if (!me) return [];
  const told = view.log
    .filter((l) => l.n > mark.log && mine(l, id))
    .flatMap((l): Letter[] => {
      const c = captionFor(l, view);
      if (!c) return [];
      // у подлянок под текстом стоит её название: на планшете это подпись, а тут повтор
      const sub = l.kind === "card" && l.data.card !== "roof" ? "" : (c.sub ?? "");
      const text = c.badge ? `${sub.replace(/\.+$/, "")}. Действует ${c.badge.split(", ").at(-1)}` : sub;
      return [{ key: `l${l.n}`, title: c.title, text, sum: 0, bad: c.tone === "bad" }];
    });
  const notes = (me.sly?.notes ?? []).filter((x) => (x.n ?? 0) > mark.note).map((x): Letter => ({ key: `n${x.n}`, title: x.title, text: x.text, sum: 0, bad: false }));
  const coins = me.book
    .filter((e) => e.n > mark.book && (e.sum > 0 || e.hit) && !TOLD.test(e.why))
    .reverse()
    .map((e): Letter => {
      const from = view.players.find((p) => p.id === e.who)?.name;
      return { key: `b${e.n}`, title: `${e.sum > 0 ? "+" : "−"}${money(Math.abs(e.sum))}`, text: `${e.why}${from ? `. ${e.sum > 0 ? "От игрока" : "Игроку"} ${from}` : ""}`, sum: e.sum, bad: e.sum < 0 };
    });
  return [...told, ...notes, ...coins];
}
