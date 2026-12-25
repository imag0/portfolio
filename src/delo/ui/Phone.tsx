"use client";

import { useCallback, useEffect, useState } from "react";
import { CASINO, CELLS, DISTRICTS, pointsOf } from "../board";
import { CARDS, COLORS, DISTRICT_PERKS, PIECES, type CardKind, type PieceId } from "../content";
import type { Aside } from "../types";
import type { PhoneView, PublicPlayer } from "../view";
import { Decision } from "./Decision";
import { CityMap, Here } from "./Map";
import { Districts, Piece, money, useWakeLock } from "./common";
import { call, lastGame, messageFor, newToken, phoneToken, rememberGame, store, useAfterShow, useMounted, usePlayer } from "./net";

export function Phone({ code }: { code: string }) {
  const mounted = useMounted();
  return mounted ? <Seat code={code} /> : <main className="phone" />;
}

type Step = { at: "check" } | { at: "name" } | { at: "piece"; name: string } | { at: "choose"; players: PublicPlayer[] } | { at: "claim"; id: number; claim: string; name: string } | { at: "play"; id: number } | { at: "error"; error: string };

function Seat({ code }: { code: string }) {
  const [token] = useState(() => phoneToken(code));
  const [step, setStep] = useState<Step>({ at: "check" });
  const [note, setNote] = useState<string | null>(null);
  useWakeLock();

  // Узнаём себя по секрету телефона: после обновления страницы вход не нужен
  useEffect(() => {
    if (step.at !== "check") return;
    let stopped = false;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      const result = await call<{ id: number }>("join", { code, token });
      if (stopped) return;
      if ("data" in result) return setStep({ at: "play", id: result.data.id });
      if (result.error === "name") return setStep({ at: "name" });
      if (result.error === "started") {
        const state = await call<PhoneView>("state", { code, token, id: -1, since: 0 });
        if (stopped) return;
        if ("data" in state) return setStep({ at: "choose", players: state.data.players.filter((p) => !p.bot) });
      }
      if (result.error === "room") {
        const key = store.get(`delo-key-${code}`);
        if (key) await call("key", { code, key });
        if (!key || ++tries > 40) return setStep({ at: "error", error: "room" });
      }
      if (!stopped) timer = setTimeout(check, 1200);
    };
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [step, code, token]);

  // Планшет решает, пустить ли новый телефон вместо старого
  useEffect(() => {
    if (step.at !== "claim") return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      const result = await call<{ id?: number }>("claim", { code, token, id: step.id, claim: step.claim });
      if (stopped) return;
      if ("data" in result && result.data.id !== undefined) return setStep({ at: "play", id: result.data.id });
      if ("error" in result && result.error === "refused") {
        setNote(messageFor("refused"));
        return setStep({ at: "check" });
      }
      timer = setTimeout(ask, 1500);
    };
    void ask();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [step, code, token]);

  const lost = useCallback(() => setStep({ at: "check" }), []);

  switch (step.at) {
    case "check":
      return (
        <main className="phone center">
          <p className="big-text">Ищу твоё место за столом…</p>
        </main>
      );
    case "error":
      return (
        <main className="phone center">
          <h1>Партии {code} нет</h1>
          <p className="big-text">Наведи камеру на код, который сейчас на планшете.</p>
          <Return code={code} />
        </main>
      );
    case "name":
      return <NameStep onDone={(name) => setStep({ at: "piece", name })} />;
    case "piece":
      return (
        <PieceStep
          code={code}
          token={token}
          name={step.name}
          onBack={() => setStep({ at: "name" })}
          onDone={(id) => {
            rememberGame(code, step.name);
            setStep({ at: "play", id });
          }}
          onError={(error) => {
            setNote(messageFor(error));
            if (error === "started") setStep({ at: "check" });
          }}
          note={note}
        />
      );
    case "choose":
      return (
        <main className="phone center">
          <h1>Кто ты?</h1>
          <p className="big-text">{note ?? "Партия уже идёт. Выбери себя, а на планшете нажмут «Пустить»."}</p>
          <div className="stack">
            {step.players.map((p) => (
              <button key={p.id} type="button" className="btn who" onClick={() => setStep({ at: "claim", id: p.id, claim: newToken().slice(0, 16), name: p.name })}>
                <Piece id={p.piece} color={p.color} />
                {p.name}
              </button>
            ))}
          </div>
        </main>
      );
    case "claim":
      return (
        <main className="phone center">
          <h1>{step.name}, жди</h1>
          <p className="big-text">На планшете спрашивают, пустить ли тебя. Нажмите там «Пустить».</p>
          <button type="button" className="btn quiet" onClick={() => setStep({ at: "check" })}>
            Назад
          </button>
        </main>
      );
    case "play":
      return <Play code={code} token={token} id={step.id} onLost={lost} />;
  }
}

function Return({ code }: { code: string }) {
  const [last] = useState(lastGame);
  if (!last || last.code === code) return null;
  return (
    <a className="btn main" href={`/game/${last.code}`}>
      Вернуться в партию {last.code}
    </a>
  );
}

function NameStep({ onDone }: { onDone: (name: string) => void }) {
  const [name, setName] = useState(() => store.get("delo-name") ?? "");
  const ready = name.trim().length > 0;
  return (
    <main className="phone center">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          store.set("delo-name", name.trim());
          onDone(name.trim());
        }}
      >
        <h1>
          <label htmlFor="name">Как тебя зовут?</label>
        </h1>
        <input id="name" value={name} maxLength={12} autoComplete="off" autoCapitalize="words" enterKeyHint="next" onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn main" disabled={!ready}>
          Дальше
        </button>
      </form>
    </main>
  );
}

function PieceStep({ code, token, name, note, onDone, onBack, onError }: { code: string; token: string; name: string; note: string | null; onDone: (id: number) => void; onBack: () => void; onError: (error: string) => void }) {
  const [taken, setTaken] = useState<PieceId[]>([]);
  const [busy, setBusy] = useState<PieceId | null>(null);
  useEffect(() => {
    let stopped = false;
    const load = async () => {
      const state = await call<PhoneView>("state", { code, token, id: -1, since: 0 });
      if (!stopped && "data" in state) setTaken(state.data.players.map((p) => p.piece));
    };
    void load();
    const timer = setInterval(load, 2500);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [code, token]);
  const choose = async (piece: PieceId) => {
    setBusy(piece);
    const result = await call<{ id: number }>("join", { code, token, name, piece });
    setBusy(null);
    if ("data" in result) onDone(result.data.id);
    else onError(result.error);
  };
  return (
    <main className="phone">
      <h1>Выбери фигурку</h1>
      {note && <p className="big-text">{note}</p>}
      <div className="pieces">
        {PIECES.map((p) => (
          <button key={p.id} type="button" disabled={taken.includes(p.id) || busy !== null} className={busy === p.id ? "picked" : ""} onClick={() => choose(p.id)}>
            <Piece id={p.id} color={0} />
            <span>{taken.includes(p.id) ? "Занято" : p.name}</span>
            <small>{p.perk}</small>
          </button>
        ))}
      </div>
      <button type="button" className="btn quiet" onClick={onBack}>
        Назад
      </button>
    </main>
  );
}

function Play({ code, token, id, onLost }: { code: string; token: string; id: number; onLost: () => void }) {
  const { view: fresh, error, asleep, offset, poke, act } = usePlayer(code, token, id);
  const { view, watching } = useAfterShow(fresh, offset);
  const me = view?.me ?? null;
  const prompt = watching ? null : (me?.prompt ?? null);
  const key = prompt?.key;

  // нас сменил другой телефон или убрали с планшета
  const gone = !!fresh && !fresh.me && (fresh.phase !== "lobby" || !fresh.players.some((p) => p.id === id));
  const [joinedAt] = useState(() => Date.now());
  useEffect(() => {
    if (!gone) return;
    // сразу после входа планшет ещё не успел нас посадить
    const timer = setTimeout(onLost, fresh?.phase === "lobby" ? Math.max(500, 12_000 - (Date.now() - joinedAt)) : 300);
    return () => clearTimeout(timer);
  }, [gone, onLost, joinedAt, fresh?.phase]);

  // iOS не всегда слушается touch-action: запрещаем прокрутку там, где палец играет, ещё и напрямую
  useEffect(() => {
    const hold = (e: TouchEvent) => {
      if ((e.target as Element | null)?.closest?.(".pile, .throw, .speed") && e.cancelable) e.preventDefault();
    };
    document.addEventListener("touchmove", hold, { passive: false });
    return () => document.removeEventListener("touchmove", hold);
  }, []);

  useEffect(() => {
    if (key) navigator.vibrate?.([140, 70, 140]);
  }, [key]);

  if (asleep)
    return (
      <main className="phone center">
        <h1>Пауза</h1>
        <button type="button" className="btn main" onClick={poke}>
          Я здесь
        </button>
      </main>
    );
  if (!view)
    return (
      <main className="phone center">
        <p className="big-text">{error ? messageFor(error) : "Сажусь за стол…"}</p>
      </main>
    );
  if (view.phase === "lobby") return <Waiting view={view} id={id} onLeave={() => void act({ a: "leave" }).then(() => setTimeout(onLost, 1200))} />;
  if (!me)
    return (
      <main className="phone center">
        <p className="big-text">Проверяю, кто ты…</p>
      </main>
    );
  if (view.phase === "final") return <Finish view={view} id={id} />;

  const mine = view.players.find((p) => p.id === id)!;
  return (
    <main className={`phone play ${prompt ? "asked" : ""}`} onContextMenu={(e) => e.preventDefault()}>
      <header className="balances" style={{ "--p": COLORS[mine.color] } as React.CSSProperties}>
        <div className="clean">
          <span>Чистые</span>
          <strong>{money(me.clean)}</strong>
        </div>
        <div className="dirty">
          <span>Грязные</span>
          <strong>{money(me.dirty)}</strong>
        </div>
      </header>
      <Here view={view} id={id} />
      <Property view={view} mine={mine} me={me} short={!!prompt} />
      {error && error !== "stale" && <p className="offline" role="status">{messageFor(error === "room" ? "net" : error)}</p>}
      <section className="decision" aria-live="polite">
        {prompt ? <Decision key={prompt.key} prompt={prompt} offset={offset} send={act} view={view} id={id} /> : me.aside && !watching ? <Hunch key={me.aside.key} view={view} id={id} aside={me.aside} send={act} /> : <Idle view={view} watching={watching} id={id} />}
      </section>
    </main>
  );
}

function Property({ view, mine, me, short }: { view: PhoneView; mine: PublicPlayer; me: NonNullable<PhoneView["me"]>; short: boolean }) {
  const cells = [...mine.cells].sort((a, b) => a - b);
  return (
    <section className="property">
      {!short && <CityMap view={view} id={mine.id} />}
      <Districts cells={mine.cells} />
      <p className="facts">
        {me.debt > 0 && <b className="debt">Долг {money(me.debt)}</b>}
        {!short && <span>{me.grit > 0 ? "Можешь один раз отказаться платить" : "Отказ потрачен, новый на старте"}</span>}
        {!short && me.wash > 0 && <span>Отмоешь за круг: до {money(me.wash)}</span>}
      </p>
      {me.mission && (
        <p className="mission">
          <b>{me.mission.text}</b>
          <span>
            {me.mission.progress && `${me.mission.progress}. `}Награда {money(me.mission.pay)}
          </span>
        </p>
      )}
      {!short && (
        <>
          {cells.length ? (
            <ul className="lots">
              {cells.map((c) => {
                const district = CELLS[c].district;
                const whole = district >= 0 && pointsOf(district).every((x) => mine.cells.includes(x));
                return (
                  <li key={c} style={{ "--c": district >= 0 ? DISTRICTS[district].color : "#ffd23e" } as React.CSSProperties}>
                    <b>{CELLS[c].name}</b>
                    <span>{c === CASINO ? "проигрыши твои" : view.assets[c].shut ? "закрыто санэпидстанцией" : `дань ${money(view.assets[c].rent)}${view.assets[c].level ? `, уровень ${view.assets[c].level}` : ""}`}</span>
                    {whole && c === pointsOf(district)[0] && <span className="whole-perk">Район твой: {DISTRICT_PERKS[district]}</span>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="empty">Пока ни одной точки. Встань на свободную и купи.</p>
          )}
          <p className="perk">
            <Piece id={mine.piece} color={mine.color} />
            Твоё свойство: {me.perk}
          </p>
          {me.cards.length > 0 && (
            <ul className="tricks">
              {me.cards.map((c, i) => (
                <li key={i}>
                  <b>{CARDS[c as CardKind].title}</b>
                  <span>{CARDS[c as CardKind].text}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** Пока другой выбирает ход, остальные гадают, куда он пойдёт. Не ответил, и ладно: никто не ждёт. */
function Hunch({ view, id, aside, send }: { view: PhoneView; id: number; aside: Aside; send: (move: { key?: string; a: string; v?: unknown }) => Promise<{ data: { ok: true } } | { error: string }> }) {
  const [mine, setMine] = useState<number | null>(null);
  const picked = aside.picked ?? mine;
  const who = view.players.find((p) => p.id === aside.pid);
  const choose = (cell: number) => {
    if (picked !== null) return;
    setMine(cell);
    navigator.vibrate?.(30);
    void send({ key: aside.key, a: "guess", v: cell }).then((result) => {
      if ("error" in result && result.error !== "late") setMine(null);
    });
  };
  return (
    <div className="hunch">
      <div className="question">
        <h1>Куда пойдёт {who?.name}?</h1>
        <p>{picked === null ? `Угадаешь: ${money(aside.pay)}. Не угадает никто: деньги уйдут ходящему` : "Записано. Делай честное лицо"}</p>
      </div>
      <CityMap view={view} id={id} targets={aside.ways.map((w) => ({ cell: w.cell, label: String(w.steps) }))} />
      <div className="ways">
        {aside.ways.map((w) => (
          <button key={w.cell} type="button" className={`way ${picked === w.cell ? "picked" : ""}`} disabled={picked !== null} style={{ "--c": CELLS[w.cell].district >= 0 ? DISTRICTS[CELLS[w.cell].district].color : "#14161a" } as React.CSSProperties} onClick={() => choose(w.cell)}>
            <strong>{w.steps}</strong>
            <span>
              <b>{w.name}</b>
              {w.alley && <small>переулком</small>}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Idle({ view, watching, id }: { view: PhoneView; watching: boolean; id: number }) {
  const who = view.wait.ids.filter((x) => x !== id).map((x) => view.players.find((p) => p.id === x)!).filter(Boolean);
  if (watching || !who.length) return <p className="idle">Смотри на планшет</p>;
  return (
    <p className="idle">
      <Piece id={who[0].piece} color={who[0].color} />
      {who.length > 1 ? (
        <span>Ждём остальных</span>
      ) : (
        <span>
          <b>{who[0].name}</b> {view.wait.text}
        </span>
      )}
    </p>
  );
}

function Waiting({ view, id, onLeave }: { view: PhoneView; id: number; onLeave: () => void }) {
  const mine = view.players.find((p) => p.id === id);
  return (
    <main className="phone center">
      {mine ? (
        <>
          <Piece id={mine.piece} color={mine.color} className="hero" />
          <h1>{mine.name}, ты в деле</h1>
          <p className="big-text">Телефон держи при себе: грязные деньги увидишь только ты. Начинают на планшете.</p>
          <button type="button" className="btn quiet" onClick={onLeave}>
            Выйти
          </button>
        </>
      ) : (
        <p className="big-text">Сажусь за стол…</p>
      )}
    </main>
  );
}

function Finish({ view, id }: { view: PhoneView; id: number }) {
  const place = view.result!.ranking.findIndex((r) => r.pid === id);
  const mine = view.result!.ranking[place];
  const p = view.players.find((x) => x.id === id)!;
  const awards = view.result!.awards.filter((a) => a.pid === id);
  return (
    <main className="phone center">
      <Piece id={p.piece} color={p.color} className="hero" />
      <h1>{place === 0 ? "Семья теперь твоя" : `${place + 1}-е место`}</h1>
      <p className="total">{money(mine.worth)}</p>
      <p className="big-text">{mine.dirty ? `В заначке пропало ${money(mine.dirty)} грязными: они не считаются.` : "Заначка пуста, совесть почти чиста."}</p>
      {awards.map((a) => (
        <p key={a.title} className="award">
          <b>{a.title}</b>
          {a.text}
        </p>
      ))}
    </main>
  );
}
