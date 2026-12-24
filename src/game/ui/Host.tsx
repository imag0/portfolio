"use client";

import { Maximize, Pause, Play, X } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CARD_NAMES, STAT_NAMES, STATS, type CardType, type PublicPlayer, type PublicView } from "../types";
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
      <p className="lead">Снаружи конец света. Внутри мест вдвое меньше, чем вас. Уговорите остальных, что вы нужнее.</p>
      {last && (
        <a className="big-button back-button" href={`/game/${last.code}`}>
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
            if (code.length === 5) window.location.assign(`/game/${code}`);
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
  const url = `${window.location.origin}/game/${view.code}`;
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
        <p>Наведи камеру телефона или открой {window.location.host}/game и введи код</p>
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
            <legend>Спорить в круге</legend>
            {[1, 2, 3, 5].map((n) => (
              <Choice key={n} active={view.minutes === n} onClick={() => move({ do: "settings", minutes: n })}>
                {n} мин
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
            {count ? `Начать: мест будет ${view.places}` : "Ждём хоть кого-нибудь"}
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

/** Показывает свежие объявления по одному. При обновлении страницы старое не повторяет. */
function useSpotlight(feed: FeedItem[], hold: number, revealing: boolean): FeedItem | null {
  const seen = useRef<number | null>(null);
  const queue = useRef<FeedItem[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [current, setCurrent] = useState<FeedItem | null>(null);

  const stepRef = useRef<() => void>(() => {});
  const step = useCallback(() => {
    // обычные открытия показываем только в свою фазу: дальше их видно на карточках игроков
    if (!revealing) queue.current = queue.current.filter((x) => !x.kind.startsWith("card:"));
    const next = queue.current.shift() ?? null;
    setCurrent(next);
    timer.current = undefined;
    if (!next) return;
    play(next.kind === "ability" ? "ability" : "card");
    const time = queue.current.length > 3 ? hold * 0.6 : hold;
    timer.current = setTimeout(() => stepRef.current(), time);
  }, [hold, revealing]);
  const revealingRef = useRef(revealing);
  useEffect(() => {
    stepRef.current = step;
    revealingRef.current = revealing;
  }, [step, revealing]);

  useEffect(() => {
    const last = feed.at(-1)?.n ?? seen.current ?? 0;
    if (seen.current === null) {
      seen.current = last;
      return;
    }
    const from = seen.current;
    queue.current.push(...feed.filter((x) => x.n > from));
    seen.current = Math.max(from, last);
    if (queue.current.length && !timer.current) timer.current = setTimeout(() => stepRef.current(), revealingRef.current ? 0 : 1100);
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
    const { phase, step, story } = view;
    if (phase === "catastrophe") play("siren");
    else if (phase === "bunker") play("door");
    else if (phase === "event") play("event");
    else if (phase === "vote" || phase === "revote" || phase === "ghost") play("vote");
    else if (phase === "tie") play("tie");
    else if (phase === "lot") play("lot");
    else if (phase === "exile") play("exile");
    else if (phase === "finale" && step === 0) play("door");
    else if (phase === "finale" && step === 3) play(story?.verdict.kind === "triumph" || story?.verdict.kind === "ok" ? "win" : "lose");
    else play("tap");
  }, [mark, view]);
  const timed = ["reveal", "discuss", "vote", "revote", "defend", "pick", "ghost"].includes(view.phase) && !view.paused;
  useEffect(() => {
    if (timed && left !== null && left > 0 && left <= 5) play("tick");
  }, [timed, left]);
}

function nextLabel(view: PublicView): string {
  switch (view.phase) {
    case "bunker":
      return "Начать первый круг";
    case "reveal":
      return "Не ждать остальных";
    case "event":
      return "Обсудить";
    case "discuss":
      return view.round === 1 ? "Ко второму кругу" : "Голосовать";
    case "vote":
    case "revote":
    case "ghost":
      return "Закрыть голосование";
    case "exile":
      return view.players.filter((p) => p.alive).length <= view.places ? "Закрыть дверь" : "Следующий круг";
    case "finale":
      return ["День первый", "Месяц первый", "Чем всё кончилось", "Кто где теперь", ""][view.step];
    default:
      return "Дальше";
  }
}

function Table({ view, offset, move, leave }: { view: PublicView; offset: number; move: Move; leave: () => void }) {
  const left = useSecondsLeft(view, offset);
  const spot = useSpotlight(view.feed, view.phase === "reveal" ? 2600 : 4200, view.phase === "reveal");
  const [opened, setOpened] = useState<number | null>(null);
  usePhaseSounds(view, left);

  const name = (id: number | null) => view.players.find((p) => p.id === id)?.name ?? "";
  const story = ["catastrophe", "bunker", "finale"].includes(view.phase);
  const showTimer = left !== null && !["catastrophe", "bunker", "tie", "lot", "exile", "event"].includes(view.phase);
  const person = view.players.find((p) => p.id === opened);
  const overlay = spot && (view.phase === "reveal" ? spot.kind === "ability" : !spot.kind.startsWith("card:")) ? spot : null;

  return (
    <main className={`host board ${story ? "story" : ""} ${view.players.length > 6 ? "crowded" : ""}`} data-phase={view.phase} onPointerDown={unlock}>
      <header className="bar">
        <Sign className="sign" />
        <strong>Бункер</strong>
        {view.round > 0 && view.phase !== "finale" && <span>Круг {view.round} из {view.rounds}</span>}
        {view.phase !== "finale" && <span>Мест {view.places}, претендентов {view.players.filter((p) => p.alive).length}</span>}
        <i />
        <span className="bar-code">Код {view.code}</span>
        {view.phase !== "finale" && (
          <button type="button" className="icon-button" aria-label={view.paused ? "Продолжить" : "Пауза"} onClick={() => move({ do: "pause", on: !view.paused })}>
            {view.paused ? <Play /> : <Pause />}
          </button>
        )}
        <MuteButton />
        <FullscreenButton />
      </header>

      <section className="wall">
        <div className="stage" key={`${view.key}`}>
          <Stage view={view} name={name} spot={spot} left={left} />
        </div>
        <aside className="side">
          {showTimer && (
            <div className={`timer ${left! <= 10 ? "hurry" : ""}`} role="timer">
              {clock(left!)}
            </div>
          )}
          {view.phase === "finale" && view.step === 4 ? (
            <>
              <button type="button" className="big-button" onClick={() => move({ do: "again" })}>Ещё партию</button>
              <button type="button" className="quiet-button" onClick={leave}>Закрыть комнату</button>
            </>
          ) : (
            view.phase !== "lot" && (
              <button type="button" className="big-button" onClick={() => move({ do: "next", key: view.key })}>
                {nextLabel(view)}
              </button>
            )
          )}
        </aside>
      </section>

      {!story && (
        <section className="panel" style={{ "--cols": view.players.length <= 6 ? view.players.length : Math.ceil(view.players.length / 2) } as CSSProperties}>
          {view.players.map((p) => (
            <Tile key={p.id} player={p} view={view} onOpen={() => { play("tap"); setOpened(p.id); }} />
          ))}
        </section>
      )}

      {overlay && <Announcement item={overlay} name={name} />}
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
      {person && !story && (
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

const typeOf = (item: FeedItem) => item.kind.split(":")[1] as CardType;

function Announcement({ item, name }: { item: FeedItem; name: (id: number | null) => string }) {
  if (item.kind === "ability") {
    const [title, target, effect] = item.text.split("|");
    return (
      <div className="announce ability" key={item.n}>
        <span>{name(item.who)} применяет способность{target ? `, цель: ${target}` : ""}</span>
        <strong>{title}</strong>
        <p>{effect}</p>
      </div>
    );
  }
  return (
    <div className="announce" key={item.n}>
      <span>{name(item.who)}: {CARD_NAMES[typeOf(item)].toLowerCase()}</span>
      <strong>{item.text}</strong>
    </div>
  );
}

function Deltas({ delta }: { delta: Partial<Record<(typeof STATS)[number], number>> }) {
  return (
    <ul className="deltas">
      {STATS.filter((s) => delta[s]).map((s) => (
        <li key={s} className={delta[s]! > 0 ? "plus" : "minus"}>
          {STAT_NAMES[s]} {delta[s]! > 0 ? "+" : "−"}{Math.abs(delta[s]!)}
        </li>
      ))}
    </ul>
  );
}

function Stage({ view, name, spot, left }: { view: PublicView; name: (id: number | null) => string; spot: FeedItem | null; left: number | null }) {
  const voters = view.players.filter((p) => p.done).length;
  switch (view.phase) {
    case "catastrophe":
      return (
        <>
          <h1 className={`huge ${view.catastrophe!.title.length > 24 ? "wordy" : ""}`}>{view.catastrophe!.title}</h1>
          <p className="tale">{view.catastrophe!.text}</p>
          <p className="fact">Сидеть под землёй придётся {monthsLabel(view.months)}.</p>
        </>
      );
    case "bunker":
      return (
        <>
          <h1>Мест {view.places}. Вас {view.players.length}.</h1>
          <p className="tale">{view.bunker}</p>
          <h2>Что есть внутри</h2>
          <ul className="supplies">
            {view.supplies.map((text) => <li key={text}>{text}</li>)}
          </ul>
          <p className="fact">Свои карты уже на телефонах. Никому не показывайте.</p>
        </>
      );
    case "reveal":
      if (spot && spot.kind !== "ability") {
        return (
          <div className="spot" key={spot.n}>
            <span>{name(spot.who)}: {CARD_NAMES[typeOf(spot)].toLowerCase()}</span>
            <strong>{spot.text}</strong>
          </div>
        );
      }
      return (
        <>
          <h1>{view.round === 1 ? "Кто вы по профессии?" : "Откройте по одной карте"}</h1>
          <p className="tale">
            {view.round === 1 ? "В первом круге все открывают профессию. Никого не выгоняем, просто знакомимся." : "Выберите на телефоне, что показать. Остальное придержите: пригодится для торга."}
          </p>
        </>
      );
    case "pick":
      return (
        <>
          <h1>Снаружи выбирают вам событие</h1>
          <p className="tale">Те, кого вы выгнали, голосуют за то, что случится в бункере. Надеемся, расстались вы хорошо.</p>
        </>
      );
    case "event":
      return (
        <>
          <h1 className={`huge ${view.event!.title.length > 24 ? "wordy" : ""}`}>{view.event!.title}</h1>
          <p className="tale">{view.event!.text}</p>
          {view.event!.cancelled ? <p className="fact">Обошлось: кто-то применил способность, и бункер не пострадал.</p> : <Deltas delta={view.event!.delta} />}
          {view.event!.note && <p className="fact">{view.event!.note}</p>}
        </>
      );
    case "discuss":
      return (
        <>
          <h1>{view.round === 1 ? "Знакомьтесь и присматривайтесь" : "Кто здесь лишний?"}</h1>
          <p className="tale">
            {view.round === 1 ? "Расскажите, чем вы полезны бункеру. Врать можно, карты всё равно откроются." : "Спорьте вслух. Потом тайное голосование, и один человек уйдёт. Нажмите на игрока, чтобы увидеть его карты целиком."}
          </p>
          {view.event && <p className="fact">{view.event.title}. {view.event.note}</p>}
        </>
      );
    case "vote":
      return (
        <>
          <h1 className="huge">Голосуем</h1>
          <p className="tale">Тайно, на телефонах. Кто останется снаружи?</p>
          <p className="fact">Голосов подано: {voters}</p>
        </>
      );
    case "tie":
      return (
        <>
          <h1 className="huge">Ничья!</h1>
          <p className="tale">Поровну голосов: {view.tied.map(name).join(", ")}. {view.tied.length > 4 ? "Сразу второй тур, только между ними." : "Каждому 30 секунд на оправдание, потом второй тур."}</p>
        </>
      );
    case "defend":
      return (
        <>
          <p className="fact">Почему спасти надо именно этого человека?</p>
          <h1 className="huge">{name(view.speaker)}</h1>
          <p className="tale">Остальные молчат и делают лица.</p>
        </>
      );
    case "revote":
      return (
        <>
          <h1 className="huge">Второй тур</h1>
          <p className="tale">Выбираем только из них: {view.tied.map(name).join(", ")}.</p>
          <p className="fact">Голосов подано: {voters}</p>
        </>
      );
    case "ghost":
      return (
        <>
          <h1>Опять ничья. Решают выбывшие</h1>
          <p className="tale">Они снаружи, им холодно, и они всё помнят. На кону: {view.tied.map(name).join(", ")}.</p>
        </>
      );
    case "lot":
      return (
        <>
          <p className="fact">Договориться не вышло. Тянем жребий.</p>
          <LotWheel names={view.tied.map(name)} left={left} />
        </>
      );
    case "exile":
      return <Exile view={view} name={name} />;
    case "finale":
      return <Finale view={view} name={name} />;
    default:
      return null;
  }
}

function LotWheel({ names, left }: { names: string[]; left: number | null }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setI((x) => x + 1), (left ?? 0) > 3 ? 110 : 320);
    return () => clearInterval(timer);
  }, [left]);
  return <h1 className="huge">{names[i % names.length]}</h1>;
}

function Exile({ view, name }: { view: PublicView; name: (id: number | null) => string }) {
  const top = Math.max(1, ...view.tally.map((x) => x.n));
  const how = {
    vote: "Бункер проголосовал.",
    ghost: "Так решили те, кто уже снаружи.",
    lot: "Так решил жребий. Жребию не стыдно.",
  }[view.out!.how];
  return (
    <div className="exile">
      <div>
        <h1 className="huge">{name(view.out!.id)}</h1>
        <p className="tale">За дверь. {how} Теперь события вам выбирают оттуда.</p>
      </div>
      <ul className="tally">
        {view.tally.filter((x) => x.n > 0).slice(0, 6).map((x) => (
          <li key={x.id}>
            <span>{name(x.id)}</span>
            <b style={{ width: `${(x.n / top) * 100}%` }}>{x.n}</b>
            {view.ballots && <small>{view.ballots.filter((b) => b.to === x.id).map((b) => name(b.from)).join(", ")}</small>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Finale({ view, name }: { view: PublicView; name: (id: number | null) => string }) {
  const story = view.story!;
  if (view.step === 0) {
    const inside = view.players.filter((p) => p.alive);
    return (
      <>
        <h1>Дверь закрыта. Вот что они скрывали</h1>
        <ul className="secrets" style={{ "--cols": Math.min(3, inside.length) } as CSSProperties}>
          {inside.map((p) => (
            <li key={p.id}>
              <h2>{p.name}</h2>
              <p>{p.cards.find((c) => c.type === "secret")!.text}</p>
              <p className="minor">{p.cards.find((c) => c.type === "profession")!.text}</p>
            </li>
          ))}
        </ul>
        <span className="doors" aria-hidden="true"><i /><i /></span>
      </>
    );
  }
  if (view.step === 1 || view.step === 2) {
    return (
      <>
        <h1>{view.step === 1 ? "День первый" : "Месяц первый"}</h1>
        <Tale lines={view.step === 1 ? story.day : story.month} />
      </>
    );
  }
  if (view.step === 3) {
    return (
      <div className="ending" data-kind={story.verdict.kind}>
        <div>
          <h1 className="huge">{story.verdict.title}</h1>
          <p className="fact">{story.verdict.text}</p>
          <Tale lines={story.end} />
        </div>
        <ul className="bars">
          {story.bars.map((bar) => (
            <li key={bar.stat} className={bar.value >= 0 ? "plus" : "minus"}>
              <h3>{STAT_NAMES[bar.stat]} <b>{bar.value > 0 ? `+${bar.value}` : bar.value < 0 ? `−${-bar.value}` : 0}</b></h3>
              {bar.why.map((why, i) => <p key={i}>{why}</p>)}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div className="fates">
      <div>
        <h2>Кто был внутри</h2>
        <ul>
          {story.fates.map((fate) => (
            <li key={fate.id} className={fate.alive ? "" : "dead"}><b>{name(fate.id)}{fate.alive ? "" : ", посмертно"}</b> {fate.text}</li>
          ))}
        </ul>
      </div>
      <div>
        <h2>Кого не пустили</h2>
        <ul>
          {story.outside.map((fate) => <li key={fate.id}><b>{name(fate.id)}</b> {fate.text}</li>)}
        </ul>
      </div>
    </div>
  );
}

function Tale({ lines }: { lines: string[] }) {
  return (
    <div className={`lines ${lines.length > 5 ? "long" : ""}`}>
      {lines.map((line, i) => <p key={i} style={{ "--i": i } as CSSProperties}>{line}</p>)}
    </div>
  );
}

function Tile({ player, view, onOpen }: { player: PublicPlayer; view: PublicView; onOpen: () => void }) {
  const profession = player.cards.find((c) => c.type === "profession");
  const last = player.cards.at(-1);
  const waiting = ["reveal", "vote", "revote"].includes(view.phase) && player.alive;
  const status = !player.alive
    ? "Снаружи"
    : player.immune
      ? "Под защитой"
      : player.silent
        ? "Молчит"
        : waiting && player.done
          ? view.phase === "reveal" ? "Открыто" : "Голос есть"
          : waiting
            ? "Думает"
            : "";
  return (
    <button type="button" className="tile" data-out={!player.alive} data-done={waiting && player.done} data-tied={view.tied.includes(player.id)} onClick={onOpen}>
      <span className="tile-top"><strong>{player.name}</strong>{status && <em data-minor={waiting && !player.immune}>{status}</em>}</span>
      {profession && <span className="tile-job">{profession.text}</span>}
      {last && last !== profession && <span className="tile-last">{last.text}</span>}
    </button>
  );
}

function monthsLabel(n: number) {
  return n % 12 === 0 ? many(n / 12, "год", "года", "лет") : many(n, "месяц", "месяца", "месяцев");
}
