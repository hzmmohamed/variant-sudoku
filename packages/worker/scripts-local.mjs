// Run the Worker + Room Durable Object locally in workerd (Miniflare), with
// the web app as assets. For tests without a Cloudflare account:
//   node scripts-local.mjs   → http://127.0.0.1:8788
import { build } from "esbuild"
import { Miniflare } from "miniflare"

await build({
  entryPoints: ["src/worker.ts"],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  mainFields: ["module", "main"],
  conditions: ["workerd", "worker", "import"],
  external: ["cloudflare:*", "node:*"],
  outfile: ".local/worker.mjs",
  logLevel: "warning",
})

const mf = new Miniflare({
  modules: true,
  scriptPath: ".local/worker.mjs",
  compatibilityDate: "2026-08-01",
  compatibilityFlags: ["nodejs_compat"],
  durableObjects: { ROOMS: { className: "Room", useSQLite: true } },
  r2Buckets: ["FEEDBACK", "FDROID"],
  assets: { directory: "../app/dist", binding: "ASSETS", routerConfig: { has_user_worker: true } },
  host: "127.0.0.1",
  port: 8788,
})
const url = await mf.ready
console.log(`local worker on ${url}`)
