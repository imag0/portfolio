"use client";

import { useRef } from "react";
import type { Dictionary } from "./content";
import { ahead, closest, closestApproach, distance, heading, LIMIT, other, otherAt, own, ownAt, positionOf, STEP, type Point, type Vessel } from "./crossing";
import type { Locale } from "./i18n";
import { courseUp, drawLabel, drawLine, drawRing, drawSea, drawShip, ease, layoutOf, mix, showText, span, usePinned, type Frame } from "./pinned";

/** The crossing from the demo above, with three more ships. The one to port closes that side; the others stay clear. */
const CROSSING: Vessel = { at: other[0], course: 270, knots: 9 };
const TRAFFIC: Vessel[] = [CROSSING, { at: [0.35, 3.1], course: 165, knots: 9 }, { at: [2.6, -0.35], course: 80, knots: 11 }, { at: [1.3, 3.2], course: 75, knots: 10 }];

/** Courses tried from the starting point, each held straight, with the moment it would come inside the safety limit. */
const FAN = [-30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70].map((turn) => {
  const meetings = TRAFFIC.map((ship) => closestApproach({ at: [0, 0], course: 41 + turn, knots: 12 }, ship)).filter(({ miles }) => miles < LIMIT);
  return { turn, stop: meetings.length ? Math.min(...meetings.map(({ time }) => time)) : null };
});
const AHEAD_MINUTES = 5;
const ADVICE: Point[] = own.follow.slice(0, 190);
const NEAREST = closest.follow * STEP;
const GAPS = { held: distance(own.hold[closest.hold], other[closest.hold]), advised: distance(own.follow[closest.follow], other[closest.follow]) };

/** Where each passage of text starts, in parts of the scroll: the title, then the four steps. */
const CUES = [0, 0.1, 0.31, 0.5, 0.7, 1];

type Props = { copy: Dictionary["nereus"]["how"]; lines: Dictionary["nereus"]["lines"]; unit: string; locale: Locale };

/** What Nereus does, played by the scroll: the view climbs from the ship until the traffic around it becomes a chart. */
export function HowScene({ copy, lines, unit, locale }: Props) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const texts = useRef<(HTMLElement | null)[]>([]);

  usePinned(section, canvas, ({ ctx, width, height, p, art, font }: Frame) => {
    const { upright, small } = layoutOf(width, height);
    const foot = small ? 50 : 90;
    const size = small ? 13 : 15;
    const time = mix(-300, 0, span(p, 0, 0.5)) + (NEAREST + 25) * span(p, 0.8, 0.98);
    const climb = ease(span(p, 0, 0.15));
    const zoom = Math.exp(mix(Math.log(small ? 5.8 : 7.4), 0, climb));
    const length = (small ? 48 : 62) * zoom;
    const scale = (upright ? Math.min(width / 4, (height - 350) / 4.1) : Math.min((width * 0.58) / 4.4, (height - foot - 60) / 4.1)) * zoom;

    // The view follows our ship on the way up, then settles over the whole meeting.
    const ship = ownAt("follow", time);
    const [ux, uy] = courseUp(ship);
    const rest: Point = upright ? [width * 0.45, height - 322] : [width * 0.67, height - foot];
    const settle = ease(span(p, 0.28, 0.5));
    const follow: Point = [width * (upright ? 0.5 : 0.67), mix(height * (upright ? 0.27 : 0.4), rest[1] * 0.84, climb)];
    const focus: Point = [mix(follow[0], rest[0] + ux * scale, settle), mix(follow[1], rest[1] - uy * scale, settle)];
    const place = (point: Point): Point => {
      const [x, y] = courseUp(point);
      return [focus[0] + (x - ux) * scale, focus[1] - (y - uy) * scale];
    };

    const origin = place([0, 0]);
    const close = span(zoom, 1.6, 3.4);
    // Our ship lies inside a tile, away from the mirrored edges.
    const far = (small ? 1100 : 1600) * Math.sqrt(zoom);
    const tile = length * 4.47;
    drawSea(ctx, art.sea, width, height, [origin[0] - far * 0.42, origin[1] - far * 0.62], far);
    if (close > 0) drawSea(ctx, art.near, width, height, [focus[0] - tile * 0.46, focus[1] - tile * 0.4], tile, close);
    ctx.fillStyle = "#04161f";
    ctx.globalAlpha = 0.3 * climb;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;

    const here = place(ship);
    const sweep = span(p, 0.13, 0.25) * 4.6;
    const merged = ease(span(p, 0.24, 0.3));
    const predicted = ease(span(p, 0.33, 0.43));
    const tried = ease(span(p, 0.52, 0.6));
    const judged = span(p, 0.6, 0.65);
    const chosen = ease(span(p, 0.71, 0.8));
    const calm = 1 - chosen;

    if (sweep > 0) {
      drawRing(ctx, here, sweep * scale, { color: "#fff", width: 1.5, alpha: 0.8 * (1 - span(sweep, 3.4, 4.6)) });
      drawRing(ctx, here, sweep * scale * 0.93, { color: "#fff", width: 1, alpha: 0.3 * (1 - span(sweep, 3.2, 4.4)) });
    }

    // Plan: every course that would come inside the limit stops where it does.
    for (const { turn, stop } of FAN) {
      const reach = Math.min((stop ?? 1080) / 3600, (1080 / 3600) * tried) * 12;
      const tip = place(ahead([0, 0], 41 + turn, reach));
      const spoiled = stop !== null && tried * 1080 >= stop;
      drawLine(ctx, [origin, tip], { color: "#fff", width: small ? 1.5 : 2, alpha: (stop === null ? 0.9 : mix(0.9, 0.3, judged)) * calm * (tried > 0 ? 1 : 0) });
      if (spoiled && calm > 0) {
        const r = small ? 4 : 5;
        for (const k of [1, -1]) drawLine(ctx, [[tip[0] - r, tip[1] - r * k], [tip[0] + r, tip[1] + r * k]], { color: "#ffb648", width: 2, alpha: calm });
      }
    }

    // Recommend: one course, with the distance it keeps and the one we would have had.
    if (chosen > 0) {
      const held = ahead([0, 0], 41, 12 * (closest.hold * STEP) / 3600);
      drawLine(ctx, [origin, place(ahead([0, 0], 41, 3.6))], { color: "#fff", width: 1.3, dash: [5, 6], alpha: 0.6 * chosen });
      drawLine(ctx, ADVICE.slice(0, Math.max(2, Math.round(ADVICE.length * chosen))).map(place), { color: "#ff4d88", width: small ? 3.5 : 4.5 });
      drawRing(ctx, here, LIMIT * scale, { color: "#fff", alpha: 0.6 * chosen }, "#ffffff0d");
      const miles = (value: number) => `${value.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unit}`;
      const [hx, hy] = place(held);
      drawRing(ctx, [hx, hy], 5, { color: "#fff", alpha: chosen });
      // On a phone held sideways the two distances would touch, so only the advised one is written.
      if (upright || !small) drawLabel(ctx, lines.held, [hx - 14, hy - 2], { font, size, weight: 500, align: "right", alpha: chosen });
      if (upright || !small) drawLabel(ctx, miles(GAPS.held), [hx - 14, hy + size + 2], { font, size, weight: 700, align: "right", alpha: chosen });
      drawLabel(ctx, copy.rule, [origin[0] - 16, origin[1] - scale * 0.42], { font, size, align: "right", alpha: chosen });
      const passed = span(p, 0.955, 0.985);
      const [a, b] = [place(own.follow[closest.follow]), place(other[closest.follow])];
      drawLine(ctx, [a, b], { color: "#fff", width: 1.5, alpha: passed });
      drawLabel(ctx, miles(GAPS.advised), [mix(b[0], a[0], 0.42) - 12, mix(b[1], a[1], 0.42) + 28], { font, size: size + 4, weight: 700, align: "center", alpha: passed });
    }

    TRAFFIC.forEach((vessel, i) => {
      const at = positionOf(vessel, time);
      const spot = place(at);
      const seen = sweep > 0 ? span(sweep, distance(at, ship), distance(at, ship) + 0.3) : 0;
      if (!seen) return;
      const quiet = i === 0 ? 1 : mix(1, 0.55, chosen);

      // Predict: five minutes ahead, less certain with every minute.
      for (let minute = 1; minute <= AHEAD_MINUTES; minute++) {
        const known = span(predicted * AHEAD_MINUTES, minute - 1, minute) * mix(1, 0.25, judged) * quiet;
        drawRing(ctx, place(positionOf(vessel, time + minute * 60)), (0.03 + 0.028 * minute) * scale, { color: "#fff", width: 1, alpha: 0.75 * known }, "#ffffff14");
      }
      if (predicted > 0) drawLine(ctx, [spot, place(positionOf(vessel, time + AHEAD_MINUTES * 60 * predicted))], { color: "#fff", width: 1.5, alpha: 0.8 * quiet });

      // Listen: a radar echo and an AIS report, a little apart, become one ship.
      const apart = (1 - merged) * (small ? 13 : 18);
      const raw = seen * (1 - merged);
      drawRing(ctx, [spot[0] - apart, spot[1] - apart * 0.5], small ? 7 : 9, { color: "#fff", width: 0, alpha: 0.85 * raw }, "#ffffffb3");
      if (raw > 0) {
        const r = small ? 8 : 10;
        const [tx, ty] = [spot[0] + apart, spot[1] + apart * 0.5];
        const c = ((vessel.course - 41) * Math.PI) / 180;
        const corner = (angle: number, k: number): Point => [tx + Math.sin(c + angle) * r * k, ty - Math.cos(c + angle) * r * k];
        drawLine(ctx, [corner(0, 1.5), corner(2.5, 1), corner(-2.5, 1), corner(0, 1.5)], { color: "#fff", width: 1.8, alpha: raw });
      }
      drawShip(ctx, art.other, spot, vessel.course - 41, length * 1.05, merged * quiet);
    });
    drawShip(ctx, art.ship, here, (time > 0 ? heading("follow", time) : 41) - 41, length);
    if (chosen > 0) {
      const [cx, cy] = place(otherAt(time));
      drawLabel(ctx, lines.other, [cx - length * 0.45, cy - length * 0.35], { font, size, weight: 500, align: "right", alpha: chosen * (1 - span(p, 0.93, 0.955)) });
    }

    texts.current.forEach((text, i) => showText(text, p, CUES[i], CUES[i + 1]));
  });

  return (
    <section ref={section} className="pinned how" aria-labelledby="how-title">
      <div className="pin">
        <canvas ref={canvas} role="img" aria-label={copy.label} />
        <div className="wrap pin-text">
          <div className="pin-slot">
            <h2 id="how-title" ref={(node) => { texts.current[0] = node; }}>{copy.title}</h2>
            <ol>
              {copy.steps.map(([name, text], i) => <li key={name} ref={(node) => { texts.current[i + 1] = node; }}><h3>{name}</h3><p>{text}</p></li>)}
            </ol>
          </div>
          <p className="pin-note">{copy.note}</p>
        </div>
      </div>
    </section>
  );
}
