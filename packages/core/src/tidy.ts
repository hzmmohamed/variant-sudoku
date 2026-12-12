/**
 * Tidy marks (design/hints/plan.md, phase 1b), core only: the pencil marks
 * the rules rule out, each with a reason a player can check. The app has no
 * tidy screen yet (no mockup or decision); this is the engine it will use.
 *
 * Two levels, as the plan sets out:
 * - `seen`: a placed digit removes itself from every cell that sees it (its
 *   rows, columns, boxes and other all-different groups, plus antiknight,
 *   antiking and nonconsecutive neighbours). Pure bookkeeping.
 * - `rules`: also what the constraints allow (thermometers, cage sums), run
 *   to a fixed point. This can do a step the player wanted to find, so the
 *   plan keeps it off by default.
 *
 * It only ever removes: never adds a mark, never places a digit. Centre and
 * corner marks are both tidied (a corner digit in a cell that can't hold it
 * says nothing true either). The rules are applied to the board's digits
 * alone, never to the player's other marks, so one wrong mark can't make
 * tidy remove a right one.
 */
import type { CellView, SolveOp } from "./board"
import { type CandidateGrid, candidateGrid, forbiddenByPlaced, type Forbidden } from "./candidates"
import { houses, type Unit, unitLabel } from "./hints"
import { killerSum, type Narrowing, thermometer } from "./propagators"
import type { CellIndex, Constraint, Puzzle } from "./puzzle"

export type TidyLevel = "seen" | "rules"

export interface TidyRemoval {
  readonly cell: CellIndex
  readonly digit: string
  /** Which marks hold it: both when the digit is a centre and a corner mark. */
  readonly marks: ReadonlyArray<"centre" | "corner">
  /** Why it goes, for the list after a tidy ("5 is already in row 2"). */
  readonly reason: string
  /** `seen` for a placed digit's reach, `rules` for a constraint's. */
  readonly level: TidyLevel
}

const cellName = (cols: number, cell: CellIndex) => `r${Math.floor(cell / cols) + 1}c${(cell % cols) + 1}`

/** "5 is already in row 2", "a 5 is a knight's move away (r3c4)". */
export const forbiddenReason = (f: Forbidden, cols: number, values: ReadonlyArray<string | null>): string => {
  const at = cellName(cols, f.by)
  switch (f.rule) {
    case "unit":
      return `${f.digit} is already in ${f.unit ? unitLabel(f.unit) : "this group"}`
    case "antiknight":
      return `a ${f.digit} is a knight’s move away (${at})`
    case "antiking":
      return `a ${f.digit} touches it (${at})`
    case "nonconsecutive":
      return `it’s next to a ${values[f.by] ?? "digit one away"} (${at})`
  }
}

const marksOf = (c: CellView, digit: string): Array<"centre" | "corner"> => [
  ...(c.centre.includes(digit) ? (["centre"] as const) : []),
  ...(c.corner.includes(digit) ? (["corner"] as const) : []),
]

/**
 * Every mark the rules rule out, in cell order. `level: "seen"` uses only
 * the digits on the board; `"rules"` adds the constraints.
 */
export const tidyMarks = (puzzle: Puzzle, view: ReadonlyArray<CellView>, level: TidyLevel, units: ReadonlyArray<Unit> = houses(puzzle)): Array<TidyRemoval> => {
  const values = view.map((c) => c.value)
  const forbidden = forbiddenByPlaced(puzzle, values, units)
  const out: Array<TidyRemoval> = []
  const done = new Set<string>()
  view.forEach((c, cell) => {
    if (c.value !== null) return
    for (const digit of [...new Set([...c.centre, ...c.corner])]) {
      const f = forbidden[cell]!.get(digit)
      if (!f) continue
      out.push({ cell, digit, marks: marksOf(c, digit), reason: forbiddenReason(f, puzzle.cols, values), level: "seen" })
      done.add(`${cell}:${digit}`)
    }
  })
  if (level === "rules") {
    for (const n of ruleNarrowings(puzzle, view, units)) {
      const c = view[n.cell]!
      if (done.has(`${n.cell}:${n.digit}`) || c.value !== null) continue
      const marks = marksOf(c, n.digit)
      if (marks.length === 0) continue
      out.push({ cell: n.cell, digit: n.digit, marks, reason: n.reason, level: "rules" })
      done.add(`${n.cell}:${n.digit}`)
    }
  }
  return out.sort((a, b) => a.cell - b.cell || a.digit.localeCompare(b.digit, undefined, { numeric: true }))
}

/**
 * What the constraints rule out from the board's digits alone (the player's
 * marks play no part), run until nothing more changes. First reason wins.
 */
export const ruleNarrowings = (puzzle: Puzzle, view: ReadonlyArray<CellView>, units: ReadonlyArray<Unit> = houses(puzzle)) => {
  const blank = view.map((c) => ({ ...c, centre: [], corner: [] }))
  let grid = candidateGrid(puzzle, blank, units)
  const found = new Map<string, { cell: CellIndex; digit: string; reason: string }>()
  for (let round = 0; round < 50; round++) {
    let changed = false
    for (const c of puzzle.constraints) {
      for (const n of narrowBy(c, grid)) {
        const k = `${n.cell}:${n.digit}`
        if (found.has(k) || !grid.candidates[n.cell]!.has(n.digit)) continue
        found.set(k, n)
        changed = true
      }
    }
    if (!changed) break
    const candidates = grid.candidates.map((s, cell) => new Set([...s].filter((d) => !found.has(`${cell}:${d}`))))
    grid = { ...grid, candidates }
  }
  return [...found.values()]
}

/** One constraint's narrowing, through its propagator (none for the rest). */
const narrowBy = (c: Constraint, grid: CandidateGrid): Array<Narrowing> =>
  c._tag === "Thermometer" ? thermometer.narrow(c, grid) : c._tag === "Killer" ? killerSum.narrow(c, grid) : []

/** The removals as one SolveOp batch (one undo step, shared in a room like any edit). */
export const tidyOps = (removals: ReadonlyArray<TidyRemoval>): Array<SolveOp> =>
  removals.flatMap((r) => r.marks.map((mode): SolveOp => ({ _tag: "SetMark", cells: [r.cell], mode, digit: r.digit, on: false })))
