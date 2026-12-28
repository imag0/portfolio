// Собирает сервер семейных игр в один файл. Запускается перед каждой сборкой сайта, а VPS забирает готовое сам.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

mkdirSync("public/family", { recursive: true });
await build({
  entryPoints: ["ops/family-games/server.ts"],
  outfile: "public/family/server.js",
  bundle: true,
  minify: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  tsconfig: "tsconfig.json",
  define: { "process.env.GAMES_HOME": '"own"', "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
});
const sum = createHash("sha256").update(readFileSync("public/family/server.js")).digest("hex");
writeFileSync("public/family/server.js.sha256", `${sum}\n`);
console.log("сервер семейных игр собран", sum.slice(0, 12));
