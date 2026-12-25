"use client";

import { useEffect, useRef, useState } from "react";
import { DISTRICTS } from "../board";
import type { CellChoice, PlayingCard, Prompt, Source } from "../types";
import { money, useSeconds } from "./common";

type Send = (move: { key?: string; a: string; v?: unknown }) => Promise<{ data: { ok: true } } | { error: string }>;
type Answer = (a: string, v?: unknown) => void;

/** Один вопрос на экране. После ответа кнопки гаснут, чтобы второе нажатие ничего не значило; если ответ потерялся, оживают. */
export function Decision({ prompt, offset, send }: { prompt: Prompt; offset: number; send: Send }) {
  const [sent, setSent] = useState(false);
  const locked = useRef(false);
  const seconds = useSeconds(prompt.until, offset);
  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => {
      locked.current = false;
      setSent(false);
    }, 6000);
    return () => clearTimeout(timer);
  }, [sent]);
  const answer: Answer = (a, v) => {
    if (locked.current) return;
    locked.current = true;
    setSent(true);
    navigator.vibrate?.(30);
    void send({ key: prompt.key, a, v }).then((result) => {
      if (!("error" in result) || result.error === "late") return;
      locked.current = false;
      setSent(false);
    });
  };
  return (
    <div className={`ask kind-${prompt.kind} ${sent ? "sent" : ""}`} aria-busy={sent}>
      <div className="question">
        <h1>{prompt.title}</h1>
        {prompt.text && <p>{prompt.text}</p>}
        {seconds !== null && <em>{seconds}</em>}
      </div>
      <Body prompt={prompt} answer={answer} sent={sent} />
    </div>
  );
}

function Body({ prompt, answer, sent }: { prompt: Prompt; answer: Answer; sent: boolean }) {
  switch (prompt.kind) {
    case "roll":
      return (
        <>
          <Throw label="Зажми и отпусти" sent={sent} onThrow={(power) => answer("roll", power)} />
          {prompt.affairs && (
            <button type="button" className="btn" disabled={sent} onClick={() => answer("affairs")}>
              Дела<small>сделки, стройка, подлянки</small>
            </button>
          )}
        </>
      );
    case "throw":
      return <Throw label="Зажми и отпусти" sent={sent} onThrow={(power) => answer("throw", power)} />;
    case "fork":
      return (
        <div className="stack">
          {prompt.ways.map((w, i) => (
            <button key={w.id} type="button" className={`btn ${i ? "dirty" : "main"}`} disabled={sent} onClick={() => answer("choose", w.id)}>
              <span className={`arrow ${i ? "turn" : ""}`} aria-hidden="true" />
              {w.label}
              <small>{w.sub}</small>
            </button>
          ))}
        </div>
      );
    case "choice":
      return (
        <div className={`stack ${prompt.options.length > 3 ? "many" : ""}`}>
          {prompt.options.map((o) => (
            <button key={o.id} type="button" className={`btn ${o.tone ?? ""}`} disabled={sent} onClick={() => answer("choose", o.id)}>
              {o.label}
              {o.sub && <small>{o.sub}</small>}
            </button>
          ))}
        </div>
      );
    case "cells":
      return (
        <>
          <Cells cells={prompt.cells} disabled={sent} onPick={(id) => answer("choose", String(id))} />
          {prompt.back && (
            <button type="button" className="btn quiet" disabled={sent} onClick={() => answer("choose", "back")}>
              Назад
            </button>
          )}
        </>
      );
    case "pay":
      return <Pay prompt={prompt} answer={answer} sent={sent} />;
    case "deal":
      return <Deal prompt={prompt} answer={answer} sent={sent} />;
    case "offer":
      return (
        <>
          <div className="sides">
            <Side title="Получаешь" lines={prompt.give} />
            <Side title="Отдаёшь" lines={prompt.take} />
          </div>
          <div className="stack two">
            <button type="button" className="btn" disabled={sent} onClick={() => answer("no")}>
              Нет
            </button>
            <button type="button" className="btn main" disabled={sent || !prompt.ok} onClick={() => answer("yes")}>
              Согласен
            </button>
          </div>
        </>
      );
    case "cards":
      return (
        <>
          {prompt.dealer && (
            <div className="hand small">
              <span>У крупье</span>
              {prompt.dealer.map((c, i) => (
                <PlayCard key={i} card={c} />
              ))}
              <PlayCard card={null} />
            </div>
          )}
          <div className="hand">
            {prompt.hand.map((c, i) => (
              <PlayCard key={i} card={c} />
            ))}
            <strong>{prompt.total}</strong>
          </div>
          <div className="stack two">
            <button type="button" className="btn" disabled={sent} onClick={() => answer("stand")}>
              Хватит
            </button>
            <button type="button" className="btn main" disabled={sent} onClick={() => answer("hit")}>
              Ещё карту
            </button>
          </div>
        </>
      );
    case "tap":
      return <Tapper seconds={prompt.seconds} sent={sent} onDone={(n) => answer("score", n)} />;
    case "quick":
      return <Signal sent={sent} onDone={(ms) => answer("score", ms)} />;
    case "rps":
      return (
        <div className="hands">
          {(["rock", "scissors", "paper"] as const).map((id) => (
            <button key={id} type="button" disabled={sent} onClick={() => answer("choose", id)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- готовая картинка */}
              <img src={`/delo/${id}.webp`} alt="" width={240} height={240} draggable={false} />
              {{ rock: "Камень", scissors: "Ножницы", paper: "Бумага" }[id]}
            </button>
          ))}
        </div>
      );
    case "ttt":
      return (
        <div className="grid3">
          {[...prompt.board].map((mark, i) => (
            <button key={i} type="button" disabled={sent || mark !== "."} aria-label={mark === "." ? `Клетка ${i + 1}` : mark === "X" ? "Крестик" : "Нолик"} className={mark === "X" ? "x" : mark === "O" ? "o" : ""} onClick={() => answer("choose", i)}>
              {mark === "X" ? "×" : mark === "O" ? "○" : ""}
            </button>
          ))}
        </div>
      );
  }
}

/** Натапать как можно больше. Часы идут с первого касания. */
function Tapper({ seconds, sent, onDone }: { seconds: number; sent: boolean; onDone: (count: number) => void }) {
  const [count, setCount] = useState(0);
  const [left, setLeft] = useState<number | null>(null);
  const total = useRef(0);
  const end = useRef(0);
  const running = left !== null && !sent;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      const rest = end.current - performance.now();
      setLeft(Math.max(0, rest));
      if (rest > 0) return;
      clearInterval(timer);
      onDone(total.current);
    }, 80);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- таймер один на всю попытку
  }, [running]);
  const hit = () => {
    if (sent) return;
    if (left === null) {
      end.current = performance.now() + seconds * 1000;
      setLeft(seconds * 1000);
    } else if (performance.now() > end.current) return;
    total.current++;
    setCount(total.current);
    navigator.vibrate?.(8);
  };
  return (
    <button type="button" className="speed tap" disabled={sent} style={{ "--k": left === null ? 1 : left / (seconds * 1000) } as React.CSSProperties} onPointerDown={hit} onKeyDown={(e) => e.key === " " && !e.repeat && hit()}>
      <strong>{left === null ? "Тапай!" : count}</strong>
      <span>{sent ? "Время вышло" : left === null ? "Время пойдёт с первого касания" : `${Math.ceil(left / 1000)} с`}</span>
    </button>
  );
}

/** Нажать, как только позеленеет. Раньше времени — фальстарт. */
function Signal({ sent, onDone }: { sent: boolean; onDone: (ms: number) => void }) {
  const [stage, setStage] = useState<"ready" | "wait" | "go" | "early">("ready");
  const shown = useRef(0);
  useEffect(() => {
    if (stage !== "wait") return;
    const timer = setTimeout(() => {
      setStage("go");
      navigator.vibrate?.(60);
    }, 1600 + Math.random() * 3000);
    return () => clearTimeout(timer);
  }, [stage]);
  // время считаем с кадра, на котором зелёный действительно появился
  useEffect(() => {
    if (stage !== "go") return;
    const frame = requestAnimationFrame(() => (shown.current = performance.now()));
    return () => cancelAnimationFrame(frame);
  }, [stage]);
  const press = () => {
    if (sent || stage === "early") return;
    if (stage === "ready") return setStage("wait");
    if (stage === "wait") {
      setStage("early");
      return onDone(9999);
    }
    onDone(Math.max(1, Math.round(performance.now() - (shown.current || performance.now()))));
  };
  const words = { ready: ["Готов?", "Нажми и жди зелёного"], wait: ["Жди…", "Рано нажмёшь и проиграешь"], go: ["БЕЙ!", ""], early: ["Рано!", "Фальстарт"] }[stage];
  return (
    <button type="button" className={`speed signal ${stage}`} disabled={sent} onPointerDown={press} onKeyDown={(e) => e.key === " " && !e.repeat && press()}>
      <strong>{words[0]}</strong>
      <span>{words[1]}</span>
    </button>
  );
}

/** Зажать, растёт сила, отпустить. */
function Throw({ label, sent, onThrow }: { label: string; sent: boolean; onThrow: (power: number) => void }) {
  const [power, setPower] = useState<number | null>(null);
  const start = useRef(0);
  const holding = power !== null;
  useEffect(() => {
    if (!holding) return;
    let frame = 0;
    const grow = () => {
      setPower(Math.min(1, (performance.now() - start.current) / 1300));
      frame = requestAnimationFrame(grow);
    };
    frame = requestAnimationFrame(grow);
    return () => cancelAnimationFrame(frame);
  }, [holding]);
  const press = () => {
    if (sent || holding) return;
    start.current = performance.now();
    navigator.vibrate?.(20);
    setPower(0);
  };
  const release = () => {
    if (!holding) return;
    onThrow(Math.max(0.12, Math.min(1, (performance.now() - start.current) / 1300)));
    setPower(null);
  };
  return (
    <button
      type="button"
      className={`throw ${holding ? "holding" : ""}`}
      disabled={sent}
      style={{ "--k": power ?? 0 } as React.CSSProperties}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        press();
      }}
      onPointerUp={release}
      onPointerCancel={() => setPower(null)}
      onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && press()}
      onKeyUp={(e) => (e.key === " " || e.key === "Enter") && release()}
    >
      <i aria-hidden="true" />
      <span>{sent ? "Полетели!" : holding ? "Отпускай!" : label}</span>
    </button>
  );
}

/** Пачка денег: смахнуть вверх. */
function Pay({ prompt, answer, sent }: { prompt: Extract<Prompt, { kind: "pay" }>; answer: Answer; sent: boolean }) {
  const piles: { source: Source; label: string }[] = [
    ...(prompt.dirty ? [{ source: "dirty" as const, label: "Грязными" }] : []),
    ...(prompt.clean ? [{ source: "clean" as const, label: "Чистыми" }] : []),
    ...(prompt.mix ? [{ source: "mix" as const, label: "Всё, что есть" }] : []),
  ];
  const [tried, setTried] = useState(false);
  return (
    <>
      <p className="sum">{money(prompt.amount)}</p>
      <div className="piles">
        {piles.map((p) => (
          <Pile key={p.source} label={p.label} source={p.source} sent={sent} tried={tried} onTry={() => setTried(true)} onPay={() => answer("pay", p.source)} />
        ))}
      </div>
      <p className="swipe">{sent ? "Деньги ушли" : tried ? "Смахни вверх или нажми ещё раз" : "Смахни пачку вверх"}</p>
    </>
  );
}

function Pile({ label, source, sent, tried, onTry, onPay }: { label: string; source: Source; sent: boolean; tried: boolean; onTry: () => void; onPay: () => void }) {
  const [lift, setLift] = useState(0);
  const [flown, setFlown] = useState(false);
  const from = useRef<number | null>(null);
  const [nudge, setNudge] = useState(false);
  const away = flown && sent;
  const go = () => {
    setFlown(true);
    onPay();
  };
  return (
    <button
      type="button"
      className={`pile ${source} ${away ? "away" : ""} ${nudge ? "nudge" : ""}`}
      disabled={sent}
      style={away ? undefined : { transform: `translateY(${-lift}px) rotate(${lift / -40}deg)` }}
      onPointerDown={(e) => {
        from.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
        setNudge(false);
      }}
      onPointerMove={(e) => from.current !== null && setLift(Math.max(0, from.current - e.clientY))}
      onPointerUp={(e) => {
        const way = from.current === null ? 0 : from.current - e.clientY;
        from.current = null;
        setLift(0);
        // не вышло смахнуть с первого раза: второе касание тоже платит
        if (way > 45 || tried) return go();
        setNudge(true);
        onTry();
      }}
      onPointerCancel={() => {
        from.current = null;
        setLift(0);
        // система перехватила жест, но рука уже шла вверх
        if (lift > 25) go();
        else onTry();
      }}
      onAnimationEnd={() => setNudge(false)}
      onKeyDown={(e) => e.key === "Enter" && go()}
    >
      <i aria-hidden="true">
        <b>$</b>
      </i>
      {label}
    </button>
  );
}

function Cells({ cells, picked, disabled, onPick }: { cells: CellChoice[]; picked?: number[]; disabled?: boolean; onPick: (id: number) => void }) {
  return (
    <div className="cells">
      {cells.map((c) => (
        <button key={c.id} type="button" disabled={disabled} aria-pressed={picked?.includes(c.id)} style={{ "--c": c.district >= 0 ? DISTRICTS[c.district].color : "#ffd23e" } as React.CSSProperties} onClick={() => onPick(c.id)}>
          <b>{c.name}</b>
          <span>{c.sub}</span>
        </button>
      ))}
    </div>
  );
}

function Side({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div>
      <h2>{title}</h2>
      {lines.length ? lines.map((l) => <p key={l}>{l}</p>) : <p>ничего</p>}
    </div>
  );
}

/** Сделка в четыре шага, на каждом одно решение: с кем, что беру, что даю, предложить. */
function Deal({ prompt, answer, sent }: { prompt: Extract<Prompt, { kind: "deal" }>; answer: Answer; sent: boolean }) {
  const [step, setStep] = useState(prompt.partners.length === 1 ? 1 : 0);
  const [to, setTo] = useState(prompt.partners.length === 1 ? prompt.partners[0].id : -1);
  const [take, setTake] = useState<{ cells: number[]; money: number }>({ cells: [], money: 0 });
  const [give, setGive] = useState<{ cells: number[]; money: number }>({ cells: [], money: 0 });
  const partner = prompt.partners.find((p) => p.id === to);
  const back = () => (step === 0 || (step === 1 && prompt.partners.length === 1) ? answer("back") : setStep(step - 1));
  const quit = (
    <button type="button" className="btn quiet" disabled={sent} onClick={back}>
      Назад
    </button>
  );
  if (step === 0 || !partner)
    return (
      <>
        <p className="step">С кем договорились?</p>
        <div className="stack">
          {prompt.partners.map((p) => (
            <button key={p.id} type="button" className="btn" disabled={sent} onClick={() => { setTo(p.id); setTake({ cells: [], money: 0 }); setStep(1); }}>
              {p.name}
            </button>
          ))}
        </div>
        {quit}
      </>
    );
  const side = step === 1 ? take : give;
  const set = step === 1 ? setTake : setGive;
  const list = step === 1 ? partner.cells : prompt.mine;
  const limit = step === 1 ? partner.clean : prompt.clean;
  if (step < 3)
    return (
      <>
        <p className="step">{step === 1 ? `Что берёшь у игрока ${partner.name}?` : "Что даёшь взамен?"}</p>
        {list.length > 0 && <Cells cells={list} picked={side.cells} onPick={(id) => set({ ...side, cells: side.cells.includes(id) ? side.cells.filter((c) => c !== id) : [...side.cells, id] })} />}
        <div className="cash">
          <button type="button" aria-label="Меньше на 50" disabled={side.money === 0} onClick={() => set({ ...side, money: Math.max(0, side.money - 50) })}>
            −
          </button>
          <span>
            <strong>{money(side.money)}</strong>
            чистыми
          </span>
          <button type="button" aria-label="Больше на 50" disabled={side.money + 50 > limit} onClick={() => set({ ...side, money: Math.min(limit, side.money + 50) })}>
            +
          </button>
        </div>
        <div className="stack two">
          {quit}
          <button type="button" className="btn main" onClick={() => setStep(step + 1)}>
            Дальше
          </button>
        </div>
      </>
    );
  const lines = (s: typeof take, cells: CellChoice[]) => [...s.cells.map((id) => cells.find((c) => c.id === id)!.name), ...(s.money ? [`${money(s.money)} чистыми`] : [])];
  const empty = !take.cells.length && !take.money && !give.cells.length && !give.money;
  return (
    <>
      <div className="sides">
        <Side title="Берёшь" lines={lines(take, partner.cells)} />
        <Side title="Даёшь" lines={lines(give, prompt.mine)} />
      </div>
      <div className="stack two">
        {quit}
        <button type="button" className="btn main" disabled={sent || empty} onClick={() => answer("deal", { to, give, take })}>
          Предложить
        </button>
      </div>
    </>
  );
}

function PlayCard({ card }: { card: PlayingCard | null }) {
  if (!card) return <span className="playcard closed" aria-label="Закрытая карта" />;
  const red = card.suit === "♥" || card.suit === "♦";
  return (
    <span className={`playcard ${red ? "red" : ""}`}>
      {card.rank}
      <small>{`${card.suit}\uFE0E`}</small>
    </span>
  );
}

