/**
 * One room's protocol logic for the Cloudflare Durable Object, written
 * against small interfaces (connections, storage) so it runs in tests too.
 *
 * Same behaviour as packages/server/src/rooms.ts, but stateless between
 * messages: with WebSocket hibernation the object can be evicted at any
 * time, so membership lives on each socket's attachment and the puzzle and
 * log live in storage.
 *
 * Presence follows packages/core/src/presence.ts. Hibernating sockets get no
 * WebSocket pings, so clients send a heartbeat the runtime answers without
 * waking the object; while anyone is connected an alarm (`handleAlarm`)
 * drops sockets that went silent and announces departures that ran out.
 */
import {
  arrive,
  autoTimer,
  type ClientMessage,
  depart,
  type Departures,
  expire,
  foldTimer,
  type Goodbye,
  HEARTBEAT_MS,
  listPeers,
  nextDeadline,
  parseClientMessage,
  randomId,
  ROOM_ACTOR,
  type ServerMessage,
  SILENT_MS,
  type SolveEvent,
  stampTimer,
  type TimerEvent,
  type TimerOp,
} from "@variant-sudoku/core"

export interface Member {
  readonly actor: string
  readonly name: string
  /** In the foreground and in use (absent: yes). Counts for the clock's auto-pause. */
  readonly active?: boolean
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
  readonly setMember: (member: Member | undefined) => void
  /** When the client's last heartbeat arrived; null if it never sent one (older apps). */
  readonly lastHeard: () => number | null
}

export interface RoomStore {
  readonly meta: () => { readonly secretHash: string; readonly puzzle: unknown } | undefined
  readonly create: (secretHash: string, puzzle: unknown) => void
  readonly events: () => Array<SolveEvent>
  /** Append, skipping events already stored; returns the new ones. */
  readonly append: (events: ReadonlyArray<SolveEvent>) => Array<SolveEvent>
  /** The shared clock's events, oldest first. */
  readonly timer: () => Array<TimerEvent>
  readonly appendTimer: (event: TimerEvent) => void
  /** Members gone for now (away or reconnecting), not yet announced as left. */
  readonly departures: () => Departures
  readonly setDepartures: (departures: Departures) => void
}

export interface RoomDeps {
  readonly room: string
  readonly store: RoomStore
  /** Every socket currently connected to this room (including the caller). */
  readonly conns: () => ReadonlyArray<Conn>
  readonly hash: (secret: string) => Promise<string>
  readonly maxMembers?: number
  readonly now: () => number
  /** Wake the object (handleAlarm) at this time; undefined cancels. */
  readonly setAlarm: (at: number | undefined) => void
}

const send = (conn: Conn, msg: ServerMessage) => conn.send(JSON.stringify(msg))

const membersOf = (conns: ReadonlyArray<Conn>, except?: Conn): Array<Member> => {
  const byActor = new Map<string, Member>()
  for (const c of conns) {
    const m = c.member()
    if (m && c.id !== except?.id) byActor.set(m.actor, m)
  }
  return [...byActor.values()]
}

const broadcast = (deps: RoomDeps, from: Conn | undefined, msg: ServerMessage) => {
  const text = JSON.stringify(msg)
  for (const c of deps.conns()) if (c.id !== from?.id && c.member()) c.send(text)
}

/** Next wake-up: the next departure deadline, and a liveness sweep while anyone is connected. */
const schedule = (deps: RoomDeps) => {
  const deadline = nextDeadline(deps.store.departures())
  const sweep = deps.conns().some((c) => c.member()) ? deps.now() + HEARTBEAT_MS : undefined
  const at = deadline === undefined ? sweep : sweep === undefined ? deadline : Math.min(deadline, sweep)
  deps.setAlarm(at)
}

/** A member's socket is done: tell the others when that was the actor's last connection. */
const gone = (deps: RoomDeps, conn: Conn, how: Goodbye): void => {
  const me = conn.member()
  if (!me) return
  conn.setMember(undefined)
  const stillHere = deps.conns().some((c) => c.id !== conn.id && c.member()?.actor === me.actor)
  if (!stillHere) {
    const { departures, announce } = depart(deps.store.departures(), me, how, deps.now())
    deps.store.setDepartures(departures)
    broadcast(deps, conn, announce)
  }
  // The clock pauses itself when nobody active is left (core's timer.ts).
  timerToAll(deps, auto(deps, how === "away" ? "away" : "left", conn), conn)
  schedule(deps)
}

const now = (deps: RoomDeps) => (deps.now ?? Date.now)()

const stamp = (deps: RoomDeps, op: TimerOp, actor: string, id: string = randomId(12)): TimerEvent | undefined => {
  const ev = stampTimer(foldTimer(deps.store.timer()), op, actor, now(deps), id)
  if (ev) deps.store.appendTimer(ev)
  return ev
}

/** The room's own pause or resume, counting active members except `leaving`. */
const auto = (deps: RoomDeps, inactive: "away" | "idle" | "left", leaving?: Conn): Array<TimerEvent> => {
  const active = deps.conns().filter((c) => c.id !== leaving?.id && c.member() && c.member()!.active !== false).length
  const op = autoTimer(foldTimer(deps.store.timer()), active, now(deps), inactive)
  const ev = op && stamp(deps, op, ROOM_ACTOR)
  return ev ? [ev] : []
}

const timerToAll = (deps: RoomDeps, events: Array<TimerEvent>, except?: Conn) => {
  if (events.length === 0) return
  const text = JSON.stringify({ _tag: "Timer", events, now: now(deps) } satisfies ServerMessage)
  for (const c of deps.conns()) if (c.id !== except?.id && c.member()) c.send(text)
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
    case "Hint":
      // Shared view state (design/hints 10A): relayed, never logged.
      broadcast(deps, conn, { _tag: "Hint", actor: me.actor, hint: msg.hint })
      break
    case "Bye":
      gone(deps, conn, msg.away ? "away" : "left")
      break
    case "Signal":
      for (const c of deps.conns()) {
        if (c.member()?.actor === msg.to) send(c, { _tag: "Signal", from: me.actor, data: msg.data })
      }
      break
    case "Timer": {
      const ev = deps.store.timer().some((e) => e.id === msg.id) ? undefined : stamp(deps, msg.op, me.actor, msg.id)
      const events = ev ? [ev] : []
      send(conn, { _tag: "Timer", events, now: now(deps), ack: msg.id })
      timerToAll(deps, events, conn)
      break
    }
    case "Active":
      conn.setMember({ ...me, active: msg.active })
      timerToAll(deps, auto(deps, msg.reason ?? "away"))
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
  if (msg.peek) {
    const peers = listPeers(membersOf(deps.conns(), conn), deps.store.departures())
    return send(conn, { _tag: "Welcome", puzzle: meta.puzzle, events: deps.store.events(), peers, timer: deps.store.timer(), now: now(deps) })
  }
  if (deps.conns().filter((c) => c.member()).length >= (deps.maxMembers ?? 8)) {
    return send(conn, { _tag: "Error", reason: "Room is full" })
  }
  const fresh = deps.store.append(msg.events ?? [])
  // A solo solve becoming a room brings its clock along; a room's own clock wins after that.
  const timer: Array<TimerEvent> = []
  if (msg.timer && deps.store.timer().length === 0) {
    const seed = stamp(deps, { _tag: "Set", ...msg.timer }, msg.actor)
    if (seed) timer.push(seed)
  }
  const me = { actor: msg.actor, name: msg.name.slice(0, 40) }
  const connected = membersOf(deps.conns(), conn)
  const departures = deps.store.departures()
  if (departures.some((d) => d.actor === me.actor)) deps.store.setDepartures(arrive(departures, me.actor))
  const peers = listPeers(connected, deps.store.departures())
  conn.setMember(msg.active === false ? { ...me, active: false } : me)
  timer.push(...auto(deps, "left"))
  send(conn, { _tag: "Welcome", puzzle: meta.puzzle, events: deps.store.events(), peers, timer: deps.store.timer(), now: now(deps) })
  if (fresh.length > 0) broadcast(deps, conn, { _tag: "Events", events: fresh })
  timerToAll(deps, timer, conn)
  // Coming back from away or reconnecting counts as joining again (it ends their PeerAway).
  if (!connected.some((p) => p.actor === me.actor)) broadcast(deps, conn, { _tag: "PeerJoined", actor: me.actor, name: me.name })
  schedule(deps)
}

/** A socket closed or errored without a Bye: its member is reconnecting, for now. */
export const handleClose = (deps: RoomDeps, conn: Conn): void => gone(deps, conn, "lost")

/** The alarm: drop silent sockets, announce departures that ran out, schedule the next one. */
export const handleAlarm = (deps: RoomDeps): void => {
  const now = deps.now()
  for (const c of deps.conns()) {
    const heard = c.lastHeard()
    if (c.member() && heard !== null && now - heard > SILENT_MS) {
      gone(deps, c, "lost")
      c.close(4000, "silent")
    }
  }
  const { departures, left } = expire(deps.store.departures(), now)
  if (left.length > 0) {
    deps.store.setDepartures(departures)
    for (const actor of left) broadcast(deps, undefined, { _tag: "PeerLeft", actor })
  }
  schedule(deps)
}

export const sha256 = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")
}
