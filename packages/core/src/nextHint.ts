/**
 * The hint ladder's engine (design/hints/plan.md, phase 2): what to say when
 * the player taps "Stuck?".
 *
 * 1. Mistakes first: a wrong digit or a mark that leaves out the right digit.
 * 2. Otherwise the cheapest technique step that makes progress on the
 *    player's board: it places a digit, or removes a mark they actually wrote.
 *
 * A step that only removes candidates from cells the player hasn't marked
 * changes nothing they can see, and offering it would repeat forever. Such
 * steps are applied silently and returned as `via`, so the UI can teach them
 * on the way to the step that does move the board.
 */
import type { CellView } from "./board"
import { candidateGrid, ruleCoverage, withoutCandidates, type RuleCoverage } from "./candidates"
import { houses } from "./hints"
import { checkMistakes, type Mistake } from "./mistakes"
import type { Puzzle } from "./puzzle"
import { techniques as catalogue, type Step, type Technique } from "./techniques"

export type Hint =
  /** The player's digits or marks don't add up: say so before anything else. Most serious first. */
  | { readonly _tag: "Mistakes"; readonly mistakes: ReadonlyArray<Mistake> }
  /** A step to teach. `via` lists the silent steps (in cells without marks) it builds on, in order. */
  | { readonly _tag: "Step"; readonly step: Step; readonly via: ReadonlyArray<Step> }
  /** Every cell is filled and nothing is wrong. */
  | { readonly _tag: "Solved" }
  /** No technique we know applies. */
  | { readonly _tag: "Stuck" }

export interface HintResult {
  readonly hint: Hint
  /** How much of the puzzle's rules the hint used; when not `complete`, say "hints use only the sudoku rules here". */
  readonly coverage: RuleCoverage
}

export interface NextHintOptions {
  readonly techniques?: ReadonlyArray<Technique>
  /** How many silent steps to chain before giving up. */
  readonly maxVia?: number
}

/** Whether a step changes what the player sees: a placement, or removing a centre or corner mark they wrote. */
export const movesBoard = (step: Step, view: ReadonlyArray<CellView>): boolean =>
  step.placements.some((p) => view[p.cell]?.value === null) ||
  step.eliminations.some((e) => {
    const c = view[e.cell]
    return c !== undefined && c.value === null && (c.centre.includes(e.digit) || c.corner.includes(e.digit))
  })

export const nextHint = (puzzle: Puzzle, view: ReadonlyArray<CellView>, options: NextHintOptions = {}): HintResult => {
  const coverage = ruleCoverage(puzzle)
  const units = houses(puzzle)
  const mistakes = checkMistakes(puzzle, view, units)
  if (mistakes.length > 0) return { hint: { _tag: "Mistakes", mistakes }, coverage }
  if (view.every((c) => c.value !== null)) return { hint: { _tag: "Solved" }, coverage }

  const list = [...(options.techniques ?? catalogue)].sort((a, b) => a.level - b.level)
  const maxVia = options.maxVia ?? 50
  let grid = candidateGrid(puzzle, view, units)
  const via: Array<Step> = []
  while (via.length <= maxVia) {
    // Cheapest level first; within a level, a step that moves the board wins.
    let silent: Step | undefined
    for (const level of [...new Set(list.map((t) => t.level))]) {
      const steps = list.filter((t) => t.level === level).flatMap((t) => t.find(grid, units))
      const moving = steps.find((s) => movesBoard(s, view))
      if (moving !== undefined) return { hint: { _tag: "Step", step: moving, via }, coverage }
      silent = steps.find((s) => s.eliminations.length > 0)
      if (silent !== undefined) break
    }
    if (silent === undefined) break
    via.push(silent)
    grid = withoutCandidates(grid, silent.eliminations)
  }
  return { hint: { _tag: "Stuck" }, coverage }
}
