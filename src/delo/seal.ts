import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { upgrade } from "./engine";
import type { Game } from "./types";

/**
 * Запечатанная копия партии. Планшет хранит шифр, телефоны хранят ключ: по отдельности чужую заначку не прочитать,
 * а подправить деньги в копии нельзя вовсе, потому что шифр с подписью.
 */
export const hash = (raw: string) => createHash("sha256").update(raw).digest("base64url").slice(0, 32);
export const newKey = () => randomBytes(32).toString("base64url");

export function seal(g: Game): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(g.key, "base64url"), iv);
  // ключ внутрь не кладём; снимки для отмены и показанные анимации не нужны
  const body = Buffer.concat([cipher.update(JSON.stringify({ ...g, key: "", saved: [], log: [] }), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function unseal(blob: string, key: string): Game | null {
  try {
    const raw = Buffer.from(blob, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", Buffer.from(key, "base64url"), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const g = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")) as Game;
    return upgrade({ ...g, key });
  } catch {
    return null;
  }
}
