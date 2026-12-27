"use client";

import { useEffect, useRef, useState } from "react";
import { DISTRICTS } from "../board";
import type { CellChoice, PlayingCard, Prompt, Source, Way } from "../types";
import type { PublicView } from "../view";
import { money, useSeconds } from "./common";
import { CityMap } from "./Map";

type Send = (move: { key?: string; a: string; v?: unknown }) => Promise<{ data: { ok: true } } | { error: string }>;
type Answer = (a: string, v?: unknown) => void;

/** Один вопрос на экране. После ответа кнопки гаснут, чтобы второе нажатие ничего не значило; если ответ потерялся, оживают. */
export function Decision({ prompt, offset, send, view, id, onSly }: { prompt: Prompt; offset: number; send: Send; view: PublicView; id: number; onSly?: () => void }) {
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
      <Body prompt={prompt} answer={answer} sent={sent} view={view} id={id} onSly={onSly} />
    </div>
  );
}

function Body({ prompt, answer, sent, view, id, onSly }: { prompt: Prompt; answer: Answer; sent: boolean; view: PublicView; id: number; onSly?: () => void }) {
  switch (prompt.kind) {
    case "roll":
      return (
        <>
          <Throw label="Зажми и отпусти" sent={sent} onThrow={(power) => answer("roll", power)} />
          {(prompt.affairs || onSly) && (
            <div className={`stack ${prompt.affairs && onSly ? "two" : ""}`}>
              {prompt.affairs && (
                <button type="button" className="btn" disabled={sent} onClick={() => answer("affairs")}>
                  Дела<small>стройка, сделки, долг</small>
                </button>
              )}
              {onSly && (
                <button type="button" className="btn dirty" disabled={sent} onClick={onSly}>
                  В крысу<small>подлянки тайком</small>
                </button>
              )}
            </div>
          )}
        </>
      );
    case "go":
      return <Go prompt={prompt} answer={answer} sent={sent} view={view} id={id} />;
    case "build":
      return <Building prompt={prompt} answer={answer} sent={sent} />;
    case "bet":
      return <Bet prompt={prompt} answer={answer} sent={sent} />;
    case "stop":
      return <Stopper sent={sent} onDone={(miss) => answer("score", miss)} />;
    case "throw":
      return <Throw label={prompt.label ?? "Зажми и отпусти"} sent={sent} onThrow={(power) => answer("throw", power)} />;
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
            <Side title="Получаешь" lines={prompt.get} />
            <Side title="Отдаёшь" lines={prompt.lose} />
          </div>
          <ul className="deal-facts">
            {prompt.facts.map((x) => (
              <li key={x.text} className={x.good ? "good" : "bad"}>
                {x.text}
              </li>
            ))}
          </ul>
          <div className={`stack ${prompt.more ? "three" : "two"}`}>
            <button type="button" className="btn" disabled={sent} onClick={() => answer("no")}>
              Нет
            </button>
            {prompt.more && (
              <button type="button" className="btn dirty" disabled={sent} onClick={() => answer("more")}>
                Добавь!
              </button>
            )}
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
              <PlayCard key={i} card={c} last={i > 1 && i === prompt.hand.length - 1} />
            ))}
            <strong>{prompt.total}</strong>
          </div>
          {prompt.double && (
            <button type="button" className="btn dirty" disabled={sent} onClick={() => answer("double")}>
              Удвоить<small>ещё {money(prompt.double)} и ровно одна карта</small>
            </button>
          )}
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
  }
}

const TABS: Record<Way["via"], string> = { main: "Прямо", step: "±1 шаг", alley: "Переулком" };
/** Куда идти: карта с номерами и крупные кнопки под ней. Способы, кроме прямого, спрятаны во вкладках. */
function Go({ prompt, answer, sent, view, id }: { prompt: Extract<Prompt, { kind: "go" }>; answer: Answer; sent: boolean; view: PublicView; id: number }) {
  const [tab, setTab] = useState<Way["via"]>("main");
  const tabs = (["main", "step", "alley"] as const).filter((t) => prompt.ways.some((w) => w.via === t));
  const list = prompt.ways.filter((w) => w.via === tab);
  return (
    <>
      <CityMap view={view} id={id} targets={list.map((w) => ({ cell: w.cell, label: String(w.steps) }))} />
      {tabs.length > 1 && (
        <div className="tabs" role="tablist">
          {tabs.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>
              {TABS[t]}
              {t === "step" && prompt.stepCost > 0 && <small>за {money(prompt.stepCost)}</small>}
              {t === "step" && !prompt.stepCost && <small>бесплатно</small>}
              {t === "alley" && <small>короче</small>}
              {t === "main" && <small>бесплатно</small>}
            </button>
          ))}
        </div>
      )}
      <div className="ways">
        {list.map((w) => (
          <button key={w.id} type="button" className={`way ${w.tone ?? ""}`} disabled={sent} style={{ "--c": w.district >= 0 ? DISTRICTS[w.district].color : "#14161a" } as React.CSSProperties} onClick={() => answer("choose", w.id)}>
            <strong>{w.steps}</strong>
            <span>
              <b>{w.name}</b>
              <small>{w.sub}</small>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Стройка: набрать сколько угодно уровней в разных местах и заплатить один раз. */
export function Building({ prompt, answer, sent }: { prompt: Pick<Extract<Prompt, { kind: "build" }>, "lots" | "clean">; answer: Answer; sent: boolean }) {
  const [plan, setPlan] = useState<Record<number, number>>({});
  const of = (id: number) => plan[id] ?? 0;
  const cost = prompt.lots.reduce((n, l) => n + l.cost * of(l.id), 0);
  const count = prompt.lots.reduce((n, l) => n + of(l.id), 0);
  const left = prompt.clean - cost;
  const all = () => {
    const next: Record<number, number> = {};
    let rest = prompt.clean;
    // по этажу каждому, пока хватает: так дань растёт быстрее всего
    for (;;) {
      const lot = prompt.lots.filter((l) => l.level + (next[l.id] ?? 0) < l.max && l.cost <= rest).sort((a, b) => a.level + (next[a.id] ?? 0) - b.level - (next[b.id] ?? 0) || b.cost - a.cost)[0];
      if (!lot) break;
      next[lot.id] = (next[lot.id] ?? 0) + 1;
      rest -= lot.cost;
    }
    setPlan(next);
  };
  return (
    <>
      <div className="lots-plan">
        {prompt.lots.map((l) => (
          <div key={l.id} className="lot" style={{ "--c": DISTRICTS[l.district].color } as React.CSSProperties}>
            <button type="button" aria-label={`Убрать этаж: ${l.name}`} disabled={sent || !of(l.id)} onClick={() => setPlan({ ...plan, [l.id]: of(l.id) - 1 })}>
              −
            </button>
            <span>
              <b>{l.name}</b>
              <i aria-label={`Уровень ${l.level + of(l.id)} из ${l.max}`}>
                {Array.from({ length: l.max }, (_, i) => (
                  <em key={i} className={i < l.level ? "had" : i < l.level + of(l.id) ? "new" : ""} />
                ))}
              </i>
              <small>
                {money(l.cost)} за этаж, дань {of(l.id) ? `${money(l.rents[0])} → ${money(l.rents[of(l.id)])}` : money(l.rents[0])}
              </small>
            </span>
            <button type="button" aria-label={`Добавить этаж: ${l.name}`} disabled={sent || l.level + of(l.id) >= l.max || l.cost > left} onClick={() => setPlan({ ...plan, [l.id]: of(l.id) + 1 })}>
              +
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="btn" disabled={sent || !prompt.lots.some((l) => l.level + of(l.id) < l.max && l.cost <= left)} onClick={all}>
        На все деньги
      </button>
      <div className="stack two">
        <button type="button" className="btn quiet" disabled={sent} onClick={() => answer("back")}>
          Назад
        </button>
        <button type="button" className="btn main" disabled={sent || !count} onClick={() => answer("build", plan)}>
          Строить<small>{count ? money(cost) : "выбери этажи"}</small>
        </button>
      </div>
    </>
  );
}

/** Ставка за общим столом: фишка, потом поле. */
function Bet({ prompt, answer, sent }: { prompt: Extract<Prompt, { kind: "bet" }>; answer: Answer; sent: boolean }) {
  const [stake, setStake] = useState(prompt.stakes[0]);
  return (
    <>
      <div className="chips" role="radiogroup" aria-label="Сколько ставишь">
        {prompt.stakes.map((x) => (
          <button key={x} type="button" role="radio" data-zero={x ? undefined : ""} aria-checked={x === stake} disabled={sent} onClick={() => setStake(x)}>
            {money(x)}
          </button>
        ))}
      </div>
      <p className="pot">Грязных у тебя {prompt.pot}</p>
      <div className={`stack ${prompt.spots.length > 4 ? "three" : prompt.spots.length > 1 ? "two" : ""} spots`}>
        {prompt.spots.map((s) => (
          <button key={s.id} type="button" className={`btn ${s.tone ?? ""}`} disabled={sent} onClick={() => answer("bet", { stake, on: s.id })}>
            {s.label}
            {s.sub && <small>{s.sub}</small>}
          </button>
        ))}
      </div>
      <button type="button" className="btn quiet" disabled={sent} onClick={() => answer("pass")}>
        {prompt.pass ?? "Не играю"}
      </button>
    </>
  );
}

/** Взлом сейфа: стрелка бегает по шкале, остановить её надо в центре. */
export function Stopper({ sent, label = "Точность взлома", onDone }: { sent: boolean; label?: string; onDone: (miss: number) => void }) {
  const [stage, setStage] = useState<"ready" | "run" | "done">("ready");
  const [at, setAt] = useState(-1);
  const start = useRef(0);
  const where = () => Math.sin(((performance.now() - start.current) / 1000) * 3.6 - Math.PI / 2);
  useEffect(() => {
    if (stage !== "run") return;
    let frame = 0;
    const step = () => {
      setAt(where());
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [stage]);
  const press = () => {
    if (sent || stage === "done") return;
    if (stage === "ready") {
      start.current = performance.now();
      return setStage("run");
    }
    const x = where();
    setAt(x);
    setStage("done");
    navigator.vibrate?.(40);
    onDone(Math.min(1000, Math.round(Math.abs(x) * 1000)));
  };
  return (
    <button type="button" className={`speed safe ${stage}`} disabled={sent} onPointerDown={press} onKeyDown={(e) => e.key === " " && !e.repeat && press()}>
      <strong>{stage === "ready" ? "Начать" : stage === "run" ? "Стоп!" : `${((1 - Math.abs(at)) * 100).toFixed(1).replace(".", ",")}%`}</strong>
      <i className="dial" aria-hidden="true">
        <b style={{ left: `${50 + at * 48}%` }} />
      </i>
      <span>{stage === "ready" ? "Нажми, и стрелка побежит" : stage === "run" ? "Жми, когда стрелка в зелёном" : label}</span>
    </button>
  );
}

/** Натапать как можно больше. Часы идут с первого касания. */
export function Tapper({ seconds, sent, onDone }: { seconds: number; sent: boolean; onDone: (count: number) => void }) {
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
export function Signal({ sent, onDone }: { sent: boolean; onDone: (ms: number) => void }) {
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
      {!!prompt.parts?.length && (
        <ul className="parts">
          {prompt.parts.map((x) => (
            <li key={x.name}>
              <span>{x.name}</span>
              <b>{x.sum}</b>
            </li>
          ))}
        </ul>
      )}
      <div className="piles">
        {piles.map((p) => (
          <Pile key={p.source} label={p.label} source={p.source} sent={sent} tried={tried} onTry={() => setTried(true)} onPay={() => answer("pay", p.source)} />
        ))}
      </div>
      <p className="swipe">{sent ? "Деньги ушли" : tried ? "Смахни вверх или нажми ещё раз" : "Смахни пачку вверх"}</p>
      {!!prompt.extra?.length && (
        <div className={`stack ${prompt.extra.length > 1 ? "two" : ""}`}>
          {prompt.extra.map((o) => (
            <button key={o.id} type="button" className={`btn ${o.tone ?? ""}`} disabled={sent} onClick={() => answer("choose", o.id)}>
              {o.label}
              <small>{o.sub}</small>
            </button>
          ))}
        </div>
      )}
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

export function Cells({ cells, picked, disabled, onPick }: { cells: CellChoice[]; picked?: number[]; disabled?: boolean; onPick: (id: number) => void }) {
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

/** Одна сторона сделки: точки, деньги и обещание не брать дань. */
type Trade = { cells: number[]; money: number; pass?: boolean };

/** Сделка в четыре шага, на каждом одно решение: с кем, что беру, что даю, предложить. */
function Deal({ prompt, answer, sent }: { prompt: Extract<Prompt, { kind: "deal" }>; answer: Answer; sent: boolean }) {
  // после «Добавь!» начинаем с того, что даём, а не с чистого листа
  const draft = prompt.draft && prompt.partners.some((p) => p.id === prompt.draft!.to) ? prompt.draft : null;
  const [step, setStep] = useState(draft ? 2 : prompt.partners.length === 1 ? 1 : 0);
  const [to, setTo] = useState(draft ? draft.to : prompt.partners.length === 1 ? prompt.partners[0].id : -1);
  const [take, setTake] = useState<Trade>(draft?.take ?? { cells: [], money: 0 });
  const [give, setGive] = useState<Trade>(draft?.give ?? { cells: [], money: 0 });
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
        <button type="button" className="promise" aria-pressed={!!side.pass} onClick={() => set({ ...side, pass: !side.pass })}>
          <b>{step === 1 ? "С меня не берут дань 3 круга" : `Не беру дань 3 круга: ${partner.name}`}</b>
        </button>
        <div className="stack two">
          {quit}
          <button type="button" className="btn main" onClick={() => setStep(step + 1)}>
            Дальше
          </button>
        </div>
      </>
    );
  const lines = (s: typeof take, cells: CellChoice[]) => [...s.cells.map((id) => cells.find((c) => c.id === id)!.name), ...(s.money ? [`${money(s.money)} чистыми`] : []), ...(s.pass ? ["Проход без дани: 3 круга"] : [])];
  const empty = !take.cells.length && !take.money && !take.pass && !give.cells.length && !give.money && !give.pass;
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

export function PlayCard({ card, last = false }: { card: PlayingCard | null; last?: boolean }) {
  if (!card) return <span className="playcard closed" aria-label="Закрытая карта" />;
  const red = card.suit === "♥" || card.suit === "♦";
  return (
    <span className={`playcard ${red ? "red" : ""} ${last ? "last" : ""}`}>
      {card.rank}
      <small>{`${card.suit}\uFE0E`}</small>
    </span>
  );
}

