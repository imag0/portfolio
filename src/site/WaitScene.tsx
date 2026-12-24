"use client";

import { useRef } from "react";
import type { Dictionary } from "./content";
import { ahead, closestApproach, neededTurn, otherAt, ownAt, type Point } from "./crossing";
import type { Locale } from "./i18n";
import { clamp, courseUp, drawLabel, drawLine, drawRing, drawSea, drawShip, ease, layoutOf, mix, showText, span, usePinned, type Frame } from "./pinned";

const MILES = 1;
const WAIT = 600;
const TURN = neededTurn(0, MILES) ?? 0;
const PASS = closestApproach({ at: [0, 0], course: 41 + TURN, knots: 12 }, { at: otherAt(0), course: 270, knots: 9 }).time;
/** Parts of the scroll: hold the course, take the time back, then turn early. */
const HOLD = [0.06, 0.6];
const REWIND = [0.67, 0.79];
const EARLY = [0.81, 0.99];

type Props = { statement: Dictionary["home"]["statement"]; copy: Dictionary["home"]["wait"]; unit: string; locale: Locale };

/** The idea of the company in one scroll: every minute our ship waits, the turn it needs gets bigger. */
export function WaitScene({ statement, copy, unit, locale }: Props) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const lines = useRef<(HTMLParagraphElement | null)[]>([]);
  const gauge = useRef<HTMLParagraphElement>(null);

  usePinned(section, canvas, ({ ctx, width, height, p, art, font }: Frame) => {
    const { upright, small } = layoutOf(width, height);
    const size = small ? 14 : 16;
    const back = ease(span(p, ...(REWIND as [number, number])));
    const early = span(p, ...(EARLY as [number, number]));
    const waited = WAIT * span(p, ...(HOLD as [number, number])) * (1 - back);
    const time = early > 0 ? PASS * early : waited;
    const turn = neededTurn(waited, MILES);
    const course = 41 + (early > 0 ? TURN : 0);

    // The chart fills the upper part of an upright screen and the right of a wide one.
    const foot = small ? 50 : 90;
    const scale = upright ? Math.min(width / 3.3, (height - 390) / 4.05) : Math.min((width * 0.56) / 3.3, (height - foot - 60) / 4.05);
    const origin: Point = upright ? [width * 0.4, height - 345] : [width * 0.66, height - foot];
    const drift = mix(1.06, 1, span(p, 0, 0.3));
    const place = (point: Point): Point => {
      const [x, y] = courseUp(point);
      return [origin[0] + x * scale, origin[1] - y * scale];
    };

    drawSea(ctx, art.sea, width, height, [-40, -60 - p * 90], (small ? 1100 : 1600) * drift);
    ctx.fillStyle = "#04161f33";
    ctx.fillRect(0, 0, width, height);

    const ship = early > 0 ? ahead([0, 0], course, (12 * time) / 3600) : ownAt("hold", time);
    const crossing = otherAt(time);
    const [sx, sy] = place(ship);
    const urgent = turn === null ? 1 : clamp((turn - 45) / 40);
    const alarm = `rgb(255 ${Math.round(mix(255, 184, urgent))} ${Math.round(mix(255, 72, urgent))})`;

    drawLine(ctx, [place(crossing), place(ahead(crossing, 270, 3.4))], { color: "#fff", dash: [5, 6], width: 1.2, alpha: 0.6 });
    drawLine(ctx, [[sx, sy], place(ahead(ship, 41, 3.6))], { color: "#fff", dash: [5, 6], width: 1.2, alpha: early > 0 ? 0.35 : 0.75 });
    drawRing(ctx, [sx, sy], MILES * scale, { color: early > 0 ? "#fff" : alarm, alpha: 0.55 }, "#ffffff0a");

    if (early > 0) {
      const reach = ease(span(early, 0, 0.3));
      drawLine(ctx, [place([0, 0]), place(ahead([0, 0], course, 3.9 * reach))], { color: "#ff4d88", width: small ? 3.5 : 4.5 });
      const passed = span(early, 0.86, 1);
      drawLine(ctx, [[sx, sy], place(crossing)], { color: "#fff", width: 1.5, alpha: passed });
      const [cx, cy] = place(crossing);
      drawLabel(ctx, `${(1).toLocaleString(locale, { minimumFractionDigits: 1 })} ${unit}`, [(sx + cx) / 2 - 16, (sy + cy) / 2 + 26], { font, size: size + 3, weight: 700, align: "center", alpha: passed });
    } else {
      // The wedge between the course we hold and the course we would need by now.
      const open = ((turn ?? 180) * Math.PI) / 180;
      const radius = 0.72 * scale;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.arc(sx, sy, radius, -Math.PI / 2, -Math.PI / 2 + open);
      ctx.closePath();
      ctx.fillStyle = alarm;
      ctx.globalAlpha = 0.24;
      ctx.fill();
      ctx.restore();
      if (turn !== null) drawLine(ctx, [[sx, sy], place(ahead(ship, 41 + turn, 2.7))], { color: alarm, width: small ? 2.5 : 3 });
    }
    const length = small ? 50 : 66;
    drawShip(ctx, art.other, place(crossing), 270 - 41, length * 1.05);
    drawShip(ctx, art.ship, [sx, sy], course - 41, length);

    const ends = (REWIND[0] + REWIND[1]) / 2;
    showText(lines.current[0], p, 0, ends);
    showText(lines.current[1], p, ends, 1);
    const [figure, meaning, note] = ["b", "em", "i"].map((tag) => gauge.current?.querySelector(tag));
    if (gauge.current && figure && meaning && note) {
      figure.textContent = turn === null ? copy.late : `${Math.round(turn)}°`;
      meaning.textContent = turn === null ? copy.none : copy.turn;
      note.textContent = copy.waited.replace("{m}", String(Math.round(waited / 60)));
      gauge.current.classList.toggle("is-late", turn === null);
      gauge.current.style.color = early > 0 ? "" : alarm;
    }
  });

  return (
    <section ref={section} className="pinned wait">
      <div className="pin">
        <canvas ref={canvas} role="img" aria-label={copy.label} />
        <div className="wrap pin-text">
          <div className="pin-slot">
            {statement.map((sentence, i) => <p key={sentence} className="say" ref={(node) => { lines.current[i] = node; }}>{sentence}</p>)}
          </div>
          <p className="gauge" ref={gauge} aria-hidden="true"><b>{Math.round(TURN)}°</b><span><em>{copy.turn}</em><i>{copy.waited.replace("{m}", "0")}</i></span></p>
          <p className="pin-note">{copy.note}</p>
        </div>
      </div>
    </section>
  );
}
