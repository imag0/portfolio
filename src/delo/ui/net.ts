"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { askGame } from "@/lib/home";
import type { PieceId } from "../content";
import { MAP_STYLES, type MapStyle } from "../hill";
import type { Mode } from "../types";
import type { PhoneView, PublicView } from "../view";
import { addGame, noteGame, sealFor, type HostSeat } from "./saves";

export type Failure = string;

const MESSAGES: Record<string, string> = {
  room: "Такой партии нет. Проверь код на планшете.",
  started: "Партия уже идёт. Выбери себя в списке, если это твоё место.",
  full: "Мест нет: за столом уже четверо.",
  name: "Напиши имя. Без имени в Семью не берут.",
  refused: "Планшет не пустил. Выбери себя ещё раз.",
  late: "Уже поздно: этот вопрос закрыт.",
  moved: "Игра открыта в другой вкладке.",
  slow: "Слишком много желающих сразу. Попробуй ещё раз.",
  net: "Нет связи. Пробую снова.",
};
export const messageFor = (code: string) => MESSAGES[code] ?? "Что-то сломалось. Попробуй ещё раз.";

export const call = <T>(action: string, body: object, signal?: AbortSignal): Promise<{ data: T } | { error: Failure }> => askGame<T>("delo", action, body, signal);

// ---------- память устройства ----------

export const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // приватный режим: играть можно, но обновление страницы потеряет место за столом
    }
  },
  drop(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {}
  },
};

export const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");

const noop = () => () => {};
/** false на сервере и при первой отрисовке, true дальше: чтобы разметка совпала. */
export const useMounted = () => useSyncExternalStore(noop, () => true, () => false);

// ---------- опрос ----------

const IDLE_LIMIT = 25 * 60_000;
/** На своём сервере ждать ничего не стоит: засыпаем, только если партию явно бросили. */
const LIVE_LIMIT = 3 * 3600_000;
/** Сколько сервер может держать вопрос без новостей. Vercel эту просьбу не замечает и отвечает сразу. */
const WAIT = 8000;
/** Никто ничего не делает так долго: спрашиваем реже. Каждый вопрос серверу расходует бесплатный месячный запас. */
const QUIET = 3 * 60_000;
/** Что видно на экране. Часы партии идут и без игроков, поэтому новая версия сама по себе ещё не событие. */
const sight = (view: PublicView) => JSON.stringify({ ...view, v: 0, now: 0, seal: 0 });
type News<V> = V | { same: true; now: number };
type Answer<V> = { data: News<V> & { live?: true } } | { error: Failure };

function usePolling<V extends PublicView>(
  enabled: boolean,
  ask: (since: number, signal: AbortSignal) => Promise<Answer<V>>,
  every: (view: V | null, now: number) => number,
) {
  const [view, setView] = useState<V | null>(null);
  const [error, setError] = useState<Failure | null>(null);
  const [asleep, setAsleep] = useState(false);
  const [offset, setOffset] = useState(0);
  const latest = useRef<V | null>(null);
  const wake = useRef<() => void>(() => {});
  /** сервер отвечает сам, как только что-то случилось */
  const live = useRef(false);
  const take = useRef<(data: News<V>) => void>(() => {});
  const refs = useRef({ ask, every });
  useEffect(() => {
    refs.current = { ask, every };
  });

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let busy = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let changedAt = Date.now();
    let seen = "";
    let bestTrip = Infinity;
    let lost = 0;
    let held = new AbortController();

    const show = (data: News<V>) => {
      if ("same" in data) return;
      latest.current = data;
      setView(data);
      const fresh = sight(data);
      if (fresh !== seen) changedAt = Date.now();
      seen = fresh;
    };
    take.current = (data) => {
      if (!stopped && !("same" in data) && data.v > (latest.current?.v ?? 0)) show(data);
    };

    const run = async () => {
      clearTimeout(timer);
      if (stopped) return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      const sent = Date.now();
      held = new AbortController();
      const { signal } = held;
      const asked = latest.current?.v ?? 0;
      const result = await refs.current.ask(asked, signal);
      busy = false;
      if (stopped) return;
      if (signal.aborted) {
        // экран снова зажёгся: старое соединение могло умереть, спрашиваем заново
        again = false;
        void run();
        return;
      }
      let wait = 1500;
      if ("error" in result) {
        // одиночный промах ещё не значит, что комнаты нет
        if (result.error === "room" && ++lost < 4) wait = 700;
        else if (result.error === "stale") wait = 300;
        else {
          setError(result.error);
          // партию забрала другая вкладка: спрашивать дальше бесполезно
          if (["moved", "host"].includes(result.error)) return;
        }
      } else {
        lost = 0;
        setError(null);
        const trip = Date.now() - sent;
        if (trip < bestTrip) {
          bestTrip = trip;
          setOffset(result.data.now - (sent + trip / 2));
        }
        live.current = !!result.data.live;
        // ответ на кнопку мог прийти раньше, чем на висящий вопрос: старое поверх нового не кладём
        const overtaken = (latest.current?.v ?? 0) !== asked && !("same" in result.data) && result.data.v <= latest.current!.v;
        if (!overtaken) show(result.data);
        wait = refs.current.every(latest.current, result.data.now);
        // «ничего нового» сразу же — значит, сервер вопрос не держал
        if (live.current) wait = "same" in result.data && trip < 100 ? Math.min(wait, 600) : 0;
        else if (wait && Date.now() - changedAt > QUIET) wait = Math.max(wait, 4000);
      }
      if (Date.now() - changedAt > (live.current ? LIVE_LIMIT : IDLE_LIMIT)) {
        setAsleep(true);
        return;
      }
      if (again) {
        again = false;
        wait = 0;
      }
      if (document.visibilityState === "hidden") return;
      timer = setTimeout(run, wait);
    };
    wake.current = () => {
      changedAt = Date.now();
      setAsleep(false);
      void run();
    };
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      if (busy && live.current) held.abort();
      wake.current();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("online", onShow);
    window.addEventListener("pageshow", onShow);
    timer = setTimeout(run, 0);
    return () => {
      stopped = true;
      held.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("online", onShow);
      window.removeEventListener("pageshow", onShow);
    };
  }, [enabled]);

  const poke = useCallback(() => wake.current(), []);
  return { view, error, asleep, offset, poke, live, take };
}

// ---------- планшет ----------

export type HostMove =
  | { do: "start"; mode: Mode }
  | { do: "bot" | "finish" | "undo" | "again" | "save" | "resume" }
  | { do: "kick" | "decide"; id: number }
  | { do: "map"; style: MapStyle }
  | { do: "claim"; c: string; ok: boolean };

type TabletView = PublicView & { seal?: string };

export function useHost(seat: HostSeat | null) {
  const [session] = useState(() => Math.random().toString(36).slice(2) + Date.now().toString(36));
  const queue = useRef<HostMove[]>([]);
  const taken = useRef(false);
  const stale = useRef(0);
  const missing = useRef(0);
  const polling = usePolling<TabletView>(
    !!seat,
    async (since, signal) => {
      const action = queue.current[0];
      const result = await call<TabletView>("tick", { ...seat, session, since, action, take: !taken.current, force: stale.current > 5, wait: action || !since ? undefined : WAIT }, action ? undefined : signal);
      stale.current = "error" in result && result.error === "stale" ? stale.current + 1 : 0;
      if ("data" in result) {
        missing.current = 0;
        taken.current = true;
        if (action) queue.current.shift();
        // копия партии под замком: ключ от неё есть только у телефонов
        if ("phase" in result.data) noteGame(seat!, result.data, result.data.seal);
      } else if (result.error === "room" && ++missing.current > 2) {
        const seal = sealFor(seat!.code);
        if (seal) await call("restore", { ...seat, seal });
      }
      return result;
    },
    (view, now) => {
      if (queue.current.length || !view) return 0;
      if (view.phase === "lobby") return 1000;
      if (view.phase === "final") return 5000;
      if (view.parked) return 2000;
      // пока идёт анимация, отвечать некому
      if (now < view.busy) return Math.min(2500, view.busy - now + 60);
      const bot = view.wait.ids.some((id) => view.players.find((p) => p.id === id)?.bot);
      return bot ? 750 : 600;
    },
  );
  const { view, error, asleep, offset, poke, live, take } = polling;
  const since = useRef(0);
  useEffect(() => {
    since.current = view?.v ?? 0;
  });
  const chain = useRef(Promise.resolve());
  const move = useCallback(
    (action: HostMove) => {
      const later = () => {
        queue.current.push(action);
        poke();
      };
      if (!live.current || !taken.current || queue.current.length) return later();
      // вопрос о новостях уже висит на сервере: кнопка идёт рядом с ним, а не ждёт своей очереди
      chain.current = chain.current.then(async () => {
        const result = await call<TabletView>("tick", { ...seat, session, since: since.current, action });
        if ("error" in result) return later();
        if ("phase" in result.data) noteGame(seat!, result.data, result.data.seal);
        take.current(result.data);
      });
    },
    [poke, live, take, seat, session],
  );
  return { view, error, asleep, offset, poke, move };
}

const MAP_KEY = "delo-map";
/** Какую карту выбрали на этом планшете. Пока не выбирали, показываем город на склоне. */
export const savedStyle = (): MapStyle => MAP_STYLES.find((s) => s === store.get(MAP_KEY)) ?? "hill";
export const saveStyle = (style: MapStyle) => store.set(MAP_KEY, style);

export async function openGame(style: MapStyle): Promise<{ seat: HostSeat } | { error: Failure }> {
  const token = newToken();
  const result = await call<TabletView>("create", { token, style });
  if ("error" in result) return result;
  const seat = { code: result.data.code, token };
  addGame(seat);
  noteGame(seat, result.data, result.data.seal);
  return { seat };
}

// ---------- телефон ----------

/** Секрет телефона один на партию. По нему сервер узнаёт игрока после обновления страницы и блокировки экрана. */
export function phoneToken(code: string): string {
  const key = `delo-${code}`;
  const old = store.get(key);
  if (old) return old;
  const token = newToken();
  store.set(key, token);
  return token;
}

/** Последняя партия этого телефона: чтобы вернуться одной кнопкой, без кода и QR. */
export function rememberGame(code: string, name: string) {
  store.set("delo-last", JSON.stringify({ code, name, at: Date.now() }));
}
export function lastGame(): { code: string; name: string } | null {
  try {
    const last = JSON.parse(store.get("delo-last") ?? "null");
    return last?.code && Date.now() - last.at < 30 * 24 * 3600_000 ? last : null;
  } catch {
    return null;
  }
}

export function usePlayer(code: string, token: string, id: number | null) {
  const hurry = useRef(0);
  const polling = usePolling<PhoneView>(
    id !== null,
    async (since, signal) => {
      const result = await call<PhoneView>("state", { code, token, id, since, wait: since ? WAIT : undefined }, signal);
      const keyName = `delo-key-${code}`;
      if ("data" in result && result.data.key) store.set(keyName, result.data.key);
      // партия пропала с сервера: отдаём ключ, чтобы планшет её восстановил
      if ("error" in result && result.error === "room") {
        const key = store.get(keyName);
        if (key) await call("key", { code, key });
      }
      return result;
    },
    (view, now) => {
      if (Date.now() < hurry.current) return 350;
      if (!view || view.phase === "lobby") return 1500;
      if (view.phase === "final" || view.parked) return 4000;
      return now < view.busy ? Math.min(1600, view.busy - now + 40) : 1100;
    },
  );
  const { view, error, asleep, offset, poke, live } = polling;
  const act = useCallback(
    async (move: { key?: string; a: string; v?: unknown }) => {
      const result = await call<{ ok: true }>("act", { code, token, id, ...move });
      // новости придут сами, торопить нужно только опрос по таймеру
      if (live.current) return result;
      hurry.current = Date.now() + 5000;
      poke();
      return result;
    },
    [code, token, id, poke, live],
  );
  return { view, error, asleep, offset, poke, act };
}
export type JoinSeat = { name: string; piece?: PieceId };

/** Партия глазами телефона: новое показываем, когда планшет доиграл анимацию. Иначе телефон выдал бы итог раньше кубиков. */
export function useAfterShow(view: PhoneView | null, offset: number): { view: PhoneView | null; watching: boolean } {
  const [shown, setShown] = useState<PhoneView | null>(null);
  useEffect(() => {
    if (!view) return;
    const wait = !shown || shown.phase !== "play" || view.phase === "lobby" ? 0 : Math.min(16_000, Math.max(0, view.busy + 250 - (Date.now() + offset)));
    const timer = setTimeout(() => setShown(view), wait);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shown нужен только для первого показа
  }, [view, offset]);
  // мой вопрос не изменился, а новость пришла из-за чужого ответа: экран не трогаем, иначе собьётся начатое
  const same = !!shown?.me?.prompt && shown.me.prompt.key === view?.me?.prompt?.key;
  return { view: shown, watching: !!view && view !== shown && view.phase !== "lobby" && !same };
}
