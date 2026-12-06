/**
 * Connection to a shared room on the room server (packages/server).
 *
 * Keeps one WebSocket open while `invite` is set, reconnecting with backoff.
 * Every (re)connect sends Hello with this device's whole history, so edits
 * made while offline reach the room; the server drops duplicates.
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
} from "@variant-sudoku/core"
import { useCallback, useEffect, useRef, useState } from "react"

export type RoomStatus = "off" | "connecting" | "connected" | "reconnecting" | "error"

export interface RoomHandlers {
  readonly onWelcome?: (puzzle: Puzzle, events: ReadonlyArray<SolveEvent>, peers: ReadonlyArray<Peer>) => void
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

  const send = useCallback((msg: ClientMessage) => {
    const ws = socket.current
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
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
            o.onWelcome?.(msg.puzzle as Puzzle, msg.events, msg.peers)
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
  }
}

export type Room = ReturnType<typeof useRoom>
