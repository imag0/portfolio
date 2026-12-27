import assert from "node:assert/strict";
import { it } from "node:test";
import { upgrade } from "../../src/delo/engine";
import type { Game } from "../../src/delo/types";
import { publicView } from "../../src/delo/view";
import { simulate } from "./sim";

/** Проверка после каждого шага: ни отрицательных денег, ни потерянных точек, ни чужих грязных в общем виде. */
function healthy(g: Game) {
  for (const p of g.players) {
    assert.ok(Number.isInteger(p.clean) && p.clean >= 0, `чистые ${p.clean}`);
    assert.ok(Number.isInteger(p.dirty) && p.dirty >= 0, `грязные ${p.dirty}`);
    assert.ok(Number.isInteger(p.debt) && p.debt >= 0, `долг ${p.debt}`);
    if (p.broke) assert.ok(!Object.values(g.assets).some((a) => a.owner === p.id));
  }
  assert.ok(g.stack.length < 12, "стопка вопросов не растёт");
  // сервер читает партию через upgrade: у новой партии он не должен ничего менять
  const stored = JSON.stringify(g);
  assert.equal(JSON.stringify(upgrade(JSON.parse(stored) as Game)), stored, `upgrade портит партию на вопросе ${g.stack.at(-1)?.t}`);
  // на планшет и чужие телефоны слово «dirty» не уходит нигде: ни в игроках, ни в журнале, ни в ставках
  if (g.phase === "play") {
    const seen = JSON.stringify(publicView(g, 0));
    const leak = seen.indexOf('"dirty"');
    assert.ok(leak < 0, `утечка грязных в общий вид: ${seen.slice(leak - 80, leak + 20)}`);
  }
}

/** Личная книжка сходится с кошельком до доллара: ни одно списание не остаётся без объяснения. */
for (const style of ["ring", "isles"] as const) it(`каждый доллар объяснён в книжке игрока: ${style}`, () => {
  for (let i = 0; i < 150; i++) {
    const seen = new Map<number, { funds: number; n: number }>();
    simulate(7000 + i, 2 + (i % 3), (g) => {
      for (const p of g.players) {
        const now = { funds: p.clean + p.dirty, n: p.book.at(-1)?.n ?? 0 };
        const was = seen.get(p.id);
        seen.set(p.id, now);
        if (!was || now.n - was.n >= p.book.length) continue;
        const told = p.book.filter((e) => e.n > was.n).reduce((sum, e) => sum + e.sum, 0);
        assert.ok(Math.abs(now.funds - was.funds - told) <= 1, `${now.funds - was.funds} вместо ${told}: ${JSON.stringify(p.book.at(-1))}`);
      }
    }, 20000, style);
  }
});

for (const style of ["ring", "isles"] as const) it(`1000 партий, ${style}: каждая доходит до конца, банкротства редки и не бывают в первые 15 минут`, () => {
  const all = Array.from({ length: 1000 }, (_, i) => simulate(1000 + i, 2 + (i % 3), healthy, 20000, style));
  const broke = all.flatMap((r) => r.brokeAt);
  const withBroke = all.filter((r) => r.brokeAt.length).length;
  const longest = Math.max(...all.map((r) => r.steps));
  console.log(`${style}, партий: ${all.length}, доиграно: ${all.filter((r) => r.ok).length}, с банкротством: ${withBroke}, самое раннее: ${broke.length ? Math.min(...broke).toFixed(1) : "нет"} мин, решений в партии до ${longest}, длительность до ${Math.max(...all.map((r) => r.minutes)).toFixed(0)} мин`);
  assert.ok(all.every((r) => r.ok), "все партии закончились");
  // дорогу не выбирают, поэтому дорогую точку уже не обойти: банкротство случается чаще, чем раньше
  assert.ok(withBroke <= 100, "карта не превращается в минное поле");
  assert.ok(broke.every((t) => t > 15), "не в первые 15 минут");
  assert.ok(Math.max(...all.map((r) => r.minutes)) < 60, "быстрая партия не растягивается");
});
