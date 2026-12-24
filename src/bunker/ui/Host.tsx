"use client";

import { Maximize, Pause, Play, X } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { posts } from "../content/days";
import { CARD_NAMES, STAT_NAMES, STATS, type Delta, type PublicPlayer, type PublicView, type Stat } from "../types";
import { clock, many, MuteButton, Sign, useSecondsLeft, useWakeLock } from "./common";
import { forgetHost, lastRoom, messageFor, openRoom, savedHost, useHost, useMounted, type HostSeat } from "./net";
import { play, unlock } from "./sound";

type FeedItem = PublicView["feed"][number];
type Move = ReturnType<typeof useHost>["move"];

export function Host() {
  const mounted = useMounted();
  if (!mounted) return <main className="host start" />;
  return <HostRoom />;
}

function HostRoom() {
  const [seat, setSeat] = useState<HostSeat | null>(() => savedHost());
  const { view, error, asleep, offset, poke, move } = useHost(seat);
  useWakeLock();

  const leave = () => {
    forgetHost();
    setSeat(null);
    // новая комната начинается с чистой страницы
    window.location.reload();
  };

  if (!seat || error === "room" || error === "host") return <Start onOpen={setSeat} lost={!!seat} />;
  if (error === "moved") {
    return (
      <main className="host start">
        <Sign className="sign" />
        <h1>Игра открыта в другой вкладке</h1>
        <button type="button" className="big-button" onClick={() => window.location.reload()}>
          Продолжить здесь
        </button>
      </main>
    );
  }
  if (!view) return <main className="host start"><Sign className="sign pulse" /></main>;

  return (
    <>
      {view.phase === "lobby" ? <Lobby view={view} move={move} leave={leave} /> : <Table view={view} offset={offset} move={move} leave={leave} />}
      {asleep && (
        <div className="veil">
          <h2>Бункер задремал</h2>
          <p>Давно ничего не происходит, поэтому планшет перестал опрашивать телефоны.</p>
          <button type="button" className="big-button" onClick={poke}>
            Разбудить
          </button>
        </div>
      )}
      {error && !asleep && <p className="offline" role="status">{messageFor(error)}</p>}
    </>
  );
}

function Start({ onOpen, lost }: { onOpen: (seat: HostSeat) => void; lost: boolean }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(lost ? "Прошлая комната закрылась. Открой новую." : "");
  const [code, setCode] = useState("");
  const [last] = useState(lastRoom);
  return (
    <main className="host start">
      <Sign className="sign" />
      <h1>Бункер</h1>
      <p className="lead">Снаружи конец света. Внутри вы, пять дней до капсулы и кто-то, кто по ночам ест вашу сгущёнку.</p>
      {last && (
        <a className="big-button back-button" href={`/bunker/${last.code}`}>
          Вернуться в игру: {last.name}
        </a>
      )}
      <div className="start-ways">
        <button
          type="button"
          className="big-button"
          disabled={busy}
          onClick={async () => {
            unlock();
            setBusy(true);
            const result = await openRoom();
            setBusy(false);
            if ("error" in result) return setProblem(messageFor(result.error));
            play("door");
            onOpen(result.seat);
          }}
        >
          {busy ? "Открываем…" : "Открыть комнату"}
        </button>
        <form
          className="code-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (code.length === 5) window.location.assign(`/bunker/${code}`);
            else setProblem("В коде пять цифр.");
          }}
        >
          <label htmlFor="code">Пришли играть? Код с планшета:</label>
          <div>
            <input id="code" inputMode="numeric" autoComplete="off" placeholder="00000" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 5))} />
            <button type="submit" className="blue-button">Войти</button>
          </div>
        </form>
      </div>
      <p className="problem" role="alert">{problem}</p>
      <p className="hint">Комнату открывают на планшете: он рассказывает историю и сам не играет. Игроки, до 12 человек, заходят с телефонов.</p>
    </main>
  );
}

function Lobby({ view, move, leave }: { view: PublicView; move: Move; leave: () => void }) {
  const url = `${window.location.origin}/bunker/${view.code}`;
  const count = view.players.length;
  const before = useRef(count);
  useEffect(() => {
    if (count > before.current) play("join");
    before.current = count;
  }, [count]);

  return (
    <main className="host lobby" onPointerDown={unlock}>
      <section className="lobby-door">
        <div className="qr">
          {/* холст, а не SVG: принудительная тёмная тема браузера его не перекрашивает */}
          <QRCodeCanvas value={url} size={768} marginSize={4} level="M" bgColor="#ffffff" fgColor="#000000" />
        </div>
        <p>Наведи камеру телефона или открой {window.location.host}/bunker и введи код</p>
        <strong className="code">{view.code}</strong>
      </section>
      <section className="lobby-list">
        <header>
          <h1>{count ? `У двери ${many(count, "человек", "человека", "человек")}` : "У двери пока никого"}</h1>
          <MuteButton />
          <FullscreenButton />
        </header>
        <ul className="names">
          {view.players.map((p) => (
            <li key={p.id}>
              <span>{p.name}</span>
              <button type="button" aria-label={`Убрать: ${p.name}`} onClick={() => move({ do: "kick", id: p.id })}>
                <X />
              </button>
            </li>
          ))}
        </ul>
        <div className="settings">
          <fieldset>
            <legend>Карты</legend>
            <Choice active={view.mode === "family"} onClick={() => move({ do: "settings", mode: "family" })}>Семейный</Choice>
            <Choice active={view.mode === "adult"} onClick={() => move({ do: "settings", mode: "adult" })}>18+ дичь</Choice>
          </fieldset>
          <fieldset>
            <legend>Дней в бункере</legend>
            {[3, 5, 7].map((n) => (
              <Choice key={n} active={view.days === n} onClick={() => move({ do: "settings", days: n })}>
                {n}
              </Choice>
            ))}
          </fieldset>
          <p className="hint">
            {view.mode === "family"
              ? "Чёрный юмор без болезней вроде ВИЧ, секса и наркотиков. Можно с бабушкой."
              : "Секс, болезни, трупы и самогон. Бабушку предупредите."}
          </p>
        </div>
        <footer>
          <button type="button" className="quiet-button" onClick={leave}>Закрыть комнату</button>
          <button
            type="button"
            className="big-button"
            disabled={!count}
            onClick={() => {
              unlock();
              move({ do: "start" });
            }}
          >
            {count ? "Закрыть дверь и начать" : "Ждём хоть кого-нибудь"}
          </button>
        </footer>
      </section>
    </main>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="choice" aria-pressed={active} onClick={() => { play("tap"); onClick(); }}>
      {children}
    </button>
  );
}

function FullscreenButton() {
  return (
    <button
      type="button"
      className="icon-button"
      aria-label="На весь экран"
      onClick={() => {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen?.().catch(() => {});
      }}
    >
      <Maximize />
    </button>
  );
}

/** Показывает способности и багаж по одному. При обновлении страницы старое не повторяет. */
function useSpotlight(feed: FeedItem[]): FeedItem | null {
  const seen = useRef<number | null>(null);
  const queue = useRef<FeedItem[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [current, setCurrent] = useState<FeedItem | null>(null);
  const stepRef = useRef<() => void>(() => {});
  const step = useCallback(() => {
    const next = queue.current.shift() ?? null;
    setCurrent(next);
    timer.current = undefined;
    if (!next) return;
    play("ability");
    timer.current = setTimeout(() => stepRef.current(), queue.current.length > 1 ? 2000 : 4000);
  }, []);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);
  useEffect(() => {
    const last = feed.at(-1)?.n ?? seen.current ?? 0;
    if (seen.current === null) {
      seen.current = last;
      return;
    }
    const from = seen.current;
    queue.current.push(...feed.filter((x) => x.n > from && !x.kind.startsWith("card")));
    seen.current = Math.max(from, last);
    if (queue.current.length && !timer.current) timer.current = setTimeout(() => stepRef.current(), 0);
  }, [feed]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return current;
}

function usePhaseSounds(view: PublicView, left: number | null) {
  const last = useRef("");
  const mark = `${view.game}/${view.key}`;
  useEffect(() => {
    if (last.current === mark) return;
    const first = !last.current;
    last.current = mark;
    if (first) return;
    const { phase, step } = view;
    if (phase === "catastrophe") play("siren");
    else if (phase === "bunker") play("door");
    else if (phase === "crisis") play("event");
    else if (phase === "result") play(view.result?.ok ? "win" : "lose");
    else if (phase === "night") play("night");
    else if (phase === "council" || phase === "boarding") play("vote");
    else if (phase === "verdict") play(view.verdict?.id === null ? "tap" : "door");
    else if (phase === "takeoff") play(view.left.length ? "exile" : "win");
    else if (phase !== "finale" || step) play("tap");
  }, [mark, view]);
  const timed = ["work", "night", "council", "boarding", "capsule"].includes(view.phase) && !view.paused;
  useEffect(() => {
    if (timed && left !== null && left > 0 && left <= 5) play("tick");
  }, [timed, left]);
  // звёзды прилетают на планшет со звуком
  const played = view.phase === "work" ? view.players.filter((p) => p.stars !== null).length : 0;
  const before = useRef(0);
  useEffect(() => {
    if (played > before.current) play("star");
    before.current = played;
  }, [played]);
}

const NEXT: Partial<Record<PublicView["phase"], string>> = {
  bunker: "День первый",
  crisis: "По местам",
  work: "Не ждать остальных",
  result: "Наступает ночь",
  night: "Не ждать остальных",
  council: "Закрыть голосование",
  capsule: "Голосовать",
  boarding: "Закрыть голосование",
  takeoff: "Что было дальше",
  finale: "Кто что делал ночью",
};

function Table({ view, offset, move, leave }: { view: PublicView; offset: number; move: Move; leave: () => void }) {
  const left = useSecondsLeft(view, offset);
  const spot = useSpotlight(view.feed);
  const [opened, setOpened] = useState<number | null>(null);
  usePhaseSounds(view, left);

  const name = (id: number | null) => view.players.find((p) => p.id === id)?.name ?? "";
  // когда смотреть надо на текст, а не на людей, вся стена отдана ему
  const finale = view.phase === "finale";
  const wide = finale || ["catastrophe", "bunker", "work", "result", "report", "verdict", "takeoff"].includes(view.phase);
  const showTimer = left !== null && ["work", "night", "council", "capsule", "boarding"].includes(view.phase);
  const person = view.players.find((p) => p.id === opened);
  const waiting = view.players.filter((p) => !p.done).length;
  const skippable = ["catastrophe", "bunker", "crisis", "result", "report", "verdict", "capsule", "takeoff"].includes(view.phase);

  return (
    <main className={`host board ${wide ? "story" : ""} ${view.players.length > 6 ? "crowded" : ""}`} data-phase={view.phase} onPointerDown={unlock}>
      <header className="bar">
        <Sign className="sign" />
        <strong>Бункер</strong>
        {view.day > 0 && <span>День {view.day} из {view.days}</span>}
        <span>Мест в капсуле: {view.seats}</span>
        <i />
        <span className="bar-code">Код {view.code}</span>
        {!finale && (
          <button type="button" className="icon-button" aria-label={view.paused ? "Продолжить" : "Пауза"} onClick={() => move({ do: "pause", on: !view.paused })}>
            {view.paused ? <Play /> : <Pause />}
          </button>
        )}
        <MuteButton />
        <FullscreenButton />
      </header>

      <section className="wall">
        <div className="stage" key={view.key}>
          <Stage view={view} name={name} />
        </div>
        <aside className="side">
          {showTimer && <div className={`timer ${left! <= 10 ? "hurry" : ""}`} role="timer">{clock(left!)}</div>}
          {view.phase === "finale" && view.step === 1 ? (
            <>
              <button type="button" className="big-button" onClick={() => move({ do: "again" })}>Ещё партию</button>
              <button type="button" className="quiet-button" onClick={leave}>Закрыть комнату</button>
            </>
          ) : (
            <>
              {skippable && waiting < view.players.length && <p className="ready-note">Готовы {view.players.length - waiting} из {view.players.length}</p>}
              <button type="button" className="big-button" onClick={() => move({ do: "next", key: view.key })}>
                {view.phase === "report" ? (view.report?.clue ? "Искать вора" : view.day < view.days ? "Следующий день" : "К капсуле") : (NEXT[view.phase] ?? "Дальше")}
              </button>
            </>
          )}
        </aside>
      </section>

      {!finale && view.phase !== "catastrophe" && <Gauges view={view} />}
      {!wide && (
          <section className="panel" style={{ "--cols": view.players.length <= 6 ? view.players.length : Math.ceil(view.players.length / 2) } as CSSProperties}>
            {view.players.map((p) => <Tile key={p.id} player={p} view={view} onOpen={() => { play("tap"); setOpened(p.id); }} />)}
          </section>
      )}

      {spot && <Announcement item={spot} name={name} />}
      {view.claim && (
        <div className="veil" role="alertdialog" aria-label="Возвращение игрока">
          <h2>{name(view.claim.id)} просится обратно</h2>
          <p>Кто-то открыл игру на другом телефоне и хочет вернуть этого персонажа. Старый телефон отключится. Это точно свои?</p>
          <button type="button" className="big-button" onClick={() => { play("door"); move({ do: "claim", c: view.claim!.c, ok: true }); }}>Пустить</button>
          <button type="button" className="quiet-button" onClick={() => move({ do: "claim", c: view.claim!.c, ok: false })}>Не пускать</button>
        </div>
      )}
      {view.paused && !view.claim && (
        <div className="veil">
          <h2>Пауза</h2>
          <p>Катастрофа подождёт.</p>
          <button type="button" className="big-button" onClick={() => move({ do: "pause", on: false })}>Продолжить</button>
        </div>
      )}
      {person && !wide && (
        <div className="veil file" role="dialog" aria-label={person.name} onClick={() => setOpened(null)}>
          <h2>{person.name}</h2>
          <dl>
            {person.cards.map((card) => (
              <div key={card.type}>
                <dt>{CARD_NAMES[card.type]}</dt>
                <dd>{card.text}</dd>
              </div>
            ))}
          </dl>
          <p>{person.hidden ? `Ещё закрыто: ${person.hidden}` : "Больше скрывать нечего"}</p>
        </div>
      )}
    </main>
  );
}

/** Пять труб на границе стены. Красная черта: ниже неё в последний день капсула теряет место. */
function Gauges({ view }: { view: PublicView }) {
  return (
    <ul className="gauges">
      {STATS.map((stat) => (
        <li key={stat} data-low={view.gauges[stat] < 2} data-hot={view.crisis?.post === stat && ["crisis", "work"].includes(view.phase)}>
          <span>{STAT_NAMES[stat]}</span>
          <div role="meter" aria-label={STAT_NAMES[stat]} aria-valuemin={0} aria-valuemax={10} aria-valuenow={view.gauges[stat]}>
            <i style={{ width: `${view.gauges[stat] * 10}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Announcement({ item, name }: { item: FeedItem; name: (id: number | null) => string }) {
  const [title, target, effect] = item.text.split("|");
  return (
    <div className="announce ability" key={item.n}>
      <span>{name(item.who)} {item.kind === "item" ? "достаёт из багажа" : `применяет способность${target ? `, цель: ${target}` : ""}`}</span>
      <strong>{title}</strong>
      <p>{effect}</p>
    </div>
  );
}

export function Deltas({ delta }: { delta: Delta }) {
  const list = STATS.filter((s) => Math.abs(delta[s] ?? 0) >= 0.05);
  if (!list.length) return null;
  return (
    <ul className="deltas">
      {list.map((s) => (
        <li key={s} className={delta[s]! > 0 ? "plus" : "minus"}>
          {STAT_NAMES[s]} {delta[s]! > 0 ? "+" : "−"}{String(Math.abs(delta[s]!)).replace(".", ",")}
        </li>
      ))}
    </ul>
  );
}

const Stars = ({ n }: { n: number }) => <b className="stars" aria-label={`Звёзд: ${n}`}>{"★".repeat(n)}<i>{"★".repeat(3 - n)}</i></b>;

function Stage({ view, name }: { view: PublicView; name: (id: number | null) => string }) {
  switch (view.phase) {
    case "catastrophe":
      return (
        <>
          <h1 className={`huge ${view.catastrophe!.title.length > 24 ? "wordy" : ""}`}>{view.catastrophe!.title}</h1>
          <p className="tale">{view.catastrophe!.text}</p>
          <p className="fact">Продержитесь {many(view.days, "день", "дня", "дней")}, и прилетит спасательная капсула.</p>
        </>
      );
    case "bunker":
      return (
        <>
          <h1>Как здесь выжить</h1>
          <p className="tale brief">{view.bunker} На складе: {view.supplies.map((x) => x.charAt(0).toLowerCase() + x.slice(1)).join("; ")}.</p>
          <ul className="rules">
            <li><b>Днём</b> каждый выбирает пост на телефоне и проходит мини-игру. Звёзды идут бункеру.</li>
            <li><b>Ночью</b> каждый тайно решает: помочь, рискнуть или украсть.</li>
            <li><b>В капсуле {many(view.seats, "место", "места", "мест")}.</b> Если показатель падает до нуля или в конце стоит ниже красной черты, место пропадает.</li>
          </ul>
        </>
      );
    case "crisis":
      return (
        <>
          <h1 className={`huge ${view.crisis!.title.length > 24 ? "wordy" : ""}`}>{view.crisis!.title}</h1>
          <p className="tale">{view.crisis!.text}</p>
          <p className="fact">Горит пост «{posts[view.crisis!.post].name}». Нужно {many(view.crisis!.need, "звезда", "звезды", "звёзд")}. Решайте вслух, кто куда.</p>
        </>
      );
    case "work":
      return <WorkBoard view={view} />;
    case "result":
      return (
        <>
          <h1 className="huge">{view.result!.ok ? "Справились" : "Не справились"}</h1>
          <p className="tale">{view.result!.text}</p>
          <Deltas delta={view.result!.delta} />
          <Collapses view={view} />
        </>
      );
    case "night":
      return (
        <>
          <h1 className="huge">Ночь {view.day}</h1>
          <p className="tale">Свет выключен. Каждый смотрит только в свой телефон и делает, что совесть позволит.</p>
          <p className="fact">Легли: {view.players.filter((p) => p.done).length} из {view.players.length}</p>
        </>
      );
    case "report":
      return <Report view={view} />;
    case "council":
      return (
        <>
          <h1>Кто это сделал?</h1>
          <p className="tale">{view.report?.clue}</p>
          <p className="fact">Спорьте и голосуйте. Пойманный вор теряет заначку, а за невиновного падает дух. Из карцера завтра работают вполсилы.</p>
        </>
      );
    case "verdict":
      return (
        <div className="exile">
          <div>
            <h1 className="huge">{view.verdict!.id === null ? "Никого" : name(view.verdict!.id)}</h1>
            <p className="tale">
              {view.verdict!.id === null
                ? "Не договорились. Вор сегодня спит спокойно и сыто."
                : view.verdict!.guilty
                  ? "В карцер, и за дело! Заначку вернули, остатки сгущёнки допили из принципа."
                  : "В карцер. Обыскали: ничего. Вор где-то рядом и очень вам сочувствует. Дух падает."}
            </p>
          </div>
          <Tally view={view} name={name} />
        </div>
      );
    case "capsule":
      return (
        <>
          <h1>Капсула прилетела. Мест {view.seats}, вас {view.players.length}</h1>
          <p className="tale">Все карты открыты. Убеждайте, почему лететь должны вы. Потом голосование.</p>
          {view.collapses.length > 0 && <p className="fact">В последний день потеряны места: {view.collapses.map((x) => x.text.toLowerCase()).join(", ")}.</p>}
          <p className="fact">Заначка снимает голос против хозяина. При равенстве летит тот, от кого больше пользы.</p>
        </>
      );
    case "boarding":
      return (
        <>
          <h1 className="huge">Кто остаётся?</h1>
          <p className="tale">Тайно, на телефонах. {view.players.length - view.seats === 1 ? "Не полетит один человек." : `Не полетят ${view.players.length - view.seats}.`}</p>
          <p className="fact">Голосов подано: {view.players.filter((p) => p.done).length}</p>
        </>
      );
    case "takeoff":
      return <Takeoff view={view} name={name} />;
    case "finale":
      return <Finale view={view} name={name} />;
    default:
      return null;
  }
}

function WorkBoard({ view }: { view: PublicView }) {
  const crisis = view.crisis!;
  const idle = view.players.filter((p) => !p.post);
  return (
    <div className="work">
      <p className="fact">{crisis.title}: «{posts[crisis.post].name}» {crisis.got} из {many(crisis.need, "звезды", "звёзд", "звёзд")}{crisis.got >= crisis.need ? ". Хватает!" : ""}</p>
      <ul className="posts">
        {STATS.map((stat: Stat) => (
          <li key={stat} data-hot={stat === crisis.post} data-ok={stat === crisis.post && crisis.got >= crisis.need}>
            <h2>{posts[stat].name}</h2>
            <small>{STAT_NAMES[stat]}</small>
            {view.players.filter((p) => p.post === stat).map((p) => (
              <p key={p.id}>
                <span>{p.name}</span>
                {p.stars === null ? <em>…</em> : <Stars n={p.stars} />}
              </p>
            ))}
          </li>
        ))}
      </ul>
      <p className="idle">{idle.length ? `Выбирают пост: ${idle.map((p) => p.name).join(", ")}` : "Все на местах"}</p>
    </div>
  );
}

const Collapses = ({ view }: { view: PublicView }) =>
  view.collapses.length ? <p className="alarm">{view.collapses.map((x) => x.text).join(" ")} Мест в капсуле: {view.seats}.</p> : null;

function Report({ view }: { view: PublicView }) {
  const { items, spark, news, clue } = view.report!;
  const dense = items.length + (spark ? 1 : 0) + (news ? 1 : 0) > 5;
  return (
    <div className={`report ${dense ? "dense" : ""}`}>
      <h1>Утро. Что нашли</h1>
      <ul>
        {items.map((item, i) => <li key={i} style={{ "--i": i } as CSSProperties}><span>{item.text}</span><Deltas delta={item.delta} /></li>)}
        {spark && <li className="spark" style={{ "--i": items.length } as CSSProperties}><span>{spark.text}</span><Deltas delta={spark.delta} /></li>}
        {news && <li className="spark" style={{ "--i": items.length + 1 } as CSSProperties}><span><b>{news.title}.</b> {news.text}</span><Deltas delta={news.delta} /></li>}
      </ul>
      {!items.length && !spark && !news && <p className="tale">Ничего. Все спали. Так не бывает.</p>}
      {clue && <p className="fact">{clue}</p>}
      <Collapses view={view} />
    </div>
  );
}

function Tally({ view, name }: { view: PublicView; name: (id: number | null) => string }) {
  const list = view.verdict!.tally.filter((x) => x.n > 0);
  const top = Math.max(1, ...list.map((x) => x.n));
  return (
    <ul className="tally">
      {list.slice(0, 5).map((x) => (
        <li key={x.id}>
          <span>{name(x.id)}</span>
          <b style={{ width: `${(x.n / top) * 100}%` }}>{x.n}</b>
          {view.verdict!.ballots && <small>{view.verdict!.ballots.filter((b) => b.to === x.id).map((b) => name(b.from)).join(", ")}</small>}
        </li>
      ))}
    </ul>
  );
}

function Takeoff({ view, name }: { view: PublicView; name: (id: number | null) => string }) {
  const flying = view.players.filter((p) => !view.left.includes(p.id));
  const alone = view.players.length === 1;
  if (!view.left.length) {
    return (
      <>
        <h1 className="huge">{alone ? "Капсула взлетает!" : "Улетают все!"}</h1>
        <p className="tale">{alone ? "Бункер выстоял на одном человеке, изоленте и упрямстве. Место у окна ваше." : "Вы сберегли каждое кресло. Человечество начнётся заново, и начнётся, как ни странно, с вас."}</p>
      </>
    );
  }
  if (!flying.length) {
    return (
      <>
        <h1 className="huge">Капсула улетает пустой</h1>
        <p className="tale">Её разобрали на запчасти до последнего кресла. Зато в бункере теперь много удобных кресел.</p>
        {view.collapses.length > 0 && <p className="fact">Не хватило: {view.collapses.map((x) => x.text.toLowerCase()).join(", ")}.</p>}
      </>
    );
  }
  return (
    <div className="exile">
      <div>
        <h1>{flying.length > 4 ? `Остаются: ${view.left.map(name).join(", ")}` : `Летят: ${flying.map((p) => p.name).join(", ")}`}</h1>
        <p className="tale">{flying.length > 4 ? "Остальные пристёгиваются и делают вид, что им неловко." : `Остаются: ${view.left.map(name).join(", ")}. Машут, но не всем и не всей рукой.`}</p>
      </div>
      <ul className="tally">
        {view.leaving.slice(0, 12).map((x) => {
          const p = view.players.find((y) => y.id === x.id)!;
          const votes = view.verdict!.tally.find((y) => y.id === x.id)?.n ?? 0;
          return (
            <li key={x.id} data-left={view.left.includes(x.id)}>
              <span>{p.name}</span>
              <em>{votes} против{p.stash ? `, заначка −${p.stash}` : ""}, польза {p.help}</em>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Finale({ view, name }: { view: PublicView; name: (id: number | null) => string }) {
  const story = view.story!;
  if (view.step === 0) {
    const flew = story.fates.filter((x) => x.flies);
    const stayed = story.fates.filter((x) => !x.flies);
    const best = [...view.players].sort((a, b) => b.help - a.help)[0];
    return (
      <div className={`fates ${flew.length && stayed.length ? "" : "single"}`}>
        {flew.length > 0 && (
          <div>
            <h2>Кто улетел</h2>
            <ul>{flew.map((x) => <li key={x.id}><b>{name(x.id)}</b> {x.text}</li>)}</ul>
          </div>
        )}
        {stayed.length > 0 && (
          <div>
            <h2>Кто остался</h2>
            <ul>{stayed.map((x) => <li key={x.id}><b>{name(x.id)}</b> {x.text}</li>)}</ul>
          </div>
        )}
        {view.players.length > 1 && best.help > 0 && <p className="fact">Больше всех пользы: {best.name}, {many(best.help, "звезда", "звезды", "звёзд")}.</p>}
      </div>
    );
  }
  return (
    <div className="fates">
      <div>
        <h2>Кто что делал ночью</h2>
        <ul className="small">{story.nights.length ? story.nights.map((x, i) => <li key={i}>{x}</li>) : <li>Все честно спали. Верим.</li>}</ul>
      </div>
      <div>
        <h2>Как это было</h2>
        <ul className="small">{story.chronicle.map((x, i) => <li key={i}>{x}</li>)}</ul>
      </div>
    </div>
  );
}

function Tile({ player, view, onOpen }: { player: PublicPlayer; view: PublicView; onOpen: () => void }) {
  const active = ["work", "night", "council", "boarding"].includes(view.phase);
  const status = player.jailed ? "В карцере" : player.silent ? "Молчит" : player.immune ? "Под защитой" : "";
  const last = player.cards.at(-1);
  const final = player.stash !== null;
  return (
    <button type="button" className="tile" data-done={active && player.done} data-out={view.left.includes(player.id)} onClick={onOpen}>
      <span className="tile-top"><strong>{player.name}</strong>{status && <em>{status}</em>}</span>
      {final ? <span className="tile-job">Польза {player.help}, заначка {player.stash}</span> : player.cards[0] && <span className="tile-job">{player.cards[0].text}</span>}
      {last && (final || last !== player.cards[0]) && <span className="tile-last">{last.text}</span>}
    </button>
  );
}
