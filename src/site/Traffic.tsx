"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Dictionary } from "./content";
import { MILE, type Locale } from "./i18n";
import { BARS, Timeline } from "./Timeline";
import { busiest, createChart, errorsOf, readingAt, type Chart, type Recording } from "./traffic";

const PAN_PX = 60;
const ZOOM = 1.5;
/** Where a visitor who asked for less motion finds the recording standing still. */
const STILL_AT = 300;

const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Props = { copy: Dictionary["nereus"]["traffic"]; controls: Pick<Dictionary["nereus"]["encounter"], "play" | "pause" | "time">; locale: Locale };

/** Recorded traffic to drag around. Each ship shows where it was expected and where it then sailed. */
export function Traffic({ copy, controls, locale }: Props) {
  const [recording, setRecording] = useState<Recording>();
  const [chosen, setChosen] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const chart = useRef<Chart>(null);

  // The recording is fetched only when the visitor comes near it.
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let gone = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      fetch("/data/traffic.json").then((reply) => (reply.ok ? reply.json() : Promise.reject())).then((data: Recording) => {
        if (gone) return;
        setChosen(busiest(data));
        setPlaying(!prefersStill());
        setRecording(data);
      }, () => {});
    }, { rootMargin: "80% 0px" });
    observer.observe(element);
    return () => {
      gone = true;
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const element = canvas.current;
    if (!element || !recording) return;
    const still = prefersStill();
    const made = createChart(element, recording, {
      font: getComputedStyle(element).fontFamily,
      still,
      label: (kind) => copy.kinds[kind],
      scale: (miles) => `${miles.toLocaleString(locale)} ${MILE[locale]}`,
      onTime: setTime,
      onChoose: setChosen,
    });
    chart.current = made;
    made.show(busiest(recording), false);
    if (still) made.seek(STILL_AT);
    return () => {
      chart.current = null;
      made.destroy();
    };
  }, [recording, copy, locale]);

  useEffect(() => chart.current?.play(playing), [playing, recording]);

  const errors = useMemo(() => (recording ? errorsOf(recording, chosen, BARS) : { limit: 0, bars: Array<null>(BARS).fill(null) }), [recording, chosen]);
  const edge = recording?.radius.at(-1);
  const reading = recording && readingAt(recording, chosen, time);
  const clock = recording && new Date(Date.parse(recording.start) + time * 1000).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
  const outcome = !recording ? "" : !reading ? copy.gone : reading.miss === undefined ? copy.unknown : reading.inside ? copy.inside : copy.outside;

  const steer = (event: KeyboardEvent) => {
    const moves: Record<string, () => void> = {
      ArrowLeft: () => chart.current?.pan(PAN_PX, 0),
      ArrowRight: () => chart.current?.pan(-PAN_PX, 0),
      ArrowUp: () => chart.current?.pan(0, PAN_PX),
      ArrowDown: () => chart.current?.pan(0, -PAN_PX),
      "+": () => chart.current?.zoom(ZOOM),
      "=": () => chart.current?.zoom(ZOOM),
      "-": () => chart.current?.zoom(1 / ZOOM),
    };
    if (!moves[event.key] || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    moves[event.key]();
  };

  return (
    <div className={recording ? "encounter traffic is-live" : "encounter traffic"}>
      <div className="chart">
        <canvas ref={canvas} role="application" aria-label={copy.chartLabel} tabIndex={0} onKeyDown={steer} />
        <p className="key">{copy.recorded}</p>
        <ul className="legend">
          <li className="is-expected">{copy.legend.expected}</li>
          <li className="is-sailed">{copy.legend.sailed}</li>
          <li className="is-day">{copy.legend.day}</li>
        </ul>
        <div className="zoom">
          <button type="button" aria-label={copy.zoomIn} onClick={() => chart.current?.zoom(ZOOM)}>+</button>
          <button type="button" aria-label={copy.zoomOut} onClick={() => chart.current?.zoom(1 / ZOOM)}>−</button>
        </div>
      </div>

      <div className="panel">
        <dl key={chosen}>
          <div className={reading?.inside === false ? "lead is-outside" : "lead"}>
            <dt>{copy.miss}</dt>
            <dd>{reading?.miss === undefined ? "–" : <>{Math.round(reading.miss).toLocaleString(locale)} <small>m</small></>}</dd>
            <dd className="outcome" key={outcome}>{outcome}</dd>
          </div>
          <div><dt>{copy.kind}</dt><dd>{reading ? copy.kinds[reading.kind] : "–"}</dd></div>
          <div><dt>{copy.speed}</dt><dd>{reading ? <>{reading.speed.toLocaleString(locale, { minimumFractionDigits: 1 })} <small>{copy.knots}</small></> : "–"}</dd></div>
          <div><dt>{copy.course}</dt><dd>{reading ? `${String(reading.course).padStart(3, "0")}°` : "–"}</dd></div>
          <div><dt>{controls.time}</dt><dd>{clock ? <>{clock} <small>UTC</small></> : "–"}</dd></div>
        </dl>
        <Timeline bars={errors.bars} limit={errors.limit} caption={copy.errors} mark={edge ? `${copy.circle} ${edge} m` : undefined}
          value={Math.floor(time / 10) * 10} max={recording ? recording.seconds - recording.step : 1} step={recording?.step ?? 1}
          label={controls.time} valueText={clock ? `${clock} UTC` : undefined}
          onSeek={(to) => { setPlaying(false); chart.current?.seek(to); }} />
        <div className="buttons">
          <button type="button" onClick={() => setPlaying(!playing)}>{playing ? controls.pause : controls.play}</button>
          <button type="button" onClick={() => chart.current?.next()}>{copy.next}</button>
        </div>
      </div>
    </div>
  );
}
