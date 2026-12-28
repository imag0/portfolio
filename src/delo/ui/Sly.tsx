"use client";

import { useState } from "react";
import type { Sly as Menu, SlyAct } from "../types";
import { Face } from "./common";
import { Cells } from "./Decision";
import { TrickIcon, isTrick } from "./Trick";

type Send = (move: { key?: string; a: string; v?: unknown }) => Promise<{ data: { ok: true } } | { error: string }>;

/** Тайные дела: открываются с любого экрана, планшет о них молчит. */
export function Sly({ menu, send, onClose }: { menu: Menu; send: Send; onClose: () => void }) {
  const [chosen, setChosen] = useState<string | null>(null);
  /** ключ, с которым уже отправили: пока не пришёл новый, ждём */
  const [used, setUsed] = useState("");
  const act = menu.acts.find((a) => a.id === chosen) ?? null;

  const run = (a: SlyAct, on?: string) => {
    if (used === menu.key) return;
    setUsed(menu.key);
    setChosen(null);
    navigator.vibrate?.(30);
    void send({ key: menu.key, a: "sly", v: { do: a.id, on } }).then((answer) => {
      // сделано: закрываемся, а чем кончилось, расскажет письмо
      if (!("error" in answer) || answer.error === "late") onClose();
      else setUsed("");
    });
  };

  if (used === menu.key)
    return (
      <div className="ask errand sly">
        <div className="question">
          <h1>Тихо…</h1>
        </div>
        <button type="button" className="btn quiet" onClick={onClose}>
          Назад
        </button>
      </div>
    );

  if (act?.pick)
    return (
      <div className="ask errand sly">
        <div className="question">
          <h1>{act.pick.title}</h1>
          <p>{act.sub}</p>
        </div>
        {act.pick.cells ? (
          <Cells cells={act.pick.cells} onPick={(cell) => run(act, String(cell))} />
        ) : (
          <div className="stack">
            {act.pick.options!.map((o) => (
              <button key={o.id} type="button" className={`btn ${o.tone ?? ""}`} onClick={() => run(act, o.id)}>
                <Face label={o.label} />
                {o.label}
                {o.sub && <small>{o.sub}</small>}
              </button>
            ))}
          </div>
        )}
        <button type="button" className="btn quiet" onClick={() => setChosen(null)}>
          Назад
        </button>
      </div>
    );

  return (
    <div className="ask errand sly">
      <div className="question">
        <h1>В крысу</h1>
        <p>На планшете не видно</p>
      </div>
      <div className="sly-list">
        {menu.notes.map((n, i) => (
          <p key={i} className="errand-note">
            {n.title}
            <span>{n.text}</span>
          </p>
        ))}
        {menu.planned.length > 0 && <p className="sly-planned">Ждёт своего часа. {menu.planned.join("; ")}</p>}
        <div className="stack many">
          {menu.acts.map((a) => (
            <button key={a.id} type="button" className={`btn ${a.tone ?? ""} ${isTrick(a.id) ? "trick" : ""}`} onClick={() => (a.pick ? setChosen(a.id) : run(a))}>
              {isTrick(a.id) && <TrickIcon kind={a.id} />}
              <span>
                {a.label}
                <small>{a.sub}</small>
              </span>
            </button>
          ))}
        </div>
        {!menu.acts.length && !menu.notes.length && <p className="sly-planned">Пока нечего. После твоего хода появится снова</p>}
      </div>
      <button type="button" className="btn quiet" onClick={onClose}>
        Назад
      </button>
    </div>
  );
}
