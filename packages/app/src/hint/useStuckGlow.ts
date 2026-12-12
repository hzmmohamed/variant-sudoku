/**
 * The stuck glow (design/hints, round 3): the one signal the app gives
 * unasked. A quiet ring on the bulb, once per stuck stretch; no toast, no
 * sound, nothing moves. The timing is core's (`stuckGlow`): no new digit for
 * well over this solve's usual gap, counted from the later of the last digit
 * and the start of this sitting. A bulb tap or a new digit clears it.
 */
import { type CellView, msUntilGlow, placementTimes, type Puzzle, type SolveEvent, stuckGlow, type StuckGlowInput } from "@variant-sudoku/core"
import { useCallback, useEffect, useRef, useState } from "react"

export interface StuckGlowOptions {
  readonly puzzle: Puzzle
  readonly view: ReadonlyArray<CellView>
  readonly history: () => ReadonlyArray<SolveEvent>
  /** Setting on, solving (not paused, not solved) and on screen. A new sitting starts each time this turns on. */
  readonly active: boolean
}

const filledCount = (puzzle: Puzzle, view: ReadonlyArray<CellView>) => {
  const givens = new Set(puzzle.givens.map((g) => g.cell))
  return view.filter((c, i) => !givens.has(i) && c.value !== null).length
}

export const useStuckGlow = ({ puzzle, view, history, active }: StuckGlowOptions) => {
  const placements = useRef<Array<number> | undefined>(undefined)
  if (placements.current === undefined) placements.current = placementTimes(puzzle, history())
  const filled = useRef(filledCount(puzzle, view))
  const since = useRef(Date.now())
  const dismissedAt = useRef<number | undefined>(undefined)
  const [glow, setGlow] = useState(false)
  const [tick, setTick] = useState(0)

  const input = (): StuckGlowInput => ({
    placements: placements.current!,
    now: Date.now(),
    since: since.current,
    ...(dismissedAt.current !== undefined ? { dismissedAt: dismissedAt.current } : {}),
  })

  // A new digit (anyone's) starts a new stretch.
  useEffect(() => {
    const now = filledCount(puzzle, view)
    if (now > filled.current) {
      placements.current!.push(Date.now())
      setTick((t) => t + 1)
    }
    filled.current = now
  }, [puzzle, view])

  // Each time solving resumes, a new sitting: time away never counts as stuck.
  useEffect(() => {
    if (active) since.current = Date.now()
    setTick((t) => t + 1)
  }, [active])

  // Glow when the stretch has gone on long enough; wake once, exactly then.
  useEffect(() => {
    if (!active) {
      setGlow(false)
      return
    }
    const now = input()
    setGlow(stuckGlow(now))
    const wait = msUntilGlow(now)
    if (!Number.isFinite(wait) || wait === 0) return
    const id = setTimeout(() => setTick((t) => t + 1), Math.min(wait, 2 ** 31 - 1))
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, tick])

  /** The bulb was tapped: this stretch has had its glow. */
  const dismiss = useCallback(() => {
    dismissedAt.current = Date.now()
    setGlow(false)
  }, [])

  return { glow, dismiss }
}
