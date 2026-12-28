"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { CELLS, type CellKind } from "../board";
import type { Hero, Look, Pocket } from "../scene/pocket";
import type { Prompt } from "../types";
import type { PhoneView, PublicPlayer } from "../view";
import { Piece } from "./common";
import { store } from "./net";
import { play, unlock } from "./sound";

export type { Look } from "../scene/pocket";

// ---------- один движок на телефон ----------

let engine: Pocket | null = null;
let loading = false;
/** 3D не завелось или телефон не тянет: остаёмся с картинками */
let plain = false;
let users = 0;
const heard = new Set<() => void>();
const tell = () => heard.forEach((run) => run());

function give() {
  engine?.destroy();
  engine = null;
  plain = true;
  tell();
}

async function load() {
  if (engine || loading || plain) return;
  loading = true;
  try {
    if (store.get("delo-plain")) throw new Error("plain");
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-sofia").trim() || "sans-serif";
    await document.fonts.load(`900 40px ${family}`, "ЖЯ$").catch(() => {});
    const { Pocket: Engine } = await import("../scene/pocket");
    engine = new Engine(family, give);
  } catch {
    plain = true;
  }
  loading = false;
  tell();
}

/** То, что должно случиться на сцене. Пока её нет, ничего не происходит. */
export const pocket = () => engine;

const watch = (run: () => void) => {
  heard.add(run);
  return () => heard.delete(run);
};
const useEngine = () => useSyncExternalStore(watch, () => engine, () => null);

/** Держит движок, пока открыт телефон. */
export function usePocket() {
  useEffect(() => {
    users++;
    void load();
    return () => {
      users--;
      // при смене экрана новый хозяин появляется сразу после старого
      setTimeout(() => {
        if (users || !engine) return;
        engine.destroy();
        engine = null;
      }, 500);
    };
  }, []);
}

// ---------- место на странице ----------

/** Окно в город. Пальцем можно покрутить, а фигурка на нажатие отзывается голосом. */
export function Scene({ look, className = "", still = false }: { look: Look; className?: string; /** внутри другой кнопки: пальцы не ловим */ still?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const live = useEngine();
  const key = JSON.stringify(look);
  useEffect(() => {
    const slot = el.current;
    if (!live || !slot) return;
    live.show(slot, JSON.parse(key) as Look);
    return () => live.hide(slot);
  }, [live, key]);

  const from = useRef<{ x: number; way: number } | null>(null);
  const touch = still
    ? {}
    : {
        onPointerDown: (e: React.PointerEvent) => {
          from.current = { x: e.clientX, way: 0 };
          e.currentTarget.setPointerCapture(e.pointerId);
        },
        onPointerMove: (e: React.PointerEvent) => {
          if (!from.current) return;
          const by = e.clientX - from.current.x;
          from.current = { x: e.clientX, way: from.current.way + Math.abs(by) };
          live?.drag(by);
        },
        onPointerUp: () => {
          if (from.current && from.current.way < 8 && live) {
            unlock();
            live.feel("glad");
            navigator.vibrate?.(15);
            if (look.t !== "town") play(`${look.hero.piece}-glad`);
          }
          from.current = null;
          live?.release();
        },
        onPointerCancel: () => {
          from.current = null;
          live?.release();
        },
      };
  const who = look.t === "foe" ? look.foe : look.hero;
  return (
    <div ref={el} className={`scene ${still ? "" : "live"} ${className}`} aria-hidden="true" {...touch}>
      {!live && look.t !== "town" && <Piece id={who.piece} color={who.color} />}
    </div>
  );
}

// ---------- что показать ----------

const heroOf = (p: PublicPlayer): Hero => ({ piece: p.piece, color: p.color });
const spot = (view: PhoneView, cell: number) => {
  const lot = view.assets[cell];
  const owner = lot && lot.owner !== null ? (view.players.find((p) => p.id === lot.owner)?.color ?? null) : null;
  return { cell, owner, level: lot?.level ?? 0 };
};

/** Своя фигурка там, где она стоит. */
export const homeLook = (view: PhoneView, id: number): Look => {
  const me = view.players.find((p) => p.id === id)!;
  return { hero: heroOf(me), t: "me", ...spot(view, me.at) };
};

/** Общий стол в казино или на скачках: место там, где играют, а не там, где стоит фигурка. */
const hall = (hero: Hero, kind: CellKind): Look => ({ hero, t: "me", cell: CELLS.findIndex((c) => c.kind === kind), owner: null, level: 0 });

/** О чём спрашивают, то и на сцене. null — вопросу место нужнее. */
export function lookOf(prompt: Prompt, view: PhoneView, id: number): Look | null {
  const me = view.players.find((p) => p.id === id)!;
  const hero = heroOf(me);
  const against = (p?: PublicPlayer): Look | null => (p && p.id !== id ? { hero, t: "foe", foe: heroOf(p) } : null);
  const { scene } = view;
  const rival = scene.t === "duel" && (scene.a === id || scene.b === id) ? view.players.find((p) => p.id === (scene.a === id ? scene.b : scene.a)) : undefined;
  switch (prompt.kind) {
    case "roll":
      return { hero, t: "dice", count: /один кубик/.test(prompt.text ?? "") ? 1 : 2 };
    case "throw":
      return /колесо/i.test(prompt.title) ? { hero, t: "wheel" } : { hero, t: "dice", count: 2 };
    case "pay":
      return against(view.players.find((p) => p.name === prompt.to)) ?? homeLook(view, id);
    case "offer":
      return against(view.players.find((p) => p.name === prompt.from));
    case "rps":
      return against(rival);
    case "bet":
      if (scene.t === "casino" || scene.t === "races") return hall(hero, scene.t);
      return scene.t === "council" ? { hero, t: "don" } : (against(rival) ?? homeLook(view, id));
    case "choice": {
      if (prompt.cards?.length || prompt.options.length > 4) return null;
      if (rival) return against(rival);
      if (/Дон/.test(prompt.title)) return { hero, t: "don" };
      if (scene.t === "casino" || scene.t === "races") return hall(hero, scene.t);
      if (scene.t === "auction") return { hero, t: "lot", ...spot(view, scene.cell), sale: true };
      const here = CELLS[me.at];
      if (here.kind !== "point") return homeLook(view, id);
      const lot = spot(view, me.at);
      return { hero, t: "lot", ...lot, sale: prompt.title === here.name && lot.owner === null };
    }
    default:
      return null;
  }
}
