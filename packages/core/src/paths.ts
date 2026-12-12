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

/**
 * Per cell: its final digit and the index (in stamp order) of the event that
 * settled it, -1 if never written. Last-writer-wins per cell, as in SolveState.
 */
const settling = (puzzle: Puzzle, history: ReadonlyArray<SolveEvent>) => {
  const n = puzzle.rows * puzzle.cols
  const givens = new Set(puzzle.givens.map((g) => g.cell))
  const events = [...history].sort((a, b) => compareStamps(a.stamp, b.stamp))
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
  return { n, givens, value, settledAt }
}

/** Per cell: rank 0..1 at which the cell was settled; `null` for givens and empty cells. */
export const settleOrder = (puzzle: Puzzle, history: ReadonlyArray<SolveEvent>): Array<number | null> => {
  const { n, value, settledAt } = settling(puzzle, history)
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


// ---------------------------------------------------------------------------
// Identity: which puzzle a route belongs to, and which solve (or room) sent it

/** Two FNV-1a lanes, 64 bits as 16 hex digits. Not cryptographic: only an id. */
const hash64 = (s: string): string => {
  let a = 0x811c9dc5
  let b = 0x050c5d1f
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193) >>> 0
    b = Math.imul(b ^ c, 0x01000193 ^ 0x2f) >>> 0
    b = (b ^ (b >>> 15)) >>> 0
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0")
}

/**
 * The puzzle's content key, so routes from every copy of a puzzle meet
 * whatever link it was opened from. The source link, title and author are left
 * out on purpose: the key says which grid, never where it came from.
 */
export const puzzleKey = (puzzle: Puzzle): string =>
  hash64(JSON.stringify([
    puzzle.rows, puzzle.cols,
    [...puzzle.givens].sort((x, y) => x.cell - y.cell).map((g) => [g.cell, g.digit]),
    puzzle.regions, puzzle.constraints, puzzle.drawing,
  ]))

/**
 * Which solve a route is: posting again with the same key replaces it. The
 * seed is the room id for a room (so a room adds one route, whoever sends it)
 * or the device's actor id solo. Hashed with the puzzle key so the server can
 * neither recognise a device across puzzles nor recover the room.
 */
export const routeKey = (seed: string, puzzle: string): string => hash64(`${seed}|${puzzle}`)

export const PUZZLE_KEY = /^[0-9a-f]{16}$/

/** The server's check on a posted summary; `undefined` when it is malformed. */
export const acceptPathSummary = (input: unknown): PathSummary | undefined => {
  const r = Schema.decodeUnknownOption(PathSummary)(input)
  if (r._tag === "None") return undefined
  const s = r.value
  const small = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max
  if (s.route.length > 256 || s.ranks.length > 4096) return undefined
  if (!s.route.every((x) => small(x, 4096)) || new Set(s.route).size !== s.route.length) return undefined
  if (!s.ranks.every((x) => small(x, NO_RANK))) return undefined
  return { v: 1, route: [...s.route], ranks: [...s.ranks] }
}

// ---------------------------------------------------------------------------
// The map the app draws: what the server returns for a puzzle

export interface PathsTree {
  /** Region entered (`-1` root, {@link OTHERS} for folded branches). */
  readonly region: number
  readonly count: number
  readonly children: ReadonlyArray<PathsTree>
}

export interface PathsMap {
  readonly v: 1
  /** Routes shared for this puzzle. */
  readonly count: number
  /** Opening tree, three steps deep. */
  readonly tree: PathsTree
}

/** Region id of a folded "+N other" branch. */
export const OTHERS = -2

export const aggregatePaths = (summaries: ReadonlyArray<PathSummary>, depth = 3): PathsMap => {
  const strip = (n: RouteNode): PathsTree => ({ region: n.region, count: n.count, children: n.children.map(strip) })
  return { v: 1, count: summaries.length, tree: strip(routeTree(summaries.map((s) => s.route), depth)) }
}

/** Reads a map from the server; `undefined` when it is not one. */
export const parsePathsMap = (input: unknown): PathsMap | undefined => {
  const tree = (u: unknown, depth: number): PathsTree | undefined => {
    if (depth > 8 || typeof u !== "object" || u === null) return undefined
    const { region, count, children } = u as Record<string, unknown>
    if (typeof region !== "number" || typeof count !== "number" || !Array.isArray(children)) return undefined
    const kids = children.map((c) => tree(c, depth + 1))
    return kids.every((k) => k !== undefined) ? { region, count, children: kids as Array<PathsTree> } : undefined
  }
  if (typeof input !== "object" || input === null) return undefined
  const { v, count, tree: t } = input as Record<string, unknown>
  const parsed = tree(t, 0)
  return v === 1 && typeof count === "number" && parsed ? { v: 1, count, tree: parsed } : undefined
}

/**
 * Keeps at most `max` branches at each step: the most travelled, plus the
 * branch on `keep` (your route) wherever it is, with the rest folded into one
 * {@link OTHERS} branch. A phone fits about six.
 */
export const foldBranches = (tree: PathsTree, max = 6, keep: ReadonlyArray<number> = []): PathsTree => {
  const fold = (n: PathsTree, depth: number): PathsTree => {
    const mine = keep[depth]
    let kids = [...n.children]
    if (kids.length > max) {
      const shown = kids.slice(0, max - 1)
      const yours = kids.find((k) => k.region === mine)
      if (yours && !shown.includes(yours)) shown[shown.length - 1] = yours
      const rest = kids.filter((k) => !shown.includes(k))
      kids = [...shown, { region: OTHERS, count: rest.reduce((a, k) => a + k.count, 0), children: [] }]
    }
    return { ...n, children: kids.map((k) => (k.region === OTHERS ? k : fold(k, depth + 1))) }
  }
  return fold(tree, 0)
}

// ---------------------------------------------------------------------------
// Words

const STANDARD_NAMES = ["top-left", "top", "top-right", "left", "centre", "right", "bottom-left", "bottom", "bottom-right"]

/**
 * How to say a region: "the centre box" for the nine boxes of a classic grid,
 * otherwise "region 4" (jigsaw regions have no natural names).
 */
export const regionName = (puzzle: Puzzle, region: number): string => {
  const classic = puzzle.rows === 9 && puzzle.cols === 9 &&
    puzzle.regions.every((r, i) => r === Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3))
  return classic && region >= 0 && region < 9 ? `the ${STANDARD_NAMES[region]} box` : `region ${region + 1}`
}

export interface RouteHeadline {
  readonly title: string
  readonly detail: string
}

/** At this many routes "most solvers" starts to mean something. */
export const CROWD = 5

/**
 * The sentence over the map. `route` is yours; `shared` says whether it is
 * counted in the map (it is, once you added it).
 */
export const routeHeadline = (map: PathsMap, route: ReadonlyArray<number>, shared: boolean, name: (region: number) => string): RouteHeadline => {
  const n = map.count
  const starts = map.tree.children.filter((c) => c.region !== OTHERS)
  const plural = (k: number, one: string, many: string) => (k === 1 ? one : `${k} ${many}`)
  if (!shared || route.length === 0) {
    if (n === 0) return { title: "No routes shared yet.", detail: "Add yours to start this puzzle's map." }
    const top = starts[0]!
    return n < CROWD
      ? { title: `${plural(n, "One solver has", "solvers have")} shared a route.`, detail: "Add yours to see where it fits." }
      : { title: `Most solvers broke in at ${name(top.region)}.`, detail: `${top.count} of ${n} started there. Add yours to see where it fits.` }
  }
  const first = map.tree.children.find((c) => c.region === route[0])
  const at = name(route[0]!)
  if (!first || n <= 1) {
    return { title: `You broke in at ${at}.`, detail: "You're the first to share a route for this puzzle. Others appear here as they finish." }
  }
  const others = first.count - 1
  const next = first.children.find((c) => c.region === route[1])
  const topNext = first.children[0]
  if (others === 0) {
    const top = starts.find((c) => c.region !== route[0])
    return {
      title: `You broke in at ${at}; no one else started there.`,
      detail: top ? `${n - 1 === 1 ? "The other solver" : `Most of the other ${n - 1}`} started at ${name(top.region)}.` : "",
    }
  }
  const title = n < CROWD
    ? `You broke in at ${at}, like ${plural(others, "one other solver", "other solvers")}.`
    : `You broke in at ${at}, like ${first.count} of ${n} solvers.`
  if (!next || !topNext) return { title, detail: "" }
  if (topNext.region === next.region) {
    return { title, detail: next.count === first.count ? "All of them went on to the same box as you." : `Most of them also went on to ${name(next.region)}.` }
  }
  const with_ = next.count - 1
  return { title, detail: `Most went on to ${name(topNext.region)}; you${with_ > 0 ? ` and ${plural(with_, "one other", "others")}` : ""} took ${name(next.region)}.` }
}

/**
 * For each region, the replay step at which its last cell was settled: the
 * number of events (in stamp order) applied by then. Tapping a box on the map
 * jumps the replay there.
 */
export const regionDoneAt = (puzzle: Puzzle, history: ReadonlyArray<SolveEvent>): Map<number, number> => {
  const { n, givens, value, settledAt } = settling(puzzle, history)
  const done = new Map<number, number>()
  const open = new Set<number>()
  for (let cell = 0; cell < n; cell++) {
    const region = puzzle.regions[cell] ?? -1
    if (region < 0 || givens.has(cell)) continue
    if (value[cell] === null) open.add(region)
    else done.set(region, Math.max(done.get(region) ?? 0, settledAt[cell]! + 1))
  }
  for (const r of open) done.delete(r)
  return done
}
