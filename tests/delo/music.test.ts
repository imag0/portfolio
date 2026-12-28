import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BARS, BEAT, barOf, chordAt, tonesOf, type Note } from "../../src/delo/ui/music";

const all = Array.from({ length: BARS }, (_, i) => barOf(i));
const LEADS = ["clarinet", "vibes", "trumpet"];
const tune = (bar: Note[]) => bar.filter((n) => LEADS.includes(n.part));

describe("Музыка", () => {
  it("круг длится почти пять минут и замыкается без шва", () => {
    assert.ok(BARS * 4 * BEAT > 280 && BARS * 4 * BEAT < 310);
    assert.deepEqual(barOf(BARS), barOf(0));
    assert.deepEqual(barOf(BARS + 37), barOf(37));
  });
  it("долгие ноты мелодии и сильные доли баса попадают в аккорд", () => {
    all.forEach((bar, i) => {
      const tones = tonesOf(chordAt(i));
      for (const n of tune(bar)) if (n.long >= 0.9) assert.ok(tones.includes(n.note % 12), `такт ${i}: ${n.note} против ${chordAt(i)}`);
      const [first, second, third] = bar.filter((n) => n.part === "bass");
      for (const n of [first, second, third]) assert.ok(tones.includes(n.note % 12), `бас, такт ${i}: ${n.note}`);
    });
  });
  it("ноты не вылезают из такта, бас слышно на маленьком динамике, верх не режет слух", () => {
    all.forEach((bar, i) => {
      for (const n of bar) assert.ok(n.beat >= 0 && n.beat < 4 && n.long > 0 && n.loud > 0 && n.loud <= 1, `такт ${i}`);
      for (const n of bar.filter((x) => x.part === "bass")) assert.ok(n.note >= 40 && n.note <= 57, `бас ${n.note}`);
      for (const n of tune(bar)) assert.ok(n.note >= 45 && n.note <= 77, `мелодия ${n.note}`);
    });
  });
  it("солист один, и он не играет две ноты сразу", () => {
    all.forEach((bar, i) => {
      const line = tune(bar).sort((a, b) => a.beat - b.beat);
      assert.ok(new Set(line.map((n) => n.part)).size <= 1);
      line.slice(1).forEach((n, k) => assert.ok(line[k].beat + line[k].long <= n.beat + 0.15, `такт ${i}, доля ${n.beat}`));
    });
  });
  it("не надоедает: куплеты разные, а в третьем мелодия отдыхает", () => {
    const verse = (n: number) => all.slice(n * 32, n * 32 + 32);
    const texts = [0, 1, 2, 3].map((n) => JSON.stringify(verse(n).map(tune)));
    assert.equal(new Set(texts).size, 4);
    const count = (n: number) => verse(n).flatMap(tune).length;
    assert.ok(count(2) < count(0) * 0.65, `${count(2)} против ${count(0)}`);
  });
  it("нагрузка маленькая: в такте не больше трёх десятков нот", () => {
    assert.ok(Math.max(...all.map((b) => b.length)) <= 32);
  });
});
