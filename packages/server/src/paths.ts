/**
 * Solve paths (design/solve-paths): the routes people chose to share, per
 * puzzle, and the map built from them.
 *
 *   GET  /paths/<puzzle key>   the map (opening tree with counts)
 *   POST /paths/<puzzle key>   { key, summary }: add or replace one route
 *
 * A route is anonymous: its key is a hash (core `routeKey`) and its summary
 * holds the box order and fill ranks only. Kept as one JSON file per puzzle
 * under <dataDir>/paths, or in memory without a data dir.
 */
import type { IncomingMessage, ServerResponse } from "node:http"
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { acceptPathSummary, aggregatePaths, type PathSummary, PUZZLE_KEY } from "@variant-sudoku/core"

/** Routes kept per puzzle; past this, new routes are refused (old ones can still be replaced). */
export const MAX_ROUTES = 20_000
const MAX_BODY = 16_384

export const pathsHandler = (dataDir: string | undefined) => {
  const memory = new Map<string, Record<string, PathSummary>>()
  const file = (puzzle: string) => (dataDir ? join(dataDir, "paths", `${puzzle}.json`) : undefined)
  const load = (puzzle: string): Record<string, PathSummary> => {
    const f = file(puzzle)
    if (!f) return memory.get(puzzle) ?? {}
    try {
      return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Record<string, PathSummary>) : {}
    } catch {
      return {}
    }
  }
  const save = (puzzle: string, routes: Record<string, PathSummary>) => {
    const f = file(puzzle)
    if (!f) return void memory.set(puzzle, routes)
    mkdirSync(join(dataDir!, "paths"), { recursive: true })
    writeFileSync(`${f}.tmp`, JSON.stringify(routes))
    renameSync(`${f}.tmp`, f)
  }
  const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type" }
  const json = { ...cors, "content-type": "application/json", "cache-control": "no-store" }

  return (req: IncomingMessage, res: ServerResponse, puzzle: string) => {
    if (req.method === "OPTIONS") return void res.writeHead(204, cors).end()
    if (!PUZZLE_KEY.test(puzzle)) return void res.writeHead(404, cors).end("no such puzzle\n")
    if (req.method === "GET") return void res.writeHead(200, json).end(JSON.stringify(aggregatePaths(Object.values(load(puzzle)))))
    if (req.method !== "POST") return void res.writeHead(405, cors).end("GET or POST\n")
    let body = ""
    req.on("data", (c) => {
      body += c
      if (body.length > MAX_BODY) req.destroy()
    })
    req.on("end", () => {
      let parsed: { key?: unknown; summary?: unknown }
      try {
        parsed = JSON.parse(body) as typeof parsed
      } catch {
        return void res.writeHead(400, cors).end("not JSON\n")
      }
      const summary = acceptPathSummary(parsed.summary)
      if (typeof parsed.key !== "string" || !PUZZLE_KEY.test(parsed.key) || !summary) return void res.writeHead(400, cors).end("bad route\n")
      const routes = load(puzzle)
      if (!(parsed.key in routes) && Object.keys(routes).length >= MAX_ROUTES) return void res.writeHead(429, cors).end("map is full\n")
      routes[parsed.key] = summary
      save(puzzle, routes)
      res.writeHead(200, json).end(JSON.stringify(aggregatePaths(Object.values(routes))))
    })
  }
}
