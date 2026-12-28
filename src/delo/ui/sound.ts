"use client";

import { useSyncExternalStore } from "react";
import type { PieceId } from "../content";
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

/**
 * Сборка звука. Сухой сигнал идёт на общий выход и частью в «комнату» — короткую реверберацию, сделанную из шума.
 * На выходе компрессор: громкие места не хрипят на маленьком динамике планшета.
 */
let bus: { ctx: BaseAudioContext; dry: GainNode; room: GainNode; grain: AudioBuffer } | null = null;
let out: BaseAudioContext | null = null;
let from = 0;

function wire(ctx: BaseAudioContext) {
  if (bus?.ctx === ctx) return bus;
  const press = ctx.createDynamicsCompressor();
  press.threshold.value = -16;
  press.ratio.value = 5;
  press.attack.value = 0.004;
  press.release.value = 0.16;
  const loud = ctx.createGain();
  loud.gain.value = 1.25;
  press.connect(loud).connect(ctx.destination);
  const dry = ctx.createGain();
  dry.connect(press);
  const length = Math.floor(ctx.sampleRate * 0.9);
  const hall = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = hall.getChannelData(c);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.4;
  }
  const echo = ctx.createConvolver();
  echo.buffer = hall;
  const room = ctx.createGain();
  room.gain.value = 0.3;
  room.connect(echo).connect(press);
  // один кусок шума на всё: раньше его рисовали заново на каждый щелчок
  const grain = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = grain.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return (bus = { ctx, dry, room, grain });
}

type Voice = { type?: OscillatorType; volume?: number; attack?: number; pan?: number; wet?: number; cutoff?: number; q?: number };

function send(node: AudioNode, { pan = 0, wet = 0.5 }: Voice) {
  const { ctx, dry, room } = wire(out!);
  const side = ctx.createStereoPanner();
  side.pan.value = pan;
  node.connect(side);
  side.connect(dry);
  if (!wet) return;
  const amount = ctx.createGain();
  amount.gain.value = wet;
  side.connect(amount).connect(room);
}

/** Одна нота: частота скользит от a к b. */
function tone(a: number, b: number, start: number, length: number, volume = 0.2, type: OscillatorType = "triangle", more: Voice = {}) {
  const ctx = out!;
  const at = from + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(a, at);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, b), at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + (more.attack ?? 0.012));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  let tail: AudioNode = osc.connect(gain);
  if (more.cutoff) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = more.q ?? 1;
    filter.frequency.setValueAtTime(more.cutoff, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, more.cutoff * 0.25), at + length);
    tail = gain.connect(filter);
  }
  send(tail, more);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

/** Шумовой щелчок: купюра, удар, пар. */
function noise(start: number, length: number, volume: number, cutoff: number, more: Voice & { high?: boolean; to?: number } = {}) {
  const ctx = out!;
  const at = from + start;
  const source = ctx.createBufferSource();
  source.buffer = wire(ctx).grain;
  const filter = ctx.createBiquadFilter();
  filter.type = more.high ? "bandpass" : "lowpass";
  filter.Q.value = more.q ?? 0.7;
  filter.frequency.setValueAtTime(cutoff, at);
  if (more.to) filter.frequency.exponentialRampToValueAtTime(more.to, at + length);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + (more.attack ?? 0.004));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain);
  send(gain, more);
  source.start(at, Math.random() * 1.2);
  source.stop(at + length + 0.02);
}

// ---------- инструменты ----------

const swing = (i: number) => ((i * 7) % 5) / 2.5 - 0.8;
/** Шелест купюры. */
const bill = (at: number, pan = 0) => {
  noise(at, 0.075, 0.42, 5200, { high: true, q: 0.6, pan, wet: 0.25 });
  noise(at + 0.03, 0.05, 0.2, 2600, { high: true, q: 0.8, pan, wet: 0.2 });
};
const chip = (at: number, pitch = 1, pan = 0) => {
  tone(2300 * pitch, 2050 * pitch, at, 0.045, 0.12, "triangle", { pan });
  tone(3900 * pitch, 3700 * pitch, at, 0.03, 0.05, "sine", { pan });
};
/** Монета: два звонких обертона, как у настоящей. */
const coin = (at: number, f = 1976, pan = 0) => {
  tone(f, f, at, 0.1, 0.11, "square", { pan, wet: 0.5, cutoff: 6200 });
  tone(f * 1.335, f * 1.335, at + 0.07, 0.42, 0.1, "square", { pan, wet: 0.7, cutoff: 6200 });
};
const ding = (at: number, f = 1319, pan = 0) => {
  tone(f, f, at, 0.7, 0.13, "sine", { pan, wet: 0.8 });
  tone(f * 2.76, f * 2.76, at, 0.28, 0.05, "sine", { pan, wet: 0.8 });
};
/** Топот от и до: тройками, от тихого к громкому. */
const hooves = (start: number, end: number, soft: number, loud: number) => {
  for (let i = 0, at = start; at < end; i++, at += 0.092) {
    if (i % 4 === 3) continue;
    const k = (at - start) / (end - start);
    wood(at, 150 + (i % 4) * 24, soft + (loud - soft) * k, ((i * 7) % 5) / 2.5 - 0.8);
  }
};
/** Щипок контрабаса: шаги Семьи. */
const bass = (at: number, f: number, volume = 0.42) => {
  tone(f, f * 0.985, at, 0.36, volume, "triangle", { cutoff: 900, wet: 0.35 });
  tone(f * 2, f * 1.97, at, 0.16, volume * 0.32, "sawtooth", { cutoff: 700, wet: 0.2 });
  noise(at, 0.02, 0.16, 1500, { wet: 0.1 });
};
/** Медь под сурдину: аккорд коротко рявкает. */
const brass = (at: number, notes: number[], length = 0.26, volume = 0.12) =>
  notes.forEach((f, i) => {
    tone(f * 0.985, f, at, length, volume, "sawtooth", { cutoff: 2600, q: 3, attack: 0.03, pan: (i - (notes.length - 1) / 2) * 0.35, wet: 0.7 });
    tone(f * 1.006, f * 1.003, at, length, volume * 0.6, "sawtooth", { cutoff: 1900, q: 2, attack: 0.04, pan: (i - 1) * -0.25, wet: 0.5 });
  });
const thump = (at: number, volume = 0.6, f = 130) => {
  tone(f, 42, at, 0.22, volume, "sine", { wet: 0.25 });
  noise(at, 0.05, volume * 0.5, 900, { wet: 0.2 });
};
const wood = (at: number, f = 320, volume = 0.35, pan = 0) => {
  tone(f, f * 0.72, at, 0.07, volume, "triangle", { pan, wet: 0.4 });
  noise(at, 0.03, volume * 0.9, 2600, { high: true, q: 1.2, pan, wet: 0.3 });
};

// ---------- голоса фигурок ----------

/**
 * Крик: высота идёт по точкам, рот открывается и закрывается. rough — хрипотца, дрожь голоса в герцах.
 */
function cry(start: number, pitch: number[], length: number, volume: number, { type = "sawtooth", mouth = [700, 1300, 600], q = 4, rough = 0, pan = 0 }: { type?: OscillatorType; mouth?: number[]; q?: number; rough?: number; pan?: number } = {}) {
  const ctx = out!;
  const at = from + start;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(pitch[0], at);
  pitch.slice(1).forEach((f, i) => osc.frequency.linearRampToValueAtTime(f, at + (length * (i + 1)) / (pitch.length - 1)));
  const lips = ctx.createBiquadFilter();
  lips.type = "bandpass";
  lips.Q.value = q;
  lips.frequency.setValueAtTime(mouth[0], at);
  mouth.slice(1).forEach((f, i) => lips.frequency.linearRampToValueAtTime(f, at + (length * (i + 1)) / (mouth.length - 1)));
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + Math.min(0.03, length * 0.3));
  gain.gain.setValueAtTime(volume, at + length * 0.65);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  let tail: AudioNode = osc.connect(lips).connect(gain);
  if (rough) {
    const throat = ctx.createGain();
    throat.gain.value = 0.55;
    const buzz = ctx.createOscillator();
    const depth = ctx.createGain();
    depth.gain.value = 0.45;
    buzz.frequency.value = rough;
    buzz.connect(depth).connect(throat.gain);
    buzz.start(at);
    buzz.stop(at + length + 0.02);
    tail = gain.connect(throat);
  }
  send(tail, { pan, wet: 0.3 });
  osc.start(at);
  osc.stop(at + length + 0.02);
}
/** Мокрый шлепок. */
const splat = (at: number, volume = 0.4) => {
  noise(at, 0.09, volume, 700, { to: 2400, wet: 0.15 });
  tone(210, 70, at, 0.1, volume * 0.7, "sine", { wet: 0.1 });
};
/** Каждый раз чуть иначе: иначе за вечер надоест. */
const jitter = () => 0.94 + Math.random() * 0.12;

type Call = "step" | "go" | "glad" | "sad";
const VOICES: Record<PieceId, Record<Call, () => void>> = {
  // клаксон
  cadillac: {
    step: () => tone(64 * jitter(), 88, 0, 0.16, 0.6, "sawtooth", { cutoff: 420, wet: 0.1 }),
    go: () => [349, 440].forEach((f) => cry(0, [f, f], 0.34, 0.2, { type: "square", mouth: [1500, 1500], q: 1 })),
    glad: () => [0, 0.16, 0.32, 0.56, 0.74].forEach((at, i) => [349, 440].forEach((f) => cry(at, [f, f], i === 4 ? 0.4 : 0.11, 0.2, { type: "square", mouth: [1500, 1500], q: 1 }))),
    sad: () => [0, 0.42, 0.84].forEach((at, i) => cry(at, [90 - i * 12, 130 - i * 20, 60], 0.36, 0.5, { mouth: [300, 700, 200], q: 2, rough: 14 })),
  },
  goose: {
    step: () => splat(0, 0.5),
    go: () => [0, 0.24].forEach((at) => cry(at, [400 * jitter(), 520, 380], 0.18, 0.75, { mouth: [900, 1500, 1000], q: 5, rough: 58 })),
    glad: () => [0, 0.17, 0.34, 0.51, 0.72].forEach((at, i) => cry(at, [430 + i * 30, 580 + i * 30, 400], i === 4 ? 0.42 : 0.14, 0.75, { mouth: [900, 1700, 1000], q: 5, rough: 58 })),
    sad: () => noise(0, 0.9, 0.5, 3800, { high: true, q: 0.8, to: 1600, attack: 0.1 }),
  },
  // замки, скрип, грохот
  suitcase: {
    step: () => wood(0, 150 * jitter(), 0.8),
    go: () => [0, 0.09].forEach((at) => chip(at, 0.6)),
    glad: () => {
      [0, 0.12, 0.24, 0.36, 0.48].forEach((at, i) => wood(at, 170 + i * 40, 0.5));
      [0.6, 0.68].forEach((at) => chip(at, 0.7));
    },
    sad: () => {
      cry(0, [190, 260, 210, 300, 160], 0.9, 0.3, { mouth: [800, 1400, 900, 1600], q: 9, rough: 27 });
      wood(0.95, 110, 0.7);
    },
  },
  // бетон
  shoe: {
    step: () => thump(0, 0.75, 95 * jitter()),
    go: () => noise(0, 0.4, 0.4, 420, { to: 900, attack: 0.08, high: true, q: 1.4 }),
    glad: () => [0, 0.2, 0.4, 0.5, 0.7].forEach((at) => thump(at, 0.8, 110)),
    sad: () => cry(0, [82, 74, 58], 1, 0.7, { mouth: [320, 520, 240], q: 2 }),
  },
  // ведро с водой
  boots: {
    step: () => {
      splat(0, 0.35);
      chip(0.02, 0.35);
    },
    go: () => [0, 0.1, 0.22].forEach((at, i) => tone(260 + i * 90, 620 + i * 160, at, 0.09, 0.28, "sine")),
    glad: () => [0, 0.1, 0.2, 0.32, 0.42, 0.54].forEach((at, i) => {
      tone(300 + swing(i) * 90, 800 + i * 90, at, 0.09, 0.28, "sine");
      if (i % 2) splat(at, 0.4);
    }),
    sad: () => {
      chip(0, 0.3);
      noise(0.1, 0.9, 0.5, 1800, { to: 260 });
      [0.7, 0.86, 1.06].forEach((at, i) => tone(420 - i * 90, 200, at, 0.12, 0.25, "sine"));
    },
  },
  // бульк
  dumpling: {
    step: () => tone(150 * jitter(), 260, 0, 0.12, 0.35, "sine", { wet: 0.15 }),
    go: () => [0, 0.12].forEach((at, i) => tone(180 + i * 60, 420 + i * 90, at, 0.13, 0.35, "sine")),
    glad: () => [0, 0.15, 0.3, 0.45].forEach((at, i) => tone(200 + i * 70, 520 + i * 120, at, 0.16, 0.35, "sine")),
    sad: () => cry(0, [260, 200, 120], 0.8, 0.6, { type: "triangle", mouth: [500, 380, 200], q: 1, rough: 9 }),
  },
  duck: {
    step: () => splat(0, 0.45),
    go: () => [0, 0.17].forEach((at) => cry(at, [310 * jitter(), 260, 210], 0.14, 0.8, { mouth: [1700, 1300, 900], q: 4, rough: 44 })),
    glad: () => [0, 0.13, 0.26, 0.39, 0.52, 0.65].forEach((at, i) => cry(at, [390 - i * 26, 320 - i * 22, 230], 0.12, 0.8, { mouth: [1900, 1400, 900], q: 4, rough: 44 })),
    sad: () => cry(0, [280, 230, 160], 0.7, 0.8, { mouth: [1400, 1000, 500], q: 4, rough: 38 }),
  },
  // стрекочет себе под нос
  raccoon: {
    step: () => [0, 0.07].forEach((at) => wood(at, 560 * jitter(), 0.35)),
    go: () => [0, 0.06, 0.12, 0.18].forEach((at, i) => cry(at, [620 + swing(i) * 80, 760, 560], 0.05, 0.55, { type: "triangle", mouth: [1200, 2100, 1300], q: 2 })),
    glad: () => {
      for (let i = 0; i < 9; i++) cry(i * 0.07, [600 + i * 45, 820 + i * 50, 620], 0.06, 0.55, { type: "triangle", mouth: [1200, 2300, 1300], q: 2 });
      cry(0.68, [900, 1250, 1050], 0.24, 0.5, { type: "triangle", mouth: [1500, 2500], q: 2, rough: 26 });
    },
    sad: () => cry(0, [820, 900, 640, 460], 0.8, 0.5, { type: "triangle", mouth: [1800, 1500, 800], q: 2, rough: 13 }),
  },
  // воркует басом, а в панике хлопает крыльями
  pigeon: {
    step: () => wood(0, 380 * jitter(), 0.4),
    go: () => {
      cry(0, [270, 300], 0.13, 0.32, { type: "sine", mouth: [330, 330], q: 0.7, rough: 24 });
      cry(0.16, [290, 370, 260], 0.42, 0.36, { type: "sine", mouth: [350, 350], q: 0.7, rough: 24 });
    },
    glad: () => {
      for (let i = 0; i < 7; i++) noise(i * 0.07, 0.05, 0.3, 900, { to: 420 });
      cry(0.5, [310, 460, 340], 0.36, 0.36, { type: "sine", mouth: [420, 420], q: 0.7, rough: 24 });
      cry(0.9, [310, 480, 300], 0.36, 0.36, { type: "sine", mouth: [420, 420], q: 0.7, rough: 24 });
    },
    sad: () => cry(0, [330, 260, 190], 1, 0.36, { type: "sine", mouth: [320, 220], q: 0.7, rough: 11 }),
  },
  // «ква» с чувством собственного достоинства
  toad: {
    step: () => splat(0, 0.55),
    go: () => cry(0, [105 * jitter(), 165, 120], 0.38, 1, { mouth: [420, 1250, 560], q: 3, rough: 33 }),
    glad: () => [0, 0.26, 0.52].forEach((at, i) => cry(at, [120 + i * 14, 200 + i * 20, 130], i === 2 ? 0.55 : 0.22, 1, { mouth: [420, 1500, 560], q: 3, rough: 33 })),
    sad: () => cry(0, [125, 95, 62], 1.1, 1, { mouth: [800, 480, 240], q: 3, rough: 17 }),
  },
  // мычит под нос. Рада она или нет, по голосу не понять
  capybara: {
    step: () => noise(0, 0.22, 0.4, 500, { high: true, q: 0.8, attack: 0.08, wet: 0.1 }),
    go: () => cry(0, [150, 168, 150], 0.5, 0.7, { type: "triangle", mouth: [280, 320, 280], q: 1 }),
    glad: () => {
      cry(0, [150, 188, 168], 0.55, 0.7, { type: "triangle", mouth: [280, 380, 280], q: 1 });
      noise(0.7, 0.35, 0.16, 2600, { high: true, q: 3, to: 1500, attack: 0.05 });
    },
    sad: () => cry(0, [150, 168, 150], 0.5, 0.7, { type: "triangle", mouth: [280, 320, 280], q: 1 }),
  },
};

const PLAIN = {
  tap: () => wood(0, 640, 0.3),
  join: () => {
    [392, 494, 587, 784].forEach((f, i) => ding(i * 0.09, f, i * 0.3 - 0.45));
    bass(0, 98);
  },
  yours: () => {
    ding(0, 784, -0.2);
    ding(0.15, 1175, 0.2);
  },
  step: () => {
    wood(0, 260 + Math.random() * 60, 0.42, Math.random() * 0.6 - 0.3);
    tone(120, 70, 0, 0.06, 0.18, "sine", { wet: 0.1 });
  },
  roll: () => {
    // сначала гремят в кулаке, потом скачут по столу
    for (let i = 0; i < 6; i++) wood(i * 0.055, 900 + swing(i) * 160, 0.12, swing(i) * 0.3);
    [0.42, 0.53, 0.66, 0.74, 0.9, 1.0, 1.16, 1.24, 1.36].forEach((at, i) => wood(at, 520 + swing(i) * 130, 0.42 - i * 0.035, swing(i) * 0.7));
  },
  rattle: () => {
    for (let i = 0; i < 2; i++) wood(i * 0.06, 820 + Math.random() * 320, 0.14, Math.random() - 0.5);
  },
  buy: () => {
    // касса: ручка, ящик, звонок
    noise(0, 0.09, 0.35, 1800, { high: true, q: 2 });
    thump(0.1, 0.4, 170);
    ding(0.16, 2093);
    [0.24, 0.31, 0.37].forEach((at, i) => coin(at, 1760 + i * 220, i * 0.4 - 0.4));
  },
  pay: () => {
    for (let i = 0; i < 10; i++) bill(i * 0.085, swing(i) * 0.6);
    bass(0.05, 82, 0.3);
    bass(0.5, 73, 0.3);
  },
  coins: () => [0, 0.09, 0.2, 0.28, 0.4].forEach((at, i) => coin(at, 1568 + swing(i) * 260, swing(i))),
  rain: () => {
    for (let i = 0; i < 16; i++) bill(i * 0.085, swing(i));
    [523, 659, 784, 1047, 1319].forEach((f, i) => ding(0.1 + i * 0.1, f, i * 0.3 - 0.6));
    brass(0.62, [262, 330, 392, 523], 0.5);
    bass(0, 65);
    bass(0.62, 131);
  },
  build: () => {
    [0, 0.17, 0.34, 0.62, 0.79].forEach((at, i) => {
      noise(at, 0.045, 0.7, 3200, { high: true, q: 1.6, pan: swing(i) * 0.5 });
      wood(at, 210 + i * 24, 0.5, swing(i) * 0.5);
    });
    thump(1.02, 0.6);
    ding(1.06, 1047);
  },
  event: () => {
    [98, 117, 131, 147].forEach((f, i) => bass(i * 0.19, f));
    brass(0.76, [294, 370, 440], 0.34, 0.1);
    noise(0.76, 0.24, 0.16, 7000, { high: true, q: 0.5 });
  },
  bad: () => {
    // «уа-уа-уа» тромбона
    [233, 220, 208].forEach((f, i) => brass(i * 0.24, [f, f * 1.5], 0.22, 0.13));
    brass(0.74, [196, 233], 0.75, 0.14);
    tone(98, 82, 0.74, 0.8, 0.3, "triangle", { cutoff: 700 });
  },
  siren: () => {
    for (let i = 0; i < 4; i++) tone(i % 2 ? 980 : 620, i % 2 ? 620 : 980, i * 0.5, 0.5, 0.15, "sawtooth", { cutoff: 2400, pan: i % 2 ? 0.5 : -0.5, attack: 0.05 });
    [0.1, 0.7, 1.3].forEach((at) => noise(at, 0.3, 0.12, 900, { to: 300 }));
    [1.55, 1.68, 1.81].forEach((at) => thump(at, 0.55, 110));
  },
  roulette: () => {
    for (let i = 0; i < 40; i++) chip(4.25 * (i / 40) ** 1.65, 0.8 + (i % 4) * 0.06, Math.sin(i * 0.9) * 0.7);
    noise(0, 4, 0.05, 1200, { to: 320, attack: 0.3, high: true, q: 0.8 });
    [4.3, 4.42, 4.5].forEach((at, i) => wood(at, 760 - i * 90, 0.35 - i * 0.07, 0.1));
    ding(4.6, 1319);
  },
  cards: () => [0, 0.13, 0.26, 0.39, 0.52].forEach((at, i) => {
    noise(at, 0.06, 0.45, 3800, { high: true, q: 0.9, pan: i * 0.3 - 0.6, to: 1900 });
    wood(at + 0.05, 420, 0.1, i * 0.3 - 0.6);
  }),
  /** старт: горн, ворота, и копыта разбегаются до поворота */
  gallop: () => {
    [523, 659, 784, 784, 784, 659].forEach((f, i) => brass([0, 0.09, 0.18, 0.3, 0.4, 0.5][i], [f, f * 1.25], i === 5 ? 0.22 : 0.09, 0.1));
    wood(0.7, 180, 0.7);
    noise(0.7, 0.16, 0.4, 2400);
    hooves(0.95, 5.9, 0.16, 0.3);
    noise(1, 4.8, 0.05, 1300, { high: true, q: 0.4, attack: 1.2 });
  },
  /** последняя прямая: топот громче, перед чертой всё замирает, и трибуны взрываются */
  race: () => {
    hooves(0, 3.9, 0.24, 0.42);
    noise(0, 4, 0.08, 1300, { high: true, q: 0.4, attack: 2.5 });
    [4.05, 4.4, 4.78].forEach((at, i) => bass(at, 82 - i * 4, 0.55));
    noise(5.15, 2, 0.2, 1700, { high: true, q: 0.35, attack: 0.12 });
    [523, 659, 784].forEach((f, i) => brass(5.2 + i * 0.12, [f, f * 1.25], 0.11, 0.1));
    brass(5.6, [523, 659, 784, 1047], 0.6, 0.12);
  },
  /** закон принят: конверты, молоток, печать */
  law: () => {
    [0.35, 0.51, 0.67, 0.83].forEach((at, i) => bill(at, i * 0.4 - 0.6));
    [2.5, 2.62].forEach((at) => ding(at, 988));
    [3.55, 3.8].forEach((at) => wood(at, 230, 0.8));
    thump(3.55, 0.8, 130);
    brass(3.9, [294, 370, 440, 587], 0.5, 0.11);
  },
  duel: () => {
    [110, 131, 147, 156].forEach((f, i) => {
      bass(i * 0.15, f);
      brass(i * 0.15, [f * 2, f * 2.5], 0.12, 0.07);
    });
    thump(0.64, 0.9);
    noise(0.64, 0.4, 0.4, 5200, { high: true, q: 0.4 });
  },
  win: () => {
    [523, 659, 784].forEach((f, i) => ding(i * 0.09, f, i * 0.4 - 0.4));
    brass(0.28, [392, 494, 587, 784], 0.14, 0.11);
    brass(0.48, [523, 659, 784, 1047], 0.62, 0.13);
    bass(0.28, 98);
    bass(0.48, 131);
  },
  // штаны падают
  broke: () => {
    tone(880, 130, 1.2, 0.75, 0.26, "sine", { wet: 0.6 });
    thump(1.92, 0.8, 100);
    noise(1.92, 0.18, 0.5, 500);
    [330, 311, 294, 233].forEach((f, i) => brass(2.15 + i * 0.3, [f, f * 0.75], i === 3 ? 0.7 : 0.26, 0.12));
  },
  gavel: () => [0.25, 0.75].forEach((at) => {
    wood(at, 240, 0.8);
    thump(at, 0.5, 160);
  }),
  bid: () => {
    wood(0, 520, 0.36);
    ding(0.03, 1175);
    ding(0.05, 1760);
  },
  loan: () => {
    [147, 139, 131, 98].forEach((f, i) => bass(i * 0.2, f, 0.5));
    brass(0.6, [196, 233, 277], 0.6, 0.08);
  },
  oink: () => [0, 0.2, 0.5].forEach((at, i) => {
    tone(230 + i * 40, 120, at, 0.16, 0.3, "sawtooth", { cutoff: 1500, q: 7 });
    noise(at, 0.13, 0.3, 800, { high: true, q: 3 });
  }),
  /** подлянка: крадётся на цыпочках */
  trick: () => {
    [294, 311, 330, 349].forEach((f, i) => tone(f, f, i * 0.13, 0.07, 0.2, "triangle", { pan: swing(i) * 0.6 }));
    brass(0.56, [208, 294, 415], 0.4, 0.12);
    thump(0.56, 0.6);
  },
  whoosh: () => {
    noise(0, 0.5, 0.5, 500, { high: true, q: 1.4, to: 3600, attack: 0.2, pan: -0.6 });
    noise(0.3, 0.5, 0.5, 3600, { high: true, q: 1.4, to: 500, attack: 0.1, pan: 0.6 });
    ding(0.72, 1568);
  },
  hiss: () => {
    wood(0, 900, 0.4);
    noise(0.05, 1.3, 0.5, 6400, { high: true, q: 0.7, to: 1300 });
    tone(520, 90, 0.2, 1.1, 0.1, "sawtooth", { cutoff: 1200, q: 6 });
  },
  umbrella: () => {
    noise(0, 0.16, 0.6, 900, { to: 3200, attack: 0.05 });
    ding(0.16, 1047, -0.3);
    ding(0.26, 1568, 0.3);
  },
  ambush: () => {
    [0.1, 0.32, 0.54].forEach((at, i) => bass(at, 98 - i * 9, 0.25));
    thump(0.75, 0.9, 110);
    brass(0.75, [185, 220, 311], 0.7, 0.15);
    wood(0.95, 180, 0.7);
  },
  caught: () => {
    tone(1900, 2350, 0, 0.18, 0.16, "square", { cutoff: 5000 });
    tone(1900, 2350, 0.24, 0.42, 0.16, "square", { cutoff: 5000 });
    brass(0.8, [233, 277, 330], 0.6, 0.14);
    thump(0.8, 0.7);
  },
  lift: () => {
    noise(0, 0.9, 0.12, 300, { to: 900, attack: 0.15 });
    tone(110, 165, 0, 0.9, 0.12, "sawtooth", { cutoff: 600 });
    ding(1.0, 1319);
    ding(1.14, 1047);
  },
  crash: () => {
    noise(0, 0.05, 0.7, 5200, { high: true, q: 2 });
    tone(900, 70, 0.1, 0.8, 0.2, "sawtooth", { cutoff: 2000 });
    thump(0.95, 1, 120);
    noise(0.95, 0.6, 0.6, 1600, { to: 200 });
    [1.05, 1.18, 1.36, 1.5].forEach((at, i) => wood(at, 300 - i * 40, 0.4 - i * 0.07, swing(i)));
  },
  split: () => {
    for (let i = 0; i < 7; i++) thump(i * 0.24, 0.16 + i * 0.05, 90);
    brass(1.9, [220, 262, 311, 440], 0.5, 0.13);
    noise(1.9, 0.4, 0.3, 6000, { high: true, q: 0.4 });
  },
  tick: () => wood(0, 1100, 0.36),
};
export type Sound = keyof typeof PLAIN | `${PieceId}-${Call}`;
const SOUNDS = {
  ...PLAIN,
  ...Object.fromEntries(Object.entries(VOICES).flatMap(([id, calls]) => Object.entries(calls).map(([call, run]) => [`${id}-${call}`, run]))),
} as Record<Sound, () => void>;

/** Для проверки: проигрывает звук в готовый буфер. */
export async function render(name: Sound, seconds = 7): Promise<Float32Array[]> {
  const ctx = new OfflineAudioContext(2, 44100 * seconds, 44100);
  const live = out;
  out = ctx;
  from = 0;
  SOUNDS[name]();
  out = live;
  bus = null;
  const buffer = await ctx.startRendering();
  return [buffer.getChannelData(0), buffer.getChannelData(1)];
}
export const names = Object.keys(SOUNDS) as Sound[];

/** Кто хочет знать, что сейчас прозвучит: музыка на это время отступает. */
export const onSound = new Set<(name: Sound) => void>();
/** Выход и общая «комната» для музыки. null, пока браузер не разрешил звук. */
export const desk = () => (context ? { ctx: context, room: wire(context).room } : null);

export function play(name: Sound) {
  if (isMuted() || !context || context.state !== "running") return;
  try {
    out = context;
    from = context.currentTime + 0.005;
    SOUNDS[name]();
    onSound.forEach((run) => run(name));
  } catch {}
}
