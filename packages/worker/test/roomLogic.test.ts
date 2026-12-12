import { assert, describe, it } from "@effect/vitest"
import { type ClientMessage, type Departures, foldTimer, parseServerMessage, ROOM_ACTOR, type ServerMessage, type SolveEvent, type TimerEvent, timerElapsed } from "@variant-sudoku/core"
import { type Conn, handleAlarm, handleClose, handleMessage, type Member, type RoomDeps, type RoomStore, sha256 } from "../src/roomLogic"

/** In-memory twin of the Durable Object: a store and a set of sockets. */
const room = (id = "room00001") => {
  let meta: { secretHash: string; puzzle: unknown } | undefined
  const log: Array<SolveEvent> = []
  const timer: Array<TimerEvent> = []
  let departures: Departures = []
  let now = 1_000_000
  let alarm: number | undefined
  const store: RoomStore = {
    departures: () => departures,
    setDepartures: (ds) => void (departures = ds),
    meta: () => meta,
    create: (secretHash, puzzle) => void (meta = { secretHash, puzzle }),
    events: () => [...log],
    append: (events) => {
      const fresh = events.filter((e) => !log.some((l) => l.stamp.t === e.stamp.t && l.stamp.actor === e.stamp.actor))
      log.push(...fresh)
      return fresh
    },
    timer: () => [...timer],
    appendTimer: (e) => void (timer.some((t) => t.id === e.id) || timer.push(e)),
  }
  const sockets = new Set<Conn & { inbox: Array<ServerMessage> }>()
  // Like the Durable Object, hand out fresh wrapper objects on every call:
  // logic must not rely on object identity of connections.
  const deps: RoomDeps = {
    room: id,
    store,
    conns: () => [...sockets].map((s) => ({ ...s })),
    hash: sha256,
    now: () => now,
    setAlarm: (at) => void (alarm = at),
  }
  const connect = () => {
    let member: Member | undefined
    let heard: number | null = null
    const conn = {
      lastHeard: () => heard,
      id: crypto.randomUUID(),
      inbox: [] as Array<ServerMessage>,
      send: (t: string) => conn.inbox.push(parseServerMessage(t)),
      close: () => sockets.delete(conn),
      member: () => member,
      setMember: (m: Member | undefined) => void (member = m),
    }
    sockets.add(conn)
    return {
      conn,
      say: (m: ClientMessage) => handleMessage(deps, conn, JSON.stringify(m)),
      last: <T extends ServerMessage["_tag"]>(tag: T) => conn.inbox.filter((m) => m._tag === tag).at(-1) as Extract<ServerMessage, { _tag: T }> | undefined,
      leave: () => {
        handleClose(deps, conn)
        sockets.delete(conn)
      },
      /** The runtime answered a heartbeat (without waking the object). */
      heartbeat: () => void (heard = now),
      open: () => sockets.has(conn),
    }
  }
  /** Let time pass; the alarm fires when it's due, as the runtime would. */
  const tick = (ms: number) => {
    const until = now + ms
    while (alarm !== undefined && alarm <= until) {
      now = alarm
      alarm = undefined
      handleAlarm(deps)
    }
    now = until
  }
  return { connect, log, timer, tick, now: () => now, alarm: () => alarm, departures: () => departures }
}

const ev = (t: number, actor: string, cell: number, digit: string): SolveEvent => ({
  stamp: { t: `${String(t).padStart(13, "0")}.0000`, actor },
  op: { _tag: "SetValue", cells: [cell], digit },
})
const puzzle = { meta: { title: "DO test" } }

describe("room logic (Durable Object)", () => {
  it("creates, joins, relays and replays like the Node server", async () => {
    const r = room()
    const a = r.connect()
    await a.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "alice", name: "Alice", puzzle, events: [ev(1, "alice", 1, "5")] })
    assert.deepStrictEqual(a.last("Welcome")?.peers, [])

    const b = r.connect()
    await b.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "bob", name: "Bob" })
    assert.deepStrictEqual(b.last("Welcome")?.events, [ev(1, "alice", 1, "5")])
    assert.deepStrictEqual(b.last("Welcome")?.peers, [{ actor: "alice", name: "Alice" }])
    assert.deepStrictEqual(a.last("PeerJoined"), { _tag: "PeerJoined", actor: "bob", name: "Bob" })
    // Nobody hears their own broadcasts.
    assert.isFalse(b.conn.inbox.some((m) => m._tag === "PeerJoined"))

    await b.say({ _tag: "Events", events: [ev(2, "bob", 2, "6"), ev(1, "alice", 1, "5")] })
    assert.deepStrictEqual(a.last("Events")?.events, [ev(2, "bob", 2, "6")])
    assert.strictEqual(r.log.length, 2)

    await a.say({ _tag: "Presence", selection: [4], ping: 4 })
    assert.deepStrictEqual(b.last("Presence"), { _tag: "Presence", actor: "alice", selection: [4], ping: 4 })
    assert.isUndefined(a.last("Presence"))
    const hint = { asker: "alice", spots: [], rung: 0, watch: [4], key: "x" }
    await a.say({ _tag: "Hint", hint })
    assert.deepStrictEqual(b.last("Hint"), { _tag: "Hint", actor: "alice", hint })
    assert.isUndefined(a.last("Hint"))
    await a.say({ _tag: "Signal", to: "bob", data: { candidate: "x" } })
    assert.deepStrictEqual(b.last("Signal"), { _tag: "Signal", from: "alice", data: { candidate: "x" } })

    await b.say({ _tag: "Bye", away: false })
    b.leave()
    assert.deepStrictEqual(a.last("PeerLeft"), { _tag: "PeerLeft", actor: "bob" })
  })

  it("shares one clock: seeded by the creator, paused by anyone, paused by the room when everyone is away", async () => {
    const r = room()
    const hello = { _tag: "Hello", room: "room00001", secret: "secret0001" } as const
    const a = r.connect()
    await a.say({ ...hello, actor: "alice", name: "Alice", puzzle, timer: { elapsedMs: 30_000, running: true } })
    const wa = a.last("Welcome")!
    assert.strictEqual(timerElapsed(foldTimer(wa.timer!), wa.now!), 30_000)

    r.tick(10_000)
    const b = r.connect()
    // Bob's own (stale) clock does not override the room's.
    await b.say({ ...hello, actor: "bob", name: "Bob", timer: { elapsedMs: 999_000, running: false } })
    const wb = b.last("Welcome")!
    assert.strictEqual(timerElapsed(foldTimer(wb.timer!), wb.now!), 40_000)

    await b.say({ _tag: "Timer", id: "bob-pause", op: { _tag: "Pause", reason: "user" } })
    assert.strictEqual(b.last("Timer")?.ack, "bob-pause")
    const paused = a.last("Timer")!
    assert.isUndefined(paused.ack)
    assert.deepStrictEqual(paused.events.map((e) => [e.id, e.actor]), [["bob-pause", "bob"]])
    // A second pause changes nothing, but still gets its ack.
    await a.say({ _tag: "Timer", id: "alice-pause", op: { _tag: "Pause", reason: "user" } })
    assert.deepStrictEqual(a.last("Timer"), { _tag: "Timer", events: [], now: r.now(), ack: "alice-pause" })
    await a.say({ _tag: "Timer", id: "alice-run", op: { _tag: "Run" } })

    // One backgrounds: nothing. Both: the room pauses itself.
    await a.say({ _tag: "Active", active: false, reason: "away" })
    assert.isTrue(foldTimer(r.timer).running)
    r.tick(1000)
    await b.say({ _tag: "Active", active: false, reason: "away" })
    assert.deepStrictEqual(foldTimer(r.timer).pausedBy, { actor: ROOM_ACTOR, reason: "away", at: r.now() })
    // Back within 5 s: it resumes by itself.
    r.tick(2000)
    await a.say({ _tag: "Active", active: true })
    assert.isTrue(foldTimer(r.timer).running)

    // Everyone leaves: paused; someone rejoins later: running again.
    // Alice leaves while Bob is still in the background: nobody active, so it pauses...
    a.leave()
    assert.strictEqual(foldTimer(r.timer).pausedBy?.reason, "left")
    // ...and Bob coming back is like reopening the puzzle: it runs.
    await b.say({ _tag: "Active", active: true })
    assert.isTrue(foldTimer(r.timer).running)
    b.leave()
    assert.strictEqual(foldTimer(r.timer).pausedBy?.reason, "left")
    r.tick(3_600_000)
    const c = r.connect()
    await c.say({ ...hello, actor: "alice", name: "Alice" })
    assert.isTrue(foldTimer(c.last("Welcome")!.timer!).running)
  })

  it("peeks without joining, and rejects wrong secrets, unknown rooms and mismatched ids", async () => {
    const r = room()
    const a = r.connect()
    await a.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "alice", name: "A", puzzle })
    const peek = r.connect()
    await peek.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "bob", name: "B", peek: true })
    assert.deepStrictEqual(peek.last("Welcome")?.peers, [{ actor: "alice", name: "A" }])
    assert.isUndefined(a.last("PeerJoined"))
    const bad = r.connect()
    await bad.say({ _tag: "Hello", room: "room00001", secret: "wrongwrong", actor: "c", name: "C" })
    assert.strictEqual(bad.last("Error")?.reason, "Wrong invite secret")
    const other = r.connect()
    await other.say({ _tag: "Hello", room: "otherroom1", secret: "secret0001", actor: "d", name: "D" })
    assert.strictEqual(other.last("Error")?.reason, "Bad room or secret")
    const empty = room("room00002").connect()
    await empty.say({ _tag: "Hello", room: "room00002", secret: "secret0002", actor: "e", name: "E" })
    assert.strictEqual(empty.last("Error")?.reason, "This room has ended or never existed")
  })

  it("drops a socket that stops sending heartbeats, then lets its member go after the grace period", async () => {
    const r = room()
    const a = r.connect()
    await a.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "alice", name: "Alice", puzzle })
    const b = r.connect()
    await b.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "bob", name: "Bob" })
    assert.isDefined(r.alarm()) // a liveness sweep while anyone is connected
    for (let i = 0; i < 6; i++) {
      a.heartbeat()
      b.heartbeat()
      r.tick(10_000)
    }
    assert.isTrue(b.open())
    // Bob's phone loses the network: no close frame, no more heartbeats.
    for (let i = 0; i < 4; i++) {
      a.heartbeat()
      r.tick(10_000)
    }
    assert.isFalse(b.open())
    assert.deepStrictEqual(a.last("PeerAway"), { _tag: "PeerAway", actor: "bob", status: "reconnecting" })
    assert.isUndefined(a.last("PeerLeft"))
    a.heartbeat()
    r.tick(10_000)
    a.heartbeat()
    r.tick(10_000)
    assert.deepStrictEqual(a.last("PeerLeft"), { _tag: "PeerLeft", actor: "bob" })
    assert.deepStrictEqual(r.departures(), [])
  })

  it("never drops a socket that has never sent a heartbeat (older apps)", async () => {
    const r = room()
    const a = r.connect()
    await a.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "alice", name: "Alice", puzzle })
    r.tick(5 * 60_000)
    assert.isTrue(a.open())
    assert.isDefined(a.conn.member())
  })

  it("holds a reconnecting member through a quick reconnect without a leave", async () => {
    const r = room()
    const a = r.connect()
    await a.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "alice", name: "Alice", puzzle })
    const b = r.connect()
    await b.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "bob", name: "Bob" })
    b.leave()
    r.tick(15_000)
    const b2 = r.connect()
    await b2.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "bob", name: "Bob" })
    assert.deepStrictEqual(b2.last("Welcome")?.peers, [{ actor: "alice", name: "Alice" }])
    r.tick(5 * 60_000)
    assert.deepStrictEqual(
      a.conn.inbox.map((m) => m._tag),
      ["Welcome", "PeerJoined", "PeerAway", "PeerJoined"],
    )
  })

  it("shows a backgrounded member as away to everyone, newcomers too, until they leave for good", async () => {
    const r = room()
    const a = r.connect()
    await a.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "alice", name: "Alice", puzzle })
    const b = r.connect()
    await b.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "bob", name: "Bob" })
    await b.say({ _tag: "Bye", away: true })
    b.leave()
    assert.deepStrictEqual(a.last("PeerAway"), { _tag: "PeerAway", actor: "bob", status: "away" })
    const c = r.connect()
    await c.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "carol", name: "Carol" })
    assert.deepStrictEqual(c.last("Welcome")?.peers, [
      { actor: "alice", name: "Alice" },
      { actor: "bob", name: "Bob", status: "away" },
    ])
    r.tick(2 * 60_000)
    assert.deepStrictEqual(a.last("PeerLeft"), { _tag: "PeerLeft", actor: "bob" })
    assert.deepStrictEqual(c.last("PeerLeft"), { _tag: "PeerLeft", actor: "bob" })
  })

  it("stops waking up once the room is empty and nobody is departing", async () => {
    const r = room()
    const a = r.connect()
    await a.say({ _tag: "Hello", room: "room00001", secret: "secret0001", actor: "alice", name: "Alice", puzzle })
    await a.say({ _tag: "Bye", away: false })
    a.leave()
    assert.isUndefined(r.alarm())
  })
})
