import type { PublicPlayer, PublicView } from "../view";
import { store } from "./net";

/** Партии, начатые на этом планшете. Сама партия лежит на сервере, здесь только пропуск к ней и что написать на кнопке. */
export type HostSeat = { code: string; token: string };
export type Save = HostSeat & { at: number; phase?: PublicView["phase"]; round?: number; players?: Pick<PublicPlayer, "name" | "piece" | "color">[] };

const SAVES = "delo-saves";
const sealOf = (code: string) => `delo-seal-${code}`;
/** Больше не держим: у каждой ещё и запечатанная копия, а память браузера не резиновая. */
const LIMIT = 8;

const write = (list: Save[]) => store.set(SAVES, JSON.stringify(list));

/** Последняя первой. */
export function savedGames(): Save[] {
  let list: Save[] = [];
  try {
    const raw = JSON.parse(store.get(SAVES) ?? "[]");
    if (Array.isArray(raw)) list = raw.filter((s) => s?.code && s?.token);
  } catch {}
  // раньше планшет помнил только одну партию
  try {
    const old = JSON.parse(store.get("delo-host") ?? "null");
    if (old?.code && old?.token) {
      if (!list.some((s) => s.code === old.code)) list.push({ code: old.code, token: old.token, at: Date.now() });
      const seal = store.get("delo-seal");
      if (seal && !store.get(sealOf(old.code))) store.set(sealOf(old.code), seal);
      write(list);
    }
  } catch {}
  store.drop("delo-host");
  store.drop("delo-seal");
  return list.sort((a, b) => b.at - a.at);
}

/** Удалённую партию запоздалый ответ сервера не должен вернуть в список. */
const dropped = new Set<string>();

export function dropGame(code: string) {
  dropped.add(code);
  store.drop(sealOf(code));
  write(savedGames().filter((s) => s.code !== code));
}

/** Новая партия. Начатые остаются, а пустые прихожие и доигранные партии освобождают место. */
export function addGame(seat: HostSeat) {
  const list = savedGames();
  const keep = list.filter((s) => s.phase !== "lobby" && s.phase !== "final").slice(0, LIMIT - 1);
  for (const s of list) if (!keep.includes(s)) store.drop(sealOf(s.code));
  write([{ ...seat, at: Date.now(), phase: "lobby" }, ...keep]);
}

/** Партия изменилась: запоминаем, что в ней, и её запечатанную копию. */
export function noteGame(seat: HostSeat, view: PublicView, seal?: string) {
  if (dropped.has(seat.code)) return;
  const save: Save = { ...seat, at: Date.now(), phase: view.phase, round: view.round, players: view.players.map(({ name, piece, color }) => ({ name, piece, color })) };
  write([save, ...savedGames().filter((s) => s.code !== seat.code)]);
  if (seal) store.set(sealOf(seat.code), seal);
}

/** Что предложить на главном экране: прихожая, куда никто не сел, — ещё не партия. */
export const offered = () => savedGames().filter((s) => s.phase !== "lobby" || s.players?.length);

export const sealFor = (code: string) => store.get(sealOf(code));

/** «сегодня в 21:40», «вчера в 9:05», «27 декабря». */
export function whenSaved(at: number, now = Date.now()): string {
  const day = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  const time = new Date(at).toLocaleTimeString("ru-RU", { hour: "numeric", minute: "2-digit" });
  return days <= 0 ? `сегодня в ${time}` : days === 1 ? `вчера в ${time}` : new Date(at).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}

export function aboutGame(s: Save): string {
  if (s.phase === "lobby") return "ещё не начали";
  if (s.phase === "final") return "доиграна, можно посмотреть итоги";
  return `${s.round ? `круг ${s.round}, ` : ""}${whenSaved(s.at)}`;
}
