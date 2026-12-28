"use client";

import { useEffect, useRef, useState } from "react";
import { DISTRICTS } from "../board";
import type { CellChoice, Lot, PlayingCard, Prompt, Source } from "../types";
import { HURRY } from "./Letters";
import { Face, money, useSeconds } from "./common";
import { Note } from "./Money";
import { Scene, pocket, type Look } from "./Scene";
import { play, unlock } from "./sound";
import { Tricks } from "./Trick";

type Send = (move: { key?: string; a: string; v?: unknown }) => Promise<{ data: { ok: true } } | { error: string }>;
type Answer = (a: string, v?: unknown) => void;

/** Один вопрос на экране. После ответа кнопки гаснут, чтобы второе нажатие ничего не значило; если ответ потерялся, оживают. */
export function Decision({ prompt, offset, send, look = null, onSly }: { prompt: Prompt; offset: number; send: Send; /** что стоит на сцене рядом с вопросом */ look?: Look | null; onSly?: () => void }) {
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
  const box = useRef<HTMLDivElement>(null);
  const answer: Answer = (a, v) => {
    if (locked.current) return;
    locked.current = true;
    setSent(true);
    navigator.vibrate?.(30);
    void send({ key: prompt.key, a, v }).then((result) => {
      if (!("error" in result) || result.error === "late") return;
      locked.current = false;
      setSent(false);
      shake(box.current);
    });
  };
  const toss = prompt.kind === "roll" || prompt.kind === "throw";
  const cards = prompt.kind === "choice" ? prompt.cards : undefined;
  return (
    <div
      ref={box}
      className={`ask kind-${prompt.kind} ${look && !toss ? "staged" : ""} ${sent ? "sent" : ""}`}
      aria-busy={sent}
      onClickCapture={(e) => {
        // нажатая кнопка не гаснет вместе с остальными: видно, что именно выбрал
        box.current?.querySelector("[data-tapped]")?.removeAttribute("data-tapped");
        (e.target as Element).closest(".btn")?.setAttribute("data-tapped", "");
      }}
    >
      <div className="question">
        <h1>{cards?.length === 1 ? "Новая подлянка" : prompt.title}</h1>
        {prompt.text && !cards?.length && <p>{prompt.text}</p>}
        {seconds !== null && seconds <= HURRY && <em>{seconds}</em>}
      </div>
      {look && !toss && <Scene look={look} />}
      {!!cards?.length && <Tricks kinds={cards} />}
      <Body prompt={prompt} answer={answer} sent={sent} look={look} onSly={onSly} />
    </div>
  );
}

/** Ответ не прошёл: экран коротко мотает головой. Ритм из «Error state shake» с transitions.dev. */
function shake(el: HTMLElement | null) {
  if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const easing = "cubic-bezier(.22, 1, .36, 1)";
  el.animate([0, 6, -6, 4, 0].map((x, i) => ({ transform: `translateX(${x}px)`, offset: [0, 0.2857, 0.5714, 0.7857, 1][i], easing })), 280);
}

function Body({ prompt, answer, sent, look, onSly }: { prompt: Prompt; answer: Answer; sent: boolean; look: Look | null; onSly?: () => void }) {
  switch (prompt.kind) {
    case "roll":
      return (
        <>
          <Throw label="Зажми и отпусти" look={look} sent={sent} onThrow={(power) => answer("roll", power)} />
          {(prompt.affairs || onSly) && (
            <div className={`stack ${prompt.affairs && onSly ? "two" : ""}`}>
              {prompt.affairs && (
                <button type="button" className="btn" disabled={sent} onClick={() => answer("affairs")}>
                  Дела<small>стройка, сделки, отмыв</small>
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
    case "build":
      return <Building prompt={prompt} answer={answer} sent={sent} />;
    case "bet":
      return <Bet prompt={prompt} answer={answer} sent={sent} />;
    case "guess":
      return <Guess prompt={prompt} answer={answer} sent={sent} />;
    case "order":
      return <InOrder prompt={prompt} answer={answer} sent={sent} />;
    case "throw":
      return <Throw label={prompt.label ?? "Зажми и отпусти"} look={look} sent={sent} onThrow={(power) => answer("throw", power)} />;
    case "choice":
      return (
        <div className={`stack ${prompt.options.length > 3 ? "many" : ""}`}>
          {prompt.options.map((o) => (
            <button key={o.id} type="button" className={`btn ${o.tone ?? ""}`} disabled={sent} onClick={() => answer("choose", o.id)}>
              <Face label={o.label} />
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
          <div className={`felt ${prompt.hand.length > 3 ? "full" : ""}`}>
          {prompt.dealer && (
            <div className="hand small">
              <span>У крупье</span>
              {prompt.dealer.map((c, i) => (
                <PlayCard key={i} card={c} deal={prompt.hand.length < 3 ? i * 2 + 1 : undefined} />
              ))}
              <PlayCard card={null} />
            </div>
          )}
          <div className="hand">
            {prompt.hand.map((c, i) => (
              <PlayCard key={i} card={c} last={i > 1 && i === prompt.hand.length - 1} deal={prompt.hand.length < 3 ? i * 2 : i === prompt.hand.length - 1 ? 0 : undefined} />
            ))}
            <strong>{prompt.total}</strong>
          </div>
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

/** Стройка: набрать сколько угодно уровней в разных местах и заплатить один раз. */
export function Building({ prompt, answer, sent }: { prompt: Pick<Extract<Prompt, { kind: "build" }>, "lots" | "clean">; answer: Answer; sent: boolean }) {
  const [plan, setPlan] = useState<Record<number, number>>({});
  const of = (id: number) => plan[id] ?? 0;
  /** сколько стоят n следующих этажей: каждый дороже прошлого */
  const sum = (l: Lot, n: number) => l.costs.slice(0, n).reduce((x, y) => x + y, 0);
  const cost = prompt.lots.reduce((n, l) => n + sum(l, of(l.id)), 0);
  const count = prompt.lots.reduce((n, l) => n + of(l.id), 0);
  const left = prompt.clean - cost;
  const all = () => {
    const next: Record<number, number> = {};
    let rest = prompt.clean;
    // по этажу каждому, пока хватает: так дань растёт быстрее всего
    for (;;) {
      const price = (l: Lot) => l.costs[next[l.id] ?? 0];
      const lot = prompt.lots.filter((l) => price(l) <= rest).sort((a, b) => a.level + (next[a.id] ?? 0) - b.level - (next[b.id] ?? 0) || price(b) - price(a))[0];
      if (!lot) break;
      rest -= price(lot);
      next[lot.id] = (next[lot.id] ?? 0) + 1;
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
                Этажи: {l.costs.map((x, i) => (
                  <span key={i} className={i < of(l.id) ? "taken" : ""}>
                    {money(x)}
                  </span>
                ))}
                <br />
                Дань {of(l.id) ? `${money(l.rents[0])} → ${money(l.rents[of(l.id)])}` : money(l.rents[0])}
              </small>
            </span>
            <button type="button" aria-label={`Добавить этаж: ${l.name}`} disabled={sent || !(l.costs[of(l.id)] <= left)} onClick={() => setPlan({ ...plan, [l.id]: of(l.id) + 1 })}>
              +
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="btn" disabled={sent || !prompt.lots.some((l) => l.costs[of(l.id)] <= left)} onClick={all}>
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

/** Ответ числом: бегунок для грубой прикидки, кнопки для точной. */
function Guess({ prompt, answer, sent }: { prompt: Extract<Prompt, { kind: "guess" }>; answer: Answer; sent: boolean }) {
  const { min, max, step } = prompt;
  const year = max < 2100 && min > 1800;
  const [value, setValue] = useState(Math.round((min + max) / 2 / step) * step);
  const set = (n: number) => setValue(Math.min(max, Math.max(min, Math.round(n))));
  const text = year ? String(value) : value.toLocaleString("ru-RU").replace(/\s/g, " ");
  return (
    <>
      <div className="guess">
        <output aria-live="polite">{text}</output>
        <input type="range" aria-label="Твой ответ" min={min} max={max} step={1} value={value} disabled={sent} onChange={(e) => set(Math.round(Number(e.target.value) / step) * step)} />
        <div>
          {[-step, -1, 1, step].filter((x, i, all) => all.indexOf(x) === i).map((x) => (
            <button key={x} type="button" disabled={sent} aria-label={`${x > 0 ? "Больше" : "Меньше"} на ${Math.abs(x)}`} onClick={() => set(value + x)}>
              {x > 0 ? `+${x}` : `−${-x}`}
            </button>
          ))}
        </div>
      </div>
      <button type="button" className="btn main" disabled={sent} onClick={() => answer("guess", value)}>
        Мой ответ: {text}
      </button>
    </>
  );
}

/** Четыре вещи: нажимают по очереди, номер показывает место. Нажать ещё раз — убрать. */
function InOrder({ prompt, answer, sent }: { prompt: Extract<Prompt, { kind: "order" }>; answer: Answer; sent: boolean }) {
  const [picked, setPicked] = useState<number[]>([]);
  const left = prompt.items.length - picked.length;
  return (
    <>
      <div className="order">
        {prompt.items.map((label, i) => {
          const place = picked.indexOf(i) + 1;
          return (
            <button key={label} type="button" aria-pressed={place > 0} disabled={sent} onClick={() => setPicked(place ? picked.filter((x) => x !== i) : [...picked, i])}>
              <b>{place || ""}</b>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="btn main" disabled={sent || left > 0} onClick={() => answer("order", picked)}>
        {left ? `Осталось расставить: ${left}` : "Готово"}
      </button>
    </>
  );
}

/** Зажать, растёт сила, отпустить. */
function Throw({ label, look, sent, onThrow }: { label: string; look: Look | null; sent: boolean; onThrow: (power: number) => void }) {
  const [power, setPower] = useState<number | null>(null);
  const start = useRef(0);
  const holding = power !== null;
  useEffect(() => {
    if (!holding) return;
    let frame = 0;
    let shook = 0;
    const grow = () => {
      const now = performance.now();
      const k = Math.min(1, (now - start.current) / 1300);
      setPower(k);
      pocket()?.grip(Math.max(0.02, k));
      // кубики гремят в руке, чем дольше держишь, тем чаще
      if (now - shook > 150 - k * 60) {
        shook = now;
        play("rattle");
        navigator.vibrate?.(8 + Math.round(k * 14));
      }
      frame = requestAnimationFrame(grow);
    };
    frame = requestAnimationFrame(grow);
    return () => {
      cancelAnimationFrame(frame);
      pocket()?.grip(0);
    };
  }, [holding]);
  const press = () => {
    if (sent || holding) return;
    start.current = performance.now();
    unlock();
    navigator.vibrate?.(20);
    setPower(0);
  };
  const release = () => {
    if (!holding) return;
    const thrown = Math.max(0.12, Math.min(1, (performance.now() - start.current) / 1300));
    onThrow(thrown);
    pocket()?.toss(thrown);
    play("whoosh");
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
      {look && <Scene look={look} still />}
      <span className="grip">
        <i aria-hidden="true" />
        <b>{sent ? "Полетели!" : holding ? "Отпускай!" : label}</b>
      </span>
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
          <Pile key={p.source} label={p.label} source={p.source} sent={sent} tried={tried} onTry={() => setTried(true)} onPay={() => answer("pay", p.source)} mixed={p.source === "mix"} />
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

function Pile({ label, source, mixed, sent, tried, onTry, onPay }: { label: string; source: Source; mixed: boolean; sent: boolean; tried: boolean; onTry: () => void; onPay: () => void }) {
  const el = useRef<HTMLButtonElement>(null);
  const [lift, setLift] = useState(0);
  const [flown, setFlown] = useState(false);
  const from = useRef<number | null>(null);
  /** верхняя купюра уже в руке: её рисует сцена */
  const [held, setHeld] = useState(false);
  const drop = (pay: boolean) => {
    if (!held) return;
    pocket()?.leave(pay);
    // не заплатил: купюра ложится обратно, и пачка снова целая
    if (!pay) setTimeout(() => setHeld(false), 400);
  };
  const [nudge, setNudge] = useState(false);
  const away = flown && sent;
  const go = () => {
    drop(true);
    setFlown(true);
    const box = el.current?.getBoundingClientRect();
    if (box) pocket()?.spray(box, source === "dirty", mixed);
    // тот, кому заплатили, рад
    pocket()?.feel("glad", 1);
    unlock();
    play("pay");
    onPay();
  };
  return (
    <button
      ref={el}
      type="button"
      className={`pile ${source} ${away ? "away" : ""} ${nudge ? "nudge" : ""} ${held ? "held" : ""}`}
      disabled={sent}
      style={{ "--lift": Math.min(1, lift / 90), ...(away || held ? {} : { transform: `translateY(${-lift}px) rotate(${lift / -40}deg)` }) } as React.CSSProperties}
      onPointerDown={(e) => {
        from.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
        setNudge(false);
        const top = e.currentTarget.querySelector("svg:last-of-type");
        if (top && pocket()?.grab(top.getBoundingClientRect(), source === "dirty", e.clientX, e.clientY)) setHeld(true);
      }}
      onPointerMove={(e) => {
        if (from.current === null) return;
        setLift(Math.max(0, from.current - e.clientY));
        if (held) pocket()?.pull(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        const way = from.current === null ? 0 : from.current - e.clientY;
        from.current = null;
        setLift(0);
        // не вышло смахнуть с первого раза: второе касание тоже платит
        if (way > 45 || tried) return go();
        drop(false);
        setNudge(true);
        onTry();
      }}
      onPointerCancel={() => {
        from.current = null;
        setLift(0);
        // система перехватила жест, но рука уже шла вверх
        if (lift > 25) go();
        else {
          drop(false);
          onTry();
        }
      }}
      onAnimationEnd={() => setNudge(false)}
      onKeyDown={(e) => e.key === "Enter" && go()}
    >
      <i aria-hidden="true">
        {[0, 1, 2, 3].map((n) => (
          <Note key={n} dirty={source === "dirty" || (mixed && n % 2 === 0)} />
        ))}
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
              <Face label={p.name} />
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

/** `deal` — какой по счёту вылетает из колоды: дугой, рубашкой вверх, и переворачивается на лету. */
export function PlayCard({ card, last = false, deal }: { card: PlayingCard | null; last?: boolean; deal?: number }) {
  if (!card) return <span className="playcard closed" aria-label="Закрытая карта" />;
  const red = card.suit === "♥" || card.suit === "♦";
  return (
    <span className={`playcard ${red ? "red" : ""} ${last ? "last" : ""} ${deal === undefined ? "" : "dealt"}`} style={deal ? ({ "--i": deal } as React.CSSProperties) : undefined}>
      {card.rank}
      <small>{`${card.suit}\uFE0E`}</small>
    </span>
  );
}

