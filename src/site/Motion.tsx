"use client";

import { useEffect } from "react";

const ALLOWED = "(prefers-reduced-motion: no-preference)";
/** Shown once, the first time they come up from below the screen. */
const ARRIVE = "main h2, .facts div, .stage-note, .listed div, .columns div, .stats div, .bars, .rows div";
/** Tied to the scroll: --p runs from 0 to 1 as the element crosses the screen, comes up to its middle, or leaves at the top. */
const CROSS = ".pilot-eye, .tablet, .bridge";
const RISE = ".listed dt";
const LEAVE = ".hero";
const DECK = ".deck li";
const COUNT = ".facts dt, .stats dt, .bars b";
const ARRIVAL_LINE = 0.9;
const COUNT_MS = 1000;

/** Scroll motion. Nothing is hidden before this runs, so the pages are complete without it. */
export function Motion() {
  useEffect(() => {
    const allowed = window.matchMedia(ALLOWED);
    let stop: (() => void) | undefined;
    const update = () => {
      stop?.();
      stop = allowed.matches ? start() : undefined;
    };
    update();
    allowed.addEventListener("change", update);
    return () => {
      allowed.removeEventListener("change", update);
      stop?.();
    };
  }, []);
  return null;
}

function start() {
  const root = document.documentElement;
  const cleanups: (() => void)[] = [];

  const waiting = new Set([...document.querySelectorAll<HTMLElement>(ARRIVE)].filter((element) => !element.closest(".pinned") && element.getBoundingClientRect().top > window.innerHeight));
  const held = [...waiting];
  for (const element of held) element.classList.add("waiting");
  const arrive = () => {
    const due = [...waiting].filter((element) => element.getBoundingClientRect().top < window.innerHeight * ARRIVAL_LINE);
    for (const element of due) {
      waiting.delete(element);
      element.classList.replace("waiting", "arrived");
      const figures = element.matches(COUNT) ? [element] : [...element.querySelectorAll(COUNT)];
      for (const figure of figures) cleanups.push(countUp(figure));
    }
  };

  const scrubbed = [...document.querySelectorAll<HTMLElement>([CROSS, RISE, LEAVE, DECK].join())];
  const visible = new Set<HTMLElement>(scrubbed);
  const onScreen = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (isIntersecting) visible.add(target as HTMLElement);
      else visible.delete(target as HTMLElement);
      place(target as HTMLElement);
    }
  });
  let frame = 0;
  const follow = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      visible.forEach(place);
      arrive();
    });
  };
  scrubbed.forEach(place);
  scrubbed.forEach((element) => onScreen.observe(element));
  window.addEventListener("scroll", follow, { passive: true });
  window.addEventListener("resize", follow);
  // Folding a section moves what is below it without a scroll.
  const reflow = new ResizeObserver(follow);
  reflow.observe(document.body);
  root.classList.add("in-motion");

  return () => {
    reflow.disconnect();
    onScreen.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", follow);
    window.removeEventListener("resize", follow);
    cleanups.forEach((cleanup) => cleanup());
    root.classList.remove("in-motion");
    held.forEach((element) => element.classList.remove("waiting", "arrived"));
  };
}

function place(element: HTMLElement) {
  element.style.setProperty("--p", Math.min(1, Math.max(0, progress(element))).toFixed(4));
}

function progress(element: HTMLElement) {
  const screen = window.innerHeight;
  // A card in the deck stays put while the next one covers it, so the next one is what is measured.
  if (element.matches(DECK)) return element.nextElementSibling ? 1 - element.nextElementSibling.getBoundingClientRect().top / screen : 0;
  // The tablet and the bridge are measured by their frame, because the picture inside is the part that moves.
  const { top, height } = element.getBoundingClientRect();
  if (element.matches(LEAVE)) return -top / height;
  if (element.matches(RISE)) return (screen - top) / (screen * 0.55);
  return (screen - top) / (screen + height);
}

/** Counts the first number in the text up from zero, keeping its decimals, separator and unit. */
function countUp(element: Element) {
  const text = element.textContent ?? "";
  const [number = "", , separator = ".", decimals = ""] = text.match(/\d+(([.,])(\d+))?/) ?? [];
  const target = Number(number.replace(",", "."));
  if (!target) return () => {};

  let frame = 0;
  const begun = performance.now();
  const tick = (now: number) => {
    const passed = Math.min(1, Math.max(0, now - begun) / COUNT_MS);
    const value = (target * (1 - (1 - passed) ** 3)).toFixed(decimals.length).replace(".", separator);
    element.textContent = passed < 1 ? text.replace(number, value) : text;
    if (passed < 1) frame = requestAnimationFrame(tick);
  };
  tick(begun);
  return () => {
    cancelAnimationFrame(frame);
    element.textContent = text;
  };
}
