/**
 * Как часто рисовать город. Экран планшета обновляется до 165 раз в секунду, и рисовать на каждое обновление — только греть его:
 * глазу хватает шестидесяти, а пока все думают, и того меньше.
 */
export type Mood = "busy" | "calm" | "idle" | "asleep";

/** Сколько секунд должно пройти с прошлого кадра. Чуть меньше ровной доли, чтобы кадры ложились на обновления экрана без рывков. */
const GAPS: Record<Mood, number> = {
  busy: 0.0105, // экран 60 и 90 Гц — каждый кадр, 120–165 Гц — через один
  calm: 0.03, // тридцать кадров
  idle: 0.045, // двадцать: на карте едва шевелятся море и дым
  asleep: 1,
};

export const due = (mood: Mood, passed: number) => passed >= GAPS[mood];

/** quiet — сколько секунд на карте ничего не происходит. */
export function moodOf({ asleep, playing, still, quiet }: { asleep: boolean; playing: boolean; still: boolean; quiet: number }): Mood {
  if (asleep) return "asleep";
  if (playing || quiet <= 3) return "busy";
  // крупный план ждёт ответа: фигурки на нём ещё шевелятся
  if (still) return "calm";
  return quiet > 30 ? "idle" : "calm";
}
