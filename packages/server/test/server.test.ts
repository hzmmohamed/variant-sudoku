import { afterEach, assert, describe, it } from "@effect/vitest"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type ClientMessage, foldTimer, parseServerMessage, type ServerMessage, type SolveEvent, timerElapsed } from "@variant-sudoku/core"
import WebSocket from "ws"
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
  ws.on("message", (d) => {
    inbox.push(parseServerMessage(d.toString()))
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
  return { send: (m: ClientMessage) => ws.send(JSON.stringify(m)), next, inbox, close: () => ws.close() }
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

    a.send({ _tag: "Signal", to: "bob", data: { type: "offer", sdp: "x" } })
    assert.deepStrictEqual(await b.next("Signal"), { _tag: "Signal", from: "alice", data: { type: "offer", sdp: "x" } })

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
