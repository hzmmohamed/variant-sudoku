/**
 * The hint ladder's state (design/hints, rounds 2 and 3).
 *
 * - The hint itself is shared room state (10A): one `SharedHint`, replaced
 *   on every change and sent whole; null closes it. Either player can climb
 *   or close it. It is dropped (on every device, without a message) when the
 *   board changes under the cells it watches.
 * - Whether the pad is flipped to the panel is this device's own (8B): a
 *   partner's hint puts a dot on the bulb and a toast up, never the panel.
 * - Nothing changes that the player didn't trigger: a hint that goes away
 *   while the panel is open leaves a note in the panel, not a flip.
 * - The sure cell (design/sure-cell 1A 2A 4A) is a rung of the same shared
 *   hint: "Which cell is next?" rings one cell on both boards, "Another
 *   cell" moves the ring on. The cells that follow from it are never drawn.
 */
import {
  applyHintOps,
  type CellView,
  clearMistakeOps,
  hintHolds,
  hintSpots,
  type HintSpot,
  newSharedHint,
  nextSureCells,
  type Puzzle,
  ruleCoverage,
  type SharedHint,
  type SolveOp,
  sureReach,
  visibleEliminations,
  withSureCells,
} from "@variant-sudoku/core"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { BoardHint } from "../Board"

export interface HintOptions {
  readonly puzzle: Puzzle
  readonly view: ReadonlyArray<CellView>
  readonly me: string
  /** Send the room's hint (no-op outside a room). */
  readonly send: (hint: SharedHint | null) => void
  readonly applyOps: (ops: Array<SolveOp>) => void
  readonly nameOf: (actor: string) => string
  /** A partner asked: the toast. `cell` when they asked which cell is next. */
  readonly onPartnerAsked: (name: string, cell: boolean) => void
  /** Board edits from the hint: say what changed, with undo. */
  readonly onApplied: (text: string) => void
}

/** Why the panel has no hint to show. */
export type Empty =
  | { readonly _tag: "Nothing" }
  | { readonly _tag: "Solved" }
  | { readonly _tag: "Gone"; readonly why: string }
  /** "Which cell is next?" found none: the spots stay behind it. */
  | { readonly _tag: "NoCell" }

const isMistake = (s: HintSpot | undefined) => s?.technique === "mistake"

export const useHint = ({ puzzle, view, me, send, applyOps, nameOf, onPartnerAsked, onApplied }: HintOptions) => {
  const [hint, setHintState] = useState<SharedHint | null>(null)
  const [panel, setPanel] = useState(false)
  const [unseen, setUnseen] = useState(false)
  const [empty, setEmpty] = useState<Empty | undefined>()
  const coverage = useMemo(() => ruleCoverage(puzzle), [puzzle])
  const latest = useRef({ hint, panel, view })
  latest.current = { hint, panel, view }

  /** Change the hint here and in the room. */
  const share = useCallback(
    (next: SharedHint | null) => {
      setHintState(next)
      send(next)
    },
    [send],
  )

  // The board changed under the hint: it's gone, everywhere (each device notices on its own).
  useEffect(() => {
    if (hint && !hintHolds(hint, view)) {
      setHintState(null)
      setUnseen(false)
      if (latest.current.panel) setEmpty({ _tag: "Gone", why: "The board changed, so that hint is gone." })
    }
  }, [hint, view])

  /** Ask afresh: spots (or mistakes) for the board as it is. */
  const ask = useCallback(() => {
    const r = hintSpots(puzzle, latest.current.view)
    if (r.spots.length === 0) {
      setEmpty(r._tag === "Solved" ? { _tag: "Solved" } : { _tag: "Nothing" })
      if (latest.current.hint) share(null)
      return
    }
    setEmpty(undefined)
    const fresh = newSharedHint(me, r.spots, latest.current.view)
    // A mistake hides the spots: open the first one at its unit straight away.
    if (r._tag === "Mistakes") return share({ ...fresh, open: 0, rung: 1 })
    // The count under the spots (3A): only in the panel, which the player just opened.
    const reach = sureReach(nextSureCells(puzzle, latest.current.view))
    share(reach ? { ...fresh, reach } : fresh)
  }, [puzzle, me, share])

  /** "Which cell is next?" (1A): ring the easiest sure cell, on both boards. */
  const whichCell = useCallback(() => {
    const { hint: h, view: now } = latest.current
    const r = nextSureCells(puzzle, now)
    if (r._tag === "Mistakes") return ask()
    if (r._tag === "Solved") return setEmpty({ _tag: "Solved" })
    if (r.cells.length === 0) return setEmpty({ _tag: "NoCell" })
    setEmpty(undefined)
    share(withSureCells(h ?? newSharedHint(me, [], now), puzzle, r, now))
  }, [puzzle, me, share, ask])

  /** The bulb: flip the pad to the panel (following the room's hint, or asking), or back. */
  const toggle = useCallback(() => {
    if (latest.current.panel) {
      setPanel(false)
      setEmpty(undefined)
      return
    }
    setPanel(true)
    setUnseen(false)
    if (latest.current.hint) setEmpty(undefined)
    else ask()
  }, [ask])

  const update = (patch: (h: SharedHint) => SharedHint) => {
    const h = latest.current.hint
    if (h) share(patch(h))
  }
  const openSpot = (i: number) =>
    update((h) => {
      const { sure: _drop, ...rest } = h
      return { ...rest, open: i, rung: isMistake(h.spots[i]) ? 1 : 2 }
    })
  const allSpots = () => {
    setEmpty(undefined)
    update((h) => {
      const { open: _o, sure: _s, ...rest } = h
      return { ...rest, rung: 0 }
    })
  }
  /** "Another cell" (2A): the ring moves to the next sure cell, wrapping after the last. */
  const anotherCell = () => update((h) => (h.sure ? { ...h, rung: 1, sure: { ...h.sure, at: (h.sure.at + 1) % h.sure.cells.length } } : h))
  const climb = () => update((h) => ({ ...h, rung: Math.min(3, h.rung + 1) }))
  /** ✕: the hint closes for everyone, and this pad flips back. */
  const close = () => {
    if (latest.current.hint) share(null)
    setPanel(false)
    setEmpty(undefined)
  }
  /** "I'll do it": back to the pad; the outline stays on the board. */
  const later = () => {
    setPanel(false)
    setEmpty(undefined)
  }

  /** The ringed sure cell, on the cell path. */
  const sure = hint?.sure?.cells[hint.sure.at]
  // On the cell path, "what" and "show" are its chain's first step.
  const spot = sure ? (hint!.rung >= 2 ? sure.chain[0] : undefined) : hint && hint.open !== undefined ? hint.spots[hint.open] : undefined

  /** "Cross them out" / "Write it in" / "Clear it": one batch, one undo. */
  const apply = () => {
    if (!spot) return
    const ops = isMistake(spot) ? clearMistakeOps(spot, view) : applyHintOps(spot, view)
    if (ops.length === 0) return
    share(null)
    setPanel(false)
    applyOps(ops)
    const marks = ops.filter((o) => o._tag === "SetMark").length
    onApplied(
      isMistake(spot)
        ? spot.mistake === "wrong-marks"
          ? "Cleared those marks."
          : "Cleared it."
        : marks > 0
          ? `Crossed out ${marks} mark${marks === 1 ? "" : "s"}.`
          : "Written in.",
    )
  }

  /** A room message: the partner set or closed the hint. */
  const remote = useCallback(
    (actor: string, next: SharedHint | null) => {
      const { hint: was, panel: open, view: now } = latest.current
      if (next && !hintHolds(next, now)) return // made for a board we've moved on from
      setHintState(next)
      if (next === null) {
        setUnseen(false)
        if (open && was) setEmpty({ _tag: "Gone", why: `${nameOf(actor)} closed the hint.` })
        return
      }
      setEmpty(undefined)
      const fresh = !was || was.asker !== next.asker || was.key !== next.key
      if (fresh && !open) {
        setUnseen(true)
        onPartnerAsked(nameOf(next.asker), next.sure !== undefined)
      }
    },
    [nameOf, onPartnerAsked],
  )

  /** A tap on the board while the panel is open: a spot opens. True when the tap was the hint's. */
  const tapCell = (cell: number): boolean => {
    if (!panel || !hint || hint.sure || isMistake(hint.spots[0])) return false
    const i = hint.spots.findIndex((s) => s.place.cells.includes(cell))
    if (i < 0) return false
    if (i !== hint.open) openSpot(i)
    return true
  }

  // What the board draws. With the pad up, only the spots and the outline (as the partner sees them).
  const board = useMemo((): BoardHint | undefined => {
    if (!hint) return undefined
    const mistakes = isMistake(hint.spots[0])
    if (mistakes) {
      const s = hint.spots[hint.open ?? 0]
      if (!s) return undefined
      return { spots: [s.place.cells], open: 0, focus: hint.rung >= 2 ? s.cells : s.place.cells }
    }
    // The cell path (2A, 4A): one ring, on both boards; from "what" on, the first step's place too.
    if (sure) {
      const ring: BoardHint = { spots: [], sure: sure.cell }
      if (!spot || hint.rung < 2) return ring
      const out: BoardHint = { ...ring, spots: [spot.place.cells], open: 0, focus: spot.place.cells }
      if (!panel || hint.rung < 3) return out
      return { ...out, construct: spot.cells, struck: visibleEliminations(spot, view) }
    }
    const out: BoardHint = { spots: hint.spots.map((s) => s.place.cells), ...(hint.open !== undefined ? { open: hint.open } : {}) }
    if (!panel || !spot || hint.rung < 2) return out
    // A single's construct is its answer cell: ring it only on "show".
    if (hint.rung < 3 && spot.placements.length > 0) return out
    return { ...out, construct: spot.cells, ...(hint.rung >= 3 ? { struck: visibleEliminations(spot, view) } : {}) }
  }, [hint, panel, spot, sure, view])

  return { hint, spot, sure, panel, unseen, empty, coverage, board, toggle, ask, whichCell, anotherCell, openSpot, allSpots, climb, close, later, apply, remote, tapCell }
}

export type HintState = ReturnType<typeof useHint>
