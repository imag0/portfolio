"use client";

import { useSyncExternalStore } from "react";
import { store } from "./net";

/** Все звуки синтезируются на месте: ни одного файла. */

let context: AudioContext | null = null;
let muted: boolean | null = null;
const listeners = new Set<() => void>();

const isMuted = () => (muted ??= store.get("bunker-muted") === "1");

export function toggleMute() {
  muted = !isMuted();
  store.set("bunker-muted", muted ? "1" : "0");
  listeners.forEach((run) => run());
}
export const useMuted = () =>
  useSyncExternalStore(
    (run) => {
      listeners.add(run);
      return () => listeners.delete(run);
    },
    isMuted,
    () => false,
  );

/** Браузер разрешает звук только после касания, поэтому вызываем из обработчиков нажатий. */
export function unlock() {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
  } catch {}
}

function tone(from: number, to: number, start: number, length: number, volume = 0.2, type: OscillatorType = "triangle") {
  const ctx = context!;
  const at = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function noise(start: number, length: number, volume: number, cutoff: number) {
  const ctx = context!;
  const at = ctx.currentTime + start;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = cutoff;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(at);
}

const SOUNDS = {
  tap: () => tone(520, 640, 0, 0.07, 0.1),
  miss: () => tone(190, 120, 0, 0.16, 0.16, "sawtooth"),
  star: () => {
    tone(660, 660, 0, 0.12);
    tone(990, 990, 0.1, 0.25);
  },
  night: () => [294, 247, 220, 175].forEach((f, i) => tone(f, f, i * 0.28, 0.5, 0.14, "sine")),
  join: () => {
    tone(392, 392, 0, 0.12);
    tone(587, 587, 0.1, 0.2);
  },
  // печать по картону
  card: () => {
    noise(0, 0.09, 0.7, 1400);
    tone(150, 60, 0, 0.14, 0.4, "sine");
  },
  ability: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.07, 0.18, 0.16, "square")),
  // сирена гражданской обороны
  siren: () => {
    tone(220, 620, 0, 1.3, 0.16, "sawtooth");
    tone(620, 220, 1.3, 1.5, 0.16, "sawtooth");
  },
  event: () => {
    tone(330, 311, 0, 0.25, 0.2, "square");
    tone(311, 233, 0.27, 0.5, 0.2, "square");
  },
  tick: () => tone(1100, 900, 0, 0.04, 0.12, "square"),
  vote: () => {
    tone(294, 294, 0, 0.14);
    tone(294, 294, 0.18, 0.14);
    tone(440, 440, 0.36, 0.3);
  },
  // тяжёлая дверь
  door: () => {
    noise(0, 0.9, 0.5, 260);
    tone(90, 38, 0.75, 0.9, 0.6, "sine");
    noise(0.78, 0.4, 0.9, 700);
  },
  exile: () => {
    [392, 349, 311, 233].forEach((f, i) => tone(f, f * 0.97, i * 0.2, 0.28, 0.2, "sawtooth"));
    noise(0.85, 0.4, 0.8, 500);
  },
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, f, i * 0.13, 0.3, 0.2)),
  lose: () => [330, 311, 294, 220].forEach((f, i) => tone(f, f * 0.96, i * 0.32, 0.5, 0.2)),
};

export function play(name: keyof typeof SOUNDS) {
  if (isMuted() || !context || context.state !== "running") return;
  try {
    SOUNDS[name]();
  } catch {}
}
