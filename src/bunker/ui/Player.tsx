"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { posts } from "../content/days";
import { CARD_NAMES, STAT_NAMES, STATS, type Delta, type PlayerView, type PublicView, type Stat } from "../types";
import { clock, MuteButton, Sign, useSecondsLeft, useWakeLock } from "./common";
import { MiniGame } from "./MiniGame";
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
        <Link className="quiet-button" href="/bunker">Ввести другой код</Link>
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

const signed = (n: number) => `${n > 0 ? "+" : "−"}${String(Math.abs(n)).replace(".", ",")}`;
const effectText = (delta: Delta) => STATS.filter((s) => delta[s]).map((s) => `${STAT_NAMES[s].toLowerCase()} ${signed(delta[s]!)}`).join(", ");

const READY = ["catastrophe", "bunker", "crisis", "result", "report", "verdict", "capsule", "takeoff"];

function Game({ view, act, offset, poke }: { view: PlayerView; act: Act; offset: number; poke: () => void }) {
  const me = view.me!;
  const left = useSecondsLeft(view, offset);
  const [tab, setTab] = useState<"now" | "mine" | "all">("now");
  const [sheet, setSheet] = useState(false);
  const [sent, setSent] = useState<{ key: number; what: string } | null>(null);
  const [post, setPost] = useState<{ key: number; stat: Stat } | null>(null);
  const [stars, setStars] = useState<{ key: number; n: number } | null>(null);
  const [problem, setProblem] = useState("");
  const pending = sent?.key === view.key ? sent.what : null;
  const working = view.phase === "work" && post?.key === view.key && stars?.key !== view.key && me.stars === null ? post.stat : null;
  const earned = me.stars ?? (stars?.key === view.key ? stars.n : null);

  const urgent =
    (view.phase === "work" && !working && earned === null) ||
    (view.phase === "night" && me.chosen === null && pending !== "night") ||
    (me.canVote && me.vote === null && pending !== "vote");

  // телефон лежит на столе: напоминаем вибрацией и звуком, и сразу открываем нужную вкладку
  const nudged = useRef(0);
  useEffect(() => {
    if (!urgent || nudged.current === view.key) return;
    nudged.current = view.key;
    play("vote");
    try {
      navigator.vibrate?.([60, 60, 60]);
    } catch {}
  }, [urgent, view.key]);

  const send = async (kind: "ready" | "work" | "score" | "night" | "vote" | "ability" | "item", extra: { post?: Stat; to?: number | null } = {}) => {
    unlock();
    setProblem("");
    if (!["ability", "item", "work"].includes(kind)) setSent({ key: view.key, what: kind });
    let result = await act(kind, view.key, extra);
    // звёзды жалко терять из-за одного сбоя сети
    for (let i = 0; i < 3 && kind === "score" && "error" in result && result.error !== "late"; i++) {
      await new Promise((done) => setTimeout(done, 700));
      result = await act(kind, view.key, extra);
    }
    if ("error" in result) {
      setSent(null);
      setProblem(messageFor(result.error));
    }
    poke();
  };

  if (view.phase === "finale") return <PhoneFinale view={view} />;

  if (working && !view.paused) {
    return (
      <MiniGame
        key={view.key}
        post={working}
        day={view.day}
        mode={view.mode}
        onDone={(n) => {
          play(n ? "star" : "miss");
          setStars({ key: view.key, n });
          void send("score", { to: n });
        }}
      />
    );
  }

  const shown = urgent ? "now" : tab;
  const stuck = left === 0 && !view.paused;
  return (
    <main className="phone game" data-urgent={urgent}>
      <header className="status">
        <div>
          <strong>{me.name}</strong>
          <p>{view.paused ? "Пауза" : statusText(view)}</p>
          {stuck && <LateNote />}
        </div>
        {left !== null && ["work", "night", "council", "capsule", "boarding"].includes(view.phase) && <span className={`timer ${left <= 10 ? "hurry" : ""}`}>{clock(left)}</span>}
        <MuteButton />
      </header>
      {problem && <p className="problem" role="alert">{problem}</p>}
      {!urgent && <nav className="tabs">
        <button type="button" aria-pressed={shown === "now"} onClick={() => setTab("now")}>Сейчас</button>
        <button type="button" aria-pressed={shown === "mine"} onClick={() => setTab("mine")}>Мой персонаж</button>
        <button type="button" aria-pressed={shown === "all"} onClick={() => setTab("all")}>Остальные</button>
      </nav>}

      {shown === "now" && (
        <section className="now">
          <Now view={view} earned={earned} pending={pending} onPost={(stat) => { play("card"); setPost({ key: view.key, stat }); void send("work", { post: stat }); }} onNight={(i) => { play("card"); void send("night", { to: i }); }} onVote={(to) => { play("card"); void send("vote", { to }); }} />
          <Tools view={view} onAbility={() => { play("tap"); if (me.ability!.needsTarget) setSheet(true); else void send("ability", { to: null }); }} onItem={() => { play("card"); void send("item"); }} />
          {READY.includes(view.phase) && !view.paused && (
            <button type="button" className="big-button wide" disabled={me.ready || pending === "ready"} onClick={() => { play("tap"); void send("ready"); }}>
              {me.ready || pending === "ready" ? "Ждём остальных" : "Готово, дальше"}
            </button>
          )}
        </section>
      )}
      {shown === "mine" && <Mine view={view} />}
      {shown === "all" && (
        <ul className="people">
          {view.players.filter((p) => p.id !== me.id).map((p) => (
            <li key={p.id}>
              <h2>{p.name}{p.jailed ? ", в карцере" : ""}</h2>
              <p className="minor">Польза {p.help}{p.stash === null ? "" : `, заначка ${p.stash}`}</p>
              {p.cards.map((card) => <p key={card.type}><b>{CARD_NAMES[card.type]}:</b> {card.text}</p>)}
            </li>
          ))}
          {view.players.length === 1 && <li><p>Остальных нет. Вы и бункер, один на один.</p></li>}
        </ul>
      )}

      {sheet && me.ability?.ready && (
        <div className="sheet" role="dialog" aria-label="Применить способность">
          <button type="button" className="icon-button close" aria-label="Закрыть" onClick={() => setSheet(false)}><X /></button>
          <p>{me.ability.rule}</p>
          <div className="targets">
            {view.players.filter((p) => p.id !== me.id).map((p) => (
              <button type="button" key={p.id} onClick={() => { play("card"); setSheet(false); void send("ability", { to: p.id }); }}>{p.name}</button>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}

/** Главное на экране: что от тебя нужно прямо сейчас. */
function Now({ view, earned, pending, onPost, onNight, onVote }: { view: PlayerView; earned: number | null; pending: string | null; onPost: (stat: Stat) => void; onNight: (i: number) => void; onVote: (to: number) => void }) {
  const me = view.me!;
  const crisis = view.crisis;
  switch (view.phase) {
    case "catastrophe":
    case "bunker":
    case "crisis":
      return (
        <>
          {view.phase === "crisis" && crisis ? (
            <div className="notice">
              <h2>{crisis.title}</h2>
              <p>Нужны руки на посту «{posts[crisis.post].name}». У тебя там {bonusText(me.bonus[crisis.post])}.</p>
            </div>
          ) : (
            <div className="notice">
              <h2>Вот кто ты</h2>
              <p>{me.cards[0]?.text}</p>
            </div>
          )}
          <p className="call">Лучше всего у тебя выходит:</p>
          <ul className="skills">
            {[...STATS].sort((a, b) => me.bonus[b] - me.bonus[a]).map((stat) => <li key={stat} data-n={me.bonus[stat]}><b>{posts[stat].name}</b> {bonusText(me.bonus[stat])}</li>)}
          </ul>
        </>
      );
    case "work":
      if (earned !== null) return <Earned n={earned} />;
      return (
        <>
          <h2 className="ask">Куда идёшь?</h2>
          <p>{me.rested ? "Ты хорошо спишь: плюс звезда. " : ""}{view.players.find((p) => p.id === me.id)?.jailed ? "После карцера половина сил. " : ""}Сразу начнётся мини-игра.</p>
          <div className="choices">
            {STATS.map((stat) => (
              <button type="button" key={stat} data-hot={crisis?.post === stat} onClick={() => onPost(stat)}>
                <strong>{posts[stat].name}</strong>
                <span>{posts[stat].job}. {STAT_NAMES[stat]} {String(view.gauges[stat]).replace(".", ",")} из 10</span>
                <em data-n={me.bonus[stat]}>{crisis?.post === stat ? "Горит! " : ""}{bonusText(me.bonus[stat])}</em>
              </button>
            ))}
          </div>
        </>
      );
    case "result":
      return (
        <div className="notice">
          <h2>{view.result?.ok ? "Отбились" : "Не отбились"}</h2>
          <p>{earned === null ? "Сегодня без тебя. Завтра жми быстрее." : `Твоих звёзд: ${earned}. Вся польза за игру: ${view.players.find((p) => p.id === me.id)?.help}.`}</p>
        </div>
      );
    case "night":
      if (me.chosen !== null || pending === "night") return <div className="notice"><h2>Тсс</h2><p>Сделано. Прикрой экран и делай невинное лицо.</p></div>;
      return (
        <>
          <h2 className="ask">Все спят. А ты?</h2>
          <p>Никто не узнает, что именно твоя работа. Наверное.</p>
          <div className="choices night">
            {me.night?.map((option, i) => (
              <button type="button" key={i} data-kind={option.kind} onClick={() => onNight(i)}>
                <strong>{option.text}</strong>
                <span>{option.hint}</span>
              </button>
            ))}
          </div>
        </>
      );
    case "report":
      return (
        <div className="notice">
          <h2>{me.whisper ? "Ты кое-что знаешь" : view.report?.clue ? "Среди вас вор" : "Утро"}</h2>
          <p>{me.whisper ? `${me.whisper} Говорить об этом или нет, решать тебе.` : view.report?.clue || "Смотри на планшет: там всё, что нашли утром."}</p>
          {me.stash > 0 && <p>Твоя заначка: {me.stash}. Никому ни слова.</p>}
        </div>
      );
    case "council":
    case "boarding": {
      if (!me.canVote) return <div className="notice"><h2>Без тебя</h2><p>В этот раз голосуют другие.</p></div>;
      if (me.vote !== null || pending === "vote") return <div className="notice"><h2>Голос принят</h2><p>Теперь смотри всем в глаза.</p></div>;
      return <Ballot view={view} onVote={onVote} />;
    }
    case "verdict": {
      const mine = view.verdict?.id === me.id;
      return <div className="notice"><h2>{mine ? "Тебя сажают в карцер" : view.verdict?.id === null ? "Никого не посадили" : "Дверь карцера хлопнула"}</h2><p>{mine ? "Завтра работаешь вполсилы. Можно мстительно молчать." : "Подробности на планшете."}</p></div>;
    }
    case "capsule":
      return <div className="notice"><h2>Мест {view.seats}, вас {view.players.length}</h2><p>Убеждай, что лететь должен именно твой персонаж. Польза: {view.players.find((p) => p.id === me.id)?.help}. Заначка: {me.stash}, она снимает столько же голосов.</p></div>;
    case "takeoff": {
      const stays = view.left.includes(me.id);
      return <div className="notice"><h2>{stays ? "Капсула улетает без тебя" : "Ты в капсуле!"}</h2><p>{stays ? "Зато весь бункер теперь твой." : "Пристегнись. Ремень один на всех."}</p></div>;
    }
    default:
      return null;
  }
}

const bonusText = (n: number) => (n > 0 ? `+${n} ${n === 1 ? "звезда" : "звезды"} за карты` : n < 0 ? "−1 звезда, не твоё" : "без бонуса");

function Earned({ n }: { n: number }) {
  return (
    <div className="earned">
      <b aria-label={`Звёзд: ${n}`}>{"★".repeat(n)}<i>{"★".repeat(3 - n)}</i></b>
      <h2>{["Мимо всего", "Кое-как", "Хорошая работа", "Блестяще"][n]}</h2>
      <p>{["Бункер делает вид, что не заметил.", "Скотч держит, и ладно.", "Бункер мурлычет.", "Прошлая смена плачет от зависти."][n]}</p>
      <p className="hint">Ждём остальных. На планшете видно, где не хватает рук.</p>
    </div>
  );
}

/** Способность и багаж: одноразовые козыри. */
function Tools({ view, onAbility, onItem }: { view: PlayerView; onAbility: () => void; onItem: () => void }) {
  const me = view.me!;
  if (!["crisis", "result", "report", "council", "capsule"].includes(view.phase)) return null;
  const ability = me.ability?.ready ? me.ability : null;
  const item = me.item?.ready ? me.item : null;
  if (!ability && !item) return null;
  return (
    <div className="tools">
      {item && (
        <button type="button" onClick={onItem}>
          <small>Достать из багажа, один раз</small>
          <strong>{item.text}</strong>
          <span>Бункеру: {effectText(item.delta) || "никакого толку"}</span>
        </button>
      )}
      {ability && (
        <button type="button" data-ability="true" onClick={onAbility}>
          <small>Способность, один раз</small>
          <strong>{ability.title}</strong>
          <span>{ability.rule}</span>
        </button>
      )}
    </div>
  );
}

function Mine({ view }: { view: PlayerView }) {
  const me = view.me!;
  return (
    <>
      <p className="call">Польза {view.players.find((p) => p.id === me.id)?.help}, заначка {me.stash}</p>
      <ul className="cards">
        {me.cards.map((card) => (
          <li key={card.type} data-open={card.open}>
            <div>
              <span>{CARD_NAMES[card.type]}<em>{card.open ? "Видят все" : "Знаешь только ты"}</em></span>
              <strong>{card.text}</strong>
            </div>
          </li>
        ))}
      </ul>
      {me.ability && (
        <section className="ability-card" data-used={me.ability.used}>
          <h2>Способность, одна на всю игру</h2>
          <strong>{me.ability.title}</strong>
          <p>{me.ability.rule}</p>
          <p className="minor">{me.ability.used ? "Уже использована" : me.ability.why || "Кнопка на вкладке «Сейчас»"}</p>
        </section>
      )}
    </>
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
  const council = view.phase === "council";
  const list = view.players.filter((p) => me.candidates.includes(p.id));
  const target = list.find((p) => p.id === chosen);
  return (
    <section className="ballot">
      <h2>{council ? "Кого в карцер?" : "Кто не летит?"}</h2>
      {council && <p>{view.report?.clue} {me.whisper}</p>}
      {list.map((p) => (
        <button type="button" key={p.id} aria-pressed={chosen === p.id} onClick={() => { play("tap"); setChosen(p.id); }}>
          <strong>{p.name}</strong>
          <span>Польза {p.help}{p.stash === null ? "" : `, заначка ${p.stash}`}. {p.cards.map((c) => c.text).join(". ")}</span>
        </button>
      ))}
      {council && (
        <button type="button" aria-pressed={chosen === -1} onClick={() => { play("tap"); setChosen(-1); }}>
          <strong>Никого</strong>
          <span>Улик мало, а людей жалко</span>
        </button>
      )}
      <div className="ballot-bar">
        <button type="button" className="big-button" disabled={chosen === null} onClick={() => chosen !== null && onVote(chosen)}>
          {chosen === -1 ? "Никого не трогать" : target ? (council ? `В карцер: ${target.name}` : `Не летит: ${target.name}`) : "Выбери"}
        </button>
      </div>
    </section>
  );
}

function statusText(view: PlayerView): string {
  const me = view.me!;
  switch (view.phase) {
    case "catastrophe":
    case "bunker":
      return "Слушай планшет и знакомься с собой";
    case "crisis":
      return `День ${view.day}. Договоритесь, кто куда`;
    case "work":
      return "За работу!";
    case "result":
      return "Итог дня";
    case "night":
      return "Ночь. Никому не показывай экран";
    case "report":
      return "Утро. Кто-то врёт?";
    case "council":
      return view.players.find((p) => p.id === me.id)?.silent ? "Ты молчишь. Мычать можно" : "Ищем вора";
    case "verdict":
      return "Решение принято";
    case "capsule":
      return "Капсула здесь. Убеждай!";
    case "boarding":
      return "Последнее голосование";
    case "takeoff":
      return "Взлёт";
    default:
      return "";
  }
}

function PhoneFinale({ view }: { view: PlayerView }) {
  const me = view.me!;
  const fate = view.story!.fates.find((x) => x.id === me.id)!;
  return (
    <main className="phone door ending-phone">
      <Sign className="sign" />
      <h1>{fate.flies ? "Твой персонаж улетает" : "Твой персонаж остаётся"}</h1>
      <p>{fate.text}</p>
      <p>Польза {view.players.find((p) => p.id === me.id)?.help}, заначка {me.stash}</p>
      <p className="hint">Чтобы сыграть ещё, оставайтесь на этой странице: новая партия начнётся с планшета.</p>
      <MuteButton />
    </main>
  );
}
