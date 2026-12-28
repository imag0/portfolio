import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import { Glide, Spring, arrive, enter, grow, squash } from "../../src/delo/scene/motion";

/** Когда движение впервые прошло эту долю пути. */
const reach = (f: (t: number) => number, part: number) => {
  for (let t = 0; t < 5; t += 0.001) if (f(t) >= part) return t;
  return Infinity;
};

describe("Движение по законам мультипликации", () => {
  it("всё заканчивается точно на месте: ни дома, ни фигурки не остаются кривыми", () => {
    assert.deepEqual(grow(1), { tall: 1, wide: 1 });
    assert.ok(Math.abs(grow(0.999).tall - 1) < 0.001);
    assert.deepEqual([arrive(0), arrive(1), enter(0.6), enter(9)], [0, 1, 1, 1]);
    for (const [speed, calm] of [[15, 0.32], [23, 0.34], [46, 0.16]]) {
      const s = new Spring(speed, calm);
      s.kick(0.4);
      for (let i = 0; i < 180; i++) s.to(0, 1 / 60);
      assert.equal(s.x, 0, `пружина ${speed}`);
    }
  });
  it("разгон резкий, остановка мягкая, назад никто не едет", () => {
    for (let k = 0; k < 1; k += 0.01) assert.ok(arrive(k + 0.01) >= arrive(k));
    assert.ok(arrive(0.5) > 0.6 && 1 - arrive(0.95) < 0.006);
  });
  it("дом ждёт камеру, выскакивает вдвое резче прежнего, перелетает и садится, не раздавив соседей", () => {
    const old = (x: number) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
    const now = (k: number) => grow(k).tall;
    const rise = (f: (k: number) => number) => reach(f, 0.9) - reach(f, 0.1);
    assert.ok(rise(now) * 2 < rise(old), `${rise(now)} против ${rise(old)}`);
    assert.ok(Math.abs(reach(now, 0.9) - reach(old, 0.9)) < 0.06, "готов тогда же, когда и раньше");
    let [top, wide] = [0, 0];
    for (let k = 0; k <= 1; k += 0.01) [top, wide] = [Math.max(top, grow(k).tall), Math.max(wide, grow(k).wide)];
    assert.ok(top > 1.08 && top < 1.25 && wide <= 1.12);
  });
  it("толчок пружины отклоняет её на столько, на сколько просили", () => {
    const s = new Spring(23, 0.34);
    s.kick(-0.3);
    let low = 0;
    for (let i = 0; i < 120; i++) low = Math.min(low, s.to(0, 1 / 120));
    assert.ok(Math.abs(low + 0.3) < 0.03, String(low));
  });
  it("на медленном планшете всё выглядит так же и не взрывается", () => {
    const run = (hz: number) => {
      const [s, g, at] = [new Spring(23, 0.34), new Glide(), new THREE.Vector3()];
      s.kick(0.3);
      for (let i = 0; i < hz * 0.4; i++) {
        s.to(0, 1 / hz);
        g.move(at, new THREE.Vector3(10, 0, 0), 7, 1 / hz);
      }
      return [s.x, at.x];
    };
    const [fast, slow] = [run(120), run(10)];
    assert.ok(Math.abs(fast[0] - slow[0]) < 0.02 && Math.abs(fast[1] - slow[1]) < 0.01, JSON.stringify([fast, slow]));
  });
  it("камера доезжает раньше прежнего, трогается плавно и не проскакивает", () => {
    const [g, at] = [new Glide(), new THREE.Vector3()];
    const path = Array.from({ length: 240 }, () => (g.move(at, new THREE.Vector3(1, 0, 0), 8.5, 1 / 120), at.x));
    assert.ok(path[0] < 0.01 && Math.max(...path) <= 1);
    assert.ok((path.findIndex((x) => x > 0.9) / 120) * 1.4 < Math.log(10) / 3.4);
  });
  it("сплющили — объём прежний", () => {
    const o = new THREE.Object3D();
    squash(o, 0.7, 1.3);
    assert.ok(Math.abs(o.scale.x * o.scale.y * o.scale.z - 1.3 ** 3) < 1e-9);
  });
});
