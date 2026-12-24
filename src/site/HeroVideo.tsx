"use client";

import { useEffect, useRef, useState } from "react";

type Connection = { saveData?: boolean };

/** Plays a sea loop over the still, with its own cut for phones, unless the visitor has asked for less motion or less data. */
export function HeroVideo({ wide, tall }: { wide?: string; tall: string }) {
  const [src, setSrc] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const phone = window.matchMedia("(max-width: 820px)");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (navigator as Navigator & { connection?: Connection }).connection;
    const update = () => {
      setPlaying(false);
      setSrc(still.matches || connection?.saveData ? undefined : phone.matches ? tall : wide);
    };
    update();
    phone.addEventListener("change", update);
    still.addEventListener("change", update);
    return () => {
      phone.removeEventListener("change", update);
      still.removeEventListener("change", update);
    };
  }, [wide, tall]);

  useEffect(() => {
    const element = video.current;
    if (!src || !element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) element.play().catch(() => setPlaying(false));
      else element.pause();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [src]);

  if (!src) return null;
  return <video key={src} ref={video} className={playing ? "is-playing" : undefined} src={src} muted loop playsInline preload="auto" aria-hidden="true" tabIndex={-1} onPlaying={() => setPlaying(true)} />;
}
