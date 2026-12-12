import { afterEach, assert, describe, it } from "@effect/vitest"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type ClientMessage, foldTimer, parseServerMessage, type ServerMessage, type SolveEvent, timerElapsed } from "@variant-sudoku/core"
import WebSocket from "ws"
import { Rooms } from "../src/rooms"
import { startServer } from "../src/server"

type Running = Awaited<ReturnType<typeof startServer>>
let running: Running | undefined
afterEach(async () => {
  await running?.close()
  running = undefined
})

/** A test client that collects server messages and can wait for one. */
const client = async (port: number) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`)
  const inbox: Array<ServerMessage> = []
  const waiters: Array<() => void> = []
  const raw: Array<string> = []
  ws.on("message", (d) => {
    const text = d.toString()
    if (text.startsWith("{")) inbox.push(parseServerMessage(text))
    else raw.push(text)
    waiters.splice(0).forEach((w) => w())
  })
  await new Promise<void>((r) => ws.on("open", () => r()))
  const next = async <T extends ServerMessage["_tag"]>(tag: T): Promise<Extract<ServerMessage, { _tag: T }>> => {
    for (;;) {
      const i = inbox.findIndex((m) => m._tag === tag)
      if (i >= 0) return inbox.splice(i, 1)[0] as Extract<ServerMessage, { _tag: T }>
      await new Promise<void>((r) => waiters.push(r))
    }
  }
  return {
    send: (m: ClientMessage) => ws.send(JSON.stringify(m)),
    sendText: (t: string) => ws.send(t),
    next,
    inbox,
    raw,
    close: () => ws.close(),
    /** Vanish without a close frame, like a killed app. */
    kill: () => ws.terminate(),
  }
}

const ev = (t: number, actor: string, cell: number, digit: string): SolveEvent => ({
  stamp: { t: `${String(t).padStart(13, "0")}.0000`, actor },
  op: { _tag: "SetValue", cells: [cell], digit },
})
const puzzle = { rows: 9, cols: 9, meta: { source: "f-puzzles", title: "Room test" }, givens: [], regions: [], constraints: [], drawing: [] }

describe("room server", () => {
  it("creates a room, relays edits, presence and signals, and replays history to late joiners", async () => {
    running = await startServer({ port: 0, host: "127.0.0.1" })
    const a = await client(running.port)
    a.send({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "alice", name: "Alice", puzzle, events: [ev(1, "alice", 3, "4")] })
    const wa = await a.next("Welcome")
    assert.deepStrictEqual(wa.peers, [])
    assert.strictEqual(wa.events.length, 1)

    const b = await client(running.port)
    b.send({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "bob", name: "Bob" })
    const wb = await b.next("Welcome")
    assert.deepStrictEqual((wb.puzzle as typeof puzzle).meta.title, "Room test")
    assert.deepStrictEqual(wb.events, [ev(1, "alice", 3, "4")])
    assert.deepStrictEqual(wb.peers, [{ actor: "alice", name: "Alice" }])
    assert.deepStrictEqual(await a.next("PeerJoined"), { _tag: "PeerJoined", actor: "bob", name: "Bob" })

    b.send({ _tag: "Events", events: [ev(2, "bob", 4, "5"), ev(1, "alice", 3, "4")] })
    const relayed = await a.next("Events")
    assert.deepStrictEqual(relayed.events, [ev(2, "bob", 4, "5")]) // the duplicate is dropped

    a.send({ _tag: "Presence", selection: [10, 11], ping: 11 })
    assert.deepStrictEqual(await b.next("Presence"), { _tag: "Presence", actor: "alice", selection: [10, 11], ping: 11 })

    const hint = { asker: "alice", spots: [], rung: 0, watch: [1, 2], key: "x" }
    a.send({ _tag: "Hint", hint })
    assert.deepStrictEqual(await b.next("Hint"), { _tag: "Hint", actor: "alice", hint })
    b.send({ _tag: "Hint", hint: null })
    assert.deepStrictEqual(await a.next("Hint"), { _tag: "Hint", actor: "bob", hint: null })

    a.send({ _tag: "Signal", to: "bob", data: { type: "offer", sdp: "x" } })
    assert.deepStrictEqual(await b.next("Signal"), { _tag: "Signal", from: "alice", data: { type: "offer", sdp: "x" } })

    b.send({ _tag: "Bye", away: false })
    b.close()
    assert.deepStrictEqual(await a.next("PeerLeft"), { _tag: "PeerLeft", actor: "bob" })

    const c = await client(running.port)
    c.send({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "carol", name: "Carol" })
    assert.strictEqual((await c.next("Welcome")).events.length, 2)
    a.close()
    c.close()
  })

  it("shares the clock: seeds it, relays pauses with an ack, pauses when everyone leaves, and keeps it on disk", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "vs-timer-"))
    running = await startServer({ port: 0, host: "127.0.0.1", dataDir })
    const hello = { _tag: "Hello", room: "room00006", secret: "secret0006" } as const
    const a = await client(running.port)
    a.send({ ...hello, actor: "alice", name: "Alice", puzzle, timer: { elapsedMs: 60_000, running: true } })
    const wa = await a.next("Welcome")
    assert.isAtLeast(timerElapsed(foldTimer(wa.timer!), wa.now!), 60_000)

    const b = await client(running.port)
    b.send({ ...hello, actor: "bob", name: "Bob" })
    const wb = await b.next("Welcome")
    assert.strictEqual(wb.timer!.length, 1)

    b.send({ _tag: "Timer", id: "p1", op: { _tag: "Pause", reason: "user" } })
    assert.strictEqual((await b.next("Timer")).ack, "p1")
    const seen = await a.next("Timer")
    assert.deepStrictEqual(seen.events.map((e) => [e.id, e.actor, e.op._tag]), [["p1", "bob", "Pause"]])
    a.send({ _tag: "Timer", id: "r1", op: { _tag: "Run" } })
    await a.next("Timer")
    await b.next("Timer")

    a.close()
    b.close()
    await new Promise((r) => setTimeout(r, 50))
    await running.close()
    running = await startServer({ port: 0, host: "127.0.0.1", dataDir })
    const c = await client(running.port)
    c.send({ ...hello, actor: "carol", name: "Carol" })
    const wc = await c.next("Welcome")
    const reasons = wc.timer!.map((e) => (e.op._tag === "Pause" ? e.op.reason : e.op._tag))
    // seed, bob's pause, alice's resume, the room's pause when the last one left, and its resume as carol joined
    assert.deepStrictEqual(reasons, ["Set", "user", "Run", "left", "Run"])
    c.close()
  })

  it("answers heartbeats, and shows a vanished member as reconnecting", async () => {
    running = await startServer({ port: 0, host: "127.0.0.1" })
    const a = await client(running.port)
    a.send({ _tag: "Hello", room: "room00006", secret: "secret0006", actor: "alice", name: "Alice", puzzle })
    await a.next("Welcome")
    a.sendText("ping")
    const b = await client(running.port)
    b.send({ _tag: "Hello", room: "room00006", secret: "secret0006", actor: "bob", name: "Bob" })
    await b.next("Welcome")
    await a.next("PeerJoined")
    assert.deepStrictEqual(a.raw, ["pong"])
    b.kill()
    assert.deepStrictEqual(await a.next("PeerAway"), { _tag: "PeerAway", actor: "bob", status: "reconnecting" })
    const b2 = await client(running.port)
    b2.send({ _tag: "Hello", room: "room00006", secret: "secret0006", actor: "bob", name: "Bob" })
    await b2.next("Welcome")
    assert.deepStrictEqual(await a.next("PeerJoined"), { _tag: "PeerJoined", actor: "bob", name: "Bob" })
    a.close(); b2.close()
  })

  it("lets a peek see the room without joining it", async () => {
    running = await startServer({ port: 0, host: "127.0.0.1" })
    const a = await client(running.port)
    a.send({ _tag: "Hello", room: "room00005", secret: "secret0005", actor: "alice", name: "Alice", puzzle })
    await a.next("Welcome")
    const peek = await client(running.port)
    peek.send({ _tag: "Hello", room: "room00005", secret: "secret0005", actor: "bob", name: "Bob", peek: true })
    assert.deepStrictEqual((await peek.next("Welcome")).peers, [{ actor: "alice", name: "Alice" }])
    peek.send({ _tag: "Presence", selection: [1], ping: null })
    assert.strictEqual((await peek.next("Error")).reason, "Say Hello first")
    await new Promise((r) => setTimeout(r, 50))
    assert.isFalse(a.inbox.some((m) => m._tag === "PeerJoined"))
    a.close(); peek.close()
  })

  it("rejects a wrong secret and unknown rooms", async () => {
    running = await startServer({ port: 0, host: "127.0.0.1" })
    const a = await client(running.port)
    a.send({ _tag: "Hello", room: "room00002", secret: "secret0002", actor: "alice", name: "A", puzzle })
    await a.next("Welcome")
    const b = await client(running.port)
    b.send({ _tag: "Hello", room: "room00002", secret: "wrongwrong", actor: "bob", name: "B" })
    assert.strictEqual((await b.next("Error")).reason, "Wrong invite secret")
    const c = await client(running.port)
    c.send({ _tag: "Hello", room: "nosuchroom", secret: "secret0003", actor: "carol", name: "C" })
    assert.strictEqual((await c.next("Error")).reason, "This room has ended or never existed")
    a.close(); b.close(); c.close()
  })

  it("keeps rooms on disk across restarts", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "vs-rooms-"))
    running = await startServer({ port: 0, host: "127.0.0.1", dataDir })
    const a = await client(running.port)
    a.send({ _tag: "Hello", room: "room00003", secret: "secret0003", actor: "alice", name: "A", puzzle, events: [ev(5, "alice", 1, "9")] })
    await a.next("Welcome")
    a.close()
    await new Promise((r) => setTimeout(r, 50))
    await running.close()
    running = await startServer({ port: 0, host: "127.0.0.1", dataDir })
    const b = await client(running.port)
    b.send({ _tag: "Hello", room: "room00003", secret: "secret0003", actor: "bob", name: "B" })
    assert.deepStrictEqual((await b.next("Welcome")).events, [ev(5, "alice", 1, "9")])
    b.close()
  })

  it("keeps shared routes per puzzle, one per key, and returns the map", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "paths-"))
    running = await startServer({ port: 0, host: "127.0.0.1", dataDir })
    const url = `http://127.0.0.1:${running.port}/paths/0123456789abcdef`
    const post = (key: string, route: Array<number>) =>
      fetch(url, { method: "POST", body: JSON.stringify({ key, summary: { v: 1, route, ranks: [255, 0] } }) })
    assert.deepStrictEqual(await (await fetch(url)).json(), { v: 1, count: 0, tree: { region: -1, count: 0, children: [] } })
    assert.strictEqual((await post("aaaaaaaaaaaaaaaa", [4, 1])).status, 200)
    assert.strictEqual((await post("bbbbbbbbbbbbbbbb", [4, 7])).status, 200)
    // the same key again replaces its route (a room posting from a second device)
    const map = await (await post("aaaaaaaaaaaaaaaa", [2, 4])).json() as { count: number; tree: { children: Array<{ region: number; count: number }> } }
    assert.strictEqual(map.count, 2)
    assert.deepStrictEqual(map.tree.children.map((c) => [c.region, c.count]), [[2, 1], [4, 1]])
    assert.strictEqual((await post("not-a-key", [1])).status, 400)
    assert.strictEqual((await fetch(url, { method: "POST", body: "{" })).status, 400)
    assert.strictEqual((await fetch(`http://127.0.0.1:${running.port}/paths/nope`)).status, 404)
    // kept on disk, one file per puzzle
    assert.include(readFileSync(join(dataDir, "paths", "0123456789abcdef.json"), "utf8"), "aaaaaaaaaaaaaaaa")
  })

  it("stores feedback and rejects junk", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "vs-fb-"))
    running = await startServer({ port: 0, host: "127.0.0.1", dataDir })
    const post = (body: string) => fetch(`http://127.0.0.1:${running!.port}/feedback`, { method: "POST", body })
    const fb = { id: "abcd1234efgh5678", rating: "good", context: { app: "t", platform: "web", screen: "library" } }
    assert.strictEqual((await post(JSON.stringify(fb))).status, 204)
    assert.strictEqual((await post(JSON.stringify({ ...fb, text: "lovely" }))).status, 204) // same id: update
    assert.strictEqual((await post(JSON.stringify({ rating: "good" }))).status, 400)
    const { readdirSync } = await import("node:fs")
    const days = readdirSync(join(dataDir, "feedback"))
    assert.strictEqual(readdirSync(join(dataDir, "feedback", days[0]!)).length, 1)
  })

  it("serves the join page for invite links", async () => {
    running = await startServer({ port: 0, host: "127.0.0.1" })
    const res = await fetch(`http://127.0.0.1:${running.port}/j/room00004?k=secret0004`)
    const html = await res.text()
    assert.strictEqual(res.status, 200)
    assert.include(html, "cellmates://join?s=http%3A%2F%2F127.0.0.1")
    assert.include(html, "r=room00004&#38;k=secret0004")
    assert.strictEqual((await fetch(`http://127.0.0.1:${running.port}/j/room00004`)).status, 404)
  })
})

describe("GET /puzzle/:id", () => {
  // A fake SudokuPad: synthetic bodies only, and a count of upstream calls.
  const upstream = (bodies: Record<string, string>) => {
    const calls: Array<string> = []
    const fetchPuzzle = async (url: string) => {
      calls.push(url)
      const id = url.slice(url.lastIndexOf("/") + 1)
      const body = bodies[id]
      return body === undefined ? new Response("nope", { status: 404 }) : new Response(body, { status: 200 })
    }
    return { calls, fetchPuzzle }
  }

  it("forwards to SudokuPad's API with CORS open, and caches the answer", async () => {
    const up = upstream({ abc123xyz: "sclFAKEPAYLOAD" })
    running = await startServer({ port: 0, host: "127.0.0.1", fetchPuzzle: up.fetchPuzzle })
    const base = `http://127.0.0.1:${running.port}/puzzle/abc123xyz`
    const res = await fetch(base, { headers: { origin: "https://cellmates.example" } })
    assert.strictEqual(res.status, 200)
    assert.strictEqual(res.headers.get("access-control-allow-origin"), "*")
    assert.strictEqual(await res.text(), "sclFAKEPAYLOAD")
    assert.strictEqual(await (await fetch(base)).text(), "sclFAKEPAYLOAD")
    assert.deepStrictEqual(up.calls, ["https://sudokupad.app/api/puzzle/abc123xyz"])
  })

  it("passes a 404 through and rejects ids that aren't SudokuPad ids", async () => {
    const up = upstream({})
    running = await startServer({ port: 0, host: "127.0.0.1", fetchPuzzle: up.fetchPuzzle })
    const base = `http://127.0.0.1:${running.port}/puzzle/`
    const missing = await fetch(`${base}missing1`)
    assert.strictEqual(missing.status, 404)
    assert.strictEqual(missing.headers.get("access-control-allow-origin"), "*")
    assert.strictEqual((await fetch(`${base}..%2Fadmin`)).status, 400)
    assert.strictEqual((await fetch(`${base}abc`)).status, 400)
    assert.deepStrictEqual(up.calls, ["https://sudokupad.app/api/puzzle/missing1"])
  })

  it("refuses oversized answers and reports upstream failures as 502", async () => {
    const fetchPuzzle = async (url: string) => {
      if (url.endsWith("down1234")) throw new Error("ECONNREFUSED")
      return new Response("x".repeat(600_000), { status: 200 })
    }
    running = await startServer({ port: 0, host: "127.0.0.1", fetchPuzzle })
    const base = `http://127.0.0.1:${running.port}/puzzle/`
    assert.strictEqual((await fetch(`${base}huge1234`)).status, 502)
    assert.strictEqual((await fetch(`${base}down1234`)).status, 502)
  })
})

describe("room presence", () => {
  const setup = () => {
    let now = 0
    const rooms = new Rooms({ now: () => now })
    const member = () => {
      const inbox: Array<ServerMessage> = []
      const m = { send: (t: string) => void inbox.push(parseServerMessage(t)), inbox }
      return m
    }
    const hello = (m: ReturnType<typeof member>, actor: string) =>
      rooms.receive(m, JSON.stringify({ _tag: "Hello", room: "room00007", secret: "secret0007", actor, name: actor, puzzle } satisfies ClientMessage))
    return { rooms, member, hello, tick: (ms: number) => void ((now += ms), rooms.sweep()) }
  }
  const tags = (inbox: ReadonlyArray<ServerMessage>) => inbox.map((m) => m._tag)

  it("lets a dropped member go after the grace period, not before", () => {
    const { rooms, member, hello, tick } = setup()
    const a = member()
    const b = member()
    hello(a, "alice")
    hello(b, "bob")
    rooms.leave(b)
    tick(15_000) // the client's longest backoff
    assert.deepStrictEqual(tags(a.inbox), ["Welcome", "PeerJoined", "PeerAway"])
    tick(5_000)
    assert.deepStrictEqual(a.inbox.at(-1), { _tag: "PeerLeft", actor: "bob" })
  })

  it("doesn't flicker when a member reconnects within the grace period", () => {
    const { rooms, member, hello, tick } = setup()
    const a = member()
    hello(a, "alice")
    const b = member()
    hello(b, "bob")
    rooms.leave(b)
    tick(10_000)
    const b2 = member()
    hello(b2, "bob")
    tick(60_000)
    assert.deepStrictEqual(tags(a.inbox), ["Welcome", "PeerJoined", "PeerAway", "PeerJoined"])
    assert.deepStrictEqual((b2.inbox[0] as Extract<ServerMessage, { _tag: "Welcome" }>).peers, [{ actor: "alice", name: "alice" }])
  })

  it("shows a backgrounded member as away, to newcomers too, then as left", () => {
    const { rooms, member, hello, tick } = setup()
    const a = member()
    hello(a, "alice")
    const b = member()
    hello(b, "bob")
    rooms.receive(b, JSON.stringify({ _tag: "Bye", away: true }))
    rooms.leave(b) // the socket closing after the Bye changes nothing
    assert.deepStrictEqual(a.inbox.at(-1), { _tag: "PeerAway", actor: "bob", status: "away" })
    const c = member()
    hello(c, "carol")
    assert.deepStrictEqual((c.inbox[0] as Extract<ServerMessage, { _tag: "Welcome" }>).peers, [
      { actor: "alice", name: "alice" },
      { actor: "bob", name: "bob", status: "away" },
    ])
    tick(2 * 60_000)
    assert.deepStrictEqual(a.inbox.at(-1), { _tag: "PeerLeft", actor: "bob" })
    assert.deepStrictEqual(c.inbox.at(-1), { _tag: "PeerLeft", actor: "bob" })
  })

  it("keeps a room while someone is only away, and forgets it after", () => {
    const { rooms, member, hello, tick } = setup()
    const a = member()
    hello(a, "alice")
    rooms.receive(a, JSON.stringify({ _tag: "Bye", away: true }))
    assert.strictEqual(rooms.roomCount(), 1)
    tick(2 * 60_000)
    assert.strictEqual(rooms.roomCount(), 0)
  })
})

describe("share links", () => {
  it("stores a short link, serves its page and raw payload, and refuses junk", async () => {
    const { encodeSharePayload, makeShared } = await import("@variant-sudoku/core")
    running = await startServer({ port: 0, host: "127.0.0.1", dataDir: mkdtempSync(join(tmpdir(), "share-")) })
    const base = `http://127.0.0.1:${running.port}`
    const payload = encodeSharePayload(makeShared({ ...puzzle, meta: { source: "f-puzzles", title: "Share test", author: "Tests" }, regions: Array(81).fill(0) } as never))
    const posted = await fetch(`${base}/s`, { method: "POST", body: payload })
    assert.strictEqual(posted.status, 200)
    const { id } = (await posted.json()) as { id: string }
    assert.match(id, /^[a-z0-9]{10}$/)
    assert.strictEqual(await (await fetch(`${base}/s/${id}?raw=1`)).text(), payload)
    const page = await (await fetch(`${base}/s/${id}`)).text()
    assert.include(page, "“Share test” by Tests")
    assert.include(page, JSON.stringify(payload))
    assert.include(await (await fetch(`${base}/s`)).text(), "location.hash")
    assert.strictEqual((await fetch(`${base}/s`, { method: "POST", body: "1junk" })).status, 400)
    assert.strictEqual((await fetch(`${base}/s/zzzzzzzzzz`)).status, 404)
  })
})
