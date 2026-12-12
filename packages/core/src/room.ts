/**
 * Room protocol: what clients and the room server say to each other over a
 * WebSocket. The server keeps the puzzle and the event log for a room and
 * relays edits, presence and WebRTC call signalling between its members.
 *
 * Invite links: `<server>/j/<room>?k=<secret>`. The secret never leaves the
 * link and the members' devices; the server stores only its hash.
 */
import { Schema } from "effect"
import { SolveEvent } from "./board"
import { SharedHint } from "./hintSpots"
import { TimerEvent, TimerOp, TimerSeed } from "./timer"

/** How a member who is not connected right now shows to the others (see presence.ts). */
export const PeerAbsence = Schema.Literals(["away", "reconnecting"])
export type PeerAbsence = typeof PeerAbsence.Type

/** A member as the server lists them. `status` is absent while they are connected. */
const Peer = Schema.Struct({ actor: Schema.String, name: Schema.String, status: Schema.optional(PeerAbsence) })
export type Peer = typeof Peer.Type

export const ClientMessage = Schema.Union([
  /** Join a room; the first member also sends the puzzle, which creates it. */
  Schema.TaggedStruct("Hello", {
    room: Schema.String,
    secret: Schema.String,
    actor: Schema.String,
    name: Schema.String,
    puzzle: Schema.optional(Schema.Unknown),
    events: Schema.optional(Schema.Array(SolveEvent)),
    /** Only look (join screen): get the Welcome without becoming a member. */
    peek: Schema.optional(Schema.Boolean),
    /** This device's clock, used only to seed a room that has none yet (a solo solve becoming a room). */
    timer: Schema.optional(TimerSeed),
    /** Whether the app is in the foreground and in use; absent means yes. */
    active: Schema.optional(Schema.Boolean),
  }),
  Schema.TaggedStruct("Events", { events: Schema.Array(SolveEvent) }),
  /** Ephemeral: what this member has selected, and an optional ping. */
  Schema.TaggedStruct("Presence", { selection: Schema.Array(Schema.Number), ping: Schema.NullOr(Schema.Number) }),
  /** WebRTC signalling for the call, relayed as-is to one member. */
  Schema.TaggedStruct("Signal", { to: Schema.String, data: Schema.Unknown }),
  /**
   * The room's hint (design/hints 10A), replacing the last one; null closes it.
   * Relayed to the others, never logged: it isn't an edit.
   */
  Schema.TaggedStruct("Hint", { hint: Schema.NullOr(SharedHint) }),
  /** Start, pause, resume or reset the shared clock; the server stamps the time. */
  Schema.TaggedStruct("Timer", { id: Schema.String, op: TimerOp }),
  /** The app went to the background or quiet ("away" / "idle"), or came back. */
  Schema.TaggedStruct("Active", { active: Schema.Boolean, reason: Schema.optional(Schema.Literals(["away", "idle"])) }),
  /**
   * Leaving on purpose, sent just before closing the socket. `away`: the app
   * went to the background and will be back; otherwise the member left.
   * A socket that closes without one counts as a dropped connection.
   */
  Schema.TaggedStruct("Bye", { away: Schema.Boolean }),
])
export type ClientMessage = typeof ClientMessage.Type

export const ServerMessage = Schema.Union([
  Schema.TaggedStruct("Welcome", {
    puzzle: Schema.Unknown,
    events: Schema.Array(SolveEvent),
    peers: Schema.Array(Peer),
    /** The shared clock's events; absent from servers that predate it. */
    timer: Schema.optional(Schema.Array(TimerEvent)),
    /** The server's clock (ms) when sent, so the client can measure its offset. */
    now: Schema.optional(Schema.Number),
  }),
  Schema.TaggedStruct("Events", { events: Schema.Array(SolveEvent) }),
  Schema.TaggedStruct("PeerJoined", { actor: Schema.String, name: Schema.String }),
  Schema.TaggedStruct("PeerLeft", { actor: Schema.String }),
  /** A member is gone for now but not left: away (backgrounded) or reconnecting. PeerJoined ends it. */
  Schema.TaggedStruct("PeerAway", { actor: Schema.String, status: PeerAbsence }),
  Schema.TaggedStruct("Presence", { actor: Schema.String, selection: Schema.Array(Schema.Number), ping: Schema.NullOr(Schema.Number) }),
  Schema.TaggedStruct("Signal", { from: Schema.String, data: Schema.Unknown }),
  /** A member set or closed the room's hint. */
  Schema.TaggedStruct("Hint", { actor: Schema.String, hint: Schema.NullOr(SharedHint) }),
  Schema.TaggedStruct("Error", { reason: Schema.String }),
  /**
   * New clock events, sent to every member. The member who asked also gets
   * `ack` (its request id), even when the request changed nothing.
   */
  Schema.TaggedStruct("Timer", { events: Schema.Array(TimerEvent), now: Schema.Number, ack: Schema.optional(Schema.String) }),
])
export type ServerMessage = typeof ServerMessage.Type

const decodeClient = Schema.decodeUnknownSync(ClientMessage)
const decodeServer = Schema.decodeUnknownSync(ServerMessage)

/** Parse a client message; throws on anything malformed. */
export const parseClientMessage = (text: string): ClientMessage => decodeClient(JSON.parse(text))
/** Parse a server message; throws on anything malformed. */
export const parseServerMessage = (text: string): ServerMessage => decodeServer(JSON.parse(text))

// --- invite links -----------------------------------------------------------

export interface Invite {
  /** Room server base URL, e.g. `https://rooms.example.org`. */
  readonly server: string
  readonly room: string
  readonly secret: string
}

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789"

/**
 * Random id from a URL-safe, unambiguous alphabet. Needs a secure random
 * source (crypto.getRandomValues): browsers and Node have one; React Native
 * (Hermes) does not, so the app installs one at startup (src/polyfills.ts).
 */
export const randomId = (length: number): string => {
  const crypto = (globalThis as { crypto?: Crypto }).crypto
  if (typeof crypto?.getRandomValues !== "function") {
    throw new Error("randomId needs a secure random source (crypto.getRandomValues), and this platform has none")
  }
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("")
}

export const newInvite = (server: string): Invite => ({
  server: server.replace(/\/+$/, ""),
  room: randomId(10),
  secret: randomId(16),
})

export const inviteUrl = (i: Invite): string => `${i.server}/j/${i.room}?k=${i.secret}`

/** The app's own deep link for an invite (what the join page opens). */
export const inviteAppUrl = (i: Invite): string =>
  `cellmates://join?s=${encodeURIComponent(i.server)}&r=${i.room}&k=${i.secret}`

/** Recognise an invite in either form; undefined for anything else. */
export const parseInvite = (text: string): Invite | undefined => {
  let url: URL
  try {
    url = new URL(text.trim())
  } catch {
    return undefined
  }
  // "variantsudoku:" is the scheme of builds before the rename to Cellmates.
  if (url.protocol === "cellmates:" || url.protocol === "variantsudoku:") {
    const server = url.searchParams.get("s")
    const room = url.searchParams.get("r")
    const secret = url.searchParams.get("k")
    return server && room && secret ? { server, room, secret } : undefined
  }
  const m = /^(.*)\/j\/([a-z0-9]{6,32})$/.exec(url.origin + url.pathname)
  const secret = url.searchParams.get("k")
  return m && secret ? { server: m[1]!, room: m[2]!, secret } : undefined
}

/**
 * WebSocket URL of a room on a room server. The room id rides in the query so
 * a Cloudflare Worker can route to the room's Durable Object before the
 * Hello arrives; the Node server ignores it.
 */
export const roomSocketUrl = (server: string, room?: string): string =>
  server.replace(/^http/, "ws").replace(/\/+$/, "") + "/ws" + (room ? `?room=${encodeURIComponent(room)}` : "")

/** ICE servers for calls, as served by a room server's `/turn` endpoint. */
export interface IceConfig {
  readonly iceServers: ReadonlyArray<{ readonly urls: string | ReadonlyArray<string>; readonly username?: string; readonly credential?: string }>
}

/** Public STUN only: what a room server without TURN hands out. */
export const STUN_ONLY: IceConfig = { iceServers: [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }] }
