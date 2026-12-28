"use client";

import { CircleHelp, Map as MapIcon, Music, Save as SaveIcon, Undo2, X } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { CELLS, DISTRICTS, boardOf } from "../board";
import { COLORS } from "../content";
import type { MapStyle } from "../hill";
import type { Stage } from "../scene/stage";
import type { Log } from "../types";
import type { PublicPlayer, PublicView } from "../view";
import { captionFor, sceneText, soundFor } from "./captions";
import { Districts, FullButton, MuteButton, goFull, Piece, Stamps, money, useSeconds, useWakeLock } from "./common";
import { Sum } from "./Money";
import { messageFor, openGame, savedStyle, saveStyle, useHost, useMounted, type HostMove } from "./net";
import { HURRY } from "./Letters";
import { aboutGame, dropGame, offered, type HostSeat, type Save } from "./saves";
import { toggleMusic, useMusic, useMusicOff } from "./music";
import { play, unlock } from "./sound";

type Move = (move: HostMove) => void;

export function Tablet() {
  const mounted = useMounted();
  // сохранили партию: стол собирается заново, а полный экран остаётся
  const [visit, setVisit] = useState(0);
  return mounted ? <Table key={visit} fromGame={visit > 0} onExit={() => setVisit((x) => x + 1)} /> : <main className="tablet" />;
}

function Table({ fromGame, onExit }: { fromGame: boolean; onExit: () => void }) {
  const [saves, setSaves] = useState<Save[]>(offered);
  const [exiting, setExiting] = useState(false);
  const [seat, setSeat] = useState<HostSeat | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { view, error, asleep, offset, poke, move } = useHost(seat);
  useWakeLock();
  useMusic(!!seat && !asleep && !view?.parked);

  const [shown, setShown] = useState<PublicView | null>(null);
  const [log, setLog] = useState<Log | null>(null);
  const [broken, setBroken] = useState(false);
  const [liked, setLiked] = useState<MapStyle>(savedStyle);
  // в партии карта общая с телефонами, до партии та, что выбрали на планшете
  const style = view?.style ?? liked;
  const drawn = useRef(style);
  const canvas = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const latest = useRef<PublicView | null>(null);

  useEffect(() => {
    let stopped = false;
    let made: Stage | null = null;
    void (async () => {
      const family = getComputedStyle(document.documentElement).getPropertyValue("--font-sofia").trim() || "sans-serif";
      try {
        await Promise.all([document.fonts.load(`900 40px ${family}`, "ЖЯ"), document.fonts.load(`900 40px ${family}`, "A1$")]);
      } catch {}
      const { Stage: Engine } = await import("../scene/stage");
      if (stopped || !canvas.current) return;
      try {
        made = new Engine(
          canvas.current,
          family,
          {
            onLog: (next) => {
              setLog(next);
              const sound = next && soundFor(next);
              if (sound) play(sound);
            },
            onSettled: () => setShown(latest.current),
            onStep: (piece) => play(`${piece}-step`),
            onVoice: (piece, mood) => play(`${piece}-${mood}`),
          },
          new URLSearchParams(location.search).has("hq"),
          drawn.current,
        );
      } catch {
        setBroken(true);
        return;
      }
      stage.current = made;
      if (new URLSearchParams(location.search).has("test")) (window as unknown as { stage: Stage }).stage = made;
      if (latest.current) made.setView(latest.current);
    })();
    return () => {
      stopped = true;
      made?.destroy();
      stage.current = null;
    };
  }, []);

  useEffect(() => {
    drawn.current = style;
    stage.current?.setStyle(style);
  }, [style]);
  const draw = (next: MapStyle) => {
    play("tap");
    saveStyle(next);
    setLiked(next);
    if (view) move({ do: "map", style: next });
  };

  useEffect(() => stage.current?.setAsleep(asleep), [asleep]);
  useEffect(() => {
    if (!view) return;
    latest.current = view;
    stage.current?.setView(view);
  }, [view]);

  const begin = async () => {
    unlock();
    void goFull();
    play("tap");
    setBusy(true);
    setFailure(null);
    const result = await openGame(liked);
    setBusy(false);
    if ("error" in result) return setFailure(messageFor(result.error));
    setSeat(result.seat);
  };
  const resume = (save: Save) => {
    unlock();
    void goFull();
    play("tap");
    setSeat({ code: save.code, token: save.token });
  };
  const forget = (code: string) => {
    dropGame(code);
    setSaves(offered());
  };
  const leave = () => {
    if (seat) dropGame(seat.code);
    location.reload();
  };
  const save = () => {
    play("tap");
    setExiting(true);
    move({ do: "save" });
  };
  const parked = !!view?.parked;
  const exit = useRef(onExit);
  useEffect(() => {
    exit.current = onExit;
  });
  // партия и так записана после каждого хода: если связь пропала, ждать подтверждения вечно незачем
  useEffect(() => {
    if (!exiting) return;
    const timer = setTimeout(() => exit.current(), parked ? 0 : 6000);
    return () => clearTimeout(timer);
  }, [exiting, parked]);

  const phase = view?.phase;
  return (
    <main className="tablet" onPointerDown={unlock}>
      <div className="city" ref={canvas} />
      {broken && <p className="notice">Этот браузер не показывает 3D. Открой страницу в свежем Chrome.</p>}
      {!seat && <Title stage={stage} saves={saves} fromGame={fromGame} busy={busy} failure={failure} style={style} onStyle={draw} onNew={begin} onResume={resume} onForget={forget} />}
      {seat && !view && !error && <p className="notice">Открываю партию…</p>}
      {view && phase === "lobby" && <Lobby view={view} move={move} onStyle={draw} onLeave={leave} />}
      {view && shown && phase !== "lobby" && <Hud view={view} shown={shown} log={log} offset={offset} move={move} stage={stage} onStyle={draw} onSave={save} onLeave={leave} />}
      {exiting ? <p className="notice" role="status">Сохраняю партию…</p> : view && parked && <Welcome view={view} move={move} />}
      {(!seat || phase === "lobby") && <FullButton className="corner" />}
      {view?.claim && <Claim view={view} move={move} />}
      {error && <Trouble error={error} known={!!view} seat={seat} onExit={onExit} onLeave={leave} />}
      {asleep && (
        <button type="button" className="asleep" onClick={poke}>
          <b>Пауза</b>
          <span>Партия сохранена. Нажми, чтобы продолжить</span>
        </button>
      )}
    </main>
  );
}

const MAPS: { id: MapStyle; name: string; note: string }[] = [
  { id: "isles", name: "Острова", note: "другая доска, бета" },
  { id: "hill", name: "Склон", note: "город, новый вид" },
  { id: "ring", name: "Кольцо", note: "город, прежний вид" },
];

function MapPick({ style, onStyle }: { style: MapStyle; onStyle: (style: MapStyle) => void }) {
  return (
    <div className="map-pick" role="radiogroup" aria-label="Какая карта">
      {MAPS.map(({ id, name, note }) => (
        <button key={id} type="button" role="radio" aria-checked={style === id} onClick={() => onStyle(id)}>
          {name}
          <small>{note}</small>
        </button>
      ))}
    </div>
  );
}

function Title({ stage, saves, fromGame, busy, failure, style, onStyle, onNew, onResume, onForget }: { stage: React.RefObject<Stage | null>; saves: Save[]; fromGame: boolean; busy: boolean; failure: string | null; style: MapStyle; onStyle: (style: MapStyle) => void; onNew: () => void; onResume: (save: Save) => void; onForget: (code: string) => void }) {
  const box = useMargins(stage, true);
  const [open, setOpen] = useState(false);
  const last = saves[0];
  return (
    <>
    <section className="title-screen" ref={box}>
      <div>
        <h1>Семейное дело</h1>
        <p>{fromGame ? "Партия сохранена. Планшет и телефоны можно закрыть." : "Скупай районы, собирай дань, отмывай деньги. Победит тот, у кого больше чистых."}</p>
        <MapPick style={style} onStyle={onStyle} />
      </div>
      <div className="title-buttons">
        {last && (
          <button type="button" className="big main" onClick={() => (saves.length > 1 ? setOpen(true) : onResume(last))}>
            Продолжить
            <small>{saves.length > 1 ? `сохранённых партий: ${saves.length}` : aboutGame(last)}</small>
          </button>
        )}
        <button type="button" className={`big ${last ? "" : "main"}`} disabled={busy} onClick={onNew}>
          Новая игра
        </button>
      </div>
      {failure && <p className="failure" role="alert">{failure}</p>}
    </section>
    {open && last && <Saves saves={saves} onResume={onResume} onForget={onForget} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Какую из сохранённых партий продолжить. */
function Saves({ saves, onResume, onForget, onClose }: { saves: Save[]; onResume: (save: Save) => void; onForget: (code: string) => void; onClose: () => void }) {
  const [sure, setSure] = useState<string | null>(null);
  return (
    <div className="help" role="dialog" aria-label="Сохранённые партии">
      <div className="help-box ask">
        <button type="button" className="round-button close" aria-label="Закрыть" onClick={onClose}>
          <X />
        </button>
        <h2>Какую партию продолжим?</h2>
        <ul className="saves">
          {saves.map((s) => (
            <li key={s.code}>
              <button type="button" className="save" onClick={() => onResume(s)}>
                <span className="save-pieces">{s.players?.map((p) => <Piece key={p.color} id={p.piece} color={p.color} />)}</span>
                <b>{s.players?.length ? s.players.map((p) => p.name).join(", ") : `Партия ${s.code}`}</b>
                <small>{aboutGame(s)}</small>
              </button>
              <button type="button" className={`big danger ${sure === s.code ? "" : "small"}`} aria-label={`Удалить партию ${s.code}`} onClick={() => (sure === s.code ? onForget(s.code) : setSure(s.code))}>
                {sure === s.code ? "Точно удалить?" : <X />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Открыли отложенную партию: ждём, пока все достанут телефоны. */
function Welcome({ view, move }: { view: PublicView; move: Move }) {
  return (
    <div className="help" role="dialog" aria-label="Продолжаем партию">
      <div className="help-box ask">
        <h2>Продолжаем: круг {view.round}</h2>
        <p>Наведите камеры телефонов на код. Места и деньги остались прежними.</p>
        <Code code={view.code} />
        <button type="button" className="big main" onClick={() => move({ do: "resume" })}>
          Играем
        </button>
      </div>
    </div>
  );
}

/** Сообщает сцене, сколько места снизу занял блок, чтобы город встал в свободную часть. */
function useMargins(stage: React.RefObject<Stage | null>, on: boolean) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!on) return;
    const measure = () => {
      const bar = document.querySelector<HTMLElement>(".top");
      stage.current?.setMargins((bar?.offsetHeight ?? 10) + 8, (box.current?.offsetHeight ?? 150) + 26);
    };
    measure();
    const watch = new ResizeObserver(measure);
    if (box.current) watch.observe(box.current);
    // сцена загружается позже табличек
    const timers = [400, 1200, 3000].map((ms) => setTimeout(measure, ms));
    return () => {
      watch.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [stage, on]);
  return box;
}

const joinUrl = (code: string) => `${location.origin}/game/${code}`;

function Code({ code }: { code: string }) {
  return (
    <div className="code">
      <QRCodeCanvas value={joinUrl(code)} size={768} marginSize={3} level="M" bgColor="#ffffff" fgColor="#000000" />
      <p>
        {joinUrl(code).replace(/^https?:\/\//, "").replace(/\d+$/, "")}
        <b>{code}</b>
      </p>
    </div>
  );
}

function Lobby({ view, move, onStyle, onLeave }: { view: PublicView; move: Move; onStyle: (style: MapStyle) => void; onLeave: () => void }) {
  const people = view.players.filter((p) => !p.bot).length;
  const count = useRef(view.players.length);
  useEffect(() => {
    if (view.players.length > count.current) play("join");
    count.current = view.players.length;
  }, [view.players.length]);
  const seats = [0, 1, 2, 3].map((i) => view.players[i] ?? null);
  return (
    <section className="lobby">
      <Code code={view.code} />
      <div className="lobby-side">
        <h1>Наведи камеру телефона на код</h1>
        <ul className="seats">
          {seats.map((p, i) =>
            p ? (
              <li key={p.id} style={{ "--p": COLORS[p.color] } as React.CSSProperties}>
                <Piece id={p.piece} color={p.color} />
                <b>{p.name}</b>
                {p.bot && <small>подсадной, ходит сам</small>}
                <button type="button" className="seat-out" aria-label={`Убрать: ${p.name}`} onClick={() => move({ do: "kick", id: p.id })}>
                  <X />
                </button>
              </li>
            ) : (
              <li key={`empty${i}`} className="free">
                {i === view.players.length ? (
                  <button type="button" onClick={() => move({ do: "bot" })}>
                    Посадить подсадного
                  </button>
                ) : (
                  <span>Свободно</span>
                )}
              </li>
            ),
          )}
        </ul>
        {people > 0 ? (
          <div className="starts">
            <button type="button" className="big main" onClick={() => move({ do: "start", mode: "fast" })}>
              Быстрая партия<small>45 минут</small>
            </button>
            <button type="button" className="big" onClick={() => move({ do: "start", mode: "long" })}>
              Длинная<small>пока не надоест</small>
            </button>
          </div>
        ) : (
          <p className="hint">Нужен хотя бы один телефон. Играть можно от одного до четырёх человек.</p>
        )}
        <MapPick style={view.style} onStyle={onStyle} />
        <p className="lobby-foot">
          <button type="button" className="link" onClick={onLeave}>
            Назад
          </button>
          {people === 1 && view.players.length === 1 && <span>Соперника подсадим сами</span>}
        </p>
      </div>
    </section>
  );
}

function Hud({ view, shown, log, offset, move, stage, onStyle, onSave, onLeave }: { onSave: () => void; view: PublicView; shown: PublicView; log: Log | null; offset: number; move: Move; stage: React.RefObject<Stage | null>; onStyle: (style: MapStyle) => void; onLeave: () => void }) {
  const [help, setHelp] = useState(false);
  const calm = !log;
  // в самом начале показанного состояния ещё нет, есть только прихожая
  const seated = shown.phase === "lobby" ? view : shown;
  // всё, что зависит от хода, берём из уже показанного состояния: иначе итог мелькнёт раньше анимации
  const final = shown.phase === "final" && calm;
  const bottom = useMargins(stage, !final);
  // бросил кости и ходит, играют в казино или на скачках: карточки уезжают, низ экрана свободен
  const away = log ? AWAY.has(log.kind) : shown.scene.t === "races" || (shown.scene.t === "casino" && !["door", "game", "again"].includes(shown.scene.stage));
  useEffect(() => stage.current?.setClear(away && !final), [stage, away, final]);
  const waiting = shown.wait.ids.map((id) => shown.players.find((p) => p.id === id)!).filter(Boolean);
  const minutes = view.left === null ? null : Math.ceil(view.left / 60_000);
  return (
    <>
      <header className="top">
        <div className="corner-left">
        <div className="clock">
          <b>Круг {view.round}</b>
          <span>{view.last ? "последний круг" : minutes === null ? "длинная партия" : `ещё ${minutes} мин`}</span>
        </div>
          {shown.news && <p className="news-chip">{shown.news}</p>}
        </div>
        {!final && (
          <div className="now" aria-live="polite">
            {calm && waiting.length === 1 && (
              <>
                <Piece id={waiting[0].piece} color={waiting[0].color} />
                <b>{waiting[0].name}</b> <span>{shown.wait.text}</span>
              </>
            )}
            {calm && waiting.length > 1 && (
              <span>
                Ждём: <b>{waiting.map((p) => p.name).join(", ")}</b>
              </span>
            )}
          </div>
        )}
        <div className="tools">
          <button type="button" className="round-button" aria-label="Помощь и отмена" onClick={() => setHelp(true)}>
            <CircleHelp />
          </button>
          <FullButton />
          <MuteButton />
        </div>
      </header>

      {log ? <Banner key={log.n} log={log} view={view} /> : !final && <Waiting view={shown} offset={offset} />}
      {final && <Final stage={stage} view={shown} move={move} onLeave={onLeave} />}

      <footer className={`cards of${seated.players.length} ${final ? "gone" : ""} ${away ? "away" : ""}`} aria-hidden={away} ref={bottom}>
        {seated.players.map((p) => (
          <Card key={p.id} p={p} players={seated.players} style={view.style} active={shown.turn === p.id} onFind={() => { play("tap"); stage.current?.find(p.id); }} />
        ))}
      </footer>
      {help && <Help view={view} move={move} onStyle={onStyle} onClose={() => setHelp(false)} onSave={onSave} onLeave={onLeave} />}
    </>
  );
}

const AWAY = new Set(["roll", "triple", "toll", "move", "ride", "caught", "race", "roulette", "casino", "lift"]);

/** Карточка игрока. Нажал, и камера показывает, где он стоит. */
function Card({ p, players, style, active, onFind }: { p: PublicPlayer; players: PublicPlayer[]; style: MapStyle; active: boolean; onFind: () => void }) {
  const cell = CELLS[p.at];
  const note = p.broke ? "на мели, ищет подработку" : p.debt > 0 ? `долг ${money(p.debt)}` : "";
  return (
    <button type="button" aria-label={`Где ${p.name}? Клетка «${cell.name}»`} onClick={onFind} className={`card ${active ? "active" : ""} ${p.broke ? "broke" : ""}`} style={{ "--p": COLORS[p.color] } as React.CSSProperties}>
      <Piece id={p.piece} color={p.color} />
      <div>
        <h2>{p.name}</h2>
        <p key={p.worth} className="worth bump">{money(p.worth)}</p>
      </div>
      <Districts pid={p.id} players={players} style={style} />
      {note && <p className="card-note">{note}</p>}
      <p className="card-place" style={{ "--c": cell.district >= 0 ? DISTRICTS[cell.district].color : "#ffd23e" } as React.CSSProperties}>
        <i aria-hidden="true" />
        <span>{cell.sign ? cell.name.replace(/^.*«(.+)».*$/, "$1") : cell.name}</span>
        <Stamps n={p.stamps} />
      </p>
    </button>
  );
}

function Banner({ log, view }: { log: Log; view: PublicView }) {
  const caption = captionFor(log, view);
  if (!caption) return null;
  const delay = `${((caption.after ?? 0) * log.ms) / 1000}s`;
  if (caption.paper)
    return (
      <div className={`paper ${caption.tone ?? ""}`}>
        <h2>{caption.title}</h2>
        <p>{caption.sub}</p>
        {caption.badge && <b className="news-chip">{caption.badge}</b>}
      </div>
    );
  return (
    <div className={`banner ${caption.tone ?? ""} is-${log.kind}`} style={{ animationDelay: delay }}>
      {caption.amount && <strong>{caption.amount}</strong>}
      <h2>{caption.title}</h2>
      {caption.sub && <p>{caption.sub}</p>}
    </div>
  );
}

function Waiting({ view, offset }: { view: PublicView; offset: number }) {
  const text = sceneText(view);
  const seconds = useSeconds(text?.until || undefined, offset);
  if (!text) return null;
  return (
    <div className="banner calm">
      <h2>{text.title}</h2>
      {text.sub && <p>{text.sub}</p>}
      {seconds !== null && seconds <= HURRY && <em>{seconds}</em>}
    </div>
  );
}

function Final({ stage, view, move, onLeave }: { stage: React.RefObject<Stage | null>; view: PublicView; move: Move; onLeave: () => void }) {
  const result = view.result!;
  const who = (id: number | null) => view.players.find((p) => p.id === id);
  const box = useMargins(stage, true);
  return (
    <section className="final" ref={box}>
      <h1>{who(result.ranking[0].pid)?.name} возглавляет Семью</h1>
      <ol className="ranking">
        {result.ranking.map((r) => {
          const p = who(r.pid)!;
          return (
            <li key={r.pid} style={{ "--p": COLORS[p.color] } as React.CSSProperties}>
              <Piece id={p.piece} color={p.color} />
              <h2>{p.name}</h2>
              <Sum value={r.worth} from={0} />
              <p>
                чистыми {money(r.clean)}, имущество {money(r.property)}
                {r.debt > 0 && `, долг ${money(r.debt)}`}
              </p>
              <p className="stash">{r.dirty ? `в заначке осталось ${money(r.dirty)}` : "заначка пуста"}</p>
            </li>
          );
        })}
      </ol>
      <ul className="awards">
        {result.awards.map((a) => (
          <li key={a.title}>
            <h3>{a.title}</h3>
            {a.pid !== null && <b>{who(a.pid)?.name}</b>}
            <p>{a.text}</p>
          </li>
        ))}
        <li className="final-buttons">
          <button type="button" className="big main" onClick={() => move({ do: "again" })}>
            Ещё партию
          </button>
          <button type="button" className="big" onClick={onLeave}>
            На главную
          </button>
        </li>
      </ul>
    </section>
  );
}

function Help({ view, move, onStyle, onClose, onSave, onLeave }: { onSave: () => void; view: PublicView; move: Move; onStyle: (style: MapStyle) => void; onClose: () => void; onLeave: () => void }) {
  // посреди партии меняется только вид города, доска остаётся
  const other = MAPS.find((m) => m.id !== view.style && boardOf({ style: m.id }) === boardOf(view));
  const [sure, setSure] = useState(false);
  const [drop, setDrop] = useState(false);
  const silent = useMusicOff();
  const waiting = view.wait.ids.map((id) => view.players.find((p) => p.id === id)!).filter((p) => p && !p.bot);
  const go = (action: HostMove) => {
    move(action);
    onClose();
  };
  return (
    <div className="help" role="dialog" aria-label="Помощь">
      <div className="help-box">
        <button type="button" className="round-button close" aria-label="Закрыть" onClick={onClose}>
          <X />
        </button>
        <div className="help-list">
          <h2>Помощь</h2>
          {view.phase === "play" && (
            <button type="button" className="big main" onClick={() => { onSave(); onClose(); }}>
              <SaveIcon /> Сохранить и выйти<small>доиграете, когда захотите</small>
            </button>
          )}
          {view.undo && (
            <button type="button" className="big" onClick={() => go({ do: "undo" })}>
              <Undo2 /> Отменить ошибку<small>ход начнётся заново</small>
            </button>
          )}
          {waiting.map((p) => (
            <button key={p.id} type="button" className="big" onClick={() => go({ do: "decide", id: p.id })}>
              Решить за игрока: {p.name}<small>если отошёл или сел телефон</small>
            </button>
          ))}
          {other && (
            <button
              type="button"
              className="big"
              onClick={() => {
                onStyle(other.id);
                onClose();
              }}
            >
              <MapIcon /> {other.name}
              <small>{other.note}. Партия не изменится</small>
            </button>
          )}
          <button type="button" className="big" aria-pressed={!silent} onClick={toggleMusic}>
            <Music /> {silent ? "Включить музыку" : "Выключить музыку"}<small>остальные звуки не изменятся</small>
          </button>
          {view.phase === "play" && (
            <button type="button" className="big danger" onClick={() => (sure ? go({ do: "finish" }) : setSure(true))}>
              {sure ? "Точно закончить?" : "Закончить партию"}
              <small>{sure ? "Нажми ещё раз, и подведём итоги" : "посчитаем деньги и наградим"}</small>
            </button>
          )}
          <button type="button" className="link" onClick={() => (drop ? onLeave() : setDrop(true))}>
            {drop ? "Точно удалить? Вернуть её будет нельзя" : "Удалить эту партию"}
          </button>
        </div>
        <div className="help-code">
          <Code code={view.code} />
          <p>Другой телефон? Наведи камеру и выбери себя.</p>
        </div>
      </div>
    </div>
  );
}

function Claim({ view, move }: { view: PublicView; move: Move }) {
  const claim = view.claim!;
  const p = view.players.find((x) => x.id === claim.id);
  useEffect(() => play("yours"), []);
  return (
    <div className="help" role="alertdialog" aria-label="Другой телефон">
      <div className="help-box ask">
        {p && <Piece id={p.piece} color={p.color} />}
        <h2>Новый телефон говорит, что он {p?.name}. Пустить?</h2>
        <p>Старый телефон отключится.</p>
        <div className="title-buttons">
          <button type="button" className="big main" onClick={() => move({ do: "claim", c: claim.c, ok: true })}>
            Пустить
          </button>
          <button type="button" className="big" onClick={() => move({ do: "claim", c: claim.c, ok: false })}>
            Нет
          </button>
        </div>
      </div>
    </div>
  );
}

function Trouble({ error, known, seat, onExit, onLeave }: { onExit: () => void; error: string; known: boolean; seat: HostSeat | null; onLeave: () => void }) {
  if (error === "room")
    return (
      <div className="help">
        <div className="help-box ask">
          <h2>Собираю партию из копии</h2>
          <p>Копия на планшете под замком, ключ у игроков. Пусть кто-нибудь откроет игру на своём телефоне.</p>
          {seat && <Code code={seat.code} />}
          <button type="button" className="big" onClick={onExit}>
            На главную
          </button>
          <button type="button" className="link" onClick={onLeave}>
            Не ждать и удалить эту партию
          </button>
        </div>
      </div>
    );
  if (error === "moved" || error === "host")
    return (
      <div className="help">
        <div className="help-box ask">
          <h2>Партия открыта в другом окне</h2>
          <button type="button" className="big main" onClick={() => location.reload()}>
            Забрать сюда
          </button>
        </div>
      </div>
    );
  return known ? <p className="notice" role="status">{messageFor(error)}</p> : <p className="notice">{messageFor(error)}</p>;
}
