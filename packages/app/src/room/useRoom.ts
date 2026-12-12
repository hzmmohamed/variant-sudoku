/**
 * Connection to a shared room on the room server (packages/server, or the
 * Worker in packages/worker).
 *
 * Keeps one WebSocket open while `invite` is set, reconnecting with backoff.
 * Every (re)connect sends Hello with this device's whole history, so edits
 * made while offline reach the room; the server drops duplicates.
 *
 * The shared clock rides along: Hello carries this device's clock (to seed a
 * new room) and whether the app is active; Welcome and Timer carry the room's
 * clock events and the server's time (see solve/useTimer.ts).
 * Presence (packages/core/src/presence.ts) has to stay right however we go:
 * - Leaving the room, or the screen unmounting: Bye, then close.
 * - The app going to the background (native): Bye with `away`, then close;
 *   the others see "away" until we're back, or "left" after 2 minutes. Not
 *   while `stayInBackground` (a live call needs its signalling).
 * - The tab closing (web): Bye on `pagehide`. A tab hidden for 4 minutes
 *   steps away like a backgrounded app: Chrome then slows its timers to
 *   one a minute, too slow for the heartbeat.
 * - Killed or crashed: nothing we can send; the server notices the missing
 *   heartbeat and shows us as reconnecting, then left.
 * A heartbeat every 10 s also tells us when our own socket has silently
 * died (half-open after a network change), so we reconnect instead of
 * waiting on it forever.
 */
import {
  applyPeerMessage,
  type ClientMessage,
  HEARTBEAT,
  HEARTBEAT_MS,
  HEARTBEAT_REPLY,
  type Invite,
  type Peer,
  type PeerView,
  parseServerMessage,
  type Puzzle,
  roomSocketUrl,
  type ServerMessage,
  type SharedHint,
  SILENT_MS,
  type SolveEvent,
  type TimerEvent,
  type TimerOp,
  type TimerSeed,
} from "@variant-sudoku/core"
import { useCallback, useEffect, useRef, useState } from "react"
import { AppState, Platform } from "react-native"

/** `paused`: the app is in the background and we said Bye (away) until it's back. */
export type RoomStatus = "off" | "connecting" | "connected" | "reconnecting" | "paused" | "error"

export interface RoomHandlers {
  readonly onWelcome?: (
    puzzle: Puzzle,
    events: ReadonlyArray<SolveEvent>,
    peers: ReadonlyArray<Peer>,
    /** Undefined from servers without a shared clock. */
    timer: ReadonlyArray<TimerEvent> | undefined,
    now: number | undefined,
  ) => void
  readonly onTimer?: (events: ReadonlyArray<TimerEvent>, now: number, ack: string | undefined) => void
  readonly onEvents?: (events: ReadonlyArray<SolveEvent>) => void
  readonly onPresence?: (actor: string, selection: ReadonlyArray<number>, ping: number | null) => void
  readonly onSignal?: (from: string, data: unknown) => void
  /** A member set or closed the room's hint (design/hints 10A). */
  readonly onHint?: (actor: string, hint: SharedHint | null) => void
}

export interface RoomOptions extends RoomHandlers {
  readonly invite: Invite | undefined
  readonly actor: string
  readonly name: string
  /** Sent on Hello so the first member creates the room. */
  readonly puzzle?: Puzzle
  /** This device's full history, sent on every (re)connect. */
  readonly history?: () => ReadonlyArray<SolveEvent>
  /** This device's clock, to seed a room that has none yet. */
  readonly timer?: () => TimerSeed | undefined
  /** Whether the app is in the foreground and in use. */
  readonly active?: () => boolean
  /** Look without joining (the join screen). */
  readonly peek?: boolean
  /** Change to force a fresh connection (Try again). */
  readonly retryKey?: number
  /** Asked when the app goes to the background: true keeps the connection (a live call). */
  readonly stayInBackground?: () => boolean
}

/** The longest backoff is 15 s; core's RECONNECT_GRACE_MS (20 s) relies on that. */
const backoff = (attempt: number) => Math.min(15_000, 500 * 2 ** Math.min(attempt, 5))

/** How long a hidden web tab keeps its connection before stepping away. */
const HIDDEN_TAB_MS = 4 * 60_000

/** Web only: the page's own events (react-native's types don't include the DOM). */
const page = Platform.OS === "web" ? (globalThis as unknown as { addEventListener?: (type: string, f: (e: { persisted?: boolean }) => void) => void; removeEventListener?: (type: string, f: (e: { persisted?: boolean }) => void) => void }) : undefined

export const useRoom = (options: RoomOptions) => {
  const { invite, actor, name } = options
  const [status, setStatus] = useState<RoomStatus>(invite ? "connecting" : "off")
  const [error, setError] = useState<string | undefined>()
  const [peers, setPeers] = useState<ReadonlyArray<PeerView>>([])
  const socket = useRef<WebSocket | undefined>(undefined)
  const latest = useRef(options)
  latest.current = options

  /** Send if connected; false when the message could not go out. */
  const send = useCallback((msg: ClientMessage): boolean => {
    const ws = socket.current
    if (!ws || ws.readyState !== WebSocket.OPEN) return false
    ws.send(JSON.stringify(msg))
    return true
  }, [])

  const inviteKey = invite ? `${invite.server}|${invite.room}|${invite.secret}|${options.retryKey ?? 0}` : ""
  useEffect(() => {
    if (!invite) {
      setStatus("off")
      setPeers([])
      return
    }
    /** Done for good: unmounted, another room, or the server refused us. */
    let stopped = false
    /** In the background (native) or the page is hidden away (web): no reconnecting. */
    let paused = false
    let attempt = 0
    let ws: WebSocket | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let heartbeat: ReturnType<typeof setInterval> | undefined
    let heard = 0
    let hiding: ReturnType<typeof setTimeout> | undefined

    /** Release the socket and its timers; say Bye first when leaving on purpose. */
    const hangUp = (bye?: { readonly away: boolean }) => {
      if (heartbeat) clearInterval(heartbeat)
      if (retry) clearTimeout(retry)
      heartbeat = retry = undefined
      const sock = ws
      ws = undefined
      if (socket.current === sock) socket.current = undefined
      if (!sock) return
      sock.onopen = sock.onmessage = sock.onclose = sock.onerror = null
      try {
        if (bye && !latest.current.peek && sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ _tag: "Bye", away: bye.away } satisfies ClientMessage))
        sock.close(1000)
      } catch {
        // already closing
      }
    }

    /** The socket closed or went silent: try again, unless we're done or away. */
    const dropped = () => {
      hangUp()
      if (stopped || paused) return
      attempt += 1
      setStatus("reconnecting")
      retry = setTimeout(connect, backoff(attempt))
    }

    const connect = () => {
      retry = undefined
      setStatus(attempt === 0 ? "connecting" : "reconnecting")
      const sock = new WebSocket(roomSocketUrl(invite.server, invite.room))
      ws = sock
      socket.current = sock
      heard = Date.now()
      heartbeat = setInterval(() => {
        if (Date.now() - heard > SILENT_MS) return dropped()
        if (sock.readyState === WebSocket.OPEN) sock.send(HEARTBEAT)
      }, HEARTBEAT_MS)
      sock.onopen = () => {
        heard = Date.now()
        const o = latest.current
        const hello: ClientMessage = {
          _tag: "Hello",
          room: invite.room,
          secret: invite.secret,
          actor,
          name: name || "Someone",
          ...(o.puzzle ? { puzzle: o.puzzle } : {}),
          ...(o.history ? { events: [...o.history()] } : {}),
          ...(o.peek ? { peek: true } : {}),
          ...(o.timer?.() ? { timer: o.timer()! } : {}),
          ...(o.active && !o.active() ? { active: false } : {}),
        }
        // A heartbeat first: the server only starts timing us out once it has heard one.
        sock.send(HEARTBEAT)
        sock.send(JSON.stringify(hello))
      }
      sock.onmessage = (ev) => {
        heard = Date.now()
        const text = String(ev.data)
        if (text === HEARTBEAT_REPLY) return
        let msg: ServerMessage
        try {
          msg = parseServerMessage(text)
        } catch {
          return
        }
        const o = latest.current
        switch (msg._tag) {
          case "Welcome":
            attempt = 0
            setStatus("connected")
            setError(undefined)
            o.onWelcome?.(msg.puzzle as Puzzle, msg.events, msg.peers, msg.timer, msg.now)
            break
          case "Events":
            o.onEvents?.(msg.events)
            break
          case "Presence":
            o.onPresence?.(msg.actor, msg.selection, msg.ping)
            break
          case "Signal":
            o.onSignal?.(msg.from, msg.data)
            break
          case "Hint":
            o.onHint?.(msg.actor, msg.hint)
            break
          case "Timer":
            o.onTimer?.(msg.events, msg.now, msg.ack)
            break
          case "Error":
            // Servers from before the heartbeat answer it with this; it's not a refusal.
            if (msg.reason === "Malformed message") break
            setError(msg.reason)
            setStatus("error")
            setPeers([])
            stopped = true // the server refused us: don't hammer it
            hangUp()
            return
        }
        const next = msg
        setPeers((ps) => applyPeerMessage(ps, next, actor))
      }
      sock.onclose = dropped
      sock.onerror = () => {
        // onclose follows and schedules the retry
      }
    }

    const resume = () => {
      if (!paused || stopped) return
      paused = false
      attempt = 0
      connect()
    }
    const stepAway = () => {
      hiding = undefined
      if (paused || stopped || latest.current.stayInBackground?.()) return
      paused = true
      hangUp({ away: true })
      setStatus("paused")
    }
    // On web, "background" means the tab is hidden.
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        if (hiding) clearTimeout(hiding)
        hiding = undefined
        resume()
      } else if (state === "background" && !hiding) {
        if (Platform.OS === "web") hiding = setTimeout(stepAway, HIDDEN_TAB_MS)
        else stepAway()
      }
    })
    // Web: closing the tab or navigating away is leaving; coming back from the back/forward cache rejoins.
    const onPageHide = () => {
      if (stopped || paused) return
      paused = true
      hangUp({ away: false })
    }
    const onPageShow = (e: { persisted?: boolean }) => {
      if (e.persisted) resume()
    }
    page?.addEventListener?.("pagehide", onPageHide)
    page?.addEventListener?.("pageshow", onPageShow)

    connect()
    return () => {
      stopped = true
      if (hiding) clearTimeout(hiding)
      hangUp({ away: false })
      appState.remove()
      page?.removeEventListener?.("pagehide", onPageHide)
      page?.removeEventListener?.("pageshow", onPageShow)
    }
    // Reconnect only when the room itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteKey, actor])

  return {
    status,
    error,
    peers,
    sendEvents: useCallback((events: ReadonlyArray<SolveEvent>) => send({ _tag: "Events", events: [...events] }), [send]),
    sendPresence: useCallback(
      (selection: ReadonlyArray<number>, ping: number | null) => send({ _tag: "Presence", selection: [...selection], ping }),
      [send],
    ),
    sendHint: useCallback((hint: SharedHint | null) => send({ _tag: "Hint", hint }), [send]),
    sendSignal: useCallback((to: string, data: unknown) => send({ _tag: "Signal", to, data }), [send]),
    sendTimer: useCallback((id: string, op: TimerOp) => send({ _tag: "Timer", id, op }), [send]),
    sendActive: useCallback(
      (active: boolean, reason?: "away" | "idle") => send({ _tag: "Active", active, ...(reason ? { reason } : {}) }),
      [send],
    ),
  }
}

export type Room = ReturnType<typeof useRoom>
