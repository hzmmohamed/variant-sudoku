import { assert, describe, it } from "@effect/vitest"
import { type ClientMessage, parseServerMessage, type ServerMessage, type SolveEvent } from "@variant-sudoku/core"
import { type Conn, handleClose, handleMessage, type Member, type RoomDeps, type RoomStore, sha256 } from "../src/roomLogic"

/** In-memory twin of the Durable Object: a store and a set of sockets. */
const room = (id = "room00001") => {
  let meta: { secretHash: string; puzzle: unknown } | undefined
  const log: Array<SolveEvent> = []
  const store: RoomStore = {
    meta: () => meta,
    create: (secretHash, puzzle) => void (meta = { secretHash, puzzle }),
    events: () => [...log],
    append: (events) => {
      const fresh = events.filter((e) => !log.some((l) => l.stamp.t === e.stamp.t && l.stamp.actor === e.stamp.actor))
      log.push(...fresh)
      return fresh
    },
  }
  const sockets = new Set<Conn & { inbox: Array<ServerMessage> }>()
  // Like the Durable Object, hand out fresh wrapper objects on every call:
  // logic must not rely on object identity of connections.
  const deps: RoomDeps = { room: id, store, conns: () => [...sockets].map((s) => ({ ...s })), hash: sha256 }
  const connect = () => {
    let member: Member | undefined
    const conn = {
      id: crypto.randomUUID(),
      inbox: [] as Array<ServerMessage>,
      send: (t: string) => conn.inbox.push(parseServerMessage(t)),
      close: () => sockets.delete(conn),
      member: () => member,
      setMember: (m: Member) => void (member = m),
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
    }
  }
  return { connect, log }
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
    await a.say({ _tag: "Signal", to: "bob", data: { candidate: "x" } })
    assert.deepStrictEqual(b.last("Signal"), { _tag: "Signal", from: "alice", data: { candidate: "x" } })

    b.leave()
    assert.deepStrictEqual(a.last("PeerLeft"), { _tag: "PeerLeft", actor: "bob" })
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
})
