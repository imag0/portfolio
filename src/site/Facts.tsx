import type { Dictionary } from "./content";

export function Facts({ copy }: { copy: Dictionary["facts"] }) {
  return (
    <div className="wrap">
      <dl className="facts" aria-label={copy.label}>
        {copy.items.map(([value, text]) => <div key={value}><dt>{value}</dt><dd>{text}</dd></div>)}
      </dl>
      <p className="stage-note">{copy.stage}</p>
    </div>
  );
}
