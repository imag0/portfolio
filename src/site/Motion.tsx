"use client";

import { useEffect } from "react";

const PHONE = "(max-width: 820px) and (prefers-reduced-motion: no-preference)";
/** Shown once, the first time they come up from below the screen. */
const ARRIVE = "main h2, .facts div, .stage-note, .listed div, .columns div, .stats div, .bars, .rows div";
/** Tied to the scroll. READ fills as the reading line passes down through it; CROSS runs from entering the screen to leaving it. */
const READ = ".statement p, .steps li";
const CROSS = ".tablet, .bridge, .pilot-scene";
const COUNT = ".facts dt, .stats dt, .bars b";
const READING_LINE = 0.72;
const COUNT_MS = 1000;

/** Scroll motion for phones. Nothing is hidden before this runs, so the pages are complete without it. */
export function Motion() {
  useEffect(() => {
    const allowed = window.matchMedia(PHONE);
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

  const waiting = [...document.querySelectorAll<HTMLElement>(ARRIVE)].filter((element) => element.getBoundingClientRect().top > window.innerHeight);
  const arrivals = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      arrivals.unobserve(target);
      target.classList.replace("waiting", "arrived");
      const figures = target.matches(COUNT) ? [target] : [...target.querySelectorAll(COUNT)];
      for (const figure of figures) cleanups.push(countUp(figure));
    }
  }, { rootMargin: "0px 0px -10% 0px" });
  for (const element of waiting) {
    element.classList.add("waiting");
    arrivals.observe(element);
  }

  const scrubbed = [...document.querySelectorAll<HTMLElement>(`${READ}, ${CROSS}`)];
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
    });
  };
  scrubbed.forEach(place);
  scrubbed.forEach((element) => onScreen.observe(element));
  window.addEventListener("scroll", follow, { passive: true });
  window.addEventListener("resize", follow);
  root.classList.add("in-motion");

  return () => {
    arrivals.disconnect();
    onScreen.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", follow);
    window.removeEventListener("resize", follow);
    cleanups.forEach((cleanup) => cleanup());
    root.classList.remove("in-motion");
    waiting.forEach((element) => element.classList.remove("waiting", "arrived"));
  };
}

function place(element: HTMLElement) {
  const { top, height } = element.getBoundingClientRect();
  const screen = window.innerHeight;
  const progress = element.matches(READ) ? (screen * READING_LINE - top) / height : (screen - top) / (screen + height);
  element.style.setProperty("--p", Math.min(1, Math.max(0, progress)).toFixed(4));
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
