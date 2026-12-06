/**
 * The shape of a solve: how the number of placed digits grew over solving
 * time, where the solver(s) were stuck, and where things broke open.
 *
 * Solving time is wall time with long gaps (over `pauseMs`: the app closed,
 * a break) squeezed to `pauseMs` and never counted as stuck, so a puzzle left overnight doesn't read as one
 * huge stuck stretch.
 */
import { compareStamps, type SolveEvent, SolveState, stampTime } from "./board"
import type { Puzzle } from "./puzzle"

export interface ArcPoint {
  /** Solving time in ms since the first event. */
  readonly t: number
  /** Non-given cells holding a digit after this event. */
  readonly filled: number
  readonly actor: string
  /** The gap before this point was a break (longer than pauseMs), not thinking time. */
  readonly afterPause: boolean
}

export interface ArcSpan {
  readonly from: number
  readonly to: number
}

export interface SolveArc {
  readonly points: ReadonlyArray<ArcPoint>
  /** Long stretches without a new digit. */
  readonly stuck: ReadonlyArray<ArcSpan>
  /** Bursts of placements right after a stuck stretch. */
  readonly breakthroughs: ReadonlyArray<ArcSpan>
  readonly totalMs: number
  /** Digits placed per actor (net of the moments they were placed). */
  readonly placedBy: Readonly<Record<string, number>>
  /** Number of cells to fill (excluding givens). */
  readonly toFill: number
}

export interface ArcOptions {
  readonly pauseMs?: number
  /** A gap counts as stuck when longer than this (and 3× the median gap). */
  readonly stuckMs?: number
  readonly burstWindowMs?: number
  readonly burstCount?: number
}

export const solveArc = (puzzle: Puzzle, history: ReadonlyArray<SolveEvent>, options: ArcOptions = {}): SolveArc => {
  const { pauseMs = 600_000, stuckMs = 90_000, burstWindowMs = 60_000, burstCount = 4 } = options
  const events = [...history].sort((a, b) => compareStamps(a.stamp, b.stamp))
  const state = new SolveState(puzzle)
  const givens = new Set(puzzle.givens.map((g) => g.cell))
  const toFill = puzzle.rows * puzzle.cols - givens.size
  const countFilled = () => state.view().filter((c, i) => !givens.has(i) && c.value !== null).length

  const points: Array<ArcPoint> = []
  const placedBy: Record<string, number> = {}
  let t = 0
  let lastWall: number | undefined
  let filled = 0
  let paused = false
  for (const e of events) {
    const wall = stampTime(e.stamp)
    if (lastWall !== undefined) {
      const gap = Math.max(0, wall - lastWall)
      if (gap > pauseMs) paused = true
      t += Math.min(gap, pauseMs)
    }
    lastWall = wall
    state.apply(e)
    const now = countFilled()
    if (now !== filled) {
      if (now > filled) placedBy[e.stamp.actor] = (placedBy[e.stamp.actor] ?? 0) + (now - filled)
      filled = now
      points.push({ t, filled, actor: e.stamp.actor, afterPause: paused })
      paused = false
    }
  }

  // Stuck: gaps between placements well above the typical gap.
  const placements = points.filter((p, i) => i === 0 || p.filled > points[i - 1]!.filled)
  const gaps = placements.slice(1).map((p, i) => p.t - placements[i]!.t)
  const median = gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]! : 0
  const threshold = Math.max(stuckMs, median * 3)
  const stuck: Array<ArcSpan> = []
  const breakthroughs: Array<ArcSpan> = []
  placements.slice(1).forEach((p, i) => {
    const prev = placements[i]!
    if (p.afterPause || p.t - prev.t <= threshold) return
    stuck.push({ from: prev.t, to: p.t })
    // A breakthrough: `burstCount` placements within the window after the stuck stretch.
    const burst = placements.filter((q) => q.t >= p.t && q.t <= p.t + burstWindowMs)
    if (burst.length >= burstCount) breakthroughs.push({ from: p.t, to: burst[burst.length - 1]!.t })
  })

  return { points, stuck, breakthroughs, totalMs: t, placedBy, toFill }
}
