import type { Point } from "./crossing";
import { clamp, drawLabel, drawLine, drawRing } from "./pinned";

/** Written by ops/traffic/build.py. Metres east and north of the middle of the chart, one entry per `step` seconds. */
export type Kind = "passenger" | "cargo" | "tanker" | "tug" | "pilot" | "yacht" | "fishing" | "other";
type Track = { kind: Kind; from: number; track: number[]; course: number[]; speed: number[]; ahead: number[][] };
export type Recording = {
  start: string; seconds: number; step: number; horizons: number[]; radius: number[];
  bounds: [west: number, south: number, east: number, north: number];
  ships: Track[]; moored: Point[]; wakes: number[][];
};
export type Reading = { kind: Kind; speed: number; course: number; miss?: number; inside?: boolean };

const METRES_PER_MILE = 1852;
/** Seconds of the recording that pass in one second. */
const PACE = 12;
const CLOSEST = 0.5;
/** Lengths of the scale bar, in nautical miles. */
const SCALES = [0.5, 0.2, 0.1];
const REACH_PX = 34;
const TAP_PX = 7;
const FOLLOW_MS = 260;
const PULSE_SECONDS = 2.6;
const MAX_DENSITY = 2.5;
const HULL = "M0-11C3.4-7 4-3 4 1V9H-4V1C-4-3-3.4-7 0-11Z";

const pointOf = (list: number[], i: number): Point => [list[2 * i], list[2 * i + 1]];
const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function positionAt({ track, from }: Track, time: number, step: number): Point | undefined {
  const at = (time - from) / step;
  if (at < 0 || at > track.length / 2 - 1) return undefined;
  const [a, b] = [pointOf(track, Math.floor(at)), pointOf(track, Math.ceil(at))];
  return [a[0] + (b[0] - a[0]) * (at % 1), a[1] + (b[1] - a[1]) * (at % 1)];
}

/** What the chart knows about a ship at a moment, and how far off the newest prediction turned out to be. */
export function readingAt({ ships, step, horizons, radius }: Recording, index: number, time: number): Reading | undefined {
  const ship = ships[index];
  if (!positionAt(ship, time, step)) return undefined;
  const made = Math.floor((time - ship.from) / step);
  const last = horizons.length - 1;
  const later = made + horizons[last] / step;
  const known = { kind: ship.kind, speed: ship.speed[made], course: ship.course[made] };
  if (later >= ship.course.length) return known;
  const miss = gap(pointOf(ship.ahead[made], last), pointOf(ship.track, later));
  return { ...known, miss, inside: miss <= radius[last] };
}

/** The ship that covers the most water, so that the chart opens on something worth watching. */
export function busiest({ ships }: Recording) {
  const sailed = ships.map(({ speed }) => speed.reduce((sum, value) => sum + value, 0));
  return sailed.indexOf(Math.max(...sailed));
}

type Options = { font: string; still: boolean; label: (kind: Kind) => string; scale: (miles: number) => string; onTime: (time: number) => void; onChoose: (index: number) => void };
export type Chart = ReturnType<typeof createChart>;

/** Draws the recording on a canvas that can be dragged, pinched and tapped. The page keeps scrolling under an upward swipe. */
export function createChart(canvas: HTMLCanvasElement, recording: Recording, { font, still, label, scale, onTime, onChoose }: Options) {
  const ctx = canvas.getContext("2d")!;
  const { bounds: [west, south, east, north], ships, step, seconds, horizons, radius } = recording;
  const hull = new Path2D(HULL);
  const wakes = new Path2D();
  for (const wake of recording.wakes) for (let i = 0; i < wake.length / 2; i++) wakes[i ? "lineTo" : "moveTo"](...pointOf(wake, i));

  let width = 0;
  let height = 0;
  let view = { x: 0, y: 0, k: 0 };
  let time = 0;
  let chosen = 0;
  let playing = false;
  let near = false;
  let following = true;
  let touched = false;
  let frame = 0;
  let last = 0;

  const widest = () => Math.min(width / (east - west), height / (north - south));
  const place = ([x, y]: Point): Point => [width / 2 + (x - view.x) * view.k, height / 2 - (y - view.y) * view.k];
  /** Keeps the water on the screen: the chart stops at its edges, or stays in the middle when it is smaller than the frame. */
  const hold = (x: number, y: number, k: number) => {
    const [halfX, halfY] = [width / 2 / k, height / 2 / k];
    return {
      x: east - west > 2 * halfX ? clamp(x, west + halfX, east - halfX) : (west + east) / 2,
      y: north - south > 2 * halfY ? clamp(y, south + halfY, north - halfY) : (south + north) / 2,
      k,
    };
  };

  const draw = () => {
    if (!width) return;
    const density = canvas.width / width;
    ctx.setTransform(density, 0, 0, density, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const [left, top] = place([0, 0]);
    const cell = METRES_PER_MILE * view.k;
    for (let x = left % cell; x < width; x += cell) drawLine(ctx, [[x, 0], [x, height]], { color: "#162833", width: 0.8 });
    for (let y = top % cell; y < height; y += cell) drawLine(ctx, [[0, y], [width, y]], { color: "#162833", width: 0.8 });

    ctx.save();
    ctx.translate(left, top);
    ctx.scale(view.k, -view.k);
    ctx.strokeStyle = "#8fc3d6";
    ctx.globalAlpha = 0.17;
    ctx.lineWidth = 1 / view.k;
    ctx.stroke(wakes);
    ctx.restore();
    for (const boat of recording.moored) drawRing(ctx, place(boat), 2.5, { color: "#6d7f89", width: 1 });

    const ship = ships[chosen];
    const at = positionAt(ship, time, step);
    if (at) {
      const made = Math.floor((time - ship.from) / step);
      const expected = horizons.map((_, i) => place(pointOf(ship.ahead[made], i)));
      horizons.forEach((_, i) => drawRing(ctx, expected[i], radius[i] * view.k, { color: "#fff", width: 1.1, alpha: 0.35 + 0.15 * i }, "#ffffff10"));
      drawLine(ctx, [place(at), ...expected], { color: "#fff", width: 1.8 });

      const later = made + horizons[horizons.length - 1] / step;
      const sailed = [at];
      for (let i = made + 1; i <= Math.min(later, ship.course.length - 1); i++) sailed.push(pointOf(ship.track, i));
      drawLine(ctx, sailed.map(place), { color: "#9fdcf2", width: 2.4, dash: [2.4, 5] });
      if (later < ship.course.length) {
        const end = place(pointOf(ship.track, later));
        const outside = readingAt(recording, chosen, time)?.inside === false;
        if (outside) drawLine(ctx, [expected[expected.length - 1], end], { color: "#ffb648", width: 1.5 });
        drawRing(ctx, end, 4, { color: outside ? "#ffb648" : "#9fdcf2" }, outside ? "#ffb648" : "#9fdcf2");
      }
    }

    ships.forEach((other, i) => {
      const spot = positionAt(other, time, step);
      if (!spot) return;
      const [x, y] = place(spot);
      // Until someone picks a ship, the others say that they can be picked.
      if (!touched && !still && i !== chosen) {
        const beat = ((time / PACE + i * 0.37) % PULSE_SECONDS) / PULSE_SECONDS;
        drawRing(ctx, [x, y], 9 + 15 * beat, { color: "#fff", width: 1.3, alpha: 0.6 * (1 - beat) });
      }
      const size = other.kind === "yacht" ? 0.78 : 1.05;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((other.course[Math.floor((time - other.from) / step)] * Math.PI) / 180);
      ctx.scale(size, size);
      ctx.fillStyle = i === chosen ? "#fff" : "#b4c1c8";
      ctx.strokeStyle = "#07121a";
      ctx.lineWidth = 3;
      ctx.stroke(hull);
      ctx.fill(hull);
      ctx.restore();
    });
    if (at) {
      const [x, y] = place(at);
      const right = x > width * 0.72;
      drawLabel(ctx, label(ship.kind), [x + (right ? -16 : 16), y - 13], { font, size: 14, align: right ? "right" : "left" });
    }

    const miles = SCALES.find((length) => length * METRES_PER_MILE * view.k < width * 0.34) ?? SCALES[SCALES.length - 1];
    const bar = miles * METRES_PER_MILE * view.k;
    const edge = width - 20;
    drawLine(ctx, [[edge - bar, 22], [edge - bar, 28], [edge, 28], [edge, 22]], { color: "#b4c1c8", width: 1.3 });
    drawLabel(ctx, scale(miles), [edge - bar / 2, 46], { font, size: 13, weight: 500, align: "center", color: "#b4c1c8" });
  };

  const tick = (now: number) => {
    frame = 0;
    const passed = Math.min(100, now - last);
    last = now;
    if (playing) {
      const before = Math.floor(time / step);
      time = (time + (passed / 1000) * PACE) % seconds;
      if (Math.floor(time / step) !== before) onTime(time);
    }
    const target = following ? positionAt(ships[chosen], time, step) : undefined;
    let moving = false;
    if (target) {
      const goal = hold(...target, view.k);
      const part = still ? 1 : 1 - Math.exp(-passed / FOLLOW_MS);
      moving = gap([goal.x, goal.y], [view.x, view.y]) * view.k > 0.5;
      view = moving ? { ...view, x: view.x + (goal.x - view.x) * part, y: view.y + (goal.y - view.y) * part } : goal;
    }
    draw();
    if (playing || moving) request();
  };
  const request = () => {
    if (!near || frame) return;
    if (last < performance.now() - 100) last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  /** Zooms about a point on the screen, so that the water under the fingers stays there. */
  const zoom = (factor: number, [px, py]: Point = [width / 2, height / 2]) => {
    const k = clamp(view.k * factor, widest(), CLOSEST);
    const [x, y] = [view.x + (px - width / 2) / view.k, view.y - (py - height / 2) / view.k];
    view = hold(x - (px - width / 2) / k, y + (py - height / 2) / k, k);
    request();
  };
  const pan = (dx: number, dy: number) => {
    following = false;
    view = hold(view.x - dx / view.k, view.y + dy / view.k, view.k);
    request();
  };
  const choose = (index: number) => {
    chosen = index;
    touched = true;
    onChoose(index);
    request();
  };

  const fingers = new Map<number, Point>();
  let travelled = 0;
  const local = ({ clientX, clientY }: PointerEvent | WheelEvent): Point => {
    const { left, top } = canvas.getBoundingClientRect();
    return [clientX - left, clientY - top];
  };
  const down = (event: PointerEvent) => {
    if (event.button) return;
    if (!fingers.size) travelled = 0;
    fingers.set(event.pointerId, local(event));
    canvas.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    const before = fingers.get(event.pointerId);
    if (!before) return;
    const now = local(event);
    const [dx, dy] = [now[0] - before[0], now[1] - before[1]];
    const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1];
    travelled += Math.hypot(dx, dy);
    // A trembling finger is still a tap.
    if (!other && travelled < TAP_PX) return;
    fingers.set(event.pointerId, now);
    if (other) {
      zoom(gap(now, other) / Math.max(1, gap(before, other)), [(now[0] + other[0]) / 2, (now[1] + other[1]) / 2]);
      pan(dx / 2, dy / 2);
    } else pan(dx, dy);
  };
  const up = (event: PointerEvent) => {
    const tapped = fingers.size === 1 && travelled < TAP_PX && event.type === "pointerup";
    if (!fingers.delete(event.pointerId) || !tapped) return;
    const finger = local(event);
    const [best] = ships
      .map((ship, index) => ({ index, spot: positionAt(ship, time, step) }))
      .flatMap(({ index, spot }) => (spot ? [{ index, away: gap(place(spot), finger) }] : []))
      .sort((a, b) => a.away - b.away);
    if (best?.away < REACH_PX) choose(best.index);
  };
  /** Only a pinch on a trackpad zooms. A plain wheel belongs to the page. */
  const wheel = (event: WheelEvent) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    zoom(Math.exp(-event.deltaY / 120), local(event));
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", wheel, { passive: false });

  const size = new ResizeObserver(() => {
    const density = Math.min(MAX_DENSITY, window.devicePixelRatio || 1);
    const first = !width;
    [width, height] = [canvas.clientWidth, canvas.clientHeight];
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    if (!width) return;
    const k = clamp(first ? Math.max(widest() * 1.55, 0.14) : view.k, widest(), CLOSEST);
    view = hold(...((first && positionAt(ships[chosen], time, step)) || ([view.x, view.y] as Point)), k);
    draw();
  });
  size.observe(canvas);
  const screen = new IntersectionObserver(([entry]) => {
    near = entry.isIntersecting;
    if (near) request();
    else {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  });
  screen.observe(canvas);

  return {
    zoom,
    pan,
    /** Picks a ship without a tap and brings the chart to it. */
    show(index: number, byVisitor = true) {
      following = true;
      if (byVisitor) choose(index);
      else {
        chosen = index;
        request();
      }
    },
    /** The next ship that is on the chart right now. */
    next() {
      for (let i = 1; i <= ships.length; i++) {
        const index = (chosen + i) % ships.length;
        if (positionAt(ships[index], time, step)) return this.show(index);
      }
    },
    play(on: boolean) {
      playing = on;
      request();
    },
    seek(to: number) {
      time = to;
      onTime(to);
      request();
    },
    destroy() {
      cancelAnimationFrame(frame);
      size.disconnect();
      screen.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("wheel", wheel);
    },
  };
}
