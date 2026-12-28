"use client";

import { useEffect, useRef, useState } from "react";
import { money } from "./common";

const SPIN = 650;

/** Сумма в кошельке: сменилась — пробегает до новой, как счётчик в кассе. */
export function Sum({ value, from: first = value }: { value: number; from?: number }) {
  const [shown, setShown] = useState(first);
  const at = useRef(first);
  useEffect(() => {
    const from = at.current;
    if (from === value) return;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const k = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : Math.min(1, Math.max(0, (now - start) / SPIN));
      at.current = k >= 1 ? value : Math.round(from + (value - from) * (1 - (1 - k) ** 3));
      setShown(at.current);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <strong key={value} className="bump" aria-label={money(value)}>
      {money(shown)}
    </strong>
  );
}

/** Купюра: рамка, розетка с долларом и номинал по углам. */
export function Note({ dirty = false }: { dirty?: boolean }) {
  const [back, edge, moon, ink] = dirty ? ["#dcae72", "#8a5a2a", "#f7e6c8", "#5a3511"] : ["#8fcf86", "#2f7a3c", "#e6f7df", "#1f6a30"];
  return (
    <svg viewBox="0 0 200 96" aria-hidden="true">
      <rect x="1.5" y="1.5" width="197" height="93" rx="7" fill={back} stroke={ink} strokeWidth="3" />
      <rect x="9" y="9" width="182" height="78" rx="3" fill="none" stroke={edge} strokeWidth="2.5" />
      {/* гильош: много тонких эллипсов дают узор настоящей купюры */}
      <g fill="none" stroke={edge} strokeWidth="0.9" opacity="0.75">
        {Array.from({ length: 9 }, (_, i) => (
          <ellipse key={i} cx="100" cy="48" rx="37" ry="15" transform={`rotate(${i * 20} 100 48)`} />
        ))}
      </g>
      <circle cx="100" cy="48" r="27" fill={moon} stroke={edge} strokeWidth="2.5" />
      <text x="100" y="49" textAnchor="middle" dominantBaseline="central" fontSize="44" fontWeight="900" fill={ink} fontFamily="var(--font-display)">
        $
      </text>
      <g fontSize="20" fontWeight="900" fill={ink} fontFamily="var(--font-display)" textAnchor="middle" dominantBaseline="central">
        <text x="28" y="24">100</text>
        <text x="172" y="73">100</text>
      </g>
    </svg>
  );
}
