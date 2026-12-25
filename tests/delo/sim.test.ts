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
  if (g.phase === "play") for (const p of publicView(g, 0).players) assert.ok(!("dirty" in p));
}

it("1000 партий: каждая доходит до конца, банкротства бывают, но не в первые 15 минут", () => {
  const all = Array.from({ length: 1000 }, (_, i) => simulate(1000 + i, 2 + (i % 3), healthy));
  const broke = all.flatMap((r) => r.brokeAt);
  const withBroke = all.filter((r) => r.brokeAt.length).length;
  const longest = Math.max(...all.map((r) => r.steps));
  console.log(`партий: ${all.length}, доиграно: ${all.filter((r) => r.ok).length}, с банкротством: ${withBroke}, самое раннее: ${Math.min(...broke).toFixed(1)} мин, решений в партии до ${longest}, длительность до ${Math.max(...all.map((r) => r.minutes)).toFixed(0)} мин`);
  assert.ok(all.every((r) => r.ok), "все партии закончились");
  assert.ok(withBroke >= 10, "банкротства бывают");
  assert.ok(Math.min(...broke) > 15, "не в первые 15 минут");
  assert.ok(Math.max(...all.map((r) => r.minutes)) < 60, "быстрая партия не растягивается");
});
