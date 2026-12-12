/**
 * The room server: HTTP for invite and share links, health, feedback, ICE servers,
 * SudokuPad puzzles (`puzzleProxy.ts`) and solve paths (`paths.ts`), WebSocket (`/ws`) for
 * rooms. Small enough to run anywhere Node runs (a VPS, a home box behind
 * Tailscale Funnel); stores rooms as JSON files when given a data dir.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { WebSocketServer } from "ws"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { Effect } from "effect"
import {
  acceptShortPayload,
  type FetchPuzzle,
  feedbackKey,
  HEARTBEAT,
  HEARTBEAT_MS,
  HEARTBEAT_REPLY,
  joinPage,
  MAX_SHORT_PAYLOAD_CHARS,
  parseFeedback,
  randomId,
  sharePage,
  SHORT_ID,
  SILENT_MS,
  STUN_ONLY,
} from "@variant-sudoku/core"
import { pathsHandler } from "./paths"
import { puzzleProxy } from "./puzzleProxy"
import { Rooms, type RoomsOptions } from "./rooms"

export interface ServerOptions extends RoomsOptions {
  readonly port: number
  readonly host?: string
  /** How `/puzzle/:id` reaches SudokuPad (tests pass a fake). */
  readonly fetchPuzzle?: FetchPuzzle
}

export const startServer = (options: ServerOptions): Promise<{ server: Server; rooms: Rooms; port: number; close: () => Promise<void> }> => {
  const rooms = new Rooms(options)
  const puzzle = puzzleProxy(options.fetchPuzzle)
  const paths = pathsHandler(options.dataDir)
  // Short share links: files under <dataDir>/shares, or memory without one.
  const shares = new Map<string, string>()
  const shareFile = (id: string) => (options.dataDir ? join(options.dataDir, "shares", `${id}.txt`) : undefined)
  const putShare = (id: string, payload: string) => {
    const file = shareFile(id)
    if (!file) return void shares.set(id, payload)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, payload)
  }
  const getShare = (id: string): string | undefined => {
    const file = shareFile(id)
    return file ? (existsSync(file) ? readFileSync(file, "utf8") : undefined) : shares.get(id)
  }
  const html = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://localhost")
    if (url.pathname === "/s") {
      const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" }
      if (req.method === "OPTIONS") return void res.writeHead(204, cors).end()
      if (req.method === "GET") return void res.writeHead(200, html).end(sharePage({ web: false }))
      if (req.method !== "POST") return void res.writeHead(405, cors).end("GET or POST\n")
      let body = ""
      req.on("data", (c) => {
        body += c
        if (body.length > MAX_SHORT_PAYLOAD_CHARS + 16) req.destroy()
      })
      req.on("end", () => {
        void Effect.runPromise(Effect.result(acceptShortPayload(body))).then((r) => {
          if (r._tag === "Failure") return void res.writeHead(400, cors).end(`bad share: ${r.failure.reason}\n`)
          const id = randomId(10)
          putShare(id, body.trim())
          res.writeHead(200, { ...cors, "content-type": "application/json" }).end(JSON.stringify({ id }))
        })
      })
      return
    }
    const short = /^\/s\/([a-z0-9]{6,32})$/.exec(url.pathname)
    if (short && SHORT_ID.test(short[1]!)) {
      const payload = getShare(short[1]!)
      if (payload === undefined) return void res.writeHead(404, { "content-type": "text/plain" }).end("no such link\n")
      if (url.searchParams.has("raw")) {
        return void res.writeHead(200, { "content-type": "text/plain", "access-control-allow-origin": "*" }).end(payload)
      }
      void Effect.runPromise(Effect.result(acceptShortPayload(payload))).then((r) => {
        const s = r._tag === "Success" ? r.success : undefined
        res.writeHead(200, html).end(sharePage({ payload, web: false, ...(s?.title && { title: s.title }), ...(s?.author && { author: s.author }) }))
      })
      return
    }
    if (url.pathname === "/turn") {
      // No TURN here: public STUN only (ICE_SERVERS env may override with JSON).
      res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" }).end(process.env.ICE_SERVERS ?? JSON.stringify(STUN_ONLY))
      return
    }
    if (url.pathname.startsWith("/puzzle/")) return puzzle(req, res, url.pathname.slice("/puzzle/".length))
    if (url.pathname.startsWith("/paths/")) return paths(req, res, url.pathname.slice("/paths/".length))
    if (url.pathname === "/feedback") {
      const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" }
      if (req.method === "OPTIONS") return void res.writeHead(204, cors).end()
      if (req.method !== "POST") return void res.writeHead(405, cors).end("POST only\n")
      let body = ""
      req.on("data", (c) => {
        body += c
        if (body.length > 16_384) req.destroy()
      })
      req.on("end", () => {
        try {
          const fb = parseFeedback(body)
          const now = Date.now()
          if (options.dataDir) {
            const file = join(options.dataDir, feedbackKey(now, fb.id))
            mkdirSync(dirname(file), { recursive: true })
            writeFileSync(file, JSON.stringify({ ...fb, receivedAt: new Date(now).toISOString() }))
          } else {
            console.log("feedback", JSON.stringify(fb))
          }
          res.writeHead(204, cors).end()
        } catch (e) {
          res.writeHead(400, cors).end(`bad feedback: ${String(e)}\n`)
        }
      })
      return
    }
    if (url.pathname === "/health") {
      res.writeHead(200, { "content-type": "text/plain" }).end(`ok ${rooms.roomCount()} rooms\n`)
      return
    }
    const m = /^\/j\/([a-z0-9]{6,32})$/.exec(url.pathname)
    const secret = url.searchParams.get("k")
    if (m && secret && /^[a-z0-9]{8,64}$/.test(secret)) {
      const proto = (req.headers["x-forwarded-proto"] as string | undefined) ?? "http"
      const origin = `${proto}://${req.headers.host ?? "localhost"}`
      const appUrl = `cellmates://join?s=${encodeURIComponent(origin)}&r=${m[1]}&k=${secret}`
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(joinPage(appUrl))
      return
    }
    res.writeHead(404, { "content-type": "text/plain" }).end("not found\n")
  })

  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 2 * 1024 * 1024 })
  wss.on("connection", (socket) => {
    const member = { send: (text: string) => socket.readyState === socket.OPEN && socket.send(text) }
    // Liveness, so a vanished client (crash, kill, lost network: no close
    // frame, a half-open TCP connection) leaves instead of lingering:
    // - WebSocket pings: a missed pong ends the socket within 2 intervals.
    // - The app's own heartbeat (core/presence.ts): its OS may still answer
    //   pings for a frozen app, so once a client has sent one, SILENT_MS
    //   without hearing from it ends the socket too.
    let alive = true
    let heard: number | undefined
    socket.on("pong", () => (alive = true))
    const ping = setInterval(() => {
      if (!alive || (heard !== undefined && Date.now() - heard > SILENT_MS)) return socket.terminate()
      alive = false
      socket.ping()
    }, HEARTBEAT_MS)
    socket.on("message", (data) => {
      alive = true
      const text = data.toString()
      if (text === HEARTBEAT) {
        heard = Date.now()
        return void (socket.readyState === socket.OPEN && socket.send(HEARTBEAT_REPLY))
      }
      if (heard !== undefined) heard = Date.now()
      rooms.receive(member, text)
    })
    socket.on("close", () => {
      clearInterval(ping)
      rooms.leave(member)
    })
  })

  const saver = setInterval(() => rooms.flush(), 10_000)
  const sweeper = setInterval(() => rooms.sweep(), 1000)
  return new Promise((resolve) => {
    server.listen(options.port, options.host ?? "0.0.0.0", () => {
      const address = server.address()
      const port = typeof address === "object" && address ? address.port : options.port
      resolve({
        server,
        rooms,
        port,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(saver)
            clearInterval(sweeper)
            rooms.flush()
            for (const client of wss.clients) client.terminate()
            wss.close()
            server.close(() => done())
          }),
      })
    })
  })
}
