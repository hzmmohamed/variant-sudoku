/**
 * The solve clock as events, so a room shares one clock.
 *
 * Every start, pause, resume and reset is a {@link TimerEvent} with a time
 * `at`. State is a fold over the events sorted by `at`, so it does not depend
 * on the order they arrive in, and duplicates (same id) are ignored.
 *
 * In a room the server stamps `at` with its own clock (and keeps stamps
 * strictly increasing), so devices whose clocks disagree still agree on the
 * elapsed time: each device reads the server's `now` off every timer message
 * and keeps the offset, then evaluates the fold at `Date.now() + offset`.
 * Solo, the device is its own server: same fold, its own clock, offset 0.
 *
 * Rules (see design/shared-timer/decision.md):
 * - Anyone can pause; that pauses everyone, and the pause says who. Anyone
 *   can resume.
 * - The room pauses itself (actor {@link ROOM_ACTOR}) when nobody is active:
 *   everyone backgrounded ("away"), went quiet for 5 minutes ("idle"), or
 *   left ("left").
 * - It resumes itself when someone comes back within 5 s of an "away" pause,
 *   or when someone joins after a "left" pause (like reopening a solo
 *   puzzle). "idle", "solved" and user pauses wait for someone to resume.
 * - Solved stops the clock for good (until Start over, which is a Set).
 */
import { Schema } from "effect"

export const PauseReason = Schema.Literals(["user", "away", "idle", "left", "solved"])
export type PauseReason = typeof PauseReason.Type

export const TimerOp = Schema.Union([
  Schema.TaggedStruct("Run", {}),
  Schema.TaggedStruct("Pause", { reason: PauseReason }),
  /** Set the elapsed time (Start over; seeding a room from a solo solve). */
  Schema.TaggedStruct("Set", { elapsedMs: Schema.Number, running: Schema.Boolean }),
])
export type TimerOp = typeof TimerOp.Type

export const TimerEvent = Schema.Struct({
  id: Schema.String,
  /** Milliseconds on the stamping clock (the room server's, in a room). */
  at: Schema.Number,
  actor: Schema.String,
  op: TimerOp,
})
export type TimerEvent = typeof TimerEvent.Type

/** Actor of the pauses and resumes the room makes by itself. */
export const ROOM_ACTOR = "room"
/** Back within this long after everyone stepped away: the clock resumes by itself. */
export const AUTO_RESUME_GRACE_MS = 5000

export interface TimerState {
  /** Any event at all: the clock has started at some point. */
  readonly started: boolean
  readonly running: boolean
  /** Elapsed at `since`. */
  readonly base: number
  /** When the current run (or pause) began. */
  readonly since: number
  /** Who paused, why and when, while paused. */
  readonly pausedBy?: { readonly actor: string; readonly reason: PauseReason; readonly at: number }
  /** `at` of the latest event (0 when none). */
  readonly lastAt: number
}

export const EMPTY_TIMER: TimerState = { started: false, running: false, base: 0, since: 0, lastAt: 0 }

const order = (a: TimerEvent, b: TimerEvent) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** Apply one event on top of a state (events must come in `at` order). */
const step = (s: TimerState, e: TimerEvent): TimerState => {
  const now = Math.max(e.at, s.since)
  const elapsed = s.running ? s.base + (now - s.since) : s.base
  const lastAt = Math.max(s.lastAt, e.at)
  switch (e.op._tag) {
    case "Run":
      return s.running ? { ...s, started: true, lastAt } : { started: true, running: true, base: elapsed, since: now, lastAt }
    case "Pause":
      return !s.running
        ? { ...s, started: true, lastAt }
        : { started: true, running: false, base: elapsed, since: now, pausedBy: { actor: e.actor, reason: e.op.reason, at: e.at }, lastAt }
    case "Set":
      return {
        started: true,
        running: e.op.running,
        base: Math.max(0, e.op.elapsedMs),
        since: now,
        ...(e.op.running ? {} : { pausedBy: { actor: e.actor, reason: "user" as const, at: e.at } }),
        lastAt,
      }
  }
}

/** Fold events into a state. Order-independent; repeated ids count once. */
export const foldTimer = (events: ReadonlyArray<TimerEvent>): TimerState => {
  const seen = new Set<string>()
  let s = EMPTY_TIMER
  for (const e of [...events].sort(order)) {
    if (seen.has(e.id)) continue
    seen.add(e.id)
    s = step(s, e)
  }
  return s
}

/** Elapsed milliseconds at `now` (on the stamping clock). */
export const timerElapsed = (s: TimerState, now: number): number => (s.running ? s.base + Math.max(0, now - s.since) : s.base)

/** Whether an op would change the clock (Run while running, Pause while paused do not). */
export const timerChanges = (s: TimerState, op: TimerOp): boolean =>
  op._tag === "Set" || (op._tag === "Run" ? !s.running : s.running)

/**
 * Stamp a requested op as an event, or undefined when it would change
 * nothing. `at` is `now`, but always after the latest event, so the stamping
 * clock stepping backwards never reorders history.
 */
export const stampTimer = (s: TimerState, op: TimerOp, actor: string, now: number, id: string): TimerEvent | undefined =>
  timerChanges(s, op) ? { id, at: Math.max(Math.round(now), s.lastAt + 1), actor, op } : undefined

/**
 * What the room does by itself after members come, go, background or return.
 * Call after every such change with the number of members still active.
 * `inactive` is why the last active member stopped being active.
 */
export const autoTimer = (s: TimerState, activeMembers: number, now: number, inactive: "away" | "idle" | "left" = "left"): TimerOp | undefined => {
  if (activeMembers === 0) return s.running ? { _tag: "Pause", reason: inactive } : undefined
  const p = s.pausedBy
  if (s.running || !p || p.actor !== ROOM_ACTOR) return undefined
  if (p.reason === "left" || (p.reason === "away" && now - p.at < AUTO_RESUME_GRACE_MS)) return { _tag: "Run" }
  return undefined
}

/** A solo solve's clock, as a seed for the room it becomes. */
export const TimerSeed = Schema.Struct({ elapsedMs: Schema.Number, running: Schema.Boolean })
export type TimerSeed = typeof TimerSeed.Type
