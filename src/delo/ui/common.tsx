"use client";

import { Maximize, Minimize, Volume2, VolumeX } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DISTRICTS, boardOf, pointsOf } from "../board";
import type { MapStyle } from "../hill";
import { COLORS, type PieceId } from "../content";
import type { PublicPlayer } from "../view";
import { play, toggleMute, unlock, useMuted } from "./sound";

import { STAMPS } from "../engine";

export { money } from "../engine";

/** Кто за столом: на кнопке с именем стоит и фигурка, её узнают быстрее. */
export const Seated = createContext<PublicPlayer[]>([]);
export function Face({ label }: { label: string }) {
  const name = label.replace(/^Это (.+)!$/, "$1");
  const p = useContext(Seated).find((x) => x.name === name);
  return p ? <Piece id={p.piece} color={p.color} className="face-of" /> : null;
}

/** Картинка фигурки: снята с той же 3D-модели, что стоит на планшете. */
export function Piece({ id, color, className = "" }: { id: PieceId; color: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- готовые картинки по 5 КБ, пережимать нечего
  return <img className={`piece ${className}`} src={`/delo/${id}-${color}.webp`} alt="" width={240} height={240} draggable={false} />;
}

/**
 * Все точки по районам глазами одного игрока: своя залита цветом района, чужая перечёркнута цветом хозяина,
 * свободная помечена долларом. Так видно, что ещё можно купить и кто забрал остальное.
 */
export function Districts({ pid, players, style }: { pid: number; players: PublicPlayer[]; style: MapStyle }) {
  const { districts } = boardOf({ style });
  const owner = new Map(players.flatMap((p) => p.cells.map((c) => [c, p] as const)));
  const mine = (c: number) => owner.get(c)?.id === pid;
  const label = districts.map((i) => `${DISTRICTS[i].name}: ${pointsOf(i).map((c) => (mine(c) ? "своя" : (owner.get(c)?.name ?? "свободна"))).join(", ")}`).join(". ");
  return (
    <div className="districts" role="img" aria-label={label}>
      {districts.map((i) => {
        const [d, points] = [DISTRICTS[i], pointsOf(i)];
        return (
          <span key={d.name} className={`district ${points.every(mine) ? "whole" : ""}`} style={{ "--c": d.color, "--d": d.dark } as React.CSSProperties}>
            {points.map((c) => (
              <Point key={c} mine={mine(c)} owner={owner.get(c)} />
            ))}
          </span>
        );
      })}
    </div>
  );
}

function Point({ mine, owner }: { mine: boolean; owner?: PublicPlayer }) {
  if (mine) return <i className="on" />;
  if (!owner) return <i className="free" />;
  return (
    <i className="taken" style={{ "--o": COLORS[owner.color] } as React.CSSProperties}>
      <svg viewBox="0 0 10 10" preserveAspectRatio="none" aria-hidden="true">
        <path d="M2 2L8 8M8 2L2 8" />
        <path d="M2 2L8 8M8 2L2 8" />
      </svg>
    </i>
  );
}

/** Острова: сколько отметок на площади уже есть. Третья — зарплата. */
export function Stamps({ n }: { n: number | null }) {
  if (n === null) return null;
  return (
    <span className="stamps" role="img" aria-label={`Отметок до зарплаты: ${n} из ${STAMPS}`}>
      {Array.from({ length: STAMPS }, (_, i) => (
        <i key={i} className={i < n ? "on" : ""}>
          {i === STAMPS - 1 ? "$" : ""}
        </i>
      ))}
    </span>
  );
}

export function MuteButton() {
  const muted = useMuted();
  return (
    <button
      type="button"
      className="round-button"
      aria-pressed={muted}
      aria-label={muted ? "Включить звук" : "Выключить звук"}
      onClick={() => {
        unlock();
        toggleMute();
        play("tap");
      }}
    >
      {muted ? <VolumeX /> : <Volume2 />}
    </button>
  );
}

// ---------- полный экран ----------

const watchFull = (changed: () => void) => {
  document.addEventListener("fullscreenchange", changed);
  return () => document.removeEventListener("fullscreenchange", changed);
};
/** Браузер разрешает полный экран только в ответ на касание, поэтому зовём из обработчиков кнопок. */
export async function goFull() {
  if (document.fullscreenElement || !document.fullscreenEnabled) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    // планшет лежит на столе: переворачивать картинку не нужно
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape");
  } catch {}
}
export function FullButton({ className = "" }: { className?: string }) {
  const full = useSyncExternalStore(watchFull, () => !!document.fullscreenElement, () => false);
  if (typeof document === "undefined" || !document.fullscreenEnabled) return null;
  return (
    <button type="button" className={`round-button ${className}`} aria-label={full ? "Выйти из полного экрана" : "На весь экран"} onClick={() => void (full ? document.exitFullscreen().catch(() => {}) : goFull())}>
      {full ? <Minimize /> : <Maximize />}
    </button>
  );
}

/** Секунды до срока по часам сервера. */
export function useSeconds(until: number | undefined, offset: number): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [until]);
  return until ? Math.max(0, Math.ceil((until - now - offset) / 1000)) : null;
}

/** Не даёт экрану погаснуть, пока страница открыта. */
export function useWakeLock() {
  const lock = useRef<WakeLockSentinel | null>(null);
  useEffect(() => {
    let gone = false;
    const hold = async () => {
      if (gone || document.visibilityState !== "visible" || !("wakeLock" in navigator) || (lock.current && !lock.current.released)) return;
      try {
        lock.current = await navigator.wakeLock.request("screen");
      } catch {}
    };
    void hold();
    document.addEventListener("visibilitychange", hold);
    // часть браузеров даёт блокировку только после касания, а система может её снять
    document.addEventListener("pointerdown", hold);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", hold);
      document.removeEventListener("pointerdown", hold);
      void lock.current?.release().catch(() => {});
    };
  }, []);
}
