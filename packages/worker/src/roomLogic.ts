/**
 * One room's protocol logic for the Cloudflare Durable Object, written
 * against small interfaces (connections, storage) so it runs in tests too.
 *
 * Same behaviour as packages/server/src/rooms.ts, but stateless between
 * messages: with WebSocket hibernation the object can be evicted at any
 * time, so membership lives on each socket's attachment and the puzzle and
 * log live in storage.
 */
import { type ClientMessage, parseClientMessage, type ServerMessage, type SolveEvent } from "@variant-sudoku/core"

export interface Member {
  readonly actor: string
  readonly name: string
}

/**
 * A connected socket. `member` is undefined until its Hello is accepted.
 * `id` identifies the socket: wrappers may be rebuilt for every message (the
 * Durable Object wakes from hibernation with new objects), so never compare
 * connections by object identity.
 */
export interface Conn {
  readonly id: string
  readonly send: (text: string) => void
  readonly close: (code?: number, reason?: string) => void
  readonly member: () => Member | undefined
  readonly setMember: (member: Member) => void
}

export interface RoomStore {
  readonly meta: () => { readonly secretHash: string; readonly puzzle: unknown } | undefined
  readonly create: (secretHash: string, puzzle: unknown) => void
  readonly events: () => Array<SolveEvent>
  /** Append, skipping events already stored; returns the new ones. */
  readonly append: (events: ReadonlyArray<SolveEvent>) => Array<SolveEvent>
}

export interface RoomDeps {
  readonly room: string
  readonly store: RoomStore
  /** Every socket currently connected to this room (including the caller). */
  readonly conns: () => ReadonlyArray<Conn>
  readonly hash: (secret: string) => Promise<string>
  readonly maxMembers?: number
}

const send = (conn: Conn, msg: ServerMessage) => conn.send(JSON.stringify(msg))

const peersOf = (conns: ReadonlyArray<Conn>, except?: Conn): Array<Member> => {
  const byActor = new Map<string, Member>()
  for (const c of conns) {
    const m = c.member()
    if (m && c.id !== except?.id) byActor.set(m.actor, m)
  }
  return [...byActor.values()]
}

const broadcast = (deps: RoomDeps, from: Conn, msg: ServerMessage) => {
  const text = JSON.stringify(msg)
  for (const c of deps.conns()) if (c.id !== from.id && c.member()) c.send(text)
}

export const handleMessage = async (deps: RoomDeps, conn: Conn, text: string): Promise<void> => {
  let msg: ClientMessage
  try {
    msg = parseClientMessage(text)
  } catch {
    return send(conn, { _tag: "Error", reason: "Malformed message" })
  }
  if (msg._tag === "Hello") return hello(deps, conn, msg)
  const me = conn.member()
  if (!me) return send(conn, { _tag: "Error", reason: "Say Hello first" })
  switch (msg._tag) {
    case "Events": {
      const fresh = deps.store.append(msg.events)
      if (fresh.length > 0) broadcast(deps, conn, { _tag: "Events", events: fresh })
      break
    }
    case "Presence":
      broadcast(deps, conn, { _tag: "Presence", actor: me.actor, selection: msg.selection, ping: msg.ping })
      break
    case "Signal":
      for (const c of deps.conns()) {
        if (c.member()?.actor === msg.to) send(c, { _tag: "Signal", from: me.actor, data: msg.data })
      }
      break
  }
}

const hello = async (deps: RoomDeps, conn: Conn, msg: Extract<ClientMessage, { _tag: "Hello" }>) => {
  if (conn.member()) return send(conn, { _tag: "Error", reason: "Already in a room" })
  if (msg.room !== deps.room || msg.secret.length < 8) return send(conn, { _tag: "Error", reason: "Bad room or secret" })
  const secretHash = await deps.hash(msg.secret)
  let meta = deps.store.meta()
  if (!meta) {
    if (msg.puzzle === undefined) return send(conn, { _tag: "Error", reason: "This room has ended or never existed" })
    deps.store.create(secretHash, msg.puzzle)
    meta = { secretHash, puzzle: msg.puzzle }
  } else if (meta.secretHash !== secretHash) {
    return send(conn, { _tag: "Error", reason: "Wrong invite secret" })
  }
  const peers = peersOf(deps.conns(), conn)
  if (msg.peek) return send(conn, { _tag: "Welcome", puzzle: meta.puzzle, events: deps.store.events(), peers })
  if (deps.conns().filter((c) => c.member()).length >= (deps.maxMembers ?? 8)) {
    return send(conn, { _tag: "Error", reason: "Room is full" })
  }
  const fresh = deps.store.append(msg.events ?? [])
  const me = { actor: msg.actor, name: msg.name.slice(0, 40) }
  conn.setMember(me)
  send(conn, { _tag: "Welcome", puzzle: meta.puzzle, events: deps.store.events(), peers })
  if (fresh.length > 0) broadcast(deps, conn, { _tag: "Events", events: fresh })
  if (!peers.some((p) => p.actor === me.actor)) broadcast(deps, conn, { _tag: "PeerJoined", actor: me.actor, name: me.name })
}

/** A socket closed: tell the others when that was the actor's last connection. */
export const handleClose = (deps: RoomDeps, conn: Conn): void => {
  const me = conn.member()
  if (!me) return
  const stillHere = deps.conns().some((c) => c.id !== conn.id && c.member()?.actor === me.actor)
  if (!stillHere) broadcast(deps, conn, { _tag: "PeerLeft", actor: me.actor })
}

export const sha256 = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")
}
