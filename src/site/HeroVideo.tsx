"use client";

import { useEffect, useRef, useState } from "react";

type Connection = { saveData?: boolean };

/** Plays the sea loop over the still, but only on large screens that have not asked for less motion or less data. */
export function HeroVideo({ src }: { src: string }) {
  const [enabled, setEnabled] = useState(false);
  const [playing, setPlaying] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const allowed = window.matchMedia("(min-width: 821px) and (prefers-reduced-motion: no-preference)");
    const connection = (navigator as Navigator & { connection?: Connection }).connection;
    const update = () => setEnabled(allowed.matches && !connection?.saveData);
    update();
    allowed.addEventListener("change", update);
    return () => allowed.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const element = video.current;
    if (!enabled || !element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) element.play().catch(() => setPlaying(false));
      else element.pause();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled]);

  if (!enabled) return null;
  return <video ref={video} className={playing ? "is-playing" : undefined} src={src} muted loop playsInline preload="auto" aria-hidden="true" tabIndex={-1} onPlaying={() => setPlaying(true)} />;
}
