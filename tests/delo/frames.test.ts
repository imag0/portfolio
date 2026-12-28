import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { due, moodOf, type Mood } from "../../src/delo/scene/frames";

/** Сколько кадров в секунду выйдет на экране с такой частотой и ровно ли они идут. */
function rate(mood: Mood, hz: number) {
  const steps: number[] = [];
  for (let i = 1, last = 0; i <= hz * 4; i++) {
    if (!due(mood, (i - last) / hz)) continue;
    steps.push(i - last);
    last = i;
  }
  return { fps: steps.length / 4, even: new Set(steps).size === 1 };
}

describe("Частота кадров", () => {
  it("на быстрых экранах рисуем через раз, на обычных — каждый кадр, и всегда ровно", () => {
    assert.deepEqual([60, 90, 120, 144, 165].map((hz) => Math.round(rate("busy", hz).fps)), [60, 90, 60, 72, 83]);
    for (const hz of [60, 90, 120, 144, 165]) for (const mood of ["busy", "calm", "idle"] as const) assert.ok(rate(mood, hz).even, `${mood} ${hz}`);
  });
  it("чем тише на столе, тем реже кадры", () => {
    for (const hz of [60, 120, 165]) {
      const [busy, calm, idle, asleep] = (["busy", "calm", "idle", "asleep"] as const).map((m) => rate(m, hz).fps);
      assert.ok(busy > calm && calm > idle && idle >= 18 && asleep <= 1, `${hz}: ${[busy, calm, idle, asleep]}`);
    }
  });
  it("анимация всегда идёт на полной скорости", () => {
    const at = (quiet: number, playing = false, still = false, asleep = false) => moodOf({ asleep, playing, still, quiet });
    assert.equal(at(500, true), "busy");
    assert.deepEqual([at(1), at(10), at(60)], ["busy", "calm", "idle"]);
    assert.equal(at(60, false, true), "calm", "крупный план не замирает");
    assert.equal(at(0, true, true, true), "asleep");
  });
});
