"use client";

import { useEffect, useSyncExternalStore } from "react";
import { store } from "./net";
import { desk, onSound, useMuted } from "./sound";

/**
 * Тихая музыка за столом: своя мелодия, крадущийся свинг в ре миноре. Файла нет, ноты играет браузер.
 * Куплет — 32 такта (A A B A). За четыре куплета солист меняется, а в третьем мелодия почти молчит, чтобы никому не надоесть.
 */

const TEMPO = 104;
export const BEAT = 60 / TEMPO;
export const BARS = 128;

export type Part = "clarinet" | "vibes" | "trumpet" | "guitar" | "bass" | "brush" | "snap";
/** beat и long — в долях такта, note — номер ноты MIDI, у ударных 0. */
export type Note = { part: Part; beat: number; long: number; note: number; loud: number };

type Chord = { root: number; tones: number[]; stab: number[] };
/** root — бас, tones — из чего состоит аккорд (от до), stab — что берёт гитара. */
const chord = (root: number, tones: number[], stab: number[]): Chord => ({ root, tones, stab });
const CHORDS = {
  Dm: chord(50, [2, 5, 9, 11], [57, 59, 65]),
  Gm: chord(43, [7, 10, 2, 4], [58, 62, 64]),
  A7: chord(45, [9, 1, 4, 7, 10], [55, 61, 64]),
  Bb7: chord(46, [10, 2, 5, 8], [56, 62, 65]),
  C7: chord(48, [0, 4, 7, 10], [58, 60, 64]),
  F: chord(41, [5, 9, 0, 2], [57, 60, 62]),
  Bb: chord(46, [10, 2, 5, 7], [58, 62, 65]),
  Em: chord(52, [4, 7, 10, 2], [58, 62, 64]),
};
export type ChordName = keyof typeof CHORDS;
export const tonesOf = (name: ChordName) => CHORDS[name].tones;

const VERSE: ChordName[] = ["Dm", "Dm", "Gm", "A7", "Dm", "Bb7", "A7", "Dm"];
const BRIDGE: ChordName[] = ["Gm", "C7", "F", "F", "Bb", "Em", "A7", "A7"];
const FORM = [VERSE, VERSE, BRIDGE, VERSE];

/** Мелодия: доля, нота, длина. Половинки долей при исполнении раскачиваются. */
type Line = [number, number, number][];
const A: Line[] = [
  [[0, 62, 0.35], [1, 65, 0.35], [2, 69, 0.35], [2.5, 71, 0.35], [3, 69, 0.7]],
  [[1, 65, 0.35], [1.5, 68, 0.3], [2, 69, 1.3]],
  [[0, 67, 0.35], [1, 70, 0.35], [2, 74, 0.35], [2.5, 76, 0.35], [3, 74, 0.7]],
  [[1, 70, 0.35], [1.5, 72, 0.3], [2, 73, 1.3]],
  [[0, 77, 0.4], [0.5, 76, 0.35], [1, 74, 0.35], [2, 69, 0.35], [2.5, 71, 0.35], [3, 74, 0.5]],
  [[0, 68, 0.35], [1, 70, 0.35], [1.5, 74, 0.35], [2, 77, 1], [3.5, 77, 0.3]],
  [[0, 76, 0.4], [1, 73, 0.35], [1.5, 70, 0.35], [2, 69, 0.35], [2.5, 67, 0.35], [3, 64, 0.4]],
  [[0, 62, 0.8], [2, 57, 0.25], [3, 62, 0.25]],
];
/** Последний раз куплет заканчивается наверху. */
const LAST: Line[] = [...A.slice(0, 6), [[0, 76, 0.35], [0.5, 77, 0.35], [1, 76, 0.35], [1.5, 73, 0.35], [2, 69, 0.4], [3, 73, 0.4]], [[0, 74, 1.4], [3, 69, 0.25], [3.5, 69, 0.25]]];
const B: Line[] = [
  [[0, 70, 1.4], [1.5, 69, 0.45], [2, 67, 0.95], [3, 62, 0.9]],
  [[0, 64, 0.45], [0.5, 67, 0.45], [1, 70, 0.9], [2, 69, 0.45], [2.5, 67, 1.3]],
  [[0, 69, 1.4], [1.5, 72, 0.45], [2, 65, 1.8]],
  [[1, 72, 0.35], [1.5, 74, 0.35], [2, 72, 0.35], [2.5, 69, 0.35], [3, 65, 0.6]],
  [[0, 74, 1.4], [1.5, 72, 0.45], [2, 70, 0.95], [3, 65, 0.9]],
  [[0, 67, 0.45], [0.5, 70, 0.45], [1, 74, 0.9], [2, 76, 1.8]],
  [[0, 73, 0.35], [1, 76, 0.35], [1.5, 74, 0.35], [2, 73, 0.35], [2.5, 70, 0.35], [3, 69, 0.4]],
  [[0, 67, 0.35], [1, 64, 0.35], [2, 61, 0.35], [3, 69, 0.25], [3.5, 69, 0.25]],
];

/** Кто ведёт: куплет → части A A B A. null — мелодии нет, остаются бас и щелчки. */
const LEADS: (Part | null)[][] = [
  ["clarinet", "clarinet", "vibes", "clarinet"],
  ["vibes", "vibes", "clarinet", "vibes"],
  [null, null, "trumpet", null],
  ["trumpet", "trumpet", "vibes", "clarinet"],
];

const chance = (n: number) => {
  const x = Math.sin(n * 91.7 + 47.3) * 9301.7;
  return x - Math.floor(x);
};
/** Восьмые в свинге: вторая половина доли чуть опаздывает. */
const swung = (beat: number) => (beat % 1 === 0.5 ? beat + 0.14 : beat);

/** Слишком высокий или низкий бас переносим на октаву: нота остаётся той же. */
const fold = (note: number) => (note > 57 ? note - 12 : note < 40 ? note + 12 : note);

const placeOf = (n: number) => {
  const bar = ((n % BARS) + BARS) % BARS;
  const [verse, part, at] = [bar >> 5, (bar >> 3) & 3, bar & 7];
  return { bar, verse, part, at };
};
export const chordAt = (n: number): ChordName => {
  const { part, at } = placeOf(n);
  return FORM[part][at];
};

/** Один такт целиком: всё, что в нём звучит. */
export function barOf(n: number): Note[] {
  const { bar, verse, part, at } = placeOf(n);
  const now = CHORDS[chordAt(n)];
  const next = CHORDS[chordAt(n + 1)];
  const lead = LEADS[verse][part];
  const quiet = lead === null;
  const notes: Note[] = [];

  // бас шагает: основа, ступень, ступень и подход к следующему аккорду на полтона
  const up = chance(bar) > 0.5;
  const near = (tone: number, from: number) => from + ((((tone - from) % 12) + 18) % 12) - 6;
  const second = near(now.tones[up ? 1 : 2], now.root + 4);
  const third = near(now.tones[up ? 2 : 1], now.root + (up ? 7 : 3));
  const step = next.root === now.root ? now.root + (up ? 5 : -5) : next.root + (third > next.root ? 1 : -1);
  [now.root, second, third, step].forEach((note, beat) => notes.push({ part: "bass", beat, long: 0.72, note: fold(note), loud: beat % 2 ? 0.86 : 1 }));

  // гитара — на слабые доли, а в пустом куплете через раз
  for (const beat of quiet && at % 2 ? [3] : [1, 3]) for (const note of now.stab) notes.push({ part: "guitar", beat, long: 0.22, note, loud: quiet ? 0.7 : 1 });

  for (let beat = 0; beat < 4; beat++) {
    notes.push({ part: "brush", beat, long: 0.2, note: 0, loud: beat % 2 ? 1 : 0.55 });
    if (beat % 2) {
      notes.push({ part: "brush", beat: swung(beat + 0.5), long: 0.1, note: 0, loud: 0.45 });
      notes.push({ part: "snap", beat, long: 0.1, note: 0, loud: quiet ? 1 : 0.7 });
    }
  }

  const line = (part === 2 ? B : part === 3 ? LAST : A)[at];
  if (lead) {
    // труба играет октавой ниже: наверху она резала бы слух
    const drop = lead === "trumpet" ? -12 : 0;
    line.forEach(([beat, note, long], i) => notes.push({ part: lead, beat: swung(beat), long, note: note + drop, loud: 0.86 + chance(bar * 7 + i) * 0.14 }));
  } else if (at % 4 === 1 || at === 7) {
    // от мелодии остались одни ответы, словно кто-то выглядывает из-за угла
    line.forEach(([beat, note, long]) => notes.push({ part: "vibes", beat: swung(beat), long, note, loud: 0.7 }));
  }
  return notes;
}

// ---------- исполнение ----------

const pitch = (note: number) => 440 * 2 ** ((note - 69) / 12);
const waves = new WeakMap<BaseAudioContext, { reed: PeriodicWave; noise: AudioBuffer }>();
function kit(ctx: BaseAudioContext) {
  const ready = waves.get(ctx);
  if (ready) return ready;
  // у кларнета слышны в основном нечётные призвуки
  const reed = ctx.createPeriodicWave(new Float32Array(10), new Float32Array([0, 1, 0.05, 0.52, 0.04, 0.24, 0.03, 0.11, 0.02, 0.05]));
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const made = { reed, noise };
  waves.set(ctx, made);
  return made;
}

/** Громкость и место каждого инструмента: так, чтобы мелодия была чуть впереди, а бас слышался и на маленьком динамике. */
const MIX: Record<Part, { level: number; pan: number }> = {
  clarinet: { level: 0.2, pan: -0.15 },
  vibes: { level: 0.27, pan: 0.25 },
  trumpet: { level: 0.38, pan: 0.15 },
  guitar: { level: 0.085, pan: -0.35 },
  bass: { level: 0.36, pan: 0 },
  brush: { level: 0.09, pan: 0.3 },
  snap: { level: 0.42, pan: -0.2 },
};

/** Играет одну ноту в момент at. */
export function strikeNote(ctx: BaseAudioContext, to: AudioNode, n: Note, at: number) {
  const { reed, noise } = kit(ctx);
  const long = n.long * BEAT;
  const { level, pan } = MIX[n.part];
  const loud = level * n.loud;
  const side = ctx.createStereoPanner();
  side.pan.value = pan;
  side.connect(to);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, at);

  if (n.part === "brush" || n.part === "snap") {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = n.part === "snap" ? "bandpass" : "highpass";
    filter.frequency.value = n.part === "snap" ? 1700 : 5200;
    filter.Q.value = n.part === "snap" ? 2.4 : 0.5;
    const tail = n.part === "snap" ? 0.07 : 0.12;
    gain.gain.linearRampToValueAtTime(loud, at + (n.part === "snap" ? 0.002 : 0.02));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + tail);
    source.connect(filter).connect(gain).connect(side);
    source.start(at, chance(at) * 0.8);
    source.stop(at + tail + 0.02);
    return;
  }

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.connect(gain).connect(side);
  const f = pitch(n.note);
  let end = at + long;
  const voice = (type: OscillatorType | PeriodicWave, frequency: number, part = 1) => {
    const osc = ctx.createOscillator();
    if (typeof type === "string") osc.type = type as OscillatorType;
    else osc.setPeriodicWave(type);
    osc.frequency.value = frequency;
    const share = ctx.createGain();
    share.gain.value = part;
    osc.connect(share).connect(filter);
    osc.start(at);
    osc.stop(end + 0.03);
    return osc;
  };
  const blown = (attack: number) => {
    // духовые: мягкое начало, ровный звук и дрожь на долгих нотах
    gain.gain.linearRampToValueAtTime(loud, at + attack);
    gain.gain.setValueAtTime(loud, Math.max(at + attack, end - 0.06));
    gain.gain.linearRampToValueAtTime(0, end + 0.02);
  };
  const quiver = (osc: OscillatorNode, depth: number) => {
    if (long < 0.45) return;
    const shake = ctx.createOscillator();
    shake.frequency.value = 5.2;
    const amount = ctx.createGain();
    amount.gain.setValueAtTime(0, at + 0.2);
    amount.gain.linearRampToValueAtTime(depth, at + 0.45);
    shake.connect(amount).connect(osc.detune);
    shake.start(at);
    shake.stop(end + 0.03);
  };

  switch (n.part) {
    case "clarinet":
      filter.frequency.value = 1900;
      blown(0.028);
      quiver(voice(reed, f), 14);
      break;
    case "trumpet":
      filter.type = "bandpass";
      filter.frequency.value = 1150;
      filter.Q.value = 1.1;
      blown(0.035);
      quiver(voice("sawtooth", f), 20);
      break;
    case "vibes":
      end = at + Math.max(0.7, long + 0.6);
      filter.frequency.value = 4200;
      gain.gain.linearRampToValueAtTime(loud, at + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      voice("sine", f);
      voice("sine", f * 4, 0.14);
      break;
    case "guitar":
      filter.frequency.setValueAtTime(2100, at);
      filter.frequency.exponentialRampToValueAtTime(700, end);
      gain.gain.linearRampToValueAtTime(loud, at + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      voice("triangle", f);
      voice("sawtooth", f, 0.22);
      break;
    case "bass":
      filter.frequency.setValueAtTime(900, at);
      filter.frequency.exponentialRampToValueAtTime(260, end);
      gain.gain.linearRampToValueAtTime(loud, at + 0.007);
      gain.gain.exponentialRampToValueAtTime(loud * 0.35, at + long * 0.6);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      voice("triangle", f);
      voice("sine", f * 2, 0.35);
      break;
  }
}

// ---------- включить и выключить ----------

/** Тише звуков игры примерно вчетверо: разговору за столом не мешает. */
export const LEVEL = 0.18;
const KEY = "delo-music";
let off: boolean | null = null;
const listeners = new Set<() => void>();
const isOff = () => (off ??= store.get(KEY) === "0");
export function toggleMusic() {
  off = !isOff();
  store.set(KEY, off ? "0" : "1");
  listeners.forEach((run) => run());
}
export const useMusicOff = () =>
  useSyncExternalStore(
    (run) => {
      listeners.add(run);
      return () => listeners.delete(run);
    },
    isOff,
    () => false,
  );

/** С какого такта продолжать: после паузы мелодия не начинается сначала. */
let bar = 0;

function perform() {
  let volume: GainNode | null = null;
  let due = 0;
  const pump = () => {
    // звук разрешён только после первого касания
    const at = desk();
    if (!at || at.ctx.state !== "running") return;
    const { ctx, room } = at;
    if (!volume) {
      volume = ctx.createGain();
      volume.gain.setValueAtTime(0, ctx.currentTime);
      volume.gain.linearRampToValueAtTime(LEVEL, ctx.currentTime + 2.5);
      volume.connect(ctx.destination);
      const wet = ctx.createGain();
      wet.gain.value = 0.35;
      volume.connect(wet).connect(room);
      due = ctx.currentTime + 0.15;
    }
    // планшет задумался и пропустил такт: не догоняем, а продолжаем с этого места
    if (due < ctx.currentTime) due = ctx.currentTime + 0.1;
    while (due < ctx.currentTime + 1.2) {
      for (const n of barOf(bar)) strikeNote(ctx, volume, n, due + n.beat * BEAT + chance(bar * 13 + n.beat * 5 + n.note) * 0.012);
      bar = (bar + 1) % BARS;
      due += 4 * BEAT;
    }
  };
  /** Говорит фигурка — музыка отступает. Шаги и щелчки её не трогают, иначе она бы всё время проваливалась. */
  const duck = (name: string) => {
    if (!name.includes("-")) return;
    const ctx = desk()?.ctx;
    if (!ctx || !volume) return;
    const now = ctx.currentTime;
    volume.gain.cancelScheduledValues(now);
    volume.gain.setTargetAtTime(LEVEL * 0.4, now, 0.05);
    volume.gain.setTargetAtTime(LEVEL, now + 0.9, 0.5);
  };
  const timer = setInterval(pump, 250);
  onSound.add(duck);
  pump();
  return () => {
    clearInterval(timer);
    onSound.delete(duck);
    if (!volume) return;
    const { context, gain } = volume;
    gain.cancelScheduledValues(context.currentTime);
    gain.setTargetAtTime(0, context.currentTime, 0.12);
    const last = volume;
    setTimeout(() => last.disconnect(), 900);
  };
}

/** Музыка на планшете: играет, пока на экране игра, и молчит, когда партия спит или вкладка спрятана. */
export function useMusic(on: boolean) {
  const muted = useMuted();
  const silent = useMusicOff();
  const play = on && !muted && !silent;
  useEffect(() => {
    if (!play) return;
    let stop: (() => void) | null = document.visibilityState === "visible" ? perform() : null;
    const onShow = () => {
      stop?.();
      stop = document.visibilityState === "visible" ? perform() : null;
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      stop?.();
    };
  }, [play]);
}
