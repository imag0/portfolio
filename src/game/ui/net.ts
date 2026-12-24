"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CardType, Mode, PlayerView, PublicView } from "../types";

export type Failure = string;

const MESSAGES: Record<string, string> = {
  room: "Такой комнаты нет. Проверь код на планшете.",
  started: "Игра уже идёт, дверь закрыта. Подожди следующую партию.",
  full: "Мест нет: в комнате уже 12 человек.",
  name: "Напиши имя, иначе как тебя выгонять?",
  refused: "Планшет не пустил. Выбери своё имя ещё раз.",
  late: "Поздно: этот этап уже закончился.",
  moved: "Игра открыта в другой вкладке.",
  slow: "Слишком много желающих сразу. Попробуй ещё раз.",
  net: "Нет связи. Пробую снова.",
};
export const messageFor = (code: string) => MESSAGES[code] ?? "Что-то сломалось. Попробуй ещё раз.";

export async function call<T>(action: string, body: object): Promise<{ data: T } | { error: Failure }> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 9000);
  try {
    const response = await fetch(`/api/game/${action}`, {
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
      // приватный режим: играть можно, но обновление страницы потеряет персонажа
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

const IDLE_LIMIT = 15 * 60_000;

function usePolling<V extends PublicView>(
  enabled: boolean,
  ask: (since: number) => Promise<{ data: V | { same: true; now: number } } | { error: Failure }>,
  every: (view: V | null) => number,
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
        if (result.error === "room" && ++lost < 4) wait = 1000;
        else if (result.error === "stale") wait = 300;
        else {
          setError(result.error);
          // комнаты нет или её забрала другая вкладка: спрашивать дальше бесполезно
          if (["room", "moved", "host"].includes(result.error)) return;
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
          changedAt = Date.now();
        }
        const now = latest.current;
        wait = refs.current.every(now);
        if (now?.until && !now.paused) {
          const left = now.until - Date.now() - (result.data.now - (sent + trip / 2));
          if (left > 0) wait = Math.min(wait, left + 60);
        }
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
type HostMove = { do: "start" | "again" } | { do: "pause"; on: boolean } | { do: "next"; key: number } | { do: "kick"; id: number } | { do: "claim"; c: string; ok: boolean } | { do: "settings"; mode?: Mode; minutes?: number };

const HOST_KEY = "bunker-host";
export const savedHost = (): HostSeat | null => {
  try {
    const seat = JSON.parse(store.get(HOST_KEY) ?? "null");
    return seat?.code && seat?.token ? seat : null;
  } catch {
    return null;
  }
};
export const forgetHost = () => store.drop(HOST_KEY);

export function useHost(seat: HostSeat | null) {
  const [session] = useState(() => Math.random().toString(36).slice(2) + Date.now().toString(36));
  const queue = useRef<HostMove[]>([]);
  const taken = useRef(false);
  const stale = useRef(0);
  const polling = usePolling<PublicView>(
    !!seat,
    async (since) => {
      const action = queue.current[0];
      const result = await call<PublicView>("tick", { ...seat, session, since, action, take: !taken.current, force: stale.current > 5 });
      stale.current = "error" in result && result.error === "stale" ? stale.current + 1 : 0;
      if ("data" in result) {
        taken.current = true;
        if (action) queue.current.shift();
      }
      return result;
    },
    (view) => {
      if (queue.current.length) return 0;
      switch (view?.phase) {
        case "lobby":
          return 1300;
        case "reveal":
        case "vote":
        case "revote":
        case "pick":
        case "ghost":
          return 1000;
        case "finale":
          return 5000;
        default:
          return 1800;
      }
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

export async function openRoom(): Promise<{ seat: HostSeat } | { error: Failure }> {
  const token = newToken();
  const result = await call<PublicView>("create", { token, session: "new" });
  if ("error" in result) return result;
  const seat = { code: result.data.code, token };
  store.set(HOST_KEY, JSON.stringify(seat));
  return { seat };
}

// ---------- телефон ----------

/** Секрет телефона один на комнату. По нему сервер узнаёт игрока после обновления страницы и блокировки экрана. */
export function phoneToken(code: string): string {
  const key = `bunker-${code}`;
  const old = store.get(key);
  if (old) return old;
  const token = newToken();
  store.set(key, token);
  return token;
}

/** Последняя комната этого телефона: чтобы вернуться одной кнопкой, без кода и QR. */
export function rememberRoom(code: string, name: string) {
  store.set("bunker-last", JSON.stringify({ code, name, at: Date.now() }));
}
export function lastRoom(): { code: string; name: string } | null {
  try {
    const last = JSON.parse(store.get("bunker-last") ?? "null");
    return last?.code && Date.now() - last.at < 6 * 3600_000 ? last : null;
  } catch {
    return null;
  }
}

export function usePlayer(code: string, token: string, id: number | null) {
  const polling = usePolling<PlayerView>(
    id !== null,
    (since) => call<PlayerView>("state", { code, token, id, since }),
    (view) => {
      switch (view?.phase) {
        case "lobby":
          return 2000;
        case "reveal":
        case "vote":
        case "revote":
        case "pick":
        case "ghost":
        case "tie":
        case "lot":
          return 1500;
        case "finale":
          return 3500;
        default:
          return 2200;
      }
    },
  );
  const act = useCallback(
    (kind: "reveal" | "vote" | "pick" | "ability" | "leave", key: number, extra: { type?: CardType; to?: number | null } = {}) =>
      call<{ ok: true }>("act", { code, token, id, kind, key, ...extra }),
    [code, token, id],
  );
  return { ...polling, act };
}
