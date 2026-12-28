/**
 * Мгновенные новости на своём сервере: планшет и телефоны задают вопрос, а сервер отвечает, когда есть что ответить.
 * Работает только там, где все запросы попадают в один процесс. На Vercel серверов много, и там остаётся опрос по таймеру.
 */
export const LIVE = process.env.GAMES_HOME === "own";
/** Дольше вопрос не держим: nginx рвёт соединение через 15 секунд тишины, а телефону надо заметить пропавшую сеть. */
export const HOLD = 8000;

const beats = new Map<string, number>();
const sleepers = new Map<string, Set<() => void>>();

/** Номер последней перемены. Запоминаем его до чтения партии, чтобы не проспать перемену между чтением и сном. */
export const beat = (key: string) => beats.get(key) ?? 0;

export function wake(key: string) {
  if (!LIVE) return;
  beats.delete(key);
  beats.set(key, ++count);
  if (beats.size > 500) beats.delete(beats.keys().next().value!);
  for (const rise of [...(sleepers.get(key) ?? [])]) rise();
}
let count = 0;

/** Спит до перемены, но не дольше ms. */
export function nap(key: string, seen: number, ms: number, signal?: AbortSignal): Promise<void> {
  if (beat(key) !== seen || ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((done) => {
    const all = sleepers.get(key) ?? new Set();
    const rise = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", rise);
      all.delete(rise);
      if (!all.size && sleepers.get(key) === all) sleepers.delete(key);
      done();
    };
    const timer = setTimeout(rise, ms);
    signal?.addEventListener("abort", rise);
    sleepers.set(key, all.add(rise));
  });
}

const lanes = new Map<string, Promise<unknown>>();
/** Дела одной партии по очереди: пока одно читает и пишет, другое ждёт. */
export function inLane<T>(key: string, job: () => Promise<T>): Promise<T> {
  if (!LIVE) return job();
  const run = (lanes.get(key) ?? Promise.resolve()).then(job, job);
  const tail = run.catch(() => {}).then(() => {
    if (lanes.get(key) === tail) lanes.delete(key);
  });
  lanes.set(key, tail);
  return run;
}
