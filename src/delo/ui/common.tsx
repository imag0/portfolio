"use client";

import { Maximize, Minimize, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DISTRICTS, pointsOf } from "../board";
import type { PieceId } from "../content";
import { play, toggleMute, unlock, useMuted } from "./sound";

export { money } from "../engine";

/** Картинка фигурки: снята с той же 3D-модели, что стоит на планшете. */
export function Piece({ id, color, className = "" }: { id: PieceId; color: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- готовые картинки по 5 КБ, пережимать нечего
  return <img className={`piece ${className}`} src={`/delo/${id}-${color}.webp`} alt="" width={240} height={240} draggable={false} />;
}

/** Восемь районов по три точки: занятые закрашены, собранный район обведён. */
export function Districts({ cells }: { cells: number[] }) {
  const own = new Set(cells);
  const full = DISTRICTS.flatMap((d, i) => (pointsOf(i).every((c) => own.has(c)) ? [d.name] : []));
  return (
    <div className="districts" role="img" aria-label={full.length ? `Собраны районы: ${full.join(", ")}` : `Точек: ${cells.length}`}>
      {DISTRICTS.map((d, i) => {
        const points = pointsOf(i);
        const whole = points.every((c) => own.has(c));
        return (
          <span key={d.name} className={`district ${whole ? "whole" : ""}`} style={{ "--c": d.color, "--d": d.dark } as React.CSSProperties}>
            {points.map((c) => (
              <i key={c} className={own.has(c) ? "on" : ""} />
            ))}
          </span>
        );
      })}
    </div>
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
