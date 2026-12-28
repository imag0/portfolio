"use client";

import { useEffect, useRef, useState } from "react";
import type { Prompt } from "../types";
import { useSeconds } from "./common";
import type { Letter } from "./mail";
import { Scene, pocket, type Look } from "./Scene";

/** Сколько секунд до конца показываем счётчик: раньше он только торопит. */
export const HURRY = 20;

/** Почта: сама не закрывается. Новое встаёт снизу, прочитанное не двигается. */
export function Letters({ list, next, offset, look, onClose }: { list: Letter[]; next: Prompt | null; offset: number; look: Look; onClose: () => void }) {
  const box = useRef<HTMLUListElement>(null);
  /** внизу есть ещё, и его пока не видно */
  const [more, setMore] = useState(false);
  const peek = () => {
    const el = box.current;
    if (el) setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 12);
  };
  useEffect(() => {
    const timer = setTimeout(peek, 50);
    return () => clearTimeout(timer);
  }, [list.length]);
  // фигурка радуется или горюет вместе с последним письмом: видно ещё до того, как прочёл
  const mood = list.at(-1)?.bad ? "sad" : list.at(-1)?.sum ? "glad" : null;
  useEffect(() => {
    if (!mood) return;
    const timer = setTimeout(() => pocket()?.feel(mood), 450);
    return () => clearTimeout(timer);
  }, [mood, list.length]);
  const page = () => box.current?.scrollBy({ top: box.current.clientHeight * 0.75, behavior: "smooth" });
  return (
    <div className="ask letters">
      <Scene look={look} />
      <ul ref={box} onScroll={peek}>
        {list.map((x) => (
          <li key={x.key} className={`${x.sum ? "coins" : ""} ${x.bad ? "bad" : ""}`}>
            <b>{x.title}</b>
            {x.text && <span>{x.text}</span>}
          </li>
        ))}
      </ul>
      <button type="button" className={`btn ${more ? "" : "main"}`} onClick={more ? page : onClose}>
        {more ? "Читать дальше" : "Понятно"}
        {next && !more && <Next prompt={next} offset={offset} />}
      </button>
    </div>
  );
}

function Next({ prompt, offset }: { prompt: Prompt; offset: number }) {
  const seconds = useSeconds(prompt.until, offset);
  return <small>{`Дальше: ${prompt.title}${seconds !== null && seconds <= HURRY ? `, ${seconds} с` : ""}`}</small>;
}

/** Открыт свой экран, а стол уже ждёт: напоминаем, но не выгоняем. */
export function Called({ prompt, offset }: { prompt: Prompt; offset: number }) {
  const seconds = useSeconds(prompt.until, offset);
  return (
    <p className="called" role="status">
      {`Тебя ждут: ${prompt.title}${seconds !== null && seconds <= HURRY ? `, ${seconds} с` : ""}`}
    </p>
  );
}
