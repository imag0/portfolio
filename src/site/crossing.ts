/**
 * The Open Crossing meeting, redrawn. Our ship: 041° at 12 kn. The other: 270° at 9 kn, from starboard.
 * The start position is chosen so that holding course reproduces the simulator's 0.03 NM after 13 minutes;
 * the 40° turn to 081°, easing back from minute 5, then gives its 1.27 NM. Positions are in nautical miles, north up.
 */
export type Point = readonly [x: number, y: number];
export type Mode = "hold" | "follow";

export const STEP = 5;
export const DURATION = 1200;
export const LIMIT = 0.5;

const OWN_SPEED = 12 / 3600;
const OTHER_SPEED = 9 / 3600;
const OTHER_START: Point = [3.642, 1.989];

const ease = (from: number, to: number, t: number) => {
  const u = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return u * u * (3 - 2 * u);
};

export const heading = (mode: Mode, t: number) =>
  mode === "hold" ? 41 : 41 + 40 * ease(20, 110, t) - 15 * ease(310, 490, t) - 25 * ease(1000, 1250, t);

function sail(mode: Mode): Point[] {
  const track: Point[] = [[0, 0]];
  for (let t = STEP; t <= DURATION; t += STEP) {
    const [x, y] = track[track.length - 1];
    const course = (heading(mode, t - STEP / 2) * Math.PI) / 180;
    track.push([x + OWN_SPEED * STEP * Math.sin(course), y + OWN_SPEED * STEP * Math.cos(course)]);
  }
  return track;
}

export const own: Record<Mode, Point[]> = { hold: sail("hold"), follow: sail("follow") };
export const other: Point[] = own.hold.map((_, i) => [OTHER_START[0] - OTHER_SPEED * STEP * i, OTHER_START[1]]);

export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function closestIndex(mode: Mode) {
  let best = 0;
  own[mode].forEach((point, i) => {
    if (distance(point, other[i]) < distance(own[mode][best], other[best])) best = i;
  });
  return best;
}

export const closest: Record<Mode, number> = { hold: closestIndex("hold"), follow: closestIndex("follow") };

/** Where our ship is after t seconds. Before the start it sails the straight course that led there. */
export function ownAt(mode: Mode, t: number): Point {
  if (t <= 0) return ahead([0, 0], 41, OWN_SPEED * t);
  const at = Math.min(own[mode].length - 1, t / STEP);
  const [a, b] = [own[mode][Math.floor(at)], own[mode][Math.ceil(at)]];
  return [a[0] + (b[0] - a[0]) * (at % 1), a[1] + (b[1] - a[1]) * (at % 1)];
}
export const otherAt = (t: number): Point => [OTHER_START[0] - OTHER_SPEED * t, OTHER_START[1]];

/** The point `miles` away on a true course. */
export function ahead([x, y]: Point, course: number, miles: number): Point {
  const a = (course * Math.PI) / 180;
  return [x + miles * Math.sin(a), y + miles * Math.cos(a)];
}

export type Vessel = { at: Point; course: number; knots: number };
export const positionOf = ({ at, course, knots }: Vessel, t: number) => ahead(at, course, (knots * t) / 3600);

/** Closest approach of two ships that hold their course and speed from now on. */
export function closestApproach(a: Vessel, b: Vessel) {
  const [ax, ay] = ahead([0, 0], a.course, a.knots / 3600);
  const [bx, by] = ahead([0, 0], b.course, b.knots / 3600);
  const [x, y, vx, vy] = [b.at[0] - a.at[0], b.at[1] - a.at[1], bx - ax, by - ay];
  const time = Math.max(0, -(x * vx + y * vy) / (vx * vx + vy * vy || 1));
  return { time, miles: Math.hypot(x + vx * time, y + vy * time) };
}

/** Smallest turn to starboard, in degrees, that keeps `miles` clear if our ship first holds its course for t seconds. */
export function neededTurn(t: number, miles: number) {
  const other: Vessel = { at: otherAt(t), course: 270, knots: 9 };
  const at = ownAt("hold", t);
  for (let turn = 0; turn <= 180; turn += 0.1) {
    if (closestApproach({ at, course: 41 + turn, knots: 12 }, other).miles >= miles) return turn;
  }
  return null;
}
