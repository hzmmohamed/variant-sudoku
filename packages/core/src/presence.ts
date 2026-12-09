/**
 * Presence: who is in a room, kept right however a client goes away.
 *
 * Three ways out, and how the others see each:
 * - Bye (left on purpose)                 → left at once.
 * - Bye with `away` (app went to the background) → "away", then left after
 *   AWAY_GRACE_MS unless they come back. Android can't tell switching apps
 *   from swiping the app away, so "away" must not last long.
 * - The socket drops (crash, kill, network gone, no heartbeat) → "reconnecting",
 *   then left after RECONNECT_GRACE_MS. That's longer than the client's
 *   longest reconnect backoff, so a blip never shows as left-then-joined.
 *
 * Clients send HEARTBEAT every HEARTBEAT_MS; servers drop a socket they haven't
 * heard from in SILENT_MS (a half-open TCP connection never closes on its own).
 *
 * The server side keeps the pending departures (`Departures`) and folds them
 * with `depart` / `arrive` / `expire`; the client folds server messages into
 * its peer list with `applyPeerMessage`. Both are pure, so the Node server,
 * the Durable Object and the app share them.
 */
import type { Peer, PeerAbsence, ServerMessage } from "./room"

/** Text frame a client sends to say it's alive; the server answers HEARTBEAT_REPLY. */
export const HEARTBEAT = "ping"
export const HEARTBEAT_REPLY = "pong"
export const HEARTBEAT_MS = 10_000
/** A socket silent this long is dead (three missed heartbeats). */
export const SILENT_MS = 30_000
/** The client's reconnect backoff tops out at 15 s (packages/app/src/room/useRoom.ts). */
export const RECONNECT_GRACE_MS = 20_000
export const AWAY_GRACE_MS = 2 * 60_000

export type Goodbye = "left" | "away" | "lost"

/** A member whose last connection is gone, not yet announced as left. */
export interface Departure {
  readonly actor: string
  readonly name: string
  readonly status: PeerAbsence
  /** When they count as left (ms since epoch). */
  readonly until: number
}
export type Departures = ReadonlyArray<Departure>

/** A member's last connection to the room ended; `announce` goes to everyone else. */
export const depart = (
  departures: Departures,
  member: { readonly actor: string; readonly name: string },
  how: Goodbye,
  now: number,
): { readonly departures: Departures; readonly announce: ServerMessage } => {
  const rest = departures.filter((d) => d.actor !== member.actor)
  if (how === "left") return { departures: rest, announce: { _tag: "PeerLeft", actor: member.actor } }
  const status: PeerAbsence = how === "away" ? "away" : "reconnecting"
  const until = now + (how === "away" ? AWAY_GRACE_MS : RECONNECT_GRACE_MS)
  return {
    departures: [...rest, { actor: member.actor, name: member.name, status, until }],
    announce: { _tag: "PeerAway", actor: member.actor, status },
  }
}

/** A member (re)joined: they are no longer departing. */
export const arrive = (departures: Departures, actor: string): Departures => departures.filter((d) => d.actor !== actor)

/** Departures past their deadline become leaves. */
export const expire = (departures: Departures, now: number): { readonly departures: Departures; readonly left: ReadonlyArray<string> } => ({
  departures: departures.filter((d) => d.until > now),
  left: departures.filter((d) => d.until <= now).map((d) => d.actor),
})

/** When the next departure expires, if any. */
export const nextDeadline = (departures: Departures): number | undefined =>
  departures.length === 0 ? undefined : Math.min(...departures.map((d) => d.until))

/** The peer list for a Welcome: connected members first, then departing ones with their status. */
export const listPeers = (connected: ReadonlyArray<Peer>, departures: Departures): Array<Peer> => {
  const byActor = new Map<string, Peer>()
  for (const p of connected) byActor.set(p.actor, { actor: p.actor, name: p.name })
  for (const d of departures) if (!byActor.has(d.actor)) byActor.set(d.actor, { actor: d.actor, name: d.name, status: d.status })
  return [...byActor.values()]
}

// --- client side -------------------------------------------------------------

export type PeerStatus = "here" | PeerAbsence

/** A partner as the app shows them. */
export interface PeerView {
  readonly actor: string
  readonly name: string
  readonly status: PeerStatus
}

/** Fold one server message into the client's peer list (`self` is this device's actor). */
export const applyPeerMessage = (peers: ReadonlyArray<PeerView>, msg: ServerMessage, self: string): ReadonlyArray<PeerView> => {
  switch (msg._tag) {
    case "Welcome":
      return msg.peers.filter((p) => p.actor !== self).map((p) => ({ actor: p.actor, name: p.name, status: p.status ?? "here" }))
    case "PeerJoined":
      // Our own other connection is not a partner.
      if (msg.actor === self) return peers
      return [...peers.filter((p) => p.actor !== msg.actor), { actor: msg.actor, name: msg.name, status: "here" }]
    case "PeerAway":
      return peers.map((p) => (p.actor === msg.actor ? { ...p, status: msg.status } : p))
    case "PeerLeft":
      return peers.filter((p) => p.actor !== msg.actor)
    default:
      return peers
  }
}
