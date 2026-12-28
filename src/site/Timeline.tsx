import { memo, type CSSProperties, type MouseEvent } from "react";

/** A part of the time under the slider: how high it stands, 0 to 1, and whether it is on the wrong side of the limit. */
export type Bar = { height: number; alarm: boolean } | null;
export const BARS = 60;
/** Half the slider's wheel, which stops at the ends of the track. */
const THUMB_PX = 17;

type Props = {
  bars: Bar[]; limit: number; caption: string; mark?: string;
  value: number; max: number; step: number; label: string; valueText?: string; turn?: number;
  onSeek: (value: number) => void;
};

/** A slider under a picture of everything it passes, so that the moments worth seeing can be found without playing. */
export function Timeline({ bars, limit, caption, mark, value, max, step, label, valueText, turn = 0, onSeek }: Props) {
  // The bars can be pressed too. The slider below does the same for the keyboard and for screen readers.
  const press = (event: MouseEvent<HTMLDivElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const part = Math.min(1, Math.max(0, (event.clientX - left) / width));
    onSeek(Math.min(max, Math.round((part * max) / step) * step));
  };
  return (
    <div className="timeline">
      <p><span>{caption}</span>{mark && <span className="mark">{mark}</span>}</p>
      <div className="strip" aria-hidden="true" style={{ "--limit": limit, marginInline: THUMB_PX } as CSSProperties} onClick={press}>
        <Bars bars={bars} passed={Math.floor((value / max) * bars.length)} />
      </div>
      <input type="range" min={0} max={max} step={step} value={value} aria-label={label} aria-valuetext={valueText}
        style={{ "--turn": `${turn}deg` } as CSSProperties} onChange={(event) => onSeek(Number(event.target.value))} />
    </div>
  );
}

const Bars = memo(function Bars({ bars, passed }: { bars: Bar[]; passed: number }) {
  return bars.map((bar, i) => (
    <i key={i} className={[bar ? "" : "is-empty", bar?.alarm ? "is-alarm" : "", i <= passed ? "is-passed" : ""].filter(Boolean).join(" ") || undefined}
      style={{ "--h": bar?.height ?? 0 } as CSSProperties} />
  ));
});
