"use client";

import { ArrowLeftRight, Banknote, Biohazard, Bird, CreditCard, Gavel, Hammer, HandCoins, HandGrab, LifeBuoy, PhoneCall, PiggyBank, Redo2, Signpost, Siren, Umbrella, UtensilsCrossed, VenetianMask, Weight, type LucideIcon } from "lucide-react";
import { CARDS, type CardKind } from "../content";

/** Рисунок и цвет масти: подлянку узнают по картинке раньше, чем прочтут. */
const FACES: Record<CardKind, [LucideIcon, string]> = {
  steal: [HandGrab, "#c01f33"],
  fbi: [Siren, "#1f56b0"],
  outbid: [Gavel, "#8a4a22"],
  shake: [HandCoins, "#0b6b3a"],
  pig: [PiggyBank, "#d4487a"],
  swap: [ArrowLeftRight, "#1f56b0"],
  tires: [LifeBuoy, "#3b424b"],
  close: [Biohazard, "#a86a00"],
  wreck: [Hammer, "#8a4a22"],
  hang: [Weight, "#3b424b"],
  blame: [Redo2, "#c01f33"],
  roof: [Umbrella, "#0b6b3a"],
  signs: [Signpost, "#1f56b0"],
  mom: [PhoneCall, "#d4487a"],
  birds: [Bird, "#3b424b"],
  fake: [Banknote, "#0b6b3a"],
  credit: [CreditCard, "#a86a00"],
  banquet: [UtensilsCrossed, "#c01f33"],
  snatch: [VenetianMask, "#3b424b"],
};

export function TrickIcon({ kind }: { kind: CardKind }) {
  const [Icon, color] = FACES[kind];
  return (
    <i className="trick-icon" style={{ "--t": color } as React.CSSProperties} aria-hidden="true">
      <Icon />
    </i>
  );
}

export const isTrick = (id: string): id is CardKind => id in FACES;

/** Карта клонится под палец, и по ней бежит блик. По мотивам «3D tilt» с transitions.dev, © 2026 Jakub Antalik / Transitions.dev. */
function tilt(e: React.PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  el.classList.add("tilting");
  Object.entries({ "--rx": `${(0.5 - y) * 22}deg`, "--ry": `${(x - 0.5) * 22}deg`, "--gx": `${x * 100}%`, "--gy": `${y * 100}%` }).forEach(([k, v]) => el.style.setProperty(k, v));
}
function flat(e: React.PointerEvent<HTMLElement>) {
  e.currentTarget.classList.remove("tilting");
  e.currentTarget.style.setProperty("--rx", "0deg");
  e.currentTarget.style.setProperty("--ry", "0deg");
}

/** Новые подлянки: ложатся рубашкой вверх и сами переворачиваются по одной. */
export function Tricks({ kinds }: { kinds: CardKind[] }) {
  return (
    <ul className={`deck n${Math.min(3, kinds.length)}`}>
      {kinds.map((kind, i) => {
        const [Icon, color] = FACES[kind];
        return (
          <li key={i} style={{ "--t": color, "--i": i } as React.CSSProperties} onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={tilt} onPointerUp={flat} onPointerCancel={flat} onPointerLeave={flat}>
            <div className="flip">
              <div className="face">
                <i aria-hidden="true">
                  <Icon />
                </i>
                <b>{CARDS[kind].title}</b>
                <span>{CARDS[kind].text}</span>
                <em aria-hidden="true" />
              </div>
              <div className="back" aria-hidden="true" />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
