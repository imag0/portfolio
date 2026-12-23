"use client";

import { useState, type ReactNode } from "react";
import { Mark } from "./Mark";

/** The hero scene, first seen through the Echlon eye: the lids part, the wheel turns, and the view passes through the pupil. */
export function Sight({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={open ? "sight is-open" : "sight"} onAnimationEnd={(event) => { if (event.animationName === "sight") setOpen(true); }}>
      <div className="sight-view">
        {children}
        {!open && <Mark className="sight-mark" part="iris" />}
      </div>
      {!open && <Mark className="sight-mark" part="lids" />}
    </div>
  );
}
