"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { PieceId } from "../content";
import { MAP_STYLES, type MapStyle } from "../hill";
import type { Mode } from "../types";
import type { PhoneView, PublicView } from "../view";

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

export async function call<T>(action: string, body: object): Promise<{ data: T } | { error: Failure }> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 9000);
  try {
    const response = await fetch(`/api/delo/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: abort.signal,
    });
    const data = await response.json();
    return response.ok ? { data } : { error: String(data.error ?? "server") };
  } catch {
    return { error: "net" };
  } finally {
    clearTimeout(timer);
  }
}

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
/** Никто ничего не делает так долго: спрашиваем реже. Каждый вопрос серверу расходует бесплатный месячный запас. */
const QUIET = 3 * 60_000;
/** Что видно на экране. Часы партии идут и без игроков, поэтому новая версия сама по себе ещё не событие. */
const sight = (view: PublicView) => JSON.stringify({ ...view, v: 0, now: 0, seal: 0 });

function usePolling<V extends PublicView>(
  enabled: boolean,
  ask: (since: number) => Promise<{ data: V | { same: true; now: number } } | { error: Failure }>,
  every: (view: V | null, now: number) => number,
) {
  const [view, setView] = useState<V | null>(null);
  const [error, setError] = useState<Failure | null>(null);
  const [asleep, setAsleep] = useState(false);
  const [offset, setOffset] = useState(0);
  const latest = useRef<V | null>(null);
  const wake = useRef<() => void>(() => {});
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

    const run = async () => {
      clearTimeout(timer);
      if (stopped) return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      const sent = Date.now();
      const result = await refs.current.ask(latest.current?.v ?? 0);
      busy = false;
      if (stopped) return;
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
        if (!("same" in result.data)) {
          latest.current = result.data;
          setView(result.data);
          const fresh = sight(result.data);
          if (fresh !== seen) changedAt = Date.now();
          seen = fresh;
        }
        const now = latest.current;
        wait = refs.current.every(now, result.data.now);
        if (wait && Date.now() - changedAt > QUIET) wait = Math.max(wait, 4000);
      }
      if (Date.now() - changedAt > IDLE_LIMIT) {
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
      if (document.visibilityState === "visible") wake.current();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("online", onShow);
    window.addEventListener("pageshow", onShow);
    timer = setTimeout(run, 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("online", onShow);
      window.removeEventListener("pageshow", onShow);
    };
  }, [enabled]);

  const poke = useCallback(() => wake.current(), []);
  return { view, error, asleep, offset, poke };
}

// ---------- планшет ----------

export type HostSeat = { code: string; token: string };
export type HostMove =
  | { do: "start"; mode: Mode }
  | { do: "bot" | "finish" | "undo" | "again" }
  | { do: "kick" | "decide"; id: number }
  | { do: "map"; style: MapStyle }
  | { do: "claim"; c: string; ok: boolean };

type TabletView = PublicView & { seal?: string };

const HOST_KEY = "delo-host";
const SEAL_KEY = "delo-seal";
export const savedHost = (): HostSeat | null => {
  try {
    const seat = JSON.parse(store.get(HOST_KEY) ?? "null");
    return seat?.code && seat?.token ? seat : null;
  } catch {
    return null;
  }
};
export const forgetHost = () => {
  store.drop(HOST_KEY);
  store.drop(SEAL_KEY);
};

export function useHost(seat: HostSeat | null) {
  const [session] = useState(() => Math.random().toString(36).slice(2) + Date.now().toString(36));
  const queue = useRef<HostMove[]>([]);
  const taken = useRef(false);
  const stale = useRef(0);
  const missing = useRef(0);
  const polling = usePolling<TabletView>(
    !!seat,
    async (since) => {
      const action = queue.current[0];
      const result = await call<TabletView>("tick", { ...seat, session, since, action, take: !taken.current, force: stale.current > 5 });
      stale.current = "error" in result && result.error === "stale" ? stale.current + 1 : 0;
      if ("data" in result) {
        missing.current = 0;
        taken.current = true;
        if (action) queue.current.shift();
        // копия партии под замком: ключ от неё есть только у телефонов
        if (result.data.seal) store.set(SEAL_KEY, result.data.seal);
      } else if (result.error === "room" && ++missing.current > 2) {
        const seal = store.get(SEAL_KEY);
        if (seal) await call("restore", { ...seat, seal });
      }
      return result;
    },
    (view, now) => {
      if (queue.current.length || !view) return 0;
      if (view.phase === "lobby") return 1000;
      if (view.phase === "final") return 5000;
      // пока идёт анимация, отвечать некому
      if (now < view.busy) return Math.min(2500, view.busy - now + 60);
      const bot = view.wait.ids.some((id) => view.players.find((p) => p.id === id)?.bot);
      return bot ? 750 : 600;
    },
  );
  const { poke } = polling;
  const move = useCallback(
    (action: HostMove) => {
      queue.current.push(action);
      poke();
    },
    [poke],
  );
  return { ...polling, move };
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
  store.set(HOST_KEY, JSON.stringify(seat));
  store.set(SEAL_KEY, result.data.seal ?? "");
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
    async (since) => {
      const result = await call<PhoneView>("state", { code, token, id, since });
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
      if (view.phase === "final") return 4000;
      return now < view.busy ? Math.min(1600, view.busy - now + 40) : 1100;
    },
  );
  const { poke } = polling;
  const act = useCallback(
    async (move: { key?: string; a: string; v?: unknown }) => {
      const result = await call<{ ok: true }>("act", { code, token, id, ...move });
      hurry.current = Date.now() + 5000;
      poke();
      return result;
    },
    [code, token, id, poke],
  );
  return { ...polling, act };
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
