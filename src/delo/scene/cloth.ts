import * as THREE from "three";

/**
 * Купюра в руке: лист из точек на пружинках. Взял за край, и она гнётся и висит, как настоящая.
 * Расчёт листа по мотивам «Folding bill» из Bencho, © 2026 Lorenzo Cabra, лицензия MIT.
 * Наше: печатная бумага вместо стекла, вес, и её можно не только мять, но и отдать.
 */

const NX = 25;
const NY = 12;
/** ширина листа в своих единицах; в точки экрана переводит масштаб */
const W = 3;
const H = 1.41;
const STEP = 1 / 120;
const PASSES = 10;
/** сильнее этого лист не складывается: иначе острый шов */
const CREASE = 0.8;
const BEND = 0.3;
/** быстрее рука лист не дёргает: иначе он сминается в комок */
const REACH = 0.07;

type Link = { a: number; b: number; len: number; k: number };

export class Cloth {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private rest: Float32Array;
  private pos: Float32Array;
  private prev: Float32Array;
  private links: Link[] = [];
  private held = -1;
  private hand = { x: 0, y: 0 };
  /** точка под пальцем, догоняет руку */
  private pinch = { x: 0, y: 0 };
  private left = 0;
  private flown = false;
  private debt = 0;
  private t = 0;
  /** чем резче машут, тем сильнее волна */
  private rush = 0;

  constructor(map: THREE.Texture) {
    const geometry = new THREE.PlaneGeometry(W, H, NX - 1, NY - 1);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.95 }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.rest = new Float32Array(geometry.attributes.position.array);
    this.pos = this.rest.slice();
    this.prev = this.rest.slice();
    const tie = (a: number, b: number, k: number) => this.links.push({ a, b, k, len: Math.hypot(this.rest[a * 3] - this.rest[b * 3], this.rest[a * 3 + 1] - this.rest[b * 3 + 1]) });
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const n = j * NX + i;
        const [right, down] = [i < NX - 1, j < NY - 1];
        if (right) tie(n, n + 1, 1);
        if (down) tie(n, n + NX, 1);
        if (right && down) {
          tie(n, n + NX + 1, 0.7);
          tie(n + 1, n + NX, 0.7);
        }
        // через одну: держат лист от сгиба
        if (i < NX - 2) tie(n, n + 2, -1);
        if (j < NY - 2) tie(n, n + NX * 2, -1);
      }
  }

  get busy() {
    return this.mesh.visible;
  }

  /** Взяли купюру, лежащую в этом месте экрана, за точку под пальцем. */
  grab(box: { left: number; top: number; width: number; height: number }, x: number, y: number) {
    this.mesh.scale.setScalar(box.width / W);
    this.mesh.position.set(box.left + box.width / 2, -(box.top + box.height / 2), 200);
    this.pos.set(this.rest);
    this.prev.set(this.rest);
    this.flown = false;
    this.left = 0;
    this.debt = 0;
    this.pull(x, y);
    let best = Infinity;
    for (let n = 0; n < this.pos.length / 3; n++) {
      const far = Math.hypot(this.pos[n * 3] - this.hand.x, this.pos[n * 3 + 1] - this.hand.y);
      if (far < best) [best, this.held] = [far, n];
    }
    this.pinch = { ...this.hand };
    this.mesh.visible = true;
  }
  pull(x: number, y: number) {
    const s = this.mesh.scale.x;
    const to = { x: (x - this.mesh.position.x) / s, y: (-y - this.mesh.position.y) / s };
    if (this.held >= 0) this.rush = Math.min(1, this.rush + Math.hypot(to.x - this.hand.x, to.y - this.hand.y) * 0.4);
    this.hand = to;
  }
  /** Отпустили: отдал — улетает вверх, передумал — ложится обратно. */
  release(pay: boolean) {
    if (!this.mesh.visible) return;
    this.held = -1;
    this.flown = pay;
    this.left = pay ? 0.7 : 0.45;
    // рывок: верх листа уходит первым, низ тянется следом
    if (pay) for (let n = 0; n < this.pos.length / 3; n++) this.prev[n * 3 + 1] = this.pos[n * 3 + 1] - (0.055 + 0.045 * (this.rest[n * 3 + 1] / H + 0.5));
  }

  tick(dt: number) {
    if (!this.mesh.visible) return;
    if (this.held < 0 && (this.left -= dt) <= 0) {
      this.mesh.visible = false;
      return;
    }
    this.t += dt;
    this.rush *= Math.exp(-2.2 * dt);
    this.debt = Math.min(0.05, this.debt + dt);
    for (; this.debt >= STEP; this.debt -= STEP) this.step();
    const at = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    (at.array as Float32Array).set(this.pos);
    at.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  private step() {
    const { pos, prev, rest, held } = this;
    const loose = held >= 0 || this.flown;
    const home = loose ? 0 : 0.3;
    for (let n = 0; n < pos.length / 3; n++) {
      const k = n * 3;
      // бумага никогда не лежит ровно: лёгкая волна даёт складкам, с чего начаться
      const bow = Math.sin(rest[k] * 2.3 + rest[k + 1] * 0.9 + this.t * (3 + this.rush * 9)) * (0.2 + this.rush * 0.1) + Math.cos(rest[k + 1] * 3.2 + rest[k] * 0.7) * 0.12;
      for (let c = 0; c < 3; c++) {
        const p = pos[k + c];
        let next = p + (p - prev[k + c]) * (this.flown ? 0.996 : 0.972);
        if (c === 2) next += ((loose ? bow : 0) - p) * (loose ? 0.05 : 0.25);
        else next += (rest[k + c] - p) * home * 0.25;
        if (c === 1 && held >= 0) next -= 5 * STEP * STEP;
        prev[k + c] = p;
        pos[k + c] = next;
      }
    }
    const [hx, hy] = [this.hand.x - this.pinch.x, this.hand.y - this.pinch.y];
    const part = Math.min(0.3, REACH / (Math.hypot(hx, hy) || 1));
    this.pinch.x += hx * part;
    this.pinch.y += hy * part;
    const pin = () => {
      if (held < 0) return;
      pos[held * 3] = this.pinch.x;
      pos[held * 3 + 1] = this.pinch.y;
    };
    pin();
    for (let pass = 0; pass < PASSES; pass++) {
      for (const { a: na, b: nb, len, k } of this.links) {
        const [a, b] = [na * 3, nb * 3];
        const [dx, dy, dz] = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]];
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        const w = k < 0 && d < len * CREASE ? (d - len * CREASE) / d / 2 : ((k < 0 ? BEND : k) * (d - len)) / d / 2;
        const [ma, mb] = na === held ? [0, 2] : nb === held ? [2, 0] : [1, 1];
        pos[a] += dx * w * ma;
        pos[a + 1] += dy * w * ma;
        pos[a + 2] += dz * w * ma;
        pos[b] -= dx * w * mb;
        pos[b + 1] -= dy * w * mb;
        pos[b + 2] -= dz * w * mb;
      }
    }
    pin();
  }
}
