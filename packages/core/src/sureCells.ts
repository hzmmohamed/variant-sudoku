/**
 * The next cell you'll surely know (design/sure-cell, 1A 2A 3A 4A): the hint
 * ladder's "which cell is next?" rung.
 *
 * `nextSureCells` finds the cells the player can be sure of next, easiest
 * first, never their digit (the digit sits in the chain's last step, shown
 * only on "Show me", as today).
 *
 * 1. Mistakes come first (`checkMistakes`).
 * 2. The frontier: for each technique level L, a forward solve in waves that
 *    applies every elimination of level ≤ L at once, wave after wave, and
 *    records every cell a step could place on the way. Placements are never
 *    applied: a cell that needs another cell placed first follows from that
 *    one, it isn't next. Each elimination remembers the step that made it,
 *    so a cell's `chain` is just the steps it depends on (an
 *    over-approximation: a step depends on the earlier eliminations in its
 *    construct's cells, and of its digits in its units).
 * 3. Rank by (level, depth). Collapse greedily: take the best cell as a root,
 *    place it, run the singles that depend on it to a fixpoint, and drop the
 *    frontier cells that closure places into the root's `implies`.
 *
 * Soundness: without a stored solution, the player's marks are ignored (a
 * wrong mark must never make a cell look sure). With a solution, mistakes
 * have already been ruled out, so their marks hold the right digit and are
 * used; every placement is still checked against the solution and dropped if
 * it disagrees. The solution never finds or ranks a cell. A rule we can't
 * read can hide a cell, never fake one (`coverage`).
 */
import type { CellView } from "./board"
import { candidateGrid, peers, puzzleDigits, ruleCoverage, withoutCandidates, type CandidateGrid, type RuleCoverage } from "./candidates"
import { houses, type Unit } from "./hints"
import { hintKey, type HintSpot, hintWatch, type SharedHint, stepSpot, type SureSpot } from "./hintSpots"
import { checkMistakes, type Mistake } from "./mistakes"
import type { CellIndex, Puzzle } from "./puzzle"
import { fullHouse, hiddenSingle, nakedSingle, techniques as catalogue, type CellDigit, type Step, type Technique } from "./techniques"

export interface SureCell {
  readonly cell: CellIndex
  /** The hardest technique level on the chain (1 singles, 2 intersections and pairs, 3 fish and quads). */
  readonly level: number
  /** Steps from the player's board, the placing step included: 1 is "one step away". */
  readonly depth: number
  /** The steps that get there, in order; the last places the cell. */
  readonly chain: ReadonlyArray<Step>
  /** Cells that follow from this one through singles. Never drawn; the panel only counts them. */
  readonly implies: ReadonlyArray<CellIndex>
}

export type SureCells =
  | { readonly _tag: "Mistakes"; readonly mistakes: ReadonlyArray<Mistake>; readonly coverage: RuleCoverage }
  /** `cells`: at most `maxRoots`, easiest first (may be empty: nothing found). `reachable`: roots one step away. */
  | { readonly _tag: "Cells"; readonly cells: ReadonlyArray<SureCell>; readonly reachable: number; readonly coverage: RuleCoverage }
  | { readonly _tag: "Solved"; readonly coverage: RuleCoverage }

export interface SureCellsOptions {
  readonly techniques?: ReadonlyArray<Technique>
  /** How many roots to return (default 3). */
  readonly maxRoots?: number
  /** Waves per level before giving up (default 40). */
  readonly maxWaves?: number
}

export const MAX_SURE_CELLS = 3

/** The digit a sure cell holds: its chain's last placement. For "Show me" only. */
export const sureDigit = (s: SureCell): string | undefined => s.chain[s.chain.length - 1]?.placements.find((p) => p.cell === s.cell)?.digit

// ---------------------------------------------------------------------------

/** The solution's digit per cell, when the puzzle has a usable one (as `checkMistakes` decides). */
const solutionOf = (puzzle: Puzzle, n: number): ReadonlyArray<string | null> | undefined => {
  const s = puzzle.meta.solution
  const digits = new Set(puzzleDigits(puzzle))
  if (s === undefined || s.length !== n || ![...s].some((ch) => digits.has(ch))) return undefined
  return [...s].map((ch) => (digits.has(ch) ? ch : null))
}

interface Applied {
  readonly step: Step
  readonly level: number
  readonly deps: ReadonlySet<number>
}

interface Found {
  readonly cell: CellIndex
  readonly digit: string
  readonly level: number
  readonly chain: ReadonlyArray<Step>
}

/** Per cell, the digits taken out so far and the id of whatever took each out. */
type Ledger = ReadonlyArray<ReadonlyMap<string, number>>

/** The ids a step builds on: earlier removals in its construct's cells (any digit), and of its digits in its units. */
const dependsOn = (step: Step, ledger: Ledger): Set<number> => {
  const out = new Set<number>()
  for (const c of step.cells) for (const id of ledger[c]!.values()) out.add(id)
  for (const u of step.where) {
    for (const c of u.cells) {
      for (const d of step.digits) {
        const id = ledger[c]!.get(d)
        if (id !== undefined) out.add(id)
      }
    }
  }
  return out
}

const closure = (deps: ReadonlySet<number>, applied: ReadonlyArray<Applied>): Array<number> => {
  const seen = new Set<number>()
  const todo = [...deps]
  while (todo.length > 0) {
    const id = todo.pop()!
    if (seen.has(id)) continue
    seen.add(id)
    todo.push(...applied[id]!.deps)
  }
  return [...seen].sort((a, b) => a - b)
}

const rank = (f: Found) => [f.level, f.chain.length, f.cell] as const
const better = (a: Found, b: Found) => {
  const [x, y] = [rank(a), rank(b)]
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

/** Every cell placeable from the board through eliminations only, each with its cheapest chain. */
const frontier = (
  start: CandidateGrid,
  units: ReadonlyArray<Unit>,
  list: ReadonlyArray<Technique>,
  solution: ReadonlyArray<string | null> | undefined,
  maxWaves: number,
): Array<Found> => {
  const found = new Map<CellIndex, Found>()
  const levels = [...new Set(list.map((t) => t.level))].sort((a, b) => a - b)
  for (const L of levels) {
    const techs = list.filter((t) => t.level <= L && t.id !== "already-placed")
    let grid = start
    const applied: Array<Applied> = []
    const ledger: Array<Map<string, number>> = start.candidates.map(() => new Map())
    for (let wave = 0; wave < maxWaves; wave++) {
      const steps = techs.flatMap((t) => t.find(grid, units).map((step) => ({ step, level: t.level })))
      const removed: Array<{ e: CellDigit; id: number }> = []
      const taken = new Set<string>()
      for (const { step, level } of steps) {
        const deps = dependsOn(step, ledger)
        if (step.placements.length > 0) {
          const ids = closure(deps, applied)
          const chain = [...ids.map((id) => applied[id]!.step), step]
          const lvl = Math.max(level, ...ids.map((id) => applied[id]!.level))
          for (const p of step.placements) {
            if (grid.values[p.cell] != null || !grid.candidates[p.cell]!.has(p.digit)) continue
            if (solution && solution[p.cell] != null && solution[p.cell] !== p.digit) continue
            const f: Found = { cell: p.cell, digit: p.digit, level: lvl, chain }
            const was = found.get(p.cell)
            if (was === undefined || better(f, was) < 0) found.set(p.cell, f)
          }
          continue
        }
        const real = step.eliminations.filter((e) => grid.candidates[e.cell]!.has(e.digit) && !taken.has(`${e.cell}:${e.digit}`))
        if (real.length === 0) continue
        const id = applied.push({ step, level, deps }) - 1
        for (const e of real) {
          taken.add(`${e.cell}:${e.digit}`)
          removed.push({ e, id })
        }
      }
      if (removed.length === 0) break
      // Steps in one wave were all found on the same grid, so none builds on another: record after.
      for (const { e, id } of removed) ledger[e.cell]!.set(e.digit, id)
      grid = withoutCandidates(
        grid,
        removed.map((r) => r.e),
      )
    }
  }
  return [...found.values()].sort(better)
}

const SINGLES: ReadonlyArray<Technique> = [fullHouse, hiddenSingle, nakedSingle]

/**
 * The cells that follow from placing `root` (after its chain's eliminations)
 * through singles that depend on it, to a fixpoint. Singles that were there
 * all along don't count: they don't follow from the root.
 */
const follows = (
  start: CandidateGrid,
  root: Found,
  units: ReadonlyArray<Unit>,
  near: ReturnType<typeof peers>,
  solution: ReadonlyArray<string | null> | undefined,
): Array<CellIndex> => {
  let grid = withoutCandidates(
    start,
    root.chain.flatMap((s) => s.eliminations),
  )
  // What the root (and what follows from it) took out: digits per cell, and the cells placed.
  const tainted: Array<Map<string, number>> = start.candidates.map(() => new Map())
  const placedBy = new Set<CellIndex>()
  const place = (cell: CellIndex, digit: string) => {
    const values = [...grid.values]
    const candidates = grid.candidates.map((s) => new Set(s))
    values[cell] = digit
    for (const d of candidates[cell]!) if (d !== digit) tainted[cell]!.set(d, 0)
    candidates[cell]!.clear()
    for (const p of near[cell]!) {
      if (candidates[p.cell]!.delete(digit)) tainted[p.cell]!.set(digit, 0)
    }
    placedBy.add(cell)
    grid = { ...grid, values, candidates }
  }
  const dependent = (s: Step) =>
    dependsOn(s, tainted).size > 0 || (s.technique === "full-house" && s.where.some((u) => u.cells.some((c) => placedBy.has(c))))

  place(root.cell, root.digit)
  const out: Array<CellIndex> = []
  for (let wave = 0; wave < start.candidates.length; wave++) {
    const next = SINGLES.flatMap((t) => t.find(grid, units)).filter(dependent)
    let moved = false
    for (const s of next) {
      for (const p of s.placements) {
        if (grid.values[p.cell] != null || !grid.candidates[p.cell]!.has(p.digit)) continue
        if (solution && solution[p.cell] != null && solution[p.cell] !== p.digit) continue
        place(p.cell, p.digit)
        out.push(p.cell)
        moved = true
      }
    }
    if (!moved) break
  }
  return out.sort((a, b) => a - b)
}

/** The cells the player can be sure of next, easiest first (design/sure-cell). */
export const nextSureCells = (puzzle: Puzzle, view: ReadonlyArray<CellView>, options: SureCellsOptions = {}): SureCells => {
  const coverage = ruleCoverage(puzzle)
  const units = houses(puzzle)
  const mistakes = checkMistakes(puzzle, view, units)
  if (mistakes.length > 0) return { _tag: "Mistakes", mistakes, coverage }
  if (view.every((c) => c.value !== null)) return { _tag: "Solved", coverage }

  const solution = solutionOf(puzzle, view.length)
  // Without a solution to vouch for them, the player's marks don't count.
  const board = solution ? view : view.map((c) => ({ ...c, centre: [], corner: [] }))
  const start = candidateGrid(puzzle, board, units)
  const list = options.techniques ?? catalogue
  const found = frontier(start, units, list, solution, options.maxWaves ?? 40)

  const near = peers(puzzle, units)
  const claimed = new Set<CellIndex>()
  const roots: Array<SureCell> = []
  for (const f of found) {
    if (claimed.has(f.cell)) continue
    // An earlier root stays a root, even when this one would lead to it too.
    const implies = follows(start, f, units, near, solution).filter((c) => !claimed.has(c))
    claimed.add(f.cell)
    for (const c of implies) claimed.add(c)
    roots.push({ cell: f.cell, level: f.level, depth: f.chain.length, chain: f.chain, implies })
  }
  const reachable = roots.filter((r) => r.depth === 1).length
  return { _tag: "Cells", cells: roots.slice(0, options.maxRoots ?? MAX_SURE_CELLS), reachable, coverage }
}

// ---------------------------------------------------------------------------
// As room state (decision 4A): the cell rung of the shared hint

const levelOf = new Map(catalogue.map((t) => [t.id, t.level]))

export const sureSpot = (s: SureCell, units: ReadonlyArray<Unit>): SureSpot | undefined => {
  const chain = s.chain.map((step) => stepSpot(step, levelOf.get(step.technique) ?? s.level, units))
  if (chain.some((c) => c === undefined)) return undefined
  return { cell: s.cell, level: s.level, depth: s.depth, chain: chain as Array<HintSpot>, follows: s.implies.length }
}

/** The count line under the spots (3A): roots one step away, or how far the nearest is. */
export const sureReach = (r: SureCells): SharedHint["reach"] =>
  r._tag === "Cells" && r.cells.length > 0 ? { near: r.reachable, nearest: Math.min(...r.cells.map((c) => c.depth)) } : undefined

/**
 * The shared hint moved to the cell rung: the first sure cell ringed. Its
 * watched cells grow to every chain's, so the hint drops wherever any of them
 * changes. Unchanged when nothing was found.
 */
export const withSureCells = (hint: SharedHint, puzzle: Puzzle, r: SureCells, view: ReadonlyArray<CellView>): SharedHint => {
  if (r._tag !== "Cells") return hint
  const units = houses(puzzle)
  const cells = r.cells.flatMap((c) => sureSpot(c, units) ?? [])
  if (cells.length === 0) return hint
  const watch = [...new Set([...hint.watch, ...hintWatch(cells.flatMap((c) => c.chain)), ...cells.map((c) => c.cell)])].sort((a, b) => a - b)
  const { open: _drop, ...rest } = hint
  return { ...rest, rung: 1, sure: { cells, at: 0 }, watch, key: hintKey(view, watch) }
}
