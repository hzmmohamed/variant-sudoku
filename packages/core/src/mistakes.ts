/**
 * Mistakes come first (design/hints/plan.md): before any technique, the hint
 * ladder says when the player's digits or marks don't add up.
 *
 * Each mistake is graded for the ladder: `where` (rung 1, "something in row 3
 * doesn't add up"), then `cells` (rung 2). A mistake never carries the right
 * digit: the app never shows a solution digit through a hint.
 */
import type { CellView } from "./board"
import { forbiddenByPlaced, peers, puzzleDigits } from "./candidates"
import { houses, type Unit } from "./hints"
import type { CellIndex, Puzzle } from "./puzzle"

export interface Mistake {
  /**
   * - `wrong-digit`: a written digit isn't the solution's (puzzles with a solution).
   * - `wrong-marks`: a cell's centre marks leave out its digit (with a
   *   solution), or leave no digit the rules allow (without one).
   * - `conflict`: written digits break a rule (puzzles without a solution).
   */
  readonly kind: "wrong-digit" | "wrong-marks" | "conflict"
  /** Rung 1: the unit to point at, or null when the rule isn't a unit (antiknight). */
  readonly where: Unit | null
  /** Rung 2: the cells involved. */
  readonly cells: ReadonlyArray<CellIndex>
  /** Which rule says so: "solution", "unit", "antiknight", "antiking", "nonconsecutive", "cage sum", "thermometer". */
  readonly rule: string
}

/** The box holding a cell, else its row: where a solution mistake points first. */
const homeUnit = (units: ReadonlyArray<Unit>, cell: CellIndex): Unit | null =>
  units.find((u) => u.kind === "region" && u.cells.includes(cell)) ?? units.find((u) => u.kind === "row" && u.cells.includes(cell)) ?? null

const sameCells = (a: ReadonlyArray<CellIndex>, b: ReadonlyArray<CellIndex>) =>
  a.length === b.length && [...a].sort((x, y) => x - y).every((c, i) => c === [...b].sort((x, y) => x - y)[i])

/**
 * What's wrong on the board, most serious first: wrong digits before wrong
 * marks. Uses the puzzle's solution when it has a usable one, otherwise the
 * rules we understand. Givens are never mistakes.
 */
export const checkMistakes = (puzzle: Puzzle, view: ReadonlyArray<CellView>, units: ReadonlyArray<Unit> = houses(puzzle)): Array<Mistake> => {
  const solution = puzzle.meta.solution
  const digits = new Set(puzzleDigits(puzzle))
  if (solution !== undefined && solution.length === view.length && [...solution].some((ch) => digits.has(ch))) {
    const truth = (i: CellIndex) => (digits.has(solution[i]!) ? solution[i]! : null)
    const wrongDigits = view.flatMap((c, i): Array<Mistake> => {
      const t = truth(i)
      return !c.given && c.value !== null && t !== null && c.value !== t
        ? [{ kind: "wrong-digit", where: homeUnit(units, i), cells: [i], rule: "solution" }]
        : []
    })
    const wrongMarks = view.flatMap((c, i): Array<Mistake> => {
      const t = truth(i)
      return c.value === null && c.centre.length > 0 && t !== null && !c.centre.includes(t)
        ? [{ kind: "wrong-marks", where: homeUnit(units, i), cells: [i], rule: "solution" }]
        : []
    })
    return [...wrongDigits, ...wrongMarks]
  }
  return [...conflicts(puzzle, view, units), ...deadMarks(puzzle, view, units)]
}

/** Written digits that break a rule. Clashes between two givens are the setter's, not the player's, and are skipped. */
const conflicts = (puzzle: Puzzle, view: ReadonlyArray<CellView>, units: ReadonlyArray<Unit>): Array<Mistake> => {
  const out: Array<Mistake> = []
  const playerInvolved = (cells: ReadonlyArray<CellIndex>) => cells.some((c) => !view[c]!.given)

  for (const unit of units) {
    const byDigit = new Map<string, Array<CellIndex>>()
    for (const c of unit.cells) {
      const v = view[c]!.value
      if (v !== null) byDigit.set(v, [...(byDigit.get(v) ?? []), c])
    }
    for (const cells of byDigit.values()) {
      if (cells.length > 1 && playerInvolved(cells)) out.push({ kind: "conflict", where: unit, cells, rule: "unit" })
    }
  }

  const near = peers(puzzle, units)
  near.forEach((ps, a) => {
    for (const p of ps) {
      if (p.rule === "unit" || p.cell < a) continue
      const v = view[a]!.value
      if (v !== null && v === view[p.cell]!.value && playerInvolved([a, p.cell])) out.push({ kind: "conflict", where: null, cells: [a, p.cell], rule: p.rule })
    }
  })

  if (puzzle.constraints.some((c) => c._tag === "Global" && c.rule === "nonconsecutive")) {
    view.forEach((cv, a) => {
      for (const b of [a + 1, a + puzzle.cols]) {
        if (b >= view.length || (b === a + 1 && b % puzzle.cols === 0)) continue
        const x = Number(cv.value)
        const y = Number(view[b]!.value)
        if (cv.value !== null && view[b]!.value !== null && Math.abs(x - y) === 1 && playerInvolved([a, b])) {
          out.push({ kind: "conflict", where: null, cells: [a, b], rule: "nonconsecutive" })
        }
      }
    })
  }

  const unitFor = (kind: Unit["kind"], cells: ReadonlyArray<CellIndex>) => units.find((u) => u.kind === kind && sameCells(u.cells, cells)) ?? null
  for (const c of puzzle.constraints) {
    if (c._tag === "Killer" && c.sum !== undefined) {
      const vals = c.cells.map((i) => view[i]!.value)
      const placed = vals.filter((v): v is string => v !== null).map(Number)
      const total = placed.reduce((s, n) => s + n, 0)
      const full = placed.length === c.cells.length
      if ((full ? total !== c.sum : total + (c.cells.length - placed.length) > c.sum) && playerInvolved(c.cells.filter((i) => view[i]!.value !== null))) {
        out.push({ kind: "conflict", where: unitFor("cage", c.cells), cells: c.cells.filter((i) => view[i]!.value !== null), rule: "cage sum" })
      }
    } else if (c._tag === "Thermometer") {
      const placed = c.path.flatMap((cell, k) => (view[cell]!.value !== null ? [{ cell, k, n: Number(view[cell]!.value) }] : []))
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          const a = placed[i]!
          const b = placed[j]!
          if (b.n - a.n < b.k - a.k && playerInvolved([a.cell, b.cell])) {
            out.push({ kind: "conflict", where: unitFor("thermo", c.path), cells: [a.cell, b.cell], rule: "thermometer" })
          }
        }
      }
    }
  }
  return out
}

/** Empty cells whose centre marks hold no digit the placed digits allow. */
const deadMarks = (puzzle: Puzzle, view: ReadonlyArray<CellView>, units: ReadonlyArray<Unit>): Array<Mistake> => {
  const forbidden = forbiddenByPlaced(puzzle, view.map((c) => c.value), units)
  return view.flatMap((c, i): Array<Mistake> => {
    if (c.value !== null || c.centre.length === 0 || c.centre.some((d) => !forbidden[i]!.has(d))) return []
    const first = forbidden[i]!.get(c.centre[0]!)
    return [{ kind: "wrong-marks", where: first?.unit ?? homeUnit(units, i), cells: [i], rule: first?.rule ?? "unit" }]
  })
}
