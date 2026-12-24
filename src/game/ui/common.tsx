"use client";

import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { PublicView } from "../types";
import { play, toggleMute, unlock, useMuted } from "./sound";

/** Знак гражданской обороны: синий треугольник на оранжевом поле. */
export function Sign({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="4" fill="#ee7a1c" />
      <path d="M24 9 41 38H7Z" fill="#20469b" />
    </svg>
  );
}

export function MuteButton({ className = "" }: { className?: string }) {
  const muted = useMuted();
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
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

export function useNow(active: boolean, every = 250) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [active, every]);
  return now;
}

export function useSecondsLeft(view: PublicView | null, offset: number): number | null {
  const running = !!view?.until && !view.paused;
  const now = useNow(running);
  if (!view?.until) return null;
  const left = view.paused ? view.until - view.now : view.until - (now + offset);
  return Math.max(0, Math.ceil(left / 1000));
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Не даёт экрану погаснуть, пока страница открыта. */
export function useWakeLock() {
  const lock = useRef<WakeLockSentinel | null>(null);
  useEffect(() => {
    let gone = false;
    const hold = async () => {
      if (gone || document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        lock.current = await navigator.wakeLock.request("screen");
      } catch {}
    };
    void hold();
    document.addEventListener("visibilitychange", hold);
    // часть браузеров даёт блокировку только после касания
    document.addEventListener("pointerdown", hold, { once: true });
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", hold);
      document.removeEventListener("pointerdown", hold);
      void lock.current?.release().catch(() => {});
    };
  }, []);
}

export const many = (n: number, one: string, few: string, lots: string) => {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return `${n} ${one}`;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return `${n} ${few}`;
  return `${n} ${lots}`;
};
