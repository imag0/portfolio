/**
 * Где живёт партия: на своём сервере (VPS) или на Vercel. На своём запросы ничего не стоят, Vercel подстраховывает.
 * По коду видно, где искать: свой сервер раздаёт коды до 50000, Vercel — от 50000. У партий, начатых раньше, коды любые, поэтому про незнакомый код спрашиваем и второй дом.
 */
export const OWN_CODES = [10_000, 50_000] as const;
export const CLOUD_CODES = [50_000, 100_000] as const;

export const OWN_ORIGIN = "https://api.echlon.dev:20208";
const DEFAULT = `${OWN_ORIGIN}/family-api`;
function own(): string {
  const set = process.env.NEXT_PUBLIC_GAMES_API;
  if (set !== undefined) return set;
  // дома у разработчика всё отвечает сам Next
  return ["localhost", "127.0.0.1"].includes(location.hostname) ? "" : DEFAULT;
}

type Reply<T> = { data: T } | { error: string };

async function ask<T>(base: string, path: string, body: object, limit: number, signal?: AbortSignal): Promise<Reply<T>> {
  const abort = new AbortController();
  const cancel = () => abort.abort();
  signal?.addEventListener("abort", cancel);
  // сервер вправе держать вопрос, пока нет новостей
  limit += Number((body as { wait?: unknown }).wait) || 0;
  const timer = setTimeout(() => abort.abort(), limit);
  try {
    // простой тип, чтобы браузер не слал перед каждым вопросом ещё и разведку (CORS)
    const response = await fetch(`${base}/${path}`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body), cache: "no-store", signal: abort.signal });
    const data = await response.json();
    return response.ok ? { data } : { error: String(data.error ?? "server") };
  } catch {
    return { error: "net" };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

const known = new Map<string, "own" | "cloud">();
const keyOf = (game: string, code: string) => `home-${game}-${code}`;
function recall(key: string) {
  try {
    const saved = known.get(key) ?? localStorage.getItem(key);
    return saved === "own" || saved === "cloud" ? saved : null;
  } catch {
    return known.get(key) ?? null;
  }
}
function settle(key: string, home: "own" | "cloud") {
  if (known.get(key) === home) return;
  known.set(key, home);
  try {
    localStorage.setItem(key, home);
  } catch {}
}

/** Вопрос серверу игры, где бы она ни жила. */
export async function askGame<T>(game: "delo" | "bunker", action: string, body: object, signal?: AbortSignal): Promise<Reply<T>> {
  const base = { own: own(), cloud: "/api" };
  const path = `${game}/${action}`;
  if (!base.own) return ask<T>(base.cloud, path, body, 9000, signal);

  if (action === "create") {
    for (const home of ["own", "cloud"] as const) {
      const result = await ask<T>(base[home], path, body, home === "own" ? 4000 : 9000);
      if ("data" in result) settle(keyOf(game, (result.data as { code: string }).code), home);
      if (home === "cloud" || "data" in result) return result;
    }
  }

  const code = String((body as { code?: unknown }).code ?? "");
  const key = keyOf(game, code);
  const home = recall(key);
  if (home) return ask<T>(base[home], path, body, (body as { wait?: unknown }).wait ? 4000 : 9000, signal);
  const first = Number(code) < OWN_CODES[1] ? "own" : "cloud";
  const result = await ask<T>(base[first], path, body, first === "own" ? 5000 : 9000);
  // половинки сохранения ничего не говорят о том, где партия
  if (action === "key" || action === "restore") return result;
  const missing = "error" in result && ["room", "net", "server"].includes(result.error);
  if (!missing) {
    settle(key, first);
    return result;
  }
  const second = first === "own" ? "cloud" : "own";
  const other = await ask<T>(base[second], path, body, 5000);
  if ("error" in other && ["room", "net", "server"].includes(other.error)) return result;
  settle(key, second);
  return other;
}
