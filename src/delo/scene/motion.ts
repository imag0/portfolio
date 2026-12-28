import * as THREE from "three";

/**
 * Движение по двенадцати законам мультипликации. Длительности задаёт партия, и они не меняются: здесь решается, на что уходит это время.
 * Общий рецепт: короткий замах, резкий старт, мягкая остановка, а после остановки ещё чуть-чуть качнуться.
 */

/** Пружина: сама даёт разгон, перелёт и затухание. Вес предмета — это её частота. */
export class Spring {
  x = 0;
  private v = 0;
  /** speed — как быстро догоняет (радиан в секунду), calm — как быстро успокаивается: 1 — без качания. */
  constructor(
    private speed: number,
    private calm: number,
  ) {}
  to(goal: number, dt: number) {
    // мелкими шагами: на просевшем кадре пружина не должна взорваться
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.v += ((goal - this.x) * this.speed ** 2 - 2 * this.calm * this.speed * this.v) * h;
      this.x += this.v * h;
    }
    if (Math.abs(this.x - goal) < 1e-4 && Math.abs(this.v) < 1e-3) {
      this.x = goal;
      this.v = 0;
    }
    return this.x;
  }
  /** Толчок, от которого пружина отклонится примерно на столько. */
  kick(by: number) {
    this.v += by * this.speed * Math.exp((this.calm * Math.acos(this.calm)) / Math.sqrt(1 - this.calm ** 2));
  }
}

/** Камера: трогается плавно, доезжает без рывка и не пролетает мимо. */
export class Glide {
  private v = new THREE.Vector3();
  private gap = new THREE.Vector3();
  private push = new THREE.Vector3();
  move(at: THREE.Vector3, goal: THREE.Vector3, speed: number, dt: number) {
    // точное решение, а не шажки: одинаково выглядит при любой частоте кадров
    const fade = Math.exp(-speed * dt);
    this.gap.subVectors(at, goal);
    this.push.copy(this.v).addScaledVector(this.gap, speed).multiplyScalar(dt);
    this.v.addScaledVector(this.push, -speed).multiplyScalar(fade);
    at.copy(goal).add(this.gap.add(this.push).multiplyScalar(fade));
  }
  stop() {
    this.v.set(0, 0, 0);
  }
}

/** Последний шаг: подходит на полном ходу и мягко встаёт. */
export const arrive = (k: number) => k + k * k - k ** 3;
/** Качнулся и успокоился: 1 в нуле, дальше затухает. До нуля — ничего. */
export const wobble = (t: number, speed = 22, fade = 8) => (t <= 0 ? 0 : Math.exp(-fade * t) * Math.cos(speed * t));
/** То же, но начинается с нуля: для удара по тому, что стояло спокойно. */
export const ring = (t: number, speed = 20, fade = 7) => (t <= 0 ? 0 : Math.exp(-fade * t) * Math.sin(speed * t));

/** Сплющить или вытянуть, не меняя объёма. */
export const squash = (o: THREE.Object3D, tall: number, size = 1) => {
  const thin = 1 / Math.sqrt(Math.max(0.3, tall));
  o.scale.set(size * thin, size * tall, size * thin);
};

/** Сколько дом ждёт, прижавшись к земле: за это время камера успевает к нему доехать. Доля всего роста. */
export const CROUCH = 0.26;
/** Дом вырастает рывком, перелетает и садится. k — от 0 до 1. Соседей не задевает: вширь раздаётся чуть-чуть. */
export function grow(k: number): { tall: number; wide: number } {
  if (k >= 1) return { tall: 1, wide: 1 };
  const u = Math.max(0, (k - CROUCH) / (1 - CROUCH));
  const tall = Math.max(0.05, 1 - Math.exp(-6 * u) * Math.cos(11 * u) * (1 - u));
  return { tall, wide: Math.min(1.12, 1 / Math.sqrt(Math.max(0.4, tall))) };
}

/** Крупный план выскакивает на сцену. */
export const enter = (t: number) => (t >= 0.6 ? 1 : 1 - 0.24 * wobble(t + 1e-6, 14, 9));
