"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { jokes, jokesAdult, visitors } from "../content/minigames";
import type { Mode, Stat } from "../types";
import { play } from "./sound";

/** Десять мини-игр, по две на пост. Каждая длится 8–15 секунд и даёт от 0 до 3 звёзд. */

type Done = (stars: number) => void;
type GameProps = { day: number; mode: Mode; onDone: Done };

const starsFor = (ratio: number) => (ratio >= 0.8 ? 3 : ratio >= 0.55 ? 2 : ratio >= 0.3 ? 1 : 0);
const random = (n: number) => Math.floor(Math.random() * n);
const shuffled = <T,>(list: T[]) => {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};
const good = () => {
  play("tap");
  try {
    navigator.vibrate?.(15);
  } catch {}
};
const bad = () => {
  play("miss");
  try {
    navigator.vibrate?.([40, 30, 40]);
  } catch {}
};

const GAMES: Record<Stat, { title: string; how: string; Game: (props: GameProps) => React.ReactNode }[]> = {
  f: [
    { title: "Лови еду", how: "Жми на еду. Ботинки, крыс и носки не трогай.", Game: Catch },
    { title: "Раздели тушёнку", how: "Жми, когда нож над зелёной зоной. Четыре попытки.", Game: Slice },
  ],
  h: [
    { title: "Поймай пульс", how: "Жми на круг, когда кольцо сжалось до него.", Game: Pulse },
    { title: "Найди лишнее", how: "Одна картинка не такая. Найди её пять раз.", Game: Odd },
  ],
  t: [
    { title: "Соедини провода", how: "Запомни порядок и повтори.", Game: Wires },
    { title: "Крути динамо", how: "Жми часто, но держи стрелку в зелёной зоне.", Game: Dynamo },
  ],
  o: [
    { title: "Кто там?", how: "Людей пускай. Всё остальное не пускай.", Game: Gate },
    { title: "Кто-то в темноте", how: "Води пальцем: это фонарик. Нажми на каждого, кого найдёшь.", Game: Torch },
  ],
  m: [
    { title: "Сыграй на баяне", how: "Жми на нижнюю чёрную клавишу. Быстро.", Game: Tiles },
    { title: "Расскажи анекдот", how: "Жми на куски шутки по порядку.", Game: Joke },
  ],
};

export function MiniGame({ post, day, mode, onDone }: { post: Stat; day: number; mode: Mode; onDone: Done }) {
  const [chosen] = useState(() => random(2));
  const [count, setCount] = useState(3);
  const { title, how, Game } = GAMES[post][chosen];
  const finished = useRef(false);
  useEffect(() => {
    if (!count) return;
    play("tick");
    const timer = setTimeout(() => setCount((n) => n - 1), 850);
    return () => clearTimeout(timer);
  }, [count]);
  const finish = useCallback(
    (stars: number) => {
      if (finished.current) return;
      finished.current = true;
      onDone(stars);
    },
    [onDone],
  );
  return (
    <div className="mini" role="dialog" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <p>{how}</p>
      </header>
      {count ? <strong className="count" key={count}>{count}</strong> : <Game day={day} mode={mode} onDone={finish} />}
    </div>
  );
}

/** Полоска времени; по истечении вызывает end. */
function TimeBar({ seconds, end }: { seconds: number; end: () => void }) {
  const last = useRef(end);
  useEffect(() => {
    last.current = end;
  });
  useEffect(() => {
    const timer = setTimeout(() => last.current(), seconds * 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  return <i className="time-bar" style={{ animationDuration: `${seconds}s` } as CSSProperties} />;
}

function useFrame(run: (dt: number, time: number) => void) {
  const ref = useRef(run);
  useEffect(() => {
    ref.current = run;
  });
  useEffect(() => {
    let id = 0;
    let before = performance.now();
    const start = before;
    const step = (now: number) => {
      ref.current(Math.min(0.05, (now - before) / 1000), (now - start) / 1000);
      before = now;
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, []);
}

// ---------- Кухня ----------

const FOOD = ["🥫", "🍞", "🧀", "🥕", "🍎", "🥔", "🍗", "🥒"];
const TRASH = ["👞", "🐀", "🧦", "🧨"];

function Catch({ day, onDone }: GameProps) {
  const [cells, setCells] = useState<({ icon: string; food: boolean; n: number } | null)[]>(() => Array(9).fill(null));
  const [score, setScore] = useState(0);
  const shown = useRef(0);
  const points = useRef(0);
  useEffect(() => {
    const speed = Math.max(420, 640 - day * 30);
    const timers: ReturnType<typeof setTimeout>[] = [];
    let n = 0;
    const spawn = setInterval(() => {
      const food = Math.random() < 0.68;
      const item = { icon: food ? FOOD[random(FOOD.length)] : TRASH[random(TRASH.length)], food, n: ++n };
      if (food) shown.current++;
      setCells((old) => {
        const free = old.flatMap((x, i) => (x ? [] : [i]));
        if (!free.length) return old;
        const at = free[random(free.length)];
        return old.map((x, i) => (i === at ? item : x));
      });
      timers.push(setTimeout(() => setCells((old) => old.map((x) => (x?.n === item.n ? null : x))), speed * 2.1));
    }, speed);
    return () => {
      clearInterval(spawn);
      timers.forEach(clearTimeout);
    };
  }, [day]);
  const hit = (i: number) => {
    const item = cells[i];
    if (!item) return;
    points.current += item.food ? 1 : -1;
    setScore(points.current);
    (item.food ? good : bad)();
    setCells((old) => old.map((x, at) => (at === i ? null : x)));
  };
  return (
    <>
      <TimeBar seconds={10} end={() => onDone(starsFor(points.current / Math.max(1, shown.current - 2)))} />
      <p className="score">Поймано: {score}</p>
      <div className="holes">
        {cells.map((item, i) => (
          <button type="button" key={i} aria-label={item ? (item.food ? "еда" : "не еда") : "пусто"} onPointerDown={() => hit(i)}>
            {item && <span key={item.n}>{item.icon}</span>}
          </button>
        ))}
      </div>
    </>
  );
}

function Slice({ day, onDone }: GameProps) {
  const [round, setRound] = useState(0);
  const [hits, setHits] = useState<boolean[]>([]);
  const [zone, setZone] = useState(() => 15 + random(55));
  const width = Math.max(9, 24 - round * 4 - day);
  const knife = useRef<HTMLElement>(null);
  const at = useRef(0);
  useFrame((_, time) => {
    const phase = (time * (0.55 + round * 0.12 + day * 0.03)) % 2;
    at.current = (phase < 1 ? phase : 2 - phase) * 100;
    if (knife.current) knife.current.style.left = `${at.current}%`;
  });
  const cut = () => {
    if (hits.length > 3) return;
    const ok = at.current >= zone - 1.5 && at.current <= zone + width + 1.5;
    (ok ? good : bad)();
    const next = [...hits, ok];
    setHits(next);
    if (next.length === 4) return void setTimeout(() => onDone(starsFor(next.filter(Boolean).length / 4)), 450);
    setRound(next.length);
    setZone(10 + random(60));
  };
  return (
    <>
      <TimeBar seconds={15} end={() => onDone(starsFor(hits.filter(Boolean).length / 4))} />
      <div className="slice">
        <i className="zone" style={{ left: `${zone}%`, width: `${width}%` }} />
        <b ref={knife} />
      </div>
      <p className="score">{[0, 1, 2, 3].map((i) => (hits[i] === undefined ? "○" : hits[i] ? "●" : "✕")).join(" ")}</p>
      <button type="button" className="slam" onPointerDown={cut}>Режь!</button>
    </>
  );
}

// ---------- Медпункт ----------

function Pulse({ day, onDone }: GameProps) {
  const total = 8;
  const beat = Math.max(0.8, 1.25 - day * 0.06);
  const ring = useRef<HTMLElement>(null);
  const time = useRef(0);
  const taken = useRef<number[]>([]);
  const [marks, setMarks] = useState<boolean[]>([]);
  const score = useRef(0);
  useFrame((_, t) => {
    time.current = t;
    const phase = (t % beat) / beat;
    if (ring.current) ring.current.style.transform = `scale(${2.6 - 1.6 * phase})`;
    if (t > beat * total + 0.25) onDone(starsFor(score.current / total));
  });
  const tap = () => {
    // ближайший удар: кольцо касается круга ровно в конце каждого такта
    const nearest = Math.round(time.current / beat);
    if (nearest < 1 || nearest > total || taken.current.includes(nearest)) return;
    taken.current.push(nearest);
    const ok = Math.abs(time.current - nearest * beat) < 0.17;
    if (ok) score.current++;
    (ok ? good : bad)();
    setMarks((old) => [...old, ok]);
  };
  return (
    <>
      <button type="button" className="pulse-pad" aria-label="Пульс" onPointerDown={tap}>
        <i ref={ring} />
        <b>♥</b>
      </button>
      <p className="score">{marks.map((ok) => (ok ? "●" : "✕")).join(" ") || "Ждём первый удар"}</p>
    </>
  );
}

const PAIRS: [string, string][] = [
  ["🙂", "🙃"],
  ["🕐", "🕑"],
  ["🍎", "🍅"],
  ["🐭", "🐹"],
  ["🧴", "🍼"],
  ["🌕", "🌖"],
  ["😷", "🤒"],
  ["💊", "🍬"],
];

function Odd({ day, onDone }: GameProps) {
  const size = day > 3 ? 25 : 16;
  const [order] = useState(() => shuffled(PAIRS).slice(0, 5));
  const [spots] = useState(() => order.map(() => random(size)));
  const [round, setRound] = useState(0);
  const score = useRef(0);
  const pair = order[Math.min(round, 4)];
  const tap = (i: number) => {
    if (round > 4) return;
    const ok = i === spots[round];
    if (!ok) {
      score.current -= 0.34;
      return bad();
    }
    good();
    score.current++;
    setRound(round + 1);
    if (round === 4) setTimeout(() => onDone(starsFor(score.current / 5)), 300);
  };
  return (
    <>
      <TimeBar seconds={13} end={() => onDone(starsFor(score.current / 5))} />
      <p className="score">Найдено: {round} из 5</p>
      <div className="grid-odd" style={{ "--n": Math.sqrt(size) } as CSSProperties}>
        {Array.from({ length: size }, (_, i) => (
          <button type="button" key={`${round}-${i}`} onPointerDown={() => tap(i)}>{i === spots[Math.min(round, 4)] ? pair[1] : pair[0]}</button>
        ))}
      </div>
    </>
  );
}

// ---------- Генератор ----------

function Wires({ day, onDone }: GameProps) {
  const lengths = day > 3 ? [4, 5, 6] : [3, 4, 5];
  const [round, setRound] = useState(0);
  const [code, setCode] = useState(() => Array.from({ length: lengths[0] }, () => random(4)));
  const [lit, setLit] = useState<number | null>(null);
  const [turn, setTurn] = useState(false);
  const at = useRef(0);
  useEffect(() => {
    const timers = code.flatMap((pad, i) => [
      setTimeout(() => { setLit(pad); play("tap"); }, 500 + i * 520),
      setTimeout(() => setLit(null), 500 + i * 520 + 360),
    ]);
    timers.push(setTimeout(() => { at.current = 0; setTurn(true); }, 500 + code.length * 520));
    return () => timers.forEach(clearTimeout);
  }, [code]);
  const tap = (pad: number) => {
    if (!turn) return;
    setLit(pad);
    setTimeout(() => setLit(null), 140);
    if (code[at.current] !== pad) {
      bad();
      setTurn(false);
      return void setTimeout(() => onDone(round), 400);
    }
    good();
    at.current++;
    if (at.current < code.length) return;
    setTurn(false);
    if (round === 2) return void setTimeout(() => onDone(3), 300);
    setRound(round + 1);
    setCode(Array.from({ length: lengths[round + 1] }, () => random(4)));
  };
  return (
    <>
      <p className="score">{turn ? "Повтори" : "Смотри"}. Схема {round + 1} из 3</p>
      <div className="wires" data-turn={turn}>
        {["Красный", "Синий", "Жёлтый", "Зелёный"].map((name, i) => (
          <button type="button" key={name} aria-label={name} data-lit={lit === i} onPointerDown={() => tap(i)} />
        ))}
      </div>
      {turn && <TimeBar key={round} seconds={8} end={() => onDone(round)} />}
    </>
  );
}

function Dynamo({ day, onDone }: GameProps) {
  const seconds = 9;
  const level = useRef(20);
  const inside = useRef(0);
  const needle = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useFrame((dt, time) => {
    // напряжение садится, и чем больше раскрутил, тем быстрее
    level.current = Math.max(0, level.current - dt * (20 + day * 1.5 + level.current * 0.28));
    const ok = level.current >= 55 && level.current <= 82;
    if (time > 1.8 && ok) inside.current += dt;
    if (needle.current) needle.current.style.bottom = `${Math.min(100, level.current)}%`;
    if (box.current) box.current.dataset.ok = String(ok);
    if (time > seconds) onDone(starsFor(inside.current / (seconds - 1.8) + 0.08));
  });
  return (
    <>
      <i className="time-bar" style={{ animationDuration: `${seconds}s` }} />
      <div className="dynamo" ref={box}>
        <i className="zone" />
        <b ref={needle} />
      </div>
      <button type="button" className="slam" onPointerDown={() => { level.current = Math.min(100, level.current + 8.5); good(); }}>Крути!</button>
    </>
  );
}

// ---------- Вахта ----------

function Gate({ day, onDone }: GameProps) {
  const total = 8;
  const [queue] = useState(() => shuffled(visitors).slice(0, total));
  const [i, setI] = useState(0);
  const score = useRef(0);
  const answer = (pass: boolean) => {
    if (i >= total) return;
    const ok = queue[i][1] === pass;
    if (ok) score.current++;
    (ok ? good : bad)();
    setI(i + 1);
    if (i + 1 === total) setTimeout(() => onDone(starsFor(score.current / total)), 250);
  };
  return (
    <>
      <TimeBar seconds={16 - Math.min(4, day)} end={() => onDone(starsFor(score.current / total))} />
      <p className="score">Стучат: {Math.min(i + 1, total)} из {total}</p>
      <strong className="visitor" key={i}>{queue[Math.min(i, total - 1)][0]}</strong>
      <div className="gate">
        <button type="button" onPointerDown={() => answer(false)}>Не пускать</button>
        <button type="button" onPointerDown={() => answer(true)}>Пустить</button>
      </div>
    </>
  );
}

function Torch({ day, onDone }: GameProps) {
  const total = 5;
  const [hidden] = useState(() => {
    const spots: { x: number; y: number; icon: string }[] = [];
    const icons = shuffled(["🦆", "🐀", "🕷️", "👻", "🦝", "🪳", "🐍"]);
    for (let tries = 0; spots.length < total && tries < 400; tries++) {
      const spot = { x: 10 + random(80), y: 10 + random(80), icon: icons[spots.length] };
      if (spots.every((s) => Math.hypot(s.x - spot.x, s.y - spot.y) > 20)) spots.push(spot);
    }
    return spots;
  });
  const [found, setFound] = useState<number[]>([]);
  const room = useRef<HTMLDivElement>(null);
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = room.current!.getBoundingClientRect();
    room.current!.style.setProperty("--x", `${event.clientX - box.left}px`);
    room.current!.style.setProperty("--y", `${event.clientY - box.top}px`);
  };
  const light = (event: React.PointerEvent<HTMLDivElement>) => {
    move(event);
    const box = room.current!.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const at = hidden.findIndex((s, i) => !found.includes(i) && Math.hypot((s.x / 100) * box.width - x, (s.y / 100) * box.height - y) < 34);
    if (at < 0) return;
    good();
    const next = [...found, at];
    setFound(next);
    if (next.length === hidden.length) setTimeout(() => onDone(3), 300);
  };
  return (
    <>
      <TimeBar seconds={14 - Math.min(3, day / 2)} end={() => onDone(starsFor(found.length / hidden.length))} />
      <p className="score">Найдено: {found.length} из {hidden.length}</p>
      <div className="torch" ref={room} onPointerDown={light} onPointerMove={move}>
        {hidden.map((s, i) => <span key={i} data-found={found.includes(i)} style={{ left: `${s.x}%`, top: `${s.y}%` }}>{s.icon}</span>)}
      </div>
    </>
  );
}

// ---------- Клуб ----------

function Tiles({ day, onDone }: GameProps) {
  const target = 20 + Math.min(8, day * 2);
  const [rows, setRows] = useState(() => Array.from({ length: 5 }, () => random(4)));
  const [score, setScore] = useState(0);
  const points = useRef(0);
  const tap = (lane: number) => {
    const ok = rows[rows.length - 1] === lane;
    points.current = Math.max(0, points.current + (ok ? 1 : -1.5));
    setScore(points.current);
    if (!ok) return bad();
    play("tap");
    setRows([random(4), ...rows.slice(0, -1)]);
  };
  return (
    <>
      <TimeBar seconds={9} end={() => onDone(starsFor(points.current / target))} />
      <p className="score">Ноты: {Math.round(score)} из {target}</p>
      <div className="tiles">
        {rows.map((black, y) => (
          <div key={y}>
            {[0, 1, 2, 3].map((lane) => <button type="button" key={lane} aria-label={`Клавиша ${lane + 1}`} data-on={black === lane} onPointerDown={() => tap(lane)} />)}
          </div>
        ))}
      </div>
    </>
  );
}

function Joke({ mode, onDone }: GameProps) {
  const [list] = useState(() => shuffled(mode === "adult" ? [...jokes, ...jokesAdult] : jokes).slice(0, 3).map((parts) => ({ parts, order: shuffled(parts.map((_, i) => i)) })));
  const [round, setRound] = useState(0);
  const [said, setSaid] = useState(0);
  const score = useRef(0);
  const clean = useRef(true);
  const joke = list[Math.min(round, 2)];
  const tap = (i: number) => {
    if (round > 2 || i < said) return;
    if (i !== said) {
      clean.current = false;
      return bad();
    }
    good();
    if (said + 1 < joke.parts.length) return setSaid(said + 1);
    score.current += clean.current ? 1 : 0.6;
    clean.current = true;
    setSaid(joke.parts.length);
    setTimeout(() => {
      setSaid(0);
      setRound(round + 1);
      if (round === 2) onDone(starsFor(score.current / 3));
    }, 650);
  };
  return (
    <>
      <TimeBar seconds={24} end={() => onDone(starsFor(score.current / 3))} />
      <p className="told">{joke.parts.slice(0, said).join(" ") || "…"}</p>
      <div className="joke">
        {joke.order.map((i) => <button type="button" key={`${round}-${i}`} disabled={i < said} onPointerDown={() => tap(i)}>{joke.parts[i]}</button>)}
      </div>
    </>
  );
}
