/**
 * Cloudflare Worker: the room server on the edge.
 *
 *   /ws?room=<id>   WebSocket → that room's Durable Object (hibernating sockets)
 *   /j/<id>?k=…     invite page (open in the app, or join in this browser)
 *   /s#<payload>    share page (open a shared puzzle in the app or the browser)
 *   /s              POST: store a long share payload in R2; /s/<id> serves it
 *   /turn           short-lived Cloudflare TURN credentials for calls
 *   /feedback       POST: app feedback, stored as JSON in R2
 *   /puzzle/<id>    SudokuPad short ids for the web app (CORS keeps browsers out)
 *   /health         liveness
 *   /fdroid/…       our F-Droid repo and its landing page, from R2
 *   anything else   the web app (static assets, served before the Worker)
 */
import {
  acceptShortPayload,
  type Departures,
  feedbackKey,
  HEARTBEAT,
  HEARTBEAT_REPLY,
  joinPage,
  MAX_SHORT_PAYLOAD_CHARS,
  parseFeedback,
  randomId,
  sharePage,
  SHORT_ID,
  STUN_ONLY,
  type SolveEvent,
  type TimerEvent,
} from "@variant-sudoku/core"
import { Effect } from "effect"
import { DurableObject } from "cloudflare:workers"
import { serveFdroid } from "./fdroid"
import { servePuzzle } from "./puzzle"
import { type Conn, handleAlarm, handleClose, handleMessage, type Member, type RoomDeps, type RoomStore, sha256 } from "./roomLogic"

export interface Env {
  readonly ROOMS: DurableObjectNamespace<Room>
  readonly TURN_KEY_ID?: string
  readonly TURN_KEY?: string
  readonly FEEDBACK?: R2Bucket
  readonly FDROID?: R2Bucket
  readonly SHARES?: R2Bucket
}

const ROOM_ID = /^[a-z0-9]{6,32}$/

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === "/ws") {
      const room = url.searchParams.get("room") ?? ""
      if (!ROOM_ID.test(room)) return new Response("missing or bad ?room=", { status: 400 })
      if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("expected a WebSocket upgrade", { status: 426 })
      return env.ROOMS.getByName(room).fetch(request)
    }
    const join = /^\/j\/([a-z0-9]{6,32})$/.exec(url.pathname)
    const secret = url.searchParams.get("k")
    if (join && secret && /^[a-z0-9]{8,64}$/.test(secret)) {
      const invite = `${url.origin}/j/${join[1]}?k=${secret}`
      const appUrl = `cellmates://join?s=${encodeURIComponent(url.origin)}&r=${join[1]}&k=${secret}`
      const webUrl = `${url.origin}/?invite=${encodeURIComponent(invite)}`
      return new Response(joinPage(appUrl, webUrl), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } })
    }
    if (url.pathname === "/s") return shareRoot(request, env)
    const short = /^\/s\/([a-z0-9]{6,32})$/.exec(url.pathname)
    if (short && SHORT_ID.test(short[1]!)) return shortLink(short[1]!, url, env)
    if (url.pathname === "/turn") return turn(env)
    if (url.pathname === "/feedback") return feedback(request, env)
    if (url.pathname.startsWith("/puzzle/")) {
      return servePuzzle(request, url.pathname.slice("/puzzle/".length), {
        fetchPuzzle: (u, init) => fetch(u, init),
        cache: caches.default,
        waitUntil: (p) => ctx.waitUntil(p),
      })
    }
    if (url.pathname === "/health") return new Response("ok\n")
    if (url.pathname === "/fdroid" || url.pathname.startsWith("/fdroid/")) return serveFdroid(request, url, env.FDROID)
    return new Response("not found\n", { status: 404 })
  },
} satisfies ExportedHandler<Env>

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" }

const HTML = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }

/** GET: the share page (payload in the fragment). POST: store a long payload behind a short link. */
const shareRoot = async (request: Request, env: Env): Promise<Response> => {
  if (request.method === "GET") return new Response(sharePage({ web: true }), { headers: HTML })
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })
  if (request.method !== "POST") return new Response("GET or POST\n", { status: 405, headers: CORS })
  if (!env.SHARES) return new Response("short links are not configured\n", { status: 503, headers: CORS })
  const body = await request.text()
  if (body.length > MAX_SHORT_PAYLOAD_CHARS + 16) return new Response("too large\n", { status: 413, headers: CORS })
  const r = await Effect.runPromise(Effect.result(acceptShortPayload(body)))
  if (r._tag === "Failure") return new Response(`bad share: ${r.failure.reason}\n`, { status: 400, headers: CORS })
  const id = randomId(10)
  await env.SHARES.put(`s/${id}`, body.trim(), { httpMetadata: { contentType: "text/plain" } })
  return Response.json({ id }, { headers: CORS })
}

/** A short link: its page, or (?raw) the payload for the app. */
const shortLink = async (id: string, url: URL, env: Env): Promise<Response> => {
  const obj = await env.SHARES?.get(`s/${id}`)
  if (!obj) return new Response("no such link\n", { status: 404 })
  const payload = await obj.text()
  if (url.searchParams.has("raw")) return new Response(payload, { headers: { "content-type": "text/plain", "access-control-allow-origin": "*" } })
  const r = await Effect.runPromise(Effect.result(acceptShortPayload(payload)))
  const s = r._tag === "Success" ? r.success : undefined
  return new Response(sharePage({ payload, web: true, ...(s?.title && { title: s.title }), ...(s?.author && { author: s.author }) }), { headers: HTML })
}

/** Store one feedback entry in R2 under feedback/<date>/<id>.json (same id = update). */
const feedback = async (request: Request, env: Env): Promise<Response> => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })
  if (request.method !== "POST") return new Response("POST only\n", { status: 405, headers: CORS })
  if (!env.FEEDBACK) return new Response("feedback is not configured\n", { status: 503, headers: CORS })
  let body
  try {
    body = parseFeedback(await request.text())
  } catch (e) {
    return new Response(`bad feedback: ${String(e)}\n`, { status: 400, headers: CORS })
  }
  const now = Date.now()
  const entry = { ...body, receivedAt: new Date(now).toISOString(), country: (request as { cf?: { country?: string } }).cf?.country }
  await env.FEEDBACK.put(feedbackKey(now, body.id), JSON.stringify(entry), { httpMetadata: { contentType: "application/json" } })
  return new Response(null, { status: 204, headers: CORS })
}

/** Mint TURN credentials (valid 6 h) from the stack's TURN key; STUN only without one. */
const turn = async (env: Env): Promise<Response> => {
  const headers = { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*" }
  if (!env.TURN_KEY_ID || !env.TURN_KEY) return new Response(JSON.stringify(STUN_ONLY), { headers })
  const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.TURN_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ ttl: 6 * 3600 }),
  })
  if (!res.ok) return new Response(JSON.stringify(STUN_ONLY), { headers })
  return new Response(await res.text(), { headers })
}

/**
 * One Durable Object per room. Sockets hibernate between messages; each
 * socket's member info is its attachment, the puzzle and log are in SQLite.
 * Heartbeats are answered by the runtime without waking the object; the
 * alarm reads their timestamps to drop silent sockets (see roomLogic).
 */
export class Room extends DurableObject<Env> {
  private readonly store: RoomStore

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(HEARTBEAT, HEARTBEAT_REPLY))
    const sql = ctx.storage.sql
    sql.exec("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    sql.exec("CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, k TEXT UNIQUE NOT NULL, json TEXT NOT NULL)")
    sql.exec("CREATE TABLE IF NOT EXISTS timer (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, json TEXT NOT NULL)")
    this.store = {
      meta: () => {
        const rows = sql.exec<{ key: string; value: string }>("SELECT key, value FROM meta").toArray()
        const get = (k: string) => rows.find((r) => r.key === k)?.value
        const secretHash = get("secretHash")
        const puzzle = get("puzzle")
        return secretHash && puzzle ? { secretHash, puzzle: JSON.parse(puzzle) as unknown } : undefined
      },
      create: (secretHash, puzzle) => {
        sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('secretHash', ?), ('puzzle', ?)", secretHash, JSON.stringify(puzzle))
      },
      events: () => sql.exec<{ json: string }>("SELECT json FROM events ORDER BY seq").toArray().map((r) => JSON.parse(r.json) as SolveEvent),
      append: (events) => {
        const fresh: Array<SolveEvent> = []
        for (const e of events) {
          const k = `${e.stamp.t}|${e.stamp.actor}`
          const cursor = sql.exec("INSERT OR IGNORE INTO events (k, json) VALUES (?, ?)", k, JSON.stringify(e))
          if (cursor.rowsWritten > 0) fresh.push(e)
        }
        return fresh
      },
      timer: () => sql.exec<{ json: string }>("SELECT json FROM timer ORDER BY seq").toArray().map((r) => JSON.parse(r.json) as TimerEvent),
      appendTimer: (e) => void sql.exec("INSERT OR IGNORE INTO timer (id, json) VALUES (?, ?)", e.id, JSON.stringify(e)),
      departures: () => {
        const row = sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'departures'").toArray()[0]
        return row ? (JSON.parse(row.value) as Departures) : []
      },
      setDepartures: (departures) => {
        sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('departures', ?)", JSON.stringify(departures))
      },
    }
  }

  private conn(ws: WebSocket): Conn {
    const attachment = () => (ws.deserializeAttachment() as { id: string; member?: Member } | null) ?? { id: "" }
    return {
      id: attachment().id,
      send: (text) => {
        try {
          ws.send(text)
        } catch {
          // socket already closing
        }
      },
      close: (code, reason) => ws.close(code, reason),
      member: () => attachment().member,
      setMember: (member) => {
        const { id } = attachment()
        ws.serializeAttachment(member ? { id, member } : { id })
      },
      lastHeard: () => this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? null,
    }
  }

  private deps(room: string): RoomDeps {
    return {
      room,
      store: this.store,
      conns: () => this.ctx.getWebSockets().map((ws) => this.conn(ws)),
      hash: sha256,
      now: Date.now,
      setAlarm: (at) => void (at === undefined ? this.ctx.storage.deleteAlarm() : this.ctx.storage.setAlarm(at)),
    }
  }

  /** The room id is the object's name (the Worker addresses it with getByName). */
  private roomId(): string {
    return this.ctx.id.name ?? ""
  }

  override async fetch(_request: Request): Promise<Response> {
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1])
    // A stable id per socket, kept across hibernation (see Conn in roomLogic).
    pair[1].serializeAttachment({ id: crypto.randomUUID() })
    return new Response(null, { status: 101, webSocket: pair[0] })
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const text = typeof message === "string" ? message : new TextDecoder().decode(message)
    await handleMessage(this.deps(this.roomId()), this.conn(ws), text)
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    handleClose(this.deps(this.roomId()), this.conn(ws))
    try {
      ws.close(code, reason)
    } catch {
      // already closed
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    handleClose(this.deps(this.roomId()), this.conn(ws))
  }

  override async alarm(): Promise<void> {
    handleAlarm(this.deps(this.roomId()))
  }
}
