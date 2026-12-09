/**
 * Connection to a shared room on the room server (packages/server).
 *
 * Keeps one WebSocket open while `invite` is set, reconnecting with backoff.
 * Every (re)connect sends Hello with this device's whole history, so edits
 * made while offline reach the room; the server drops duplicates.
 *
 * The shared clock rides along: Hello carries this device's clock (to seed a
 * new room) and whether the app is active; Welcome and Timer carry the room's
 * clock events and the server's time (see solve/useTimer.ts).
 */
import {
  type ClientMessage,
  type Invite,
  type Peer,
  parseServerMessage,
  type Puzzle,
  roomSocketUrl,
  type ServerMessage,
  type SolveEvent,
  type TimerEvent,
  type TimerOp,
  type TimerSeed,
} from "@variant-sudoku/core"
import { useCallback, useEffect, useRef, useState } from "react"

export type RoomStatus = "off" | "connecting" | "connected" | "reconnecting" | "error"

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
}

export const useRoom = (options: RoomOptions) => {
  const { invite, actor, name } = options
  const [status, setStatus] = useState<RoomStatus>(invite ? "connecting" : "off")
  const [error, setError] = useState<string | undefined>()
  const [peers, setPeers] = useState<ReadonlyArray<Peer>>([])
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
      return
    }
    let closed = false
    let attempt = 0
    let timer: ReturnType<typeof setTimeout> | undefined

    const connect = () => {
      setStatus(attempt === 0 ? "connecting" : "reconnecting")
      const ws = new WebSocket(roomSocketUrl(invite.server, invite.room))
      socket.current = ws
      ws.onopen = () => {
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
        ws.send(JSON.stringify(hello))
      }
      ws.onmessage = (ev) => {
        let msg: ServerMessage
        try {
          msg = parseServerMessage(String(ev.data))
        } catch {
          return
        }
        const o = latest.current
        switch (msg._tag) {
          case "Welcome":
            attempt = 0
            setStatus("connected")
            setError(undefined)
            setPeers(msg.peers.filter((p) => p.actor !== actor))
            o.onWelcome?.(msg.puzzle as Puzzle, msg.events, msg.peers, msg.timer, msg.now)
            break
          case "Events":
            o.onEvents?.(msg.events)
            break
          case "PeerJoined":
            if (msg.actor === actor) break // our own other connection, not a partner
            setPeers((ps) => [...ps.filter((p) => p.actor !== msg.actor), { actor: msg.actor, name: msg.name }])
            break
          case "PeerLeft":
            setPeers((ps) => ps.filter((p) => p.actor !== msg.actor))
            break
          case "Presence":
            o.onPresence?.(msg.actor, msg.selection, msg.ping)
            break
          case "Signal":
            o.onSignal?.(msg.from, msg.data)
            break
          case "Timer":
            o.onTimer?.(msg.events, msg.now, msg.ack)
            break
          case "Error":
            setError(msg.reason)
            setStatus("error")
            closed = true // the server refused us: don't hammer it
            ws.close()
            break
        }
      }
      ws.onclose = () => {
        if (socket.current === ws) socket.current = undefined
        setPeers([])
        if (closed) return
        attempt += 1
        setStatus("reconnecting")
        timer = setTimeout(connect, Math.min(15_000, 500 * 2 ** Math.min(attempt, 5)))
      }
      ws.onerror = () => {
        // onclose follows and schedules the retry
      }
    }
    connect()
    return () => {
      closed = true
      if (timer) clearTimeout(timer)
      socket.current?.close()
      socket.current = undefined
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
    sendSignal: useCallback((to: string, data: unknown) => send({ _tag: "Signal", to, data }), [send]),
    sendTimer: useCallback((id: string, op: TimerOp) => send({ _tag: "Timer", id, op }), [send]),
    sendActive: useCallback(
      (active: boolean, reason?: "away" | "idle") => send({ _tag: "Active", active, ...(reason ? { reason } : {}) }),
      [send],
    ),
  }
}

export type Room = ReturnType<typeof useRoom>
