/**
 * The room server: HTTP for invite links and health, WebSocket (`/ws`) for
 * rooms. Small enough to run anywhere Node runs (a VPS, a home box behind
 * Tailscale Funnel); stores rooms as JSON files when given a data dir.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { WebSocketServer } from "ws"
import { Rooms, type RoomsOptions } from "./rooms"

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** The page an invite link opens in a browser: hands the invite to the app. */
export const joinPage = (appUrl: string): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Join a puzzle · Variant Sudoku</title>
<style>
  :root { color-scheme: light dark; --bg: #F6F4EF; --ink: #1C1A17; --dim: #5D5850; --line: #DAD5CB; }
  @media (prefers-color-scheme: dark) { :root { --bg: #171614; --ink: #ECE8E0; --dim: #B3ADA2; --line: #3A3732; } }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.5 system-ui, sans-serif; }
  main { max-width: 420px; margin: 0 auto; padding: 96px 24px; text-align: center; }
  h1 { font-size: 22px; margin: 0 0 8px; } p { color: var(--dim); margin: 0 0 24px; }
  a.btn { display: block; padding: 14px; border-radius: 10px; background: var(--ink); color: var(--bg); text-decoration: none; font-weight: 600; }
  small { display: block; margin-top: 20px; color: var(--dim); }
</style></head>
<body><main>
  <h1>You're invited to solve a puzzle together</h1>
  <p>Open it in Variant Sudoku to join the board and the call.</p>
  <a class="btn" href="${esc(appUrl)}">Open in Variant Sudoku</a>
  <small>Don't have the app yet? Ask whoever sent this link for the APK. Then come back and tap the button.</small>
</main>
<script>setTimeout(function () { location.href = ${JSON.stringify(appUrl)} }, 300)</script>
</body></html>`

export interface ServerOptions extends RoomsOptions {
  readonly port: number
  readonly host?: string
}

export const startServer = (options: ServerOptions): Promise<{ server: Server; rooms: Rooms; port: number; close: () => Promise<void> }> => {
  const rooms = new Rooms(options)
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://localhost")
    if (url.pathname === "/health") {
      res.writeHead(200, { "content-type": "text/plain" }).end(`ok ${rooms.roomCount()} rooms\n`)
      return
    }
    const m = /^\/j\/([a-z0-9]{6,32})$/.exec(url.pathname)
    const secret = url.searchParams.get("k")
    if (m && secret && /^[a-z0-9]{8,64}$/.test(secret)) {
      const proto = (req.headers["x-forwarded-proto"] as string | undefined) ?? "http"
      const origin = `${proto}://${req.headers.host ?? "localhost"}`
      const appUrl = `variantsudoku://join?s=${encodeURIComponent(origin)}&r=${m[1]}&k=${secret}`
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(joinPage(appUrl))
      return
    }
    res.writeHead(404, { "content-type": "text/plain" }).end("not found\n")
  })

  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 2 * 1024 * 1024 })
  wss.on("connection", (socket) => {
    const member = { send: (text: string) => socket.readyState === socket.OPEN && socket.send(text) }
    // Keepalive: phones on mobile networks drop idle sockets.
    let alive = true
    socket.on("pong", () => (alive = true))
    const ping = setInterval(() => {
      if (!alive) return socket.terminate()
      alive = false
      socket.ping()
    }, 25_000)
    socket.on("message", (data) => rooms.receive(member, data.toString()))
    socket.on("close", () => {
      clearInterval(ping)
      rooms.leave(member)
    })
  })

  const saver = setInterval(() => rooms.flush(), 10_000)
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
            rooms.flush()
            for (const client of wss.clients) client.terminate()
            wss.close()
            server.close(() => done())
          }),
      })
    })
  })
}
