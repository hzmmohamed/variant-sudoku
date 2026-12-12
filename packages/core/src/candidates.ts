/**
 * Hints, phase 2 (design/hints/plan.md, "Where candidates come from"): the
 * candidates the hint engine reasons with.
 *
 * - A cell the player has centre-marked keeps their marks, narrowed by what
 *   the rules forbid (we trust their picture, but not past the rules).
 * - A cell without centre marks gets every digit the rules still allow.
 * - Corner marks are Snyder notation ("this digit sits in one of these
 *   cells"), not a cell's candidate list, so they never feed a cell's set.
 *
 * "The rules" here are the digits already on the board seen through every
 * all-different unit (`houses`) and the global rules that act like units
 * (antiknight, antiking, nonconsecutive). Constraint-specific narrowing
 * (thermometers, cage sums) lives in `propagators.ts`.
 */
import type { CellView } from "./board"
import { houses, type Unit } from "./hints"
import type { CellIndex, Constraint, Puzzle } from "./puzzle"

/** The digits a puzzle uses: "1" to "N", N being the grid's size. */
export const puzzleDigits = (puzzle: Puzzle): Array<string> =>
  Array.from({ length: Math.max(puzzle.rows, puzzle.cols) }, (_, i) => String(i + 1))

export interface CandidateGrid {
  readonly puzzle: Puzzle
  /** The board the grid was computed from. */
  readonly view: ReadonlyArray<CellView>
  /** Every digit of the puzzle, in order. */
  readonly digits: ReadonlyArray<string>
  /** The placed digit per cell (given or written), or null. */
  readonly values: ReadonlyArray<string | null>
  /** Digits each empty cell may still hold. Empty for a filled cell. */
  readonly candidates: ReadonlyArray<ReadonlySet<string>>
  /** Whether a cell's candidates come from the player's centre marks. */
  readonly fromMarks: ReadonlyArray<boolean>
}

/** Why a digit can't go in a cell: which placed digit rules it out, and through what. */
export interface Forbidden {
  readonly cell: CellIndex
  readonly digit: string
  /** The placed digit's cell. */
  readonly by: CellIndex
  /** The shared unit, when the reason is one ("5 is already in row 2"). */
  readonly unit: Unit | null
  readonly rule: "unit" | "antiknight" | "antiking" | "nonconsecutive"
}

interface Peer {
  readonly cell: CellIndex
  readonly unit: Unit | null
  readonly rule: "unit" | "antiknight" | "antiking"
}

const KNIGHT: ReadonlyArray<readonly [number, number]> = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1],
]
const KING: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1],
]
const ORTHO: ReadonlyArray<readonly [number, number]> = [[-1, 0], [1, 0], [0, -1], [0, 1]]

const globalRules = (puzzle: Puzzle) => new Set(puzzle.constraints.flatMap((c) => (c._tag === "Global" ? [c.rule] : [])))

const offsets = (puzzle: Puzzle, cell: CellIndex, moves: ReadonlyArray<readonly [number, number]>): Array<CellIndex> => {
  const r = Math.floor(cell / puzzle.cols)
  const c = cell % puzzle.cols
  return moves.flatMap(([dr, dc]) => {
    const rr = r + dr
    const cc = c + dc
    return rr >= 0 && rr < puzzle.rows && cc >= 0 && cc < puzzle.cols ? [rr * puzzle.cols + cc] : []
  })
}

/** Cells that can't share a digit with each cell: unit peers first (in `houses` order), then antiknight/antiking. */
export const peers = (puzzle: Puzzle, units: ReadonlyArray<Unit> = houses(puzzle)): Array<Array<Peer>> => {
  const out: Array<Array<Peer>> = Array.from({ length: puzzle.rows * puzzle.cols }, () => [])
  const seen: Array<Set<CellIndex>> = out.map(() => new Set())
  const add = (a: CellIndex, b: CellIndex, unit: Unit | null, rule: Peer["rule"]) => {
    if (a === b || seen[a]!.has(b)) return
    seen[a]!.add(b)
    out[a]!.push({ cell: b, unit, rule })
  }
  for (const unit of units) for (const a of unit.cells) for (const b of unit.cells) add(a, b, unit, "unit")
  const rules = globalRules(puzzle)
  out.forEach((_, a) => {
    if (rules.has("antiknight")) for (const b of offsets(puzzle, a, KNIGHT)) add(a, b, null, "antiknight")
    if (rules.has("antiking")) for (const b of offsets(puzzle, a, KING)) add(a, b, null, "antiking")
  })
  return out
}

/**
 * Every (empty cell, digit) the placed digits rule out, with the first reason
 * found. Unit reasons come before global ones.
 */
export const forbiddenByPlaced = (
  puzzle: Puzzle,
  values: ReadonlyArray<string | null>,
  units: ReadonlyArray<Unit> = houses(puzzle),
): Array<Map<string, Forbidden>> => {
  const out: Array<Map<string, Forbidden>> = values.map(() => new Map())
  const near = peers(puzzle, units)
  const nonconsecutive = globalRules(puzzle).has("nonconsecutive")
  values.forEach((v, cell) => {
    if (v !== null) return
    const map = out[cell]!
    for (const p of near[cell]!) {
      const d = values[p.cell]
      if (d != null && !map.has(d)) map.set(d, { cell, digit: d, by: p.cell, unit: p.unit, rule: p.rule })
    }
    if (nonconsecutive) {
      for (const n of offsets(puzzle, cell, ORTHO)) {
        const d = values[n]
        if (d == null || Number.isNaN(Number(d))) continue
        for (const e of [String(Number(d) - 1), String(Number(d) + 1)]) {
          if (!map.has(e)) map.set(e, { cell, digit: e, by: n, unit: null, rule: "nonconsecutive" })
        }
      }
    }
  })
  return out
}

/**
 * The hint engine's candidates for the board as it is now: the player's
 * centre marks where a cell has any, otherwise every digit, minus what the
 * placed digits rule out.
 */
export const candidateGrid = (
  puzzle: Puzzle,
  view: ReadonlyArray<CellView>,
  units: ReadonlyArray<Unit> = houses(puzzle),
): CandidateGrid => {
  const digits = puzzleDigits(puzzle)
  const values = view.map((c) => c.value)
  const forbidden = forbiddenByPlaced(puzzle, values, units)
  const fromMarks = view.map((c) => c.value === null && c.centre.length > 0)
  const candidates = view.map((c, i) => {
    if (c.value !== null) return new Set<string>()
    const base = fromMarks[i] ? digits.filter((d) => c.centre.includes(d)) : digits
    return new Set(base.filter((d) => !forbidden[i]!.has(d)))
  })
  return { puzzle, view, digits, values, candidates, fromMarks }
}

/** A copy of the grid with some candidates removed (placed digits are untouched). */
export const withoutCandidates = (
  grid: CandidateGrid,
  eliminations: ReadonlyArray<{ readonly cell: CellIndex; readonly digit: string }>,
): CandidateGrid => {
  const candidates = grid.candidates.map((s) => new Set(s))
  for (const e of eliminations) candidates[e.cell]?.delete(e.digit)
  return { ...grid, candidates }
}

/** The digits a cell may hold: its placed digit, or its candidates. */
export const possible = (grid: CandidateGrid, cell: CellIndex): ReadonlySet<string> => {
  const v = grid.values[cell]
  return v != null ? new Set([v]) : grid.candidates[cell]!
}

// ---------------------------------------------------------------------------
// Rule coverage

/** Constraint types whose rules the engine reasons with fully. */
const REASONED: ReadonlySet<Constraint["_tag"]> = new Set(["Thermometer", "Killer", "Global"])

export interface RuleCoverage {
  /** True when the engine reasons with every rule on the puzzle. */
  readonly complete: boolean
  /**
   * True when the puzzle has rules we can't read at all: a constraint the
   * importer didn't understand (`Unknown`), or a SudokuPad drawing whose
   * lines and shapes carry rules only the text explains.
   */
  readonly unknown: boolean
  /**
   * Recognised constraint types the engine doesn't narrow with yet (it still
   * uses their no-repeat groups, e.g. renban lines). Hints ignore the rest of
   * their rule, so they stay sound but may miss a deduction.
   */
  readonly unused: ReadonlyArray<Constraint["_tag"]>
}

/**
 * How much of a puzzle's rules the hints use. When `complete` is false the UI
 * should say so ("hints use only the sudoku rules here").
 *
 * Hints stay sound either way: every technique works on a superset of the
 * true candidates, so a rule we ignore can only hide a deduction, never fake
 * one. We never claim anything from an `Unknown` constraint.
 */
export const ruleCoverage = (puzzle: Puzzle): RuleCoverage => {
  const unknown =
    puzzle.constraints.some((c) => c._tag === "Unknown") ||
    (puzzle.meta.source === "sudokupad" && puzzle.drawing.some((s) => s._tag !== "Cage"))
  const unused = [...new Set(puzzle.constraints.map((c) => c._tag))].filter((t) => t !== "Unknown" && !REASONED.has(t))
  return { complete: !unknown && unused.length === 0, unknown, unused }
}
