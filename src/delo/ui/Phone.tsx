"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CELLS, DISTRICTS, pointsOf } from "../board";
import { CARDS, COLORS, DISTRICT_PERKS, PIECES, type CardKind, type PieceId } from "../content";
import type { Errands as List } from "../types";
import type { PhoneView, PublicPlayer } from "../view";
import { Decision } from "./Decision";
import { Errands } from "./Errands";
import { Called, Letters } from "./Letters";
import { lettersSince, markOf, type Letter, type Mark } from "./mail";
import { Sly } from "./Sly";
import { Table } from "./Table";
import { CityMap, Here } from "./Map";
import { Districts, Piece, Seated, money, useWakeLock } from "./common";
import { call, lastGame, messageFor, newToken, phoneToken, rememberGame, store, useAfterShow, useMounted, usePlayer } from "./net";
import { play, unlock } from "./sound";
import { Sum } from "./Money";
import { Scene, homeLook, lookOf, pocket, usePocket } from "./Scene";
import { TrickIcon } from "./Trick";
import { COATS } from "../tones";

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
  usePocket();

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
      <Scene look={{ hero: { piece: "duck", color: 0 }, t: "town" }} />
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
    unlock();
    play(`${piece}-glad`);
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
  // открыт свой экран: вопрос ждёт, пока его не закроют
  const [held, setHeld] = useState<List | null>(null);
  // карты показываем сразу, не дожидаясь планшета: человек должен увидеть, что вытянул и чем кончилось
  const dealt = fresh?.me?.table ?? null;
  const [closed, setClosed] = useState<number | null>(null);
  // раздача, которая кончилась ещё до того, как мы сели за телефон, уже не новость
  if (closed === null && fresh?.me) setClosed(dealt && dealt.verdict !== "wait" ? dealt.n : 0);
  const table = dealt && closed !== null && (dealt.verdict === "wait" || dealt.n > closed) ? dealt : null;
  const closeTable = useCallback(() => setClosed((x) => Math.max(x ?? 0, dealt?.n ?? 0)), [dealt?.n]);
  /** открыты тайные дела: закрывает их только сам игрок */
  const [plotting, setPlotting] = useState(false);
  // тайные дела сейчас недоступны: сами потом не выскочат
  if (plotting && me && !me.sly) setPlotting(false);
  const menu = plotting && !table ? (me?.sly ?? null) : null;

  // Почта: что случилось с игроком, копится здесь и уходит только по кнопке
  const [inbox, setInbox] = useState<Letter[]>([]);
  const [mark, setMark] = useState<Mark | null>(null);
  const [read, setRead] = useState<PhoneView | null>(null);
  if (view && view !== read) {
    setRead(view);
    // партия уже шла до нас: старое не новость
    const from = mark ?? markOf(view);
    if (view.phase !== "lobby") {
      const news = lettersSince(view, id, from);
      if (news.length) setInbox((x) => [...x, ...news]);
      const now = markOf(view);
      setMark({ log: Math.max(from.log, now.log), book: Math.max(from.book, now.book), note: Math.max(from.note, now.note) });
    } else {
      // новая партия тем же составом начинается с чистой почты
      setMark(markOf(view));
      setInbox([]);
    }
  }
  /** вопрос, который уже на экране: ничто не встанет поверх, пока на него не ответят */
  const [asked, setAsked] = useState("");
  const waiting = watching ? null : (me?.prompt ?? null);
  const letters = inbox.length > 0 && !held && !menu && !table && !(waiting && waiting.key === asked);
  const prompt = held || table || letters || menu ? null : waiting;
  const key = waiting?.key;
  if (prompt && prompt.key !== asked) setAsked(prompt.key);
  const openSly = me?.sly ? () => setPlotting(true) : undefined;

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
      if ((e.target as Element | null)?.closest?.(".pile, .throw, .cups") && e.cancelable) e.preventDefault();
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
  if (fresh?.parked)
    return (
      <main className="phone center">
        <h1>Партия сохранена</h1>
        <p className="big-text">Телефон можно закрыть. Когда планшет снова откроет партию, наведи камеру на его код: место и деньги останутся твоими.</p>
      </main>
    );
  if (view.phase === "final") return <Finish view={view} id={id} />;

  const mine = view.players.find((p) => p.id === id)!;
  // в свой ход экран не прыгает между вопросами: пока планшет показывает, всё стоит на месте
  const short = !!prompt || !!menu || !!table || letters || (watching && view.turn === id && !held);
  return (
    <main className={`phone play ${short ? "asked" : ""}`} onContextMenu={(e) => e.preventDefault()}>
      <Income entries={me.book} clean={me.clean} dirty={me.dirty} />
      <header className="balances" style={{ "--coat": COATS[mine.color] } as React.CSSProperties}>
        <div className="clean">
          <span>Чистые</span>
          <Sum value={me.clean} />
        </div>
        <div className="dirty">
          <span>Грязные</span>
          <Sum value={me.dirty} />
        </div>
      </header>
      <Here view={view} id={id} />
      {!short && !held && <Scene look={homeLook(view, id)} className="yard" />}
      <Property view={view} mine={mine} me={me} short={short} />
      {error && error !== "stale" && <p className="offline" role="status">{messageFor(error === "room" ? "net" : error)}</p>}
      <section className="decision" aria-live="polite">
        {(held || menu) && waiting && waiting.key !== asked && <Called prompt={waiting} offset={offset} />}
        <Seated value={view.players}>
        {table ? (
          <Table table={table} onClose={closeTable} />
        ) : letters ? (
          <Letters list={inbox} next={waiting} offset={offset} look={homeLook(view, id)} onClose={() => setInbox([])} />
        ) : menu ? (
          <Sly menu={menu} send={act} onClose={() => setPlotting(false)} />
        ) : prompt ? (
          <Decision key={prompt.key} prompt={prompt} offset={offset} send={act} look={lookOf(prompt, view, id)} onSly={openSly} />
        ) : (
          <Errands view={view} id={id} watching={watching} list={held ?? me.errands} send={act} onHold={setHeld} onSly={openSly} />
        )}
        </Seated>
      </section>
    </main>
  );
}

/** Пришли деньги: сыплются купюры своего цвета. За что пришли, написано в письме, оно не исчезнет. Без 3D экран один раз моргает зелёным. */
function Income({ entries, clean, dirty }: { entries: NonNullable<PhoneView["me"]>["book"]; clean: number; dirty: number }) {
  const had = useRef({ clean, dirty });
  useEffect(() => {
    const was = had.current;
    had.current = { clean, dirty };
    const stage = pocket();
    if (!stage) return;
    if (clean > was.clean) stage.rain(false, clean - was.clean);
    if (dirty > was.dirty) stage.rain(true, dirty - was.dirty);
    if (clean > was.clean || dirty > was.dirty) stage.feel("glad");
  }, [clean, dirty]);
  const newest = entries[0]?.n ?? 0;
  const [seen, setSeen] = useState(newest);
  const [flash, setFlash] = useState(0);
  if (newest !== seen) {
    if (entries.some((e) => e.n > seen && e.sum > 0)) setFlash(newest);
    setSeen(newest);
  }
  useEffect(() => {
    if (!flash) return;
    navigator.vibrate?.(60);
    const timer = setTimeout(() => setFlash(0), 1000);
    return () => clearTimeout(timer);
  }, [flash]);
  return flash && !pocket() ? <div key={flash} className="income" aria-hidden="true" /> : null;
}

function Property({ view, mine, me, short }: { view: PhoneView; mine: PublicPlayer; me: NonNullable<PhoneView["me"]>; short: boolean }) {
  const cells = [...mine.cells].sort((a, b) => a - b);
  return (
    <section className="property">
      <Districts pid={mine.id} players={view.players} style={view.style} />
      {!short && <CityMap view={view} id={mine.id} />}
      <p className="facts">
        {me.debt > 0 && <b className="debt">Долг {money(me.debt)}</b>}
        {!short && <span>{me.grit > 0 ? "Можешь один раз отказаться платить" : "Отказ потрачен, новый дадут с зарплатой"}</span>}
        {!short &&
          me.passes.map((x) => (
            <span key={`${x.mine}${x.name}`}>
              {x.mine ? `Ты не берёшь дань: ${x.name}` : `${x.name} не берёт с тебя дань`}, {x.left > 0 ? `ещё кругов: ${x.left}` : "до конца круга"}
            </span>
          ))}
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
      {!short && <Book view={view} entries={me.book} />}
      {!short && (
        <>
          {cells.length ? (
            <ul className="lots">
              {cells.map((c) => {
                const district = CELLS[c].district;
                const whole = district >= 0 && pointsOf(district).every((x) => mine.cells.includes(x));
                return (
                  <li key={c} style={{ "--c": district >= 0 ? DISTRICTS[district].color : "#e6b752" } as React.CSSProperties}>
                    <b>{CELLS[c].name}</b>
                    <span>{view.assets[c].shut ? "закрыто санэпидстанцией" : `дань ${money(view.assets[c].rent)}${view.assets[c].level ? `, уровень ${view.assets[c].level}` : ""}`}</span>
                    {whole && c === pointsOf(district)[0] && <span className="whole-perk">Район твой: {DISTRICT_PERKS[DISTRICTS[district].perk]}</span>}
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
                  <TrickIcon kind={c as CardKind} />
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

/** Последние приходы и расходы: что, за что и от кого. */
function Book({ view, entries }: { view: PhoneView; entries: NonNullable<PhoneView["me"]>["book"] }) {
  const [all, setAll] = useState(false);
  if (!entries.length) return null;
  const who = (id: number | null) => view.players.find((p) => p.id === id);
  return (
    <section className="book">
      <h2>Приходы и расходы</h2>
      <ul>
        {entries.slice(0, all ? undefined : 4).map((e) => {
          const p = who(e.who);
          return (
            <li key={e.n} className={e.sum > 0 ? "plus" : "minus"}>
              <b>{`${e.sum > 0 ? "+" : "−"}${money(Math.abs(e.sum))}`}</b>
              <span>
                {e.why}
                {p && <small style={{ "--p": COLORS[p.color] } as React.CSSProperties}>{`${e.sum > 0 ? "От игрока" : "Игроку"} ${p.name}`}</small>}
              </span>
            </li>
          );
        })}
      </ul>
      {entries.length > 4 && (
        <button type="button" className="more" onClick={() => setAll(!all)}>
          {all ? "Свернуть" : "Показать раньше"}
        </button>
      )}
    </section>
  );
}

function Waiting({ view, id, onLeave }: { view: PhoneView; id: number; onLeave: () => void }) {
  const mine = view.players.find((p) => p.id === id);
  return (
    <main className="phone center">
      {mine ? (
        <>
          <Scene look={{ hero: { piece: mine.piece, color: mine.color }, t: "hero" }} />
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
    <main className="phone center finish">
      <Scene look={{ hero: { piece: p.piece, color: p.color }, t: "end", place }} />
      <h1>{place === 0 ? "Семья теперь твоя" : `${place + 1}-е место`}</h1>
      <p className="total">
        <Sum value={mine.worth} from={0} />
      </p>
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
