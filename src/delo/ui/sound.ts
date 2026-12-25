"use client";

import { useSyncExternalStore } from "react";
import { store } from "./net";

/** Все звуки синтезируются на месте: ни одного файла. */

let context: AudioContext | null = null;
let muted: boolean | null = null;
const listeners = new Set<() => void>();

const isMuted = () => (muted ??= store.get("delo-muted") === "1");

export function toggleMute() {
  muted = !isMuted();
  store.set("delo-muted", muted ? "1" : "0");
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

/** Шелест купюры, щелчок фишки, звон монеты: из них собрано почти всё. */
const bill = (at: number) => noise(at, 0.07, 0.35, 5200);
const chip = (at: number, pitch = 1) => tone(1900 * pitch, 1500 * pitch, at, 0.05, 0.12, "triangle");
const ding = (at: number, f = 1319) => {
  tone(f, f, at, 0.5, 0.12, "sine");
  tone(f * 2, f * 2, at, 0.3, 0.05, "sine");
};
/** Низкий контрабас с тарелкой: шаги Семьи. */
const bass = (at: number, f: number) => tone(f, f * 0.98, at, 0.28, 0.3, "triangle");

const SOUNDS = {
  tap: () => tone(520, 640, 0, 0.07, 0.1),
  join: () => [392, 523, 659].forEach((f, i) => tone(f, f, i * 0.1, 0.2, 0.18)),
  yours: () => {
    ding(0, 784);
    ding(0.16, 1175);
  },
  step: () => tone(300, 240, 0, 0.06, 0.16, "sine"),
  roll: () => [0, 0.13, 0.24, 0.42, 0.62, 0.86, 1.08].forEach((at, i) => noise(at, 0.06, 0.9 - i * 0.08, 2400 - i * 150)),
  buy: () => {
    noise(0, 0.05, 0.5, 6000);
    ding(0.06, 1568);
    ding(0.2, 2093);
  },
  pay: () => Array.from({ length: 9 }, (_, i) => bill(i * 0.1)),
  rain: () => {
    Array.from({ length: 14 }, (_, i) => bill(i * 0.09));
    [523, 659, 784, 1047].forEach((f, i) => ding(0.1 + i * 0.12, f));
  },
  build: () => [0, 0.18, 0.36, 0.7].forEach((at) => {
    noise(at, 0.05, 0.8, 1800);
    tone(170, 110, at, 0.08, 0.3, "square");
  }),
  event: () => {
    bass(0, 98);
    bass(0.22, 117);
    bass(0.44, 131);
    ding(0.66, 988);
  },
  bad: () => [220, 208, 196, 147].forEach((f, i) => tone(f, f * 0.97, i * 0.17, 0.3, 0.2, "sawtooth")),
  siren: () => [0, 0.55, 1.1, 1.65].forEach((at, i) => tone(i % 2 ? 960 : 640, i % 2 ? 640 : 960, at, 0.55, 0.13, "square")),
  roulette: () => Array.from({ length: 34 }, (_, i) => chip(4.2 * (i / 34) ** 1.6, 0.8 + (i % 3) * 0.1)),
  cards: () => [0, 0.14, 0.28, 0.42].forEach((at) => noise(at, 0.06, 0.5, 3600)),
  race: () => {
    [523, 659, 784, 784, 784, 659, 784].forEach((f, i) => tone(f, f, [0, 0.1, 0.2, 0.36, 0.5, 0.64, 0.78][i], 0.13, 0.14, "square"));
    Array.from({ length: 52 }, (_, i) => tone(120, 70, 1 + i * 0.115, 0.05, i % 4 === 3 ? 0.08 : 0.26, "sine"));
  },
  duel: () => {
    [110, 131, 147, 156].forEach((f, i) => tone(f, f, i * 0.16, 0.18, 0.24, "sawtooth"));
    noise(0.62, 0.22, 0.9, 900);
  },
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, f, i * 0.12, 0.3, 0.18)),
  // штаны падают
  broke: () => {
    tone(740, 130, 1.2, 0.75, 0.24, "sine");
    noise(1.62, 0.2, 0.9, 420);
    [330, 311, 294, 233].forEach((f, i) => tone(f, f * 0.96, 2.1 + i * 0.3, 0.42, 0.18, "sawtooth"));
  },
  gavel: () => [0.25, 0.75].forEach((at) => {
    noise(at, 0.05, 1, 1500);
    tone(210, 120, at, 0.1, 0.4, "square");
  }),
  bid: () => ding(0, 1175),
  loan: () => [147, 139, 131, 98].forEach((f, i) => bass(i * 0.2, f)),
  oink: () => [0, 0.2, 0.52].forEach((at, i) => {
    tone(210 + i * 30, 120, at, 0.15, 0.24, "sawtooth");
    noise(at, 0.12, 0.3, 700);
  }),
  tick: () => tone(1100, 900, 0, 0.04, 0.12, "square"),
};
export type Sound = keyof typeof SOUNDS;

export function play(name: Sound) {
  if (isMuted() || !context || context.state !== "running") return;
  try {
    SOUNDS[name]();
  } catch {}
}
