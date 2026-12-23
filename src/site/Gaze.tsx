"use client";

import { useEffect, useRef } from "react";
import { Mark } from "./Mark";

/** The full eye. Its iris follows the pointer, or the finger on a phone. */
export function Gaze() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = root.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const look = (x: number, y: number) => {
      const box = element.getBoundingClientRect();
      if (box.top > window.innerHeight) return;
      const dx = x - (box.left + box.width / 2);
      const dy = y - (box.top + box.height / 2);
      const reach = Math.hypot(dx, dy) || 1;
      const pull = Math.min(1, reach / 260) / reach;
      element.style.setProperty("--look-x", `${(dx * pull * 46).toFixed(1)}px`);
      element.style.setProperty("--look-y", `${(dy * pull * 16).toFixed(1)}px`);
    };
    const onPointer = (event: PointerEvent) => look(event.clientX, event.clientY);
    const onTouch = (event: TouchEvent) => look(event.touches[0].clientX, event.touches[0].clientY);
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("touchstart", onTouch, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("touchmove", onTouch);
    };
  }, []);

  return <div className="gaze" ref={root}><Mark /></div>;
}
