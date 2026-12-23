import type { Dictionary } from "./content";
import courses from "./courses.json";

type Lines = Dictionary["nereus"]["lines"];
type Label = { x: number; y: number; anchor?: "start" | "middle" | "end" };
type View = { size: [number, number]; held: string; advised: string; other: string; crossing: [number, number]; labels: { held: Label; advised: Label; other: Label } };

/** Courses projected with the same camera as the rendering, so both crop identically. */
export function CourseOverlay({ copy }: { copy: Lines }) {
  return (
    <>
      <Overlay view={courses.wide as View} copy={copy} className="courses wide-only" align="xMaxYMid" />
      <Overlay view={courses.tall as View} copy={copy} className="courses tall-only" align="xMidYMid" />
    </>
  );
}

function Overlay({ view, copy, className, align }: { view: View; copy: Lines; className: string; align: string }) {
  const { labels } = view;
  return (
    <svg className={className} viewBox={`0 0 ${view.size.join(" ")}`} preserveAspectRatio={`${align} slice`} aria-hidden="true">
      <path className="held" d={view.other} />
      <path className="held" d={view.held} />
      <circle className="crossing" cx={view.crossing[0]} cy={view.crossing[1]} r="9" />
      <path className="advised" d={view.advised} pathLength={1} />
      <circle className="ping" cx={view.crossing[0]} cy={view.crossing[1]} r="9" />
      <path className="run" d={view.advised} pathLength={1} />
      <text {...position(labels.held)}>{copy.held}</text>
      <text className="advised-label" {...position(labels.advised)}>{copy.advised}</text>
      <text {...position(labels.other)}>{copy.other}</text>
    </svg>
  );
}

const position = ({ x, y, anchor = "start" }: Label) => ({ x, y, textAnchor: anchor });
