/**
 * Rooms: the puzzle, the full event log and the members of each shared solve.
 *
 * Transport-agnostic: a member is anything with `send(text)`. The server
 * wires WebSockets to `join` / `receive` / `leave`.
 *
 * The log is append-only and deduplicated by stamp. Ordering doesn't matter:
 * clients fold events with last-writer-wins (packages/core/board.ts), so the
 * server never resolves conflicts. It only stores and relays.
 *
 * Presence follows packages/core/src/presence.ts: a member whose last socket
 * closes without a Bye shows as reconnecting for a grace period; `sweep`
 * (called every second by the server) turns expired departures into leaves.
 */
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  arrive,
  type ClientMessage,
  depart,
  type Departures,
  expire,
  type Goodbye,
  listPeers,
  parseClientMessage,
  type ServerMessage,
  type SolveEvent,
} from "@variant-sudoku/core"

export interface Member {
  readonly send: (text: string) => void
}

interface RoomState {
  readonly id: string
  readonly secretHash: string
  readonly puzzle: unknown
  readonly events: Array<SolveEvent>
  readonly seen: Set<string>
  readonly members: Map<Member, { actor: string; name: string }>
  /** Members gone for now (away or reconnecting), not yet announced as left. */
  departures: Departures
  lastActive: number
  dirty: boolean
}

export interface RoomsOptions {
  /** Where rooms are saved as JSON; in-memory only when absent. */
  readonly dataDir?: string
  readonly maxMembers?: number
  readonly maxEvents?: number
  readonly now?: () => number
}

const hash = (secret: string) => createHash("sha256").update(secret).digest("hex")
const key = (e: SolveEvent) => `${e.stamp.t}|${e.stamp.actor}`
const ROOM_ID = /^[a-z0-9]{6,32}$/

export class Rooms {
  private readonly rooms = new Map<string, RoomState>()
  private readonly memberRoom = new Map<Member, RoomState>()
  private readonly maxMembers: number
  private readonly maxEvents: number
  private readonly now: () => number

  constructor(private readonly options: RoomsOptions = {}) {
    this.maxMembers = options.maxMembers ?? 8
    this.maxEvents = options.maxEvents ?? 100_000
    this.now = options.now ?? Date.now
    if (options.dataDir) mkdirSync(options.dataDir, { recursive: true })
  }

  /** Handle one text frame from a member. Malformed input gets an Error reply. */
  receive(member: Member, text: string): void {
    let msg: ClientMessage
    try {
      msg = parseClientMessage(text)
    } catch {
      return this.send(member, { _tag: "Error", reason: "Malformed message" })
    }
    if (msg._tag === "Hello") return this.hello(member, msg)
    const room = this.memberRoom.get(member)
    if (!room) return this.send(member, { _tag: "Error", reason: "Say Hello first" })
    const me = room.members.get(member)!
    room.lastActive = this.now()
    switch (msg._tag) {
      case "Events": {
        const fresh = this.append(room, msg.events)
        if (fresh.length > 0) this.broadcast(room, member, { _tag: "Events", events: fresh })
        break
      }
      case "Presence":
        this.broadcast(room, member, { _tag: "Presence", actor: me.actor, selection: msg.selection, ping: msg.ping })
        break
      case "Bye":
        this.leave(member, msg.away ? "away" : "left")
        break
      case "Signal":
        for (const [other, info] of room.members) {
          if (info.actor === msg.to) this.send(other, { _tag: "Signal", from: me.actor, data: msg.data })
        }
        break
    }
  }

  /** A member's socket is done: after a Bye ("left" / "away"), or it closed or died ("lost"). */
  leave(member: Member, how: Goodbye = "lost"): void {
    const room = this.memberRoom.get(member)
    if (!room) return
    const me = room.members.get(member)
    room.members.delete(member)
    this.memberRoom.delete(member)
    if (me && ![...room.members.values()].some((m) => m.actor === me.actor)) {
      const { departures, announce } = depart(room.departures, me, how, this.now())
      room.departures = departures
      this.broadcast(room, member, announce)
    }
    this.save(room)
    this.forgetIfEmpty(room)
  }

  /** Announce departures whose grace period has run out. */
  sweep(): void {
    for (const room of [...this.rooms.values()]) {
      if (room.departures.length === 0) continue
      const { departures, left } = expire(room.departures, this.now())
      room.departures = departures
      for (const actor of left) this.broadcast(room, undefined, { _tag: "PeerLeft", actor })
      this.forgetIfEmpty(room)
    }
  }

  /** Write every changed room to disk (also called on leave). */
  flush(): void {
    for (const room of this.rooms.values()) this.save(room)
  }

  private forgetIfEmpty(room: RoomState): void {
    if (room.members.size === 0 && room.departures.length === 0) this.rooms.delete(room.id)
  }

  roomCount(): number {
    return this.rooms.size
  }

  private hello(member: Member, msg: Extract<ClientMessage, { _tag: "Hello" }>): void {
    if (this.memberRoom.has(member)) return this.send(member, { _tag: "Error", reason: "Already in a room" })
    if (!ROOM_ID.test(msg.room) || msg.secret.length < 8) return this.send(member, { _tag: "Error", reason: "Bad room or secret" })
    let room = this.rooms.get(msg.room) ?? this.load(msg.room)
    if (!room) {
      if (msg.puzzle === undefined) return this.send(member, { _tag: "Error", reason: "This room has ended or never existed" })
      room = {
        id: msg.room,
        secretHash: hash(msg.secret),
        puzzle: msg.puzzle,
        events: [],
        seen: new Set(),
        members: new Map(),
        departures: [],
        lastActive: this.now(),
        dirty: true,
      }
    } else if (room.secretHash !== hash(msg.secret)) {
      return this.send(member, { _tag: "Error", reason: "Wrong invite secret" })
    }
    if (msg.peek) {
      const peers = listPeers([...room.members.values()], room.departures)
      return this.send(member, { _tag: "Welcome", puzzle: room.puzzle, events: room.events, peers })
    }
    if (room.members.size >= this.maxMembers) return this.send(member, { _tag: "Error", reason: "Room is full" })
    this.rooms.set(room.id, room)
    // Edits the member made before joining (offline, or as the creator) join the log.
    const fresh = this.append(room, msg.events ?? [])
    const connected = [...room.members.values()]
    room.departures = arrive(room.departures, msg.actor)
    const peers = listPeers(connected, room.departures)
    room.members.set(member, { actor: msg.actor, name: msg.name.slice(0, 40) })
    this.memberRoom.set(member, room)
    room.lastActive = this.now()
    this.send(member, { _tag: "Welcome", puzzle: room.puzzle, events: room.events, peers })
    if (fresh.length > 0) this.broadcast(room, member, { _tag: "Events", events: fresh })
    // Coming back from away or reconnecting counts as joining again (it ends their PeerAway).
    if (!connected.some((p) => p.actor === msg.actor)) this.broadcast(room, member, { _tag: "PeerJoined", actor: msg.actor, name: msg.name.slice(0, 40) })
  }

  private append(room: RoomState, events: ReadonlyArray<SolveEvent>): Array<SolveEvent> {
    const fresh: Array<SolveEvent> = []
    for (const e of events) {
      if (room.events.length >= this.maxEvents) break
      const k = key(e)
      if (room.seen.has(k)) continue
      room.seen.add(k)
      room.events.push(e)
      fresh.push(e)
    }
    if (fresh.length > 0) room.dirty = true
    return fresh
  }

  private broadcast(room: RoomState, from: Member | undefined, msg: ServerMessage): void {
    const text = JSON.stringify(msg)
    for (const other of room.members.keys()) if (other !== from) other.send(text)
  }

  private send(member: Member, msg: ServerMessage): void {
    member.send(JSON.stringify(msg))
  }

  private file(id: string): string | undefined {
    return this.options.dataDir ? join(this.options.dataDir, `${id}.json`) : undefined
  }

  private save(room: RoomState): void {
    const file = this.file(room.id)
    if (!file || !room.dirty) return
    writeFileSync(file, JSON.stringify({ id: room.id, secretHash: room.secretHash, puzzle: room.puzzle, events: room.events }))
    room.dirty = false
  }

  private load(id: string): RoomState | undefined {
    const file = this.file(id)
    if (!file || !ROOM_ID.test(id) || !existsSync(file)) return undefined
    try {
      const raw = JSON.parse(readFileSync(file, "utf8")) as { secretHash: string; puzzle: unknown; events: Array<SolveEvent> }
      return {
        id,
        secretHash: raw.secretHash,
        puzzle: raw.puzzle,
        events: raw.events,
        seen: new Set(raw.events.map(key)),
        members: new Map(),
        departures: [],
        lastActive: this.now(),
        dirty: false,
      }
    } catch {
      return undefined
    }
  }
}
