"use client";

import { useEffect } from "react";
import type { Shown } from "../types";
import { PlayCard } from "./Decision";

const WORDS: Record<Shown["verdict"], string> = { wait: "", win: "Победа!", lose: "Не повезло", draw: "Ничья" };
/** Столько итог раздачи держится сам, если его не закрыли. */
const HOLD_MS = 9000;

/** Карты остаются перед глазами: пока ждём остальных и когда раздача уже кончилась. */
export function Table({ table, onClose }: { table: Shown; onClose: () => void }) {
  const over = table.verdict !== "wait";
  useEffect(() => {
    if (!over) return;
    const timer = setTimeout(onClose, HOLD_MS);
    return () => clearTimeout(timer);
  }, [over, table.n, onClose]);
  return (
    <div className={`ask table-cards ${table.verdict}`}>
      <div className="question">
        <h1>{over ? WORDS[table.verdict] : table.title}</h1>
        <p>{table.text}</p>
      </div>
      {table.foes.map((f) => (
        <div key={f.name} className="hand small">
          <span>{f.name}</span>
          {f.cards.map((c, i) => (
            <PlayCard key={i} card={c} />
          ))}
          {over ? <strong>{f.total}</strong> : <PlayCard card={null} />}
        </div>
      ))}
      <div className="hand mine">
        {table.cards.map((c, i) => (
          <PlayCard key={i} card={c} last={i > 1 && i === table.cards.length - 1} />
        ))}
        <strong>{table.total}</strong>
      </div>
      {over && (
        <button type="button" className="btn main" onClick={onClose}>
          Понятно
        </button>
      )}
    </div>
  );
}
