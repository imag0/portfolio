/**
 * Цифры катятся на барабане, как в счётчике, и встают с отскоком.
 * По мотивам «Spinning counter» с transitions.dev, © 2026 Jakub Antalik / Transitions.dev.
 * Наше: барабан крутится и вниз, когда денег убыло; короткая прокрутка; в покое остаётся обычный текст.
 */

const STEP = (50 * Math.PI) / 180;
const ENTER = 90;
/** дальше стольких шагов от середины цифры не видно */
const FADE = 1.8;
const LAND = 0.6;
const T = { step: 62, stagger: 55, antic: 70, land: 520, clear: 160, lift: 0.1, offset: 0.52, peak: 1.05 };

const smooth = (x: number) => ((k) => k * k * (3 - 2 * k))(Math.max(0, Math.min(1, x)));
/** качнулась за край и успокоилась */
const wave = (s: number) => (s >= 1 ? 0 : Math.exp(-3 * s) * Math.cos(3 * Math.PI * s) * (1 - s));

type Column = { cells: HTMLElement[]; from: number; digit: number; landed: number; done: boolean };

const span = (className: string, text = "") => Object.assign(document.createElement("span"), { className, textContent: text });

/** Прокатить надпись от одной суммы к другой. Возвращает остановку. */
export function roll(el: HTMLElement, from: string, to: string, up: boolean) {
  const settle = () => void (el.textContent = to);
  if (from === to || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    settle();
    return settle;
  }
  const size = parseFloat(getComputedStyle(el).fontSize);
  const was = from.replace(/\D/g, "").padStart(9, "0");
  const digits = to.replace(/\D/g, "").length;
  const way = up ? 1 : -1;
  const columns: Column[] = [];
  el.replaceChildren(
    ...[...to].map((ch) => {
      if (ch < "0" || ch > "9") return span("reel-gap", ch);
      const box = span("reel");
      const cells = Array.from({ length: 10 }, (_, d) => span("reel-digit", String(d)));
      box.append(span("reel-size", ch), ...cells);
      const start = Number(was[was.length - digits + columns.length]);
      columns.push({ cells, from: start, digit: Number(ch), landed: -1, done: start === Number(ch) });
      return box;
    }),
  );
  const rest = (c: Column, digit: number) => c.cells.forEach((cell, d) => (cell.style.cssText = `opacity: ${d === digit ? 1 : 0}`));
  columns.forEach((c) => rest(c, c.from));

  const born = performance.now();
  let frame = 0;
  const tick = () => {
    const t = performance.now() - born;
    let running = false;
    columns.forEach((c, i) => {
      if (c.done) return;
      running = true;
      const local = t - i * T.stagger;
      if (local <= 0) return;
      const total = ((c.digit - c.from) * way + 10) % 10;
      const gone = total * smooth(local / (total * T.step + 120));
      if (c.landed < 0 && total - gone < LAND) c.landed = t;
      const since = c.landed < 0 ? -1 : t - c.landed;
      if (since >= T.antic + T.land) {
        c.done = true;
        return rest(c, c.digit);
      }
      const spread = since > T.antic ? 1 - Math.min(1, (since - T.antic) / T.clear) : Math.min(1, local / ENTER);
      const at = c.from + gone * way;
      c.cells.forEach((cell, d) => {
        let p = (((d - at) % 10) + 10) % 10;
        if (p > 5) p -= 10;
        const far = Math.abs(p);
        if (far >= FADE) return void (cell.style.opacity = "0");
        const angle = Math.min(far * STEP, Math.PI / 2);
        const face = (Math.cos(angle) - Math.cos(STEP)) / (1 - Math.cos(STEP));
        let y = ((p < 0 ? 1 : -1) * T.offset * Math.sin(angle)) / Math.sin(STEP);
        let scale = 0.7 + 0.2 * face;
        let seen = (far <= 1 ? 1 - 0.8 * far : 0.2 * (1 - (far - 1) / (FADE - 1))) * (1 - (1 - spread) * Math.max(0, Math.min(1, (far - 0.3) / 0.5)));
        let blur = 0.05 * Math.min(1, far) * spread;
        if (since >= 0 && d === c.digit) {
          // замах против хода, потом щелчок на место с отскоком
          const k = smooth(since / T.antic);
          const w = since < T.antic ? k : wave((since - T.antic) / T.land);
          y = y * (1 - smooth(since / (T.antic + T.land * 0.29))) - T.lift * w;
          scale = since < T.antic ? scale + (0.94 - scale) * k : w > 0 ? 1 - 0.06 * w : 1 - (T.peak - 1) * w * 3;
          seen = Math.max(seen, k);
          blur = 0;
        }
        cell.style.cssText = `transform: translateY(${(y * size).toFixed(1)}px) scale(${scale.toFixed(3)}); opacity: ${seen.toFixed(2)}; filter: ${blur > 0.005 ? `blur(${(blur * size).toFixed(1)}px)` : "none"}`;
      });
    });
    if (running) frame = requestAnimationFrame(tick);
    else settle();
  };
  tick();
  return () => {
    cancelAnimationFrame(frame);
    settle();
  };
}
