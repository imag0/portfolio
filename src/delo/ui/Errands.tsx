"use client";

import { useEffect, useState } from "react";
import { ERRAND, wage } from "../engine";
import type { Errands as List } from "../types";
import type { PhoneView } from "../view";
import { Piece, money } from "./common";
import { Building, Cells } from "./Decision";

type Send = (move: { key?: string; a: string; v?: unknown }) => Promise<{ data: { ok: true } } | { error: string }>;

/** Экран ожидания: кого ждём и чем заняться самому. onHold не даёт вопросу выскочить под палец посреди короткой игры. */
export function Errands({ view, id, watching, list, send, onHold, onSly }: { view: PhoneView; id: number; watching: boolean; list: List | null; send: Send; onHold: (list: List | null) => void; onSly?: () => void }) {
  const [open, setOpen] = useState<"job" | "trap" | "build" | null>(null);
  /** ключ дела, которое уже отправили: второй раз его не предлагаем */
  const [used, setUsed] = useState("");
  const [result, setResult] = useState<string | null>(null);
  /** начал: выйти можно, но это уже проигрыш */
  const [started, setStarted] = useState(false);
  useEffect(() => () => onHold(null), [onHold]);

  const act = (a: string, v: unknown) => {
    if (!list || used === list.key) return;
    setUsed(list.key);
    navigator.vibrate?.(30);
    void send({ key: list.key, a, v }).then((answer) => {
      if ("error" in answer && answer.error !== "late") setUsed("");
    });
  };
  /** Открытый экран никто не закроет: свой ход подождёт, пока игрок не выйдет сам. */
  const show = (what: typeof open) => {
    setOpen(what);
    onHold(what ? list : null);
  };
  const start = () => list && setStarted(true);
  const finish = (v: number) => {
    const pay = ((wage(list!.job.game, v) ?? 0) * list!.job.pay) / ERRAND;
    act("errand", v);
    setResult(pay ? `+${money(pay)}` : "Мимо кассы");
  };
  const done = () => {
    setResult(null);
    setStarted(false);
    show(null);
  };

  if (list && open === "job" && (result !== null || used !== list.key)) {
    const { game, title, text } = list.job;
    const sent = result !== null;
    return (
      <div className={`ask errand kind-${game}`} onPointerDownCapture={(e) => (e.target as Element).closest(".puzzle, .cups") && start()}>
        <div className="question">
          <h1>
            {result?.startsWith("+") && <Check />}
            {result ?? title}
          </h1>
          <p>{!sent ? text : result.startsWith("+") ? "Грязными, в заначку" : "Повезёт в следующий раз"}</p>
        </div>
        {game === "safe" && <Safe sent={sent} onDone={finish} />}
        {game === "change" && <Change sent={sent} onDone={finish} />}
        {game === "cups" && <Cups sent={sent} onDone={finish} />}
        {sent ? (
          <button type="button" className="btn main" onClick={done}>
            Понятно
          </button>
        ) : (
          <button type="button" className="btn quiet" onClick={() => (started ? finish(game === "safe" ? 5 : 0) : show(null))}>
            {started ? "Бросить" : "Назад"}
          </button>
        )}
      </div>
    );
  }
  if (list && open === "trap" && list.free && used !== list.key)
    return (
      <div className="ask errand">
        <div className="question">
          <h1>Где ждём гостей?</h1>
          <p>Следующий гость заплатит вдвойне. Точку не увидит никто</p>
        </div>
        <Cells
          cells={list.spots}
          onPick={(cell) => {
            act("ambush", cell);
            show(null);
          }}
        />
        <button type="button" className="btn quiet" onClick={() => show(null)}>
          Назад
        </button>
      </div>
    );
  if (list && open === "build" && list.lots.length && used !== list.key)
    return (
      <div className="ask errand kind-build">
        <div className="question">
          <h1>Что строим?</h1>
          <p>Хода ждать не надо</p>
        </div>
        <Building
          prompt={list}
          sent={false}
          answer={(a, plan) => {
            if (a === "build") act("raise", plan);
            show(null);
          }}
        />
      </div>
    );

  const fresh = !!list && used !== list.key;
  const who = view.wait.ids.filter((x) => x !== id).map((x) => view.players.find((p) => p.id === x)!).filter(Boolean);
  const note = list && !list.free ? (list.trap ? `Засада стоит: ${list.trap}` : list.note) : "";
  return (
    <div className="errands">
      <div className="idle">
        {watching || !who.length ? (
          "Смотри на планшет"
        ) : (
          <>
            <Piece id={who[0].piece} color={who[0].color} />
            {who.length > 1 ? (
              <span>Ждём остальных</span>
            ) : (
              <span>
                <b>{who[0].name}</b> {view.wait.text}
              </span>
            )}
          </>
        )}
        {onSly && (
          <button type="button" className="btn black sneak" onClick={onSly}>
            В крысу
          </button>
        )}
      </div>
      {note && <p className="errand-note">{note}</p>}
      {fresh && list.free && (
        <div className={`stack ${list.spots.length ? "two" : ""}`}>
          <button type="button" className="btn dirty" onClick={() => show("job")}>
            Подработать<small>до {money(list.job.pay)} грязными</small>
          </button>
          {list.spots.length > 0 && (
            <button type="button" className="btn black" onClick={() => show("trap")}>
              Засада<small>гость заплатит вдвойне</small>
            </button>
          )}
        </div>
      )}
      {fresh && list.lots.length > 0 && (
        <button type="button" className="btn main" onClick={() => show("build")}>
          Строить<small>не дожидаясь хода</small>
        </button>
      )}
    </div>
  );
}

const CODES = 15;
const TRIES = 4;
/** Замок с подсказкой: больше или меньше. Кто делит пополам, откроет всегда. */
function Safe({ sent, onDone }: { sent: boolean; onDone: (tries: number) => void }) {
  const [code] = useState(() => 1 + Math.floor(Math.random() * CODES));
  const [tried, setTried] = useState<number[]>([]);
  const low = Math.max(0, ...tried.filter((x) => x < code));
  const high = Math.min(CODES + 1, ...tried.filter((x) => x > code));
  const last = tried.at(-1);
  const pick = (n: number) => {
    if (sent) return;
    const next = [...tried, n];
    setTried(next);
    if (n === code) onDone(next.length);
    else if (next.length === TRIES) onDone(TRIES + 1);
  };
  return (
    <div className="puzzle" role="group" aria-label="Подбери код">
      <strong>{last === undefined ? "Код от 1 до 15" : last === code ? `Щёлк! Код ${code}` : sent ? `Не угадано: ${code}` : last < code ? `Больше, чем ${last}` : `Меньше, чем ${last}`}</strong>
      <div className="codes">
        {Array.from({ length: CODES }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" className={sent && n === code ? "right" : ""} disabled={sent || n <= low || n >= high} onClick={() => pick(n)}>
            {n}
          </button>
        ))}
      </div>
      <span>{`Попыток осталось: ${TRIES - tried.length}`}</span>
    </div>
  );
}

const NOTES = [5, 10, 10, 20, 20, 50, 50, 100];
/** Набрать купюрами ровно названную сумму. Счёта на экране нет: считать самому, и сколько угодно. */
function Change({ sent, onDone }: { sent: boolean; onDone: (right: number) => void }) {
  const [goal] = useState(() => {
    const some = [...NOTES].sort(() => Math.random() - 0.5).slice(0, 3 + Math.floor(Math.random() * 2));
    return some.reduce((n, x) => n + x, 0);
  });
  const [taken, setTaken] = useState<number[]>([]);
  const sum = taken.reduce((n, i) => n + NOTES[i], 0);
  return (
    <div className="puzzle" role="group" aria-label="Отсчитай взятку">
      <strong>{sent ? (sum === goal ? "Ровно!" : `Вышло ${money(sum)}, а надо ${money(goal)}`) : `Набери ${money(goal)}`}</strong>
      <div className="notes">
        {NOTES.map((x, i) => (
          <button key={i} type="button" aria-pressed={taken.includes(i)} disabled={sent} onClick={() => setTaken(taken.includes(i) ? taken.filter((y) => y !== i) : [...taken, i])}>
            {money(x)}
          </button>
        ))}
      </div>
      <button type="button" className="give" disabled={sent || !taken.length} onClick={() => onDone(sum === goal ? 1 : 0)}>
        Отдать
      </button>
    </div>
  );
}

const SWAPS = 5;
const BEAT = 560;

/** Напёрстки: шарик показали, стаканы перемешали, угадай. */
function Cups({ sent, onDone }: { sent: boolean; onDone: (right: number) => void }) {
  // slots[стакан] — место, на котором он стоит; шарик всегда под нулевым
  const [slots, setSlots] = useState(() => [0, 1, 2].sort(() => Math.random() - 0.5));
  const [stage, setStage] = useState<"ready" | "look" | "mix" | "pick" | "done">("ready");
  const [picked, setPicked] = useState(-1);
  useEffect(() => {
    if (stage === "look") {
      const timer = setTimeout(() => setStage("mix"), 900);
      return () => clearTimeout(timer);
    }
    if (stage !== "mix") return;
    let n = 0;
    const timer = setInterval(() => {
      if (n++ === SWAPS) {
        clearInterval(timer);
        return setStage("pick");
      }
      const still = Math.floor(Math.random() * 3);
      const [a, b] = [0, 1, 2].filter((i) => i !== still);
      setSlots((old) => old.map((s, i) => (i === a ? old[b] : i === b ? old[a] : s)));
    }, BEAT);
    return () => clearInterval(timer);
  }, [stage]);
  const pick = (cup: number) => {
    if (sent || stage !== "pick") return;
    setPicked(cup);
    setStage("done");
    onDone(cup === 0 ? 1 : 0);
  };
  const words = { ready: "Нажми и следи", look: "Вот он, шарик", mix: "Следи…", pick: "Где шарик?", done: picked === 0 ? "Угадал!" : "Ловкость рук" }[stage];
  return (
    <div className="cups" role="group" aria-label="Напёрстки" onPointerDown={() => stage === "ready" && setStage("look")}>
      <strong>{words}</strong>
      <div className="cups-row">
        {slots.map((slot, cup) => (
          <button key={cup} type="button" aria-label={`Стакан ${slot + 1}`} aria-disabled={stage !== "pick"} className={(stage === "look" && cup === 0) || (stage === "done" && (cup === picked || cup === 0)) ? "up" : ""} style={{ "--x": slot } as React.CSSProperties} onPointerDown={() => pick(cup)} onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && (stage === "ready" ? setStage("look") : pick(cup))}>
            <svg viewBox="0 0 100 130" aria-hidden="true">
              {cup === 0 && (stage === "look" || stage === "done") && <circle cx="50" cy="112" r="15" fill="#96293b" />}
              <g className="cup">
                <path d="M24 22 Q50 8 76 22 L92 122 Q50 134 8 122 Z" fill="#e6b752" stroke="#17222d" strokeWidth="3.5" strokeLinejoin="round" />
                <path d="M20 50 Q50 60 80 50 M14 88 Q50 100 86 88" fill="none" stroke="#a8762a" strokeWidth="6" />
              </g>
            </svg>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Дело сделано: галочка влетает и дорисовывается. По мотивам «Success check» с transitions.dev, © 2026 Jakub Antalik / Transitions.dev. */
function Check() {
  return (
    <span className="check" aria-hidden="true">
      <svg viewBox="0 0 40 40">
        <circle cx="20" cy="20" r="18" />
        <path d="M11.5 20.5l6 6 11.5-12.5" pathLength="1" />
      </svg>
    </span>
  );
}
