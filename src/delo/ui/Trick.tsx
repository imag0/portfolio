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

/** Новые подлянки: ложатся рубашкой вверх и сами переворачиваются по одной. */
export function Tricks({ kinds }: { kinds: CardKind[] }) {
  return (
    <ul className={`deck n${Math.min(3, kinds.length)}`}>
      {kinds.map((kind, i) => {
        const [Icon, color] = FACES[kind];
        return (
          <li key={i} style={{ "--t": color, "--i": i } as React.CSSProperties}>
            <div className="face">
              <i aria-hidden="true">
                <Icon />
              </i>
              <b>{CARDS[kind].title}</b>
              <span>{CARDS[kind].text}</span>
            </div>
            <div className="back" aria-hidden="true" />
          </li>
        );
      })}
    </ul>
  );
}
