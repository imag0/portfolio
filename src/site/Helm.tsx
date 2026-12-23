"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Iris } from "./Mark";

/** The menu once the header has scrolled away: the iris of the logo, whose wheel turns as the page moves. */
export function Helm({ label, children }: { label: string; children: ReactNode }) {
  const [shown, setShown] = useState(false);
  const root = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    // Out of the way while the hero, a scene, the crossing demo, the form or the footer is on screen.
    const busy = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (isIntersecting) busy.add(target);
        else busy.delete(target);
      }
      setShown(busy.size === 0);
      if (busy.size) element.open = false;
    });
    document.querySelectorAll(".hero, .pinned, .encounter, .deck, .split, .site-footer").forEach((part) => observer.observe(part));

    let frame = 0;
    const turn = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        element.style.setProperty("--turn", `${(window.scrollY * 0.12).toFixed(1)}deg`);
      });
    };
    const close = (event: Event) => {
      const inside = element.contains(event.target as Node);
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !inside || (event.target as Element).closest("a")) element.open = false;
    };
    window.addEventListener("scroll", turn, { passive: true });
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", turn);
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <details ref={root} className={shown ? "helm is-shown" : "helm"}>
      <summary aria-label={label}><Iris /></summary>
      <nav aria-label={label}>{children}</nav>
    </details>
  );
}
