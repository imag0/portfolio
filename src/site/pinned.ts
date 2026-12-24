import { useEffect, useRef, type RefObject } from "react";
import type { Point } from "./crossing";

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
/** How far p has come from a to b, 0 to 1. */
export const span = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
export const ease = (u: number) => u * u * (3 - 2 * u);
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;

type Sprite = { levels: HTMLCanvasElement[] };
export type Art = { sea: HTMLImageElement; near: HTMLImageElement; ship: Sprite; other: Sprite };
export type Frame = { ctx: CanvasRenderingContext2D; width: number; height: number; p: number; art: Art; font: string };

const SMOOTHING_MS = 90;
const MAX_DENSITY = 2.5;

/**
 * Draws a canvas from the scroll position of a tall section whose stage sticks to the screen. p runs from 0 to 1 on the way
 * through and stays at 1, the finished picture, for visitors who ask for reduced motion.
 */
export function usePinned(section: RefObject<HTMLElement | null>, canvas: RefObject<HTMLCanvasElement | null>, render: (frame: Frame) => void) {
  const latest = useRef(render);
  useEffect(() => { latest.current = render; });

  useEffect(() => {
    const host = section.current;
    const sheet = canvas.current;
    const ctx = sheet?.getContext("2d");
    if (!host || !sheet || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const font = getComputedStyle(host).fontFamily;
    let art: Art | undefined;
    let near = false;
    let gone = false;
    let frame = 0;
    let shown = -1;
    let last = 0;

    const goal = () => {
      const { top, height } = host.getBoundingClientRect();
      const travel = height - sheet.clientHeight;
      return still.matches || travel < 1 ? 1 : clamp(-top / travel);
    };
    const draw = (now: number) => {
      frame = 0;
      const target = goal();
      const step = 1 - Math.exp(-Math.min(64, now - last) / SMOOTHING_MS);
      last = now;
      shown = shown < 0 || Math.abs(target - shown) < 0.0005 ? target : mix(shown, target, step);
      if (art) {
        const density = sheet.width / sheet.clientWidth;
        ctx.setTransform(density, 0, 0, density, 0, 0);
        latest.current({ ctx, width: sheet.clientWidth, height: sheet.clientHeight, p: shown, art, font });
      }
      if (shown !== target) request();
    };
    const request = () => { if (near) frame ||= requestAnimationFrame(draw); };

    const size = new ResizeObserver(() => {
      const density = Math.min(MAX_DENSITY, window.devicePixelRatio || 1);
      sheet.width = Math.round(sheet.clientWidth * density);
      sheet.height = Math.round(sheet.clientHeight * density);
      request();
    });
    size.observe(sheet);
    const approach = new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      if (near && !art) loadArt().then((loaded) => { if (!gone) { art = loaded; request(); } }, () => {});
      request();
    }, { rootMargin: "60% 0px" });
    approach.observe(host);
    window.addEventListener("scroll", request, { passive: true });
    still.addEventListener("change", request);
    return () => {
      gone = true;
      size.disconnect();
      approach.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", request);
      still.removeEventListener("change", request);
    };
  }, [section, canvas]);
}

let art: Promise<Art> | undefined;
const loadArt = () => (art ??= Promise.all(["sea", "sea-near", "ship-top", "ship-top-other"].map(load)).then(
  ([sea, near, ship, other]) => ({ sea, near, ship: sprite(ship), other: sprite(other) }),
));

async function load(name: string) {
  const image = new Image();
  image.src = `/media/${name}.webp`;
  await image.decode();
  return image;
}

/** The ship seen from above with its wake, bow up. Measured on the picture, as fractions of its height. */
const BOW = 0.0119;
const LENGTH = 0.2642;

/** Halved copies, so that a small ship is drawn from a small picture and does not shimmer. */
function sprite(image: HTMLImageElement): Sprite {
  const levels: HTMLCanvasElement[] = [];
  let source: CanvasImageSource = image;
  for (let k = 1; image.height * k * LENGTH > 24; k /= 2) {
    const level = document.createElement("canvas");
    level.width = Math.round(image.width * k);
    level.height = Math.round(image.height * k);
    level.getContext("2d")?.drawImage(source, 0, 0, level.width, level.height);
    levels.push(level);
    source = level;
  }
  return { levels };
}

export function drawShip(ctx: CanvasRenderingContext2D, { levels }: Sprite, [x, y]: Point, turn: number, length: number, alpha = 1) {
  const pixels = length * ctx.getTransform().a;
  const level = [...levels].reverse().find((item) => item.height * LENGTH >= pixels) ?? levels[0];
  const height = length / LENGTH;
  const width = (height * level.width) / level.height;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(level, -width / 2, -height * (BOW + LENGTH / 2), width, height);
  ctx.restore();
}

/** Fills the stage with sea. Tiles are mirrored so that they join, and [x, y] is where the origin of the chart falls. */
export function drawSea(ctx: CanvasRenderingContext2D, image: HTMLImageElement, width: number, height: number, [x, y]: Point, tile: number, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let i = Math.floor(-x / tile); x + i * tile < width; i++) {
    for (let j = Math.floor(-y / tile); y + j * tile < height; j++) {
      ctx.save();
      ctx.translate(x + (i + 0.5) * tile, y + (j + 0.5) * tile);
      ctx.scale(i % 2 ? -1 : 1, j % 2 ? -1 : 1);
      ctx.drawImage(image, -tile / 2 - 0.5, -tile / 2 - 0.5, tile + 1, tile + 1);
      ctx.restore();
    }
  }
  ctx.restore();
}

type Stroke = { color: string; width?: number; dash?: number[]; alpha?: number };

export function drawLine(ctx: CanvasRenderingContext2D, points: Point[], { color, width = 1.5, dash = [], alpha = 1 }: Stroke) {
  if (points.length < 2 || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = dash.length ? "butt" : "round";
  ctx.lineJoin = "round";
  ctx.setLineDash(dash);
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.restore();
}

export function drawRing(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, { color, width = 1.2, dash = [], alpha = 1 }: Stroke, fill?: string) {
  if (alpha <= 0 || radius <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

/** A label with a dark edge, so that it reads over foam as well as over water. */
export function drawLabel(ctx: CanvasRenderingContext2D, text: string, [x, y]: Point, { font, size = 14, weight = 600, align = "left", color = "#fff", alpha = 1 }: { font: string; size?: number; weight?: number; align?: CanvasTextAlign; color?: string; alpha?: number }) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#04222fcc";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Upright phones and tablets put the words under the picture. Everything else, a phone on its side included, puts them beside it. */
export const layoutOf = (width: number, height: number) => {
  const upright = width <= 820 && height > width;
  return { upright, small: upright || height < 560 };
};

/** Turns the chart so that our first course, 041°, points up the screen. */
const UP = (41 * Math.PI) / 180;
export const courseUp = ([x, y]: Point): Point => [x * Math.cos(UP) - y * Math.sin(UP), x * Math.sin(UP) + y * Math.cos(UP)];

/** Fades a passage of text in and out around its part of the scroll. The first is there from the start and the last stays. */
export function showText(element: HTMLElement | null | undefined, p: number, from: number, to: number) {
  if (!element) return;
  const enter = from <= 0 ? 1 : ease(span(p, from, from + 0.035));
  const leave = to >= 1 ? 0 : ease(span(p, to - 0.035, to));
  element.style.setProperty("--on", (enter * (1 - leave)).toFixed(3));
  element.style.setProperty("--rise", ((1 - enter) * 26 - leave * 26).toFixed(1));
}
