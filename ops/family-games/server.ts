import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import type { NextRequest } from "next/server";
import { POST as bunker } from "@/app/api/bunker/[action]/route";
import { POST as delo } from "@/app/api/delo/[action]/route";

/**
 * «Семейное дело» и «Бункер» на своём сервере. Правила те же самые: это те же обработчики, что и на Vercel,
 * только вместо платного кэша — память процесса, которую раз в несколько секунд сохраняем на диск.
 */

const PORT = Number(process.env.PORT ?? 20211);
const FILE = join(process.env.STATE_DIRECTORY ?? process.env.DATA_DIR ?? ".", "games.json");
const ORIGINS = (process.env.ORIGINS ?? "https://echlon.dev,https://www.echlon.dev").split(",");
const MAX_RECORDS = 4000;
const MAX_BODY = 90_000;

type Row = { s: string; until: number };
const rows = new Map<string, Row>();
let dirty = false;

try {
  for (const [key, row] of JSON.parse(readFileSync(FILE, "utf8")) as [string, Row][]) if (row.until > Date.now()) rows.set(key, row);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
    // испорченный файл откладываем, а не затираем
    console.error("не прочитать сохранение", error);
    try {
      renameSync(FILE, `${FILE}.bad`);
    } catch {}
  }
}

function flush() {
  if (!dirty) return;
  const now = Date.now();
  for (const [key, row] of rows) if (row.until <= now) rows.delete(key);
  try {
    writeFileSync(`${FILE}.new`, JSON.stringify([...rows]), { mode: 0o600 });
    renameSync(`${FILE}.new`, FILE);
    dirty = false;
  } catch (error) {
    console.error("не сохранить партии", error);
  }
}

const cache = {
  async get(key: string) {
    const row = rows.get(key);
    return row && row.until > Date.now() ? JSON.parse(row.s) : null;
  },
  async set(key: string, value: unknown, options?: { ttl?: number }) {
    rows.delete(key);
    rows.set(key, { s: JSON.stringify(value), until: Date.now() + (options?.ttl ?? 3600) * 1000 });
    if (rows.size > MAX_RECORDS) rows.delete(rows.keys().next().value!);
    dirty = true;
  },
  async delete(key: string) {
    dirty = rows.delete(key) || dirty;
  },
  async expireTag() {},
};
// getCache() из @vercel/functions берёт кэш отсюда
(globalThis as Record<symbol, unknown>)[Symbol.for("@vercel/request-context")] = { get: () => ({ cache }) };

const games = { delo, bunker };

async function handle(request: IncomingMessage, response: ServerResponse) {
  const send = (status: number, text: string) => {
    response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.end(text);
  };
  const origin = request.headers.origin;
  if (origin && ORIGINS.includes(origin)) response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Vary", "Origin");
  const [game, action, ...rest] = (request.url ?? "").split("?")[0].split("/").filter(Boolean);
  if (request.method === "GET" && game === "health") return send(200, JSON.stringify({ ok: true, records: rows.size, version: process.env.VERSION ?? "" }));
  if (request.method !== "POST" || !Object.hasOwn(games, game ?? "") || !action || rest.length) return send(404, '{"error":"bad"}');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) {
      response.setHeader("Connection", "close");
      return send(413, '{"error":"bad"}');
    }
    chunks.push(chunk);
  }
  const inner = new Request("http://family/", { method: "POST", body: Buffer.concat(chunks), headers: { "x-forwarded-for": String(request.headers["x-real-ip"] ?? "local") } });
  const result = await games[game as keyof typeof games](inner as unknown as NextRequest, { params: Promise.resolve({ action }) });
  send(result.status, await result.text());
}

const server = createServer((request, response) => {
  handle(request, response).catch((error) => {
    console.error(error);
    if (!response.headersSent) response.writeHead(500, { "Content-Type": "application/json" });
    response.end('{"error":"server"}');
  });
});
server.listen(PORT, "127.0.0.1", () => console.log(`Семейные игры: порт ${PORT}, записей ${rows.size}`));
setInterval(flush, 4000).unref();
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => {
    flush();
    process.exit(0);
  });
