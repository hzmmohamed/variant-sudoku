/**
 * Solve paths: how a solve moved through the grid, in a form that can be
 * compared across solves and aggregated without keeping anyone's log.
 *
 * Exploration for `design/solve-paths/` (not yet decided). The model:
 *
 * - A cell is **settled** when its final digit was written (the stamp of the
 *   last write that left the value it ends with). Corrections therefore count
 *   once, at the moment the cell was really done.
 * - A solve's **settle order** is each cell's rank among the settled cells,
 *   normalised to 0..1. Raw cell order is noisy (two solvers rarely fill the
 *   same box in the same cell order), so it is only used per cell and averaged.
 * - A solve's **route** is the puzzle's regions ordered by the median settle
 *   rank of their cells: "box 5, then box 2, then ...". Medians make it robust
 *   to the odd early digit in a box. Routes compare like chess openings: most
 *   of the story is in the first two or three regions; the end always converges.
 * - A **path summary** is what the server may store, opt-in: the route and the
 *   quantised settle ranks. No actors, no timestamps, no marks or colours.
 */
import { Schema } from "effect"
import { compareStamps, type SolveEvent } from "./board"
import type { CellIndex, Puzzle } from "./puzzle"

/** Per cell: rank 0..1 at which the cell was settled; `null` for givens and empty cells. */
export const settleOrder = (puzzle: Puzzle, history: ReadonlyArray<SolveEvent>): Array<number | null> => {
  const n = puzzle.rows * puzzle.cols
  const givens = new Set(puzzle.givens.map((g) => g.cell))
  const events = [...history].sort((a, b) => compareStamps(a.stamp, b.stamp))
  // Last-writer-wins per cell, as in SolveState: the latest stamp holds the value.
  const value: Array<string | null> = Array.from({ length: n }, () => null)
  const settledAt: Array<number> = Array.from({ length: n }, () => -1)
  events.forEach((e, i) => {
    if (e.op._tag !== "SetValue") return
    for (const cell of e.op.cells) {
      if (cell < 0 || cell >= n || givens.has(cell)) continue
      if (value[cell] !== e.op.digit) settledAt[cell] = i
      value[cell] = e.op.digit
    }
  })
  const done = settledAt
    .map((at, cell) => ({ at, cell }))
    .filter(({ at, cell }) => at >= 0 && value[cell] !== null)
    .sort((a, b) => a.at - b.at || a.cell - b.cell)
  const ranks: Array<number | null> = Array.from({ length: n }, () => null)
  const last = Math.max(1, done.length - 1)
  done.forEach(({ cell }, i) => {
    ranks[cell] = done.length === 1 ? 0 : i / last
  })
  return ranks
}

export interface RouteStep {
  readonly region: number
  /** Median settle rank of the region's cells (0 = first, 1 = last). */
  readonly at: number
}

const median = (xs: ReadonlyArray<number>): number => {
  const s = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

/**
 * Regions in the order the solve settled them. Regions with no settled cells
 * are left out. Puzzles without regions have an empty route.
 */
export const routeFromRanks = (puzzle: Puzzle, ranks: ReadonlyArray<number | null>): Array<RouteStep> => {
  const byRegion = new Map<number, Array<number>>()
  ranks.forEach((r, cell) => {
    const region = puzzle.regions[cell] ?? -1
    if (r === null || region < 0) return
    const list = byRegion.get(region) ?? []
    list.push(r)
    byRegion.set(region, list)
  })
  return [...byRegion]
    .map(([region, rs]) => ({ region, at: median(rs) }))
    .sort((a, b) => a.at - b.at || a.region - b.region)
}

export const solveRoute = (puzzle: Puzzle, history: ReadonlyArray<SolveEvent>): Array<RouteStep> =>
  routeFromRanks(puzzle, settleOrder(puzzle, history))

/**
 * Fraction of region pairs two routes order differently (Kendall tau
 * distance): 0 for the same route, 1 for one reversed. Only regions present in
 * both routes count.
 */
export const routeDistance = (a: ReadonlyArray<number>, b: ReadonlyArray<number>): number => {
  const posB = new Map(b.map((r, i) => [r, i]))
  const shared = a.filter((r) => posB.has(r))
  let pairs = 0
  let flipped = 0
  for (let i = 0; i < shared.length; i++) {
    for (let j = i + 1; j < shared.length; j++) {
      pairs++
      if (posB.get(shared[i]!)! > posB.get(shared[j]!)!) flipped++
    }
  }
  return pairs === 0 ? 0 : flipped / pairs
}

export interface RouteNode {
  /** Region entered at this step (`-1` for the root). */
  readonly region: number
  /** Solves that took this prefix. */
  readonly count: number
  /** Indices (into the input) of those solves, for highlighting "yours". */
  readonly solves: ReadonlyArray<number>
  readonly children: ReadonlyArray<RouteNode>
}

/**
 * The opening tree of a set of routes: shared prefixes merge, branches are
 * where solves broke in differently. Cut at `depth` steps; children are sorted
 * most-travelled first. Works for one route (a single chain).
 */
export const routeTree = (routes: ReadonlyArray<ReadonlyArray<number>>, depth = 3): RouteNode => {
  const build = (region: number, solves: ReadonlyArray<number>, step: number): RouteNode => {
    const next = new Map<number, Array<number>>()
    if (step < depth) {
      for (const s of solves) {
        const r = routes[s]![step]
        if (r === undefined) continue
        const list = next.get(r) ?? []
        list.push(s)
        next.set(r, list)
      }
    }
    const children = [...next]
      .map(([r, ss]) => build(r, ss, step + 1))
      .sort((a, b) => b.count - a.count || a.region - b.region)
    return { region, count: solves.length, solves, children }
  }
  return build(-1, routes.map((_, i) => i), 0)
}

// ---------------------------------------------------------------------------
// What the server keeps (opt-in, per finished solve or room)

/** Settle ranks quantised to 0..254; 255 = no rank (given or empty). */
export const PathSummary = Schema.Struct({
  v: Schema.Literal(1),
  route: Schema.Array(Schema.Number),
  ranks: Schema.Array(Schema.Number),
})
export type PathSummary = typeof PathSummary.Type

const NO_RANK = 255

export const pathSummary = (puzzle: Puzzle, history: ReadonlyArray<SolveEvent>): PathSummary => {
  const ranks = settleOrder(puzzle, history)
  return {
    v: 1,
    route: routeFromRanks(puzzle, ranks).map((s) => s.region),
    ranks: ranks.map((r) => (r === null ? NO_RANK : Math.round(r * 254))),
  }
}

/** Per cell: mean settle rank 0..1 across summaries, `null` where none ranked it. */
export const meanRanks = (summaries: ReadonlyArray<PathSummary>, cells: number): Array<number | null> =>
  Array.from({ length: cells }, (_, cell: CellIndex) => {
    const rs = summaries.map((s) => s.ranks[cell]).filter((r): r is number => r !== undefined && r !== NO_RANK)
    return rs.length === 0 ? null : rs.reduce((a, b) => a + b, 0) / rs.length / 254
  })

