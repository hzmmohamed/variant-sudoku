/**
 * The solve clock (rules: design/shared-timer/decision.md; model: core's
 * timer.ts).
 *
 * Solo, this device is its own server: it stamps the clock's events with its
 * own time and applies the auto-pause rules itself. In a room whose server
 * keeps a shared clock, the server's log is the truth: requests go to the
 * server and show at once as provisional events until it echoes them (or
 * acks a request that changed nothing), and the fold is read at
 * `Date.now() + offset`, the offset measured from the server's `now` on every
 * timer message. Toggles made while the room is unreachable stay provisional
 * and are dropped when the room's clock arrives again: the room wins.
 */
import {
  autoTimer,
  foldTimer,
  randomId,
  ROOM_ACTOR,
  stampTimer,
  type TimerEvent,
  type TimerOp,
  type TimerSeed,
  type TimerState,
  timerElapsed,
} from "@variant-sudoku/core"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

export interface TimerOptions {
  readonly actor: string
  /** Elapsed time saved with the puzzle. */
  readonly initialElapsed: number
  /** The clock had started before (it runs again on open, unless solved). */
  readonly started: boolean
  readonly solved: boolean
  /** Send a request to the room; false when it could not go out. */
  readonly send: (id: string, op: TimerOp) => boolean
  readonly sendActive: (active: boolean, reason?: "away" | "idle") => void
  /** Someone else changed the clock (not on join). */
  readonly onRemote?: (event: TimerEvent) => void
}

interface Log {
  readonly events: ReadonlyArray<TimerEvent>
  /** Our requests the room has not answered yet. */
  readonly pending: ReadonlyArray<TimerEvent>
  /** The room keeps the clock (false: solo, or a server without a shared clock). */
  readonly shared: boolean
}

const initialLog = (o: TimerOptions): Log => ({
  events: o.started || o.solved ? [{ id: randomId(12), at: Date.now(), actor: o.actor, op: { _tag: "Set", elapsedMs: o.initialElapsed, running: !o.solved } }] : [],
  pending: [],
  shared: false,
})

const merged = (log: Log): Array<TimerEvent> => [...log.events, ...log.pending.filter((p) => !log.events.some((e) => e.id === p.id))]

export const useTimer = (options: TimerOptions) => {
  const opts = useRef(options)
  opts.current = options
  const [log, setLogState] = useState<Log>(() => initialLog(options))
  const logRef = useRef(log)
  const setLog = useCallback((f: (l: Log) => Log) => {
    logRef.current = f(logRef.current)
    setLogState(logRef.current)
  }, [])
  const offset = useRef(0)
  const active = useRef(true)
  const state: TimerState = useMemo(() => foldTimer(merged(log)), [log])
  const [, setTick] = useState(0)

  const now = useCallback(() => Date.now() + offset.current, [])
  const current = useCallback(() => foldTimer(merged(logRef.current)), [])

  // Re-render just after each whole elapsed second, so every device in a room
  // turns over to the next second together rather than up to 1 s apart.
  useEffect(() => {
    if (!state.running) return
    let t: ReturnType<typeof setTimeout>
    const schedule = () => {
      const ms = timerElapsed(current(), now())
      t = setTimeout(() => {
        setTick((n) => n + 1)
        schedule()
      }, 1000 - (ms % 1000) + 15)
    }
    schedule()
    return () => clearTimeout(t)
  }, [state, current, now])

  /** Start, pause, resume or reset; in a room, for everyone. */
  const request = useCallback(
    (op: TimerOp) => {
      const ev = stampTimer(current(), op, opts.current.actor, now(), randomId(12))
      if (!ev) return
      if (logRef.current.shared) {
        opts.current.send(ev.id, op)
        setLog((l) => ({ ...l, pending: [...l.pending, ev] }))
      } else {
        setLog((l) => ({ ...l, events: [...l.events, ev] }))
      }
    },
    [current, now, setLog],
  )

  /** The app came to the foreground or was touched (true), or went away or quiet. */
  const setActive = useCallback(
    (on: boolean, reason: "away" | "idle" = "away") => {
      if (active.current === on) return
      active.current = on
      if (logRef.current.shared) {
        opts.current.sendActive(on, on ? undefined : reason)
        return
      }
      const op = autoTimer(current(), on ? 1 : 0, now(), reason)
      const ev = op && stampTimer(current(), op, ROOM_ACTOR, now(), randomId(12))
      if (ev) setLog((l) => ({ ...l, events: [...l.events, ev] }))
    },
    [current, now, setLog],
  )

  /** The room's Welcome: its clock replaces ours (undefined: the server has none). */
  const welcome = useCallback(
    (events: ReadonlyArray<TimerEvent> | undefined, serverNow: number | undefined) => {
      if (events === undefined || serverNow === undefined) return
      offset.current = serverNow - Date.now()
      setLog(() => ({ events, pending: [], shared: true }))
    },
    [setLog],
  )

  /** New events from the room, and the answer to one of our requests. */
  const remote = useCallback(
    (events: ReadonlyArray<TimerEvent>, serverNow: number, ack: string | undefined) => {
      if (!logRef.current.shared) return
      offset.current = serverNow - Date.now()
      const known = new Set(logRef.current.events.map((e) => e.id))
      const fresh = events.filter((e) => !known.has(e.id))
      for (const e of fresh) if (e.actor !== opts.current.actor) opts.current.onRemote?.(e)
      const done = new Set([...events.map((e) => e.id), ...(ack ? [ack] : [])])
      setLog((l) => ({ ...l, events: [...l.events, ...fresh], pending: l.pending.filter((p) => !done.has(p.id)) }))
    },
    [setLog],
  )

  /** Left the room: keep counting here from where the room's clock was. */
  const leaveRoom = useCallback(() => {
    const s = current()
    const elapsedMs = timerElapsed(s, now())
    offset.current = 0
    setLog(() => ({
      events: s.started ? [{ id: randomId(12), at: Date.now(), actor: opts.current.actor, op: { _tag: "Set", elapsedMs, running: s.running } }] : [],
      pending: [],
      shared: false,
    }))
  }, [current, now, setLog])

  return {
    state,
    shared: log.shared,
    /** Elapsed ms right now. */
    elapsed: timerElapsed(state, now()),
    elapsedNow: useCallback(() => timerElapsed(current(), now()), [current, now]),
    request,
    setActive,
    isActive: useCallback(() => active.current, []),
    /** For Hello: this device's clock, if it has started. */
    seed: useCallback((): TimerSeed | undefined => {
      const s = current()
      return s.started ? { elapsedMs: timerElapsed(s, now()), running: s.running } : undefined
    }, [current, now]),
    welcome,
    remote,
    leaveRoom,
  }
}

export type Timer = ReturnType<typeof useTimer>
