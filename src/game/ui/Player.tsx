"use client";

import { Lock, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CARD_NAMES, type CardType, type PlayerView, type PublicView } from "../types";
import { clock, MuteButton, Sign, useSecondsLeft, useWakeLock } from "./common";
import { call, messageFor, newToken, phoneToken, rememberRoom, store, useMounted, usePlayer } from "./net";
import { play, unlock } from "./sound";

type Act = ReturnType<typeof usePlayer>["act"];

export function Player({ code }: { code: string }) {
  const mounted = useMounted();
  if (!mounted) return <main className="phone" />;
  return <Phone code={code} />;
}

function Phone({ code }: { code: string }) {
  const [token] = useState(() => phoneToken(code));
  const [id, setId] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [problem, setProblem] = useState("");
  const [started, setStarted] = useState(false);
  const { view, error, asleep, offset, poke, act } = usePlayer(code, token, id);
  useWakeLock();

  // После обновления страницы сервер узнаёт телефон по секрету и возвращает то же место.
  useEffect(() => {
    let gone = false;
    const back = async () => {
      const result = await call<{ id: number }>("join", { code, token });
      if (gone) return;
      if ("data" in result) setId(result.data.id);
      else if (result.error === "net") return void setTimeout(back, 1500);
      else if (result.error === "started") setStarted(true);
      else if (result.error !== "name") setProblem(messageFor(result.error));
      setChecked(true);
    };
    void back();
    return () => {
      gone = true;
    };
  }, [code, token]);

  if (error === "room" || (problem && id === null && checked)) {
    return (
      <main className="phone door">
        <Sign className="sign" />
        <h1>Дверь не открылась</h1>
        <p>{problem || messageFor("room")}</p>
        <button type="button" className="big-button" onClick={() => window.location.reload()}>Попробовать ещё раз</button>
        <Link className="quiet-button" href="/game">Ввести другой код</Link>
      </main>
    );
  }
  if (!checked) return <main className="phone door"><Sign className="sign pulse" /></main>;
  if (id === null && started) return <Comeback code={code} token={token} onBack={() => window.location.reload()} onLobby={() => setStarted(false)} />;
  if (id === null) return <Join code={code} token={token} onJoin={setId} />;
  if (!view) return <main className="phone door"><Sign className="sign pulse" /></main>;

  return (
    <>
      {view.phase === "lobby" ? <Waiting view={view} id={id} act={act} onLeave={() => setId(null)} /> : view.me ? <Game view={view} act={act} offset={offset} poke={poke} /> : (
        <Comeback code={code} token={token} onBack={() => window.location.reload()} onLobby={poke} />
      )}
      {asleep && (
        <div className="veil">
          <h2>Ты ещё тут?</h2>
          <button type="button" className="big-button" onClick={poke}>Тут</button>
        </div>
      )}
      {error && !asleep && <p className="offline" role="status">{messageFor(error)}</p>}
    </>
  );
}

function Join({ code, token, onJoin }: { code: string; token: string; onJoin: (id: number) => void }) {
  const [name, setName] = useState(() => store.get("bunker-name") ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  return (
    <main className="phone door">
      <Sign className="sign" />
      <h1>Стой, кто идёт?</h1>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          unlock();
          if (!name.trim()) return setProblem(messageFor("name"));
          setBusy(true);
          const result = await call<{ id: number }>("join", { code, token, name });
          setBusy(false);
          if ("error" in result) return result.error === "started" ? window.location.reload() : setProblem(messageFor(result.error));
          store.set("bunker-name", name.trim());
          rememberRoom(code, name.trim());
          play("join");
          onJoin(result.data.id);
        }}
      >
        <label htmlFor="name">Имя</label>
        <input id="name" value={name} maxLength={14} autoComplete="off" autoFocus onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="big-button" disabled={busy}>{busy ? "Стучим…" : "Постучать в дверь"}</button>
      </form>
      <p className="problem" role="alert">{problem}</p>
      <p className="hint">Комната {code}</p>
    </main>
  );
}

/** Игра уже идёт, а телефон незнакомый: другой браузер, другой телефон или очищенная память. */
function Comeback({ code, token, onBack, onLobby }: { code: string; token: string; onBack: () => void; onLobby: () => void }) {
  const [people, setPeople] = useState<{ id: number; name: string }[]>([]);
  const [asked, setAsked] = useState<{ id: number; name: string; claim: string } | null>(null);
  const [problem, setProblem] = useState("");
  const done = useRef({ onBack, onLobby });
  useEffect(() => {
    done.current = { onBack, onLobby };
  });

  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      if (asked) {
        const result = await call<{ id?: number }>("claim", { code, token, id: asked.id, claim: asked.claim });
        if (gone) return;
        if ("data" in result && result.data.id !== undefined) {
          rememberRoom(code, asked.name);
          store.set("bunker-name", asked.name);
          return done.current.onBack();
        }
        if ("error" in result && result.error === "refused") {
          setProblem(messageFor("refused"));
          return setAsked(null);
        }
        if ("error" in result && result.error === "lobby") return done.current.onLobby();
      } else {
        const result = await call<PublicView>("state", { code, since: 0 });
        if (gone) return;
        if ("data" in result) {
          if (result.data.phase === "lobby") return done.current.onLobby();
          setPeople(result.data.players.map(({ id, name }) => ({ id, name })));
        }
      }
      timer = setTimeout(look, asked ? 1800 : 5000);
    };
    void look();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [code, token, asked]);

  if (asked) {
    return (
      <main className="phone door">
        <Sign className="sign pulse" />
        <h1>Просимся обратно</h1>
        <p>Нажмите на планшете «Пустить», и {asked.name} вернётся со всеми картами.</p>
        <button type="button" className="quiet-button" onClick={() => setAsked(null)}>Это не моё имя</button>
      </main>
    );
  }
  return (
    <main className="phone door">
      <Sign className="sign" />
      <h1>Игра уже идёт. Кто ты?</h1>
      <p>Нажми на своё имя, и персонаж вернётся вместе с картами.</p>
      {problem && <p className="problem" role="alert">{problem}</p>}
      <div className="targets comeback">
        {people.map((p) => (
          <button type="button" key={p.id} onClick={() => { unlock(); play("tap"); setProblem(""); setAsked({ ...p, claim: newToken() }); }}>{p.name}</button>
        ))}
      </div>
      <p className="hint">Тебя нет в списке? Тогда подожди следующую партию на этой странице.</p>
    </main>
  );
}

function Waiting({ view, id, act, onLeave }: { view: PlayerView; id: number; act: Act; onLeave: () => void }) {
  const [since] = useState(() => Date.now());
  const [late, setLate] = useState(false);
  const inside = !!view.me;
  // убрали со списка: сразу обратно к форме, имя уже вписано
  const was = useRef(false);
  useEffect(() => {
    if (inside) was.current = true;
    else if (was.current) onLeave();
  }, [inside, onLeave]);
  useEffect(() => {
    if (inside) return;
    const timer = setTimeout(() => setLate(true), 9000);
    return () => clearTimeout(timer);
  }, [inside, since]);
  if (!inside) {
    return (
      <main className="phone door">
        <Sign className="sign pulse" />
        <h1>{late ? "Планшет не отвечает" : "Стучим…"}</h1>
        <p>{late ? "Проверь, что на планшете открыт список игроков." : "Сейчас имя появится на планшете."}</p>
        {late && <button type="button" className="quiet-button" onClick={onLeave}>Войти заново</button>}
      </main>
    );
  }
  return (
    <main className="phone door">
      <Sign className="sign" />
      <h1>{view.me!.name}</h1>
      <p>Имя на планшете. Ждём остальных: сейчас у двери {view.players.length}.</p>
      <p className="hint">{view.mode === "adult" ? "Карты: 18+ дичь" : "Карты: семейные"}</p>
      <button type="button" className="quiet-button" onClick={async () => { await act("leave", view.key); onLeave(); }} data-seat={id}>
        Сменить имя
      </button>
      <MuteButton />
    </main>
  );
}

type Sheet = { kind: "reveal"; type: CardType } | { kind: "ability" } | null;

function Game({ view, act, offset, poke }: { view: PlayerView; act: Act; offset: number; poke: () => void }) {
  const me = view.me!;
  const left = useSecondsLeft(view, offset);
  const [tab, setTab] = useState<"mine" | "all">("mine");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [sent, setSent] = useState<{ key: number; what: string } | null>(null);
  const [problem, setProblem] = useState("");
  const pending = sent?.key === view.key ? sent.what : null;

  const mustReveal = view.phase === "reveal" && me.alive && !me.revealed && !pending;
  const mustVote = me.canVote && me.vote === null && !pending;
  const mustPick = !!me.options && me.pick === null && !pending;
  const urgent = mustReveal || mustVote || mustPick;

  // телефон лежит на столе: напоминаем вибрацией и звуком
  const nudged = useRef(0);
  useEffect(() => {
    if (!urgent || nudged.current === view.key) return;
    nudged.current = view.key;
    play("vote");
    try {
      navigator.vibrate?.([60, 60, 60]);
    } catch {}
  }, [urgent, view.key]);

  const send = async (kind: "reveal" | "vote" | "pick" | "ability", extra: { type?: CardType; to?: number | null }) => {
    unlock();
    play("card");
    setSheet(null);
    setProblem("");
    if (kind !== "ability") setSent({ key: view.key, what: kind });
    const result = await act(kind, view.key, extra);
    if ("error" in result) {
      setSent(null);
      setProblem(messageFor(result.error));
    }
    poke();
  };

  if (view.phase === "finale") return <PhoneFinale view={view} />;

  const stuck = left === 0 && !view.paused;
  return (
    <main className="phone game" data-urgent={urgent} data-out={!me.alive}>
      <header className="status">
        <div>
          <strong>{me.name}</strong>
          <p>{view.paused ? "Пауза" : statusText(view, pending)}</p>
          {stuck && <LateNote />}
        </div>
        {left !== null && !["catastrophe", "bunker"].includes(view.phase) && <span className={`timer ${left <= 10 ? "hurry" : ""}`}>{clock(left)}</span>}
        <MuteButton />
      </header>
      {problem && <p className="problem" role="alert">{problem}</p>}

      {mustVote && <Ballot view={view} onVote={(to) => send("vote", { to })} />}
      {me.options && (
        <section className="options">
          <h2>{me.pick !== null || pending ? "Принято. Ждём остальных" : "Что устроим тем, кто внутри?"}</h2>
          {!pending && me.pick === null && me.options.map((option) => (
            <button type="button" key={option.id} onClick={() => send("pick", { to: option.id })}>
              <strong>{option.title}</strong>
              <span>{option.text}</span>
            </button>
          ))}
        </section>
      )}

      {!mustVote && !(me.options && mustPick) && (
        <>
          <nav className="tabs">
            <button type="button" aria-pressed={tab === "mine"} onClick={() => setTab("mine")}>Моё</button>
            <button type="button" aria-pressed={tab === "all"} onClick={() => setTab("all")}>Все остальные</button>
          </nav>
          {tab === "mine" ? (
            <>
              {mustReveal && <p className="call">{view.round === 1 ? "Открой профессию: нажми на неё" : "Нажми на карту, которую покажешь всем"}</p>}
              <ul className="cards">
                {me.cards.map((card) => {
                  const can = mustReveal && !card.open && (view.round > 1 || card.type === "profession");
                  return (
                    <li key={card.type} data-open={card.open}>
                      <button type="button" disabled={!can} onClick={() => { play("tap"); setSheet({ kind: "reveal", type: card.type }); }}>
                        <span>{CARD_NAMES[card.type]}{card.open ? <em>Видят все</em> : <Lock aria-label="Видишь только ты" />}</span>
                        <strong>{card.text}</strong>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {me.ability && (
                <section className="ability-card" data-used={me.ability.used}>
                  <h2>Способность, одна на всю игру</h2>
                  <strong>{me.ability.title}</strong>
                  <p>{me.ability.rule}</p>
                  {me.ability.used ? <p className="minor">Уже использована</p> : me.ability.why ? <p className="minor">{me.ability.why}</p> : me.alive && (
                    <button type="button" className="big-button" disabled={!me.ability.ready} onClick={() => { play("tap"); setSheet({ kind: "ability" }); }}>Применить</button>
                  )}
                </section>
              )}
            </>
          ) : (
            <ul className="people">
              {view.players.filter((p) => p.id !== me.id).map((p) => (
                <li key={p.id} data-out={!p.alive}>
                  <h2>{p.name}{p.alive ? "" : ", снаружи"}</h2>
                  {p.cards.length ? p.cards.map((card) => <p key={card.type}><b>{CARD_NAMES[card.type]}:</b> {card.text}</p>) : <p className="minor">Пока ничего не показывает</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {sheet?.kind === "reveal" && mustReveal && (
        <div className="sheet" role="dialog" aria-label="Показать карту">
          <p>Увидят все. Обратно не закрыть.</p>
          <strong>{me.cards.find((c) => c.type === sheet.type)!.text}</strong>
          <button type="button" className="big-button" onClick={() => send("reveal", { type: sheet.type })}>Показать всем</button>
          <button type="button" className="quiet-button" onClick={() => setSheet(null)}>Передумать</button>
        </div>
      )}
      {sheet?.kind === "ability" && me.ability?.ready && (
        <div className="sheet" role="dialog" aria-label="Применить способность">
          <button type="button" className="icon-button close" aria-label="Закрыть" onClick={() => setSheet(null)}><X /></button>
          <p>{me.ability.rule}</p>
          {me.ability.needsTarget ? (
            <div className="targets">
              {view.players.filter((p) => p.alive && p.id !== me.id).map((p) => (
                <button type="button" key={p.id} onClick={() => send("ability", { to: p.id })}>{p.name}</button>
              ))}
            </div>
          ) : (
            <button type="button" className="big-button" onClick={() => send("ability", { to: null })}>Применить: {me.ability.title}</button>
          )}
        </div>
      )}
    </main>
  );
}

/** Время вышло, а ничего не меняется: скорее всего, планшет уснул. */
function LateNote() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShow(true), 7000);
    return () => clearTimeout(timer);
  }, []);
  return show ? <p className="minor">Похоже, планшет уснул. Разбудите его.</p> : null;
}

function Ballot({ view, onVote }: { view: PlayerView; onVote: (to: number) => void }) {
  const me = view.me!;
  const [chosen, setChosen] = useState<number | null>(null);
  const list = view.players.filter((p) => me.candidates.includes(p.id));
  const target = list.find((p) => p.id === chosen);
  return (
    <section className="ballot">
      <h2>{view.phase === "ghost" ? "Твоё слово решающее. Кто выходит к вам?" : "Кто останется снаружи?"}</h2>
      {list.map((p) => (
        <button type="button" key={p.id} aria-pressed={chosen === p.id} onClick={() => { play("tap"); setChosen(p.id); }}>
          <strong>{p.name}</strong>
          <span>{p.cards.map((c) => c.text).join(". ")}</span>
        </button>
      ))}
      <div className="ballot-bar">
        <button type="button" className="big-button" disabled={!target} onClick={() => target && onVote(target.id)}>
          {target ? `За дверь: ${target.name}` : "Выбери, кто уходит"}
        </button>
      </div>
    </section>
  );
}

function statusText(view: PlayerView, pending: string | null): string {
  const me = view.me!;
  const speaker = view.players.find((p) => p.id === view.speaker);
  switch (view.phase) {
    case "catastrophe":
    case "bunker":
      return "Смотри на планшет, а потом изучи, кто ты";
    case "reveal":
      if (!me.alive) return "Тебя выгнали, но история только начинается";
      return me.revealed || pending ? "Карта открыта. Ждём остальных" : "Открой одну карту";
    case "pick":
      return me.options ? "Ты снаружи, и теперь ты судьба" : "Те, кого выгнали, выбирают вам событие";
    case "event":
      return view.event?.title ?? "Что-то случилось";
    case "discuss":
      if (!me.alive) return "Слушай, как они ругаются";
      if (view.players.find((p) => p.id === me.id)?.silent) return "Ты молчишь до голосования. Мычать можно";
      return view.round === 1 ? "Расскажи, чем полезен твой персонаж" : "Убеждай, что без тебя им конец";
    case "vote":
    case "revote":
      if (!me.alive) return "Голосуют без тебя";
      if (me.vote !== null || pending) return "Голос принят. Ждём остальных";
      return me.canVote ? "Голосуй" : "В этот раз без твоего голоса";
    case "tie":
      return "Ничья! Смотри на планшет";
    case "defend":
      return view.speaker === me.id ? "Говори! Почему тебя надо спасти?" : `Слово: ${speaker?.name ?? ""}. Не перебивай`;
    case "ghost":
      if (me.alive) return "Решают те, кто снаружи";
      return me.vote !== null || pending ? "Голос принят" : "Решай";
    case "lot":
      return "Жребий. Дыши";
    case "exile":
      return view.out?.id === me.id ? "Тебя выгнали. Зато теперь ты выбираешь им события" : "Дверь хлопнула";
    default:
      return "";
  }
}

function PhoneFinale({ view }: { view: PlayerView }) {
  const me = view.me!;
  const story = view.story!;
  const fate = story.fates.find((x) => x.id === me.id);
  const outside = story.outside.find((x) => x.id === me.id);
  const done = view.step === 4;
  return (
    <main className="phone door ending-phone">
      <Sign className="sign" />
      <h1>{!done ? "Дверь закрыта" : fate ? (fate.alive ? "Твой персонаж выживает" : "Твой персонаж не выживает") : "Тебя не пустили"}</h1>
      <p>{!done ? "Вся история на планшете. Поднимите головы." : fate?.text ?? outside?.text}</p>
      {done && <p className="hint">Чтобы сыграть ещё, оставайтесь на этой странице: новая партия начнётся с планшета.</p>}
      <MuteButton />
    </main>
  );
}
