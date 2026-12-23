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
