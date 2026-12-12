/**
 * The technique catalogue (design/hints/plan.md, "The technique catalogue").
 *
 * Each technique finds named, teachable steps on a `CandidateGrid`, using the
 * puzzle's all-different units (`houses`). A step carries everything the
 * hint ladder reveals, one rung at a time: `where` to look, the construct
 * (`cells`, `digits`, the technique's name), and what it proves
 * (`eliminations`, `placements`).
 *
 * Every technique is sound on any superset of the true candidates, so a rule
 * the engine doesn't know can hide a step but never fake one. "Hidden"
 * techniques only use units with as many cells as there are digits: only
 * there must every digit appear.
 */
import { forbiddenByPlaced, type CandidateGrid } from "./candidates"
import type { Unit } from "./hints"
import { killerSum, thermometer, type Narrowing, type Propagator } from "./propagators"
import type { CellIndex, Constraint } from "./puzzle"

export type TechniqueId =
  | "already-placed"
  | "full-house"
  | "hidden-single"
  | "naked-single"
  | "pointing"
  | "claiming"
  | "naked-pair"
  | "hidden-pair"
  | "naked-triple"
  | "hidden-triple"
  | "thermo-bounds"
  | "cage-sum"
  | "naked-quad"
  | "hidden-quad"
  | "x-wing"
  | "swordfish"

export interface CellDigit {
  readonly cell: CellIndex
  readonly digit: string
}

export interface Step {
  readonly technique: TechniqueId
  /** Rung 1, "look here": the units to outline, most telling first. Empty when the reason isn't a unit (antiknight). */
  readonly where: ReadonlyArray<Unit>
  /** Rung 2: the construct (the pair's cells, the single's cell). */
  readonly cells: ReadonlyArray<CellIndex>
  readonly digits: ReadonlyArray<string>
  /** Rung 3: what it proves. */
  readonly eliminations: ReadonlyArray<CellDigit>
  readonly placements: ReadonlyArray<CellDigit>
  /** A short why for rule-driven steps ("thermometer: at least 3 here"). */
  readonly reason?: string
}

export interface Technique {
  readonly id: TechniqueId
  readonly name: string
  /** One line a player can learn the construct from. */
  readonly reminder: string
  /** Rough difficulty, for ordering hints. */
  readonly level: 1 | 2 | 3 | 4
  find(grid: CandidateGrid, units: ReadonlyArray<Unit>): Array<Step>
}

// ---------------------------------------------------------------------------
// Helpers

const byDigit = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true })

function* combinations<A>(items: ReadonlyArray<A>, k: number, start = 0, acc: Array<A> = []): Generator<Array<A>> {
  if (acc.length === k) {
    yield [...acc]
    return
  }
  for (let i = start; i <= items.length - (k - acc.length); i++) {
    acc.push(items[i]!)
    yield* combinations(items, k, i + 1, acc)
    acc.pop()
  }
}

const isFull = (grid: CandidateGrid, unit: Unit) => unit.cells.length === grid.digits.length
const empty = (grid: CandidateGrid, cell: CellIndex) => grid.values[cell] == null
const placedIn = (grid: CandidateGrid, unit: Unit) => new Set(unit.cells.flatMap((c) => grid.values[c] ?? []))
const where = (grid: CandidateGrid, unit: Unit, digit: string) => unit.cells.filter((c) => empty(grid, c) && grid.candidates[c]!.has(digit))

const KIND_ORDER: Record<Unit["kind"], number> = { region: 0, row: 1, column: 2, diagonal: 3, disjoint: 4, cage: 5, thermo: 6, renban: 7 }
/** Units holding every one of `cells`, boxes first. */
const unitsHolding = (units: ReadonlyArray<Unit>, cells: ReadonlyArray<CellIndex>) =>
  units.filter((u) => cells.every((c) => u.cells.includes(c))).sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind])

const dedupe = (cds: ReadonlyArray<CellDigit>): Array<CellDigit> => {
  const seen = new Set<string>()
  return cds
    .filter((e) => {
      const k = `${e.cell}:${e.digit}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .sort((a, b) => a.cell - b.cell || byDigit(a.digit, b.digit))
}

const step = (s: Omit<Step, "eliminations" | "placements"> & Partial<Pick<Step, "eliminations" | "placements">>): Step => ({
  ...s,
  cells: [...s.cells].sort((a, b) => a - b),
  digits: [...s.digits].sort(byDigit),
  eliminations: dedupe(s.eliminations ?? []),
  placements: s.placements ?? [],
})

// ---------------------------------------------------------------------------
// Level 1

/**
 * Marks the player wrote that a placed digit already rules out ("there's a 5
 * in row 2 already"). Bookkeeping rather than insight, but it's the cheapest
 * fix to their own picture, so the ladder offers it first.
 */
export const alreadyPlaced: Technique = {
  id: "already-placed",
  name: "Already placed",
  reminder: "A digit can't repeat in a row, column or box: marks of a placed digit nearby can go.",
  level: 1,
  find: (grid, units) => {
    const forbidden = forbiddenByPlaced(grid.puzzle, grid.values, units)
    const groups = new Map<string, { by: CellIndex; digit: string; unit: Unit | null; rule: string; cells: Array<CellIndex> }>()
    grid.view.forEach((v, cell) => {
      if (v.value !== null) return
      for (const d of new Set([...v.centre, ...v.corner])) {
        const f = forbidden[cell]!.get(d)
        if (f === undefined) continue
        const key = `${f.by}:${d}:${f.rule}:${f.unit?.kind}:${f.unit?.index}`
        const g = groups.get(key) ?? { by: f.by, digit: d, unit: f.unit, rule: f.rule, cells: [] }
        g.cells.push(cell)
        groups.set(key, g)
      }
    })
    return [...groups.values()].map((g) =>
      step({
        technique: "already-placed",
        where: g.unit === null ? [] : [g.unit],
        cells: [g.by],
        digits: [g.digit],
        eliminations: g.cells.map((cell) => ({ cell, digit: g.digit })),
        ...(g.rule === "unit" ? {} : { reason: g.rule }),
      }),
    )
  },
}

export const fullHouse: Technique = {
  id: "full-house",
  name: "Full house",
  reminder: "A row, column or box with one empty cell: it takes the missing digit.",
  level: 1,
  find: (grid, units) =>
    units.flatMap((unit) => {
      if (!isFull(grid, unit)) return []
      const open = unit.cells.filter((c) => empty(grid, c))
      if (open.length !== 1) return []
      const placed = placedIn(grid, unit)
      const missing = grid.digits.filter((d) => !placed.has(d))
      const cell = open[0]!
      if (missing.length !== 1 || !grid.candidates[cell]!.has(missing[0]!)) return []
      return [step({ technique: "full-house", where: [unit], cells: [cell], digits: missing, placements: [{ cell, digit: missing[0]! }] })]
    }),
}

export const hiddenSingle: Technique = {
  id: "hidden-single",
  name: "Hidden single",
  reminder: "A digit with only one place left in a row, column or box.",
  level: 1,
  find: (grid, units) =>
    units.flatMap((unit) => {
      if (!isFull(grid, unit) || unit.cells.filter((c) => empty(grid, c)).length < 2) return []
      const placed = placedIn(grid, unit)
      return grid.digits.flatMap((d) => {
        if (placed.has(d)) return []
        const spots = where(grid, unit, d)
        if (spots.length !== 1) return []
        const cell = spots[0]!
        return [step({ technique: "hidden-single", where: [unit], cells: [cell], digits: [d], placements: [{ cell, digit: d }] })]
      })
    }),
}

export const nakedSingle: Technique = {
  id: "naked-single",
  name: "Naked single",
  reminder: "A cell with only one digit left.",
  level: 1,
  find: (grid, units) =>
    grid.candidates.flatMap((set, cell) => {
      if (!empty(grid, cell) || set.size !== 1) return []
      const digit = [...set][0]!
      return [step({ technique: "naked-single", where: unitsHolding(units, [cell]), cells: [cell], digits: [digit], placements: [{ cell, digit }] })]
    }),
}

// ---------------------------------------------------------------------------
// Level 2: intersections

/** A digit's places in unit A all lie in unit B too: B's other cells lose it. */
const intersections = (grid: CandidateGrid, units: ReadonlyArray<Unit>, fromRegion: boolean): Array<Step> =>
  units.flatMap((a) => {
    if (!isFull(grid, a) || (a.kind === "region") !== fromRegion) return []
    const placed = placedIn(grid, a)
    return grid.digits.flatMap((d) => {
      if (placed.has(d)) return []
      const spots = where(grid, a, d)
      if (spots.length < 2) return []
      return units.flatMap((b) => {
        if (b === a || !spots.every((c) => b.cells.includes(c))) return []
        const eliminations = b.cells
          .filter((c) => !a.cells.includes(c) && empty(grid, c) && grid.candidates[c]!.has(d))
          .map((cell) => ({ cell, digit: d }))
        if (eliminations.length === 0) return []
        return [step({ technique: fromRegion ? "pointing" : "claiming", where: [a, b], cells: spots, digits: [d], eliminations })]
      })
    })
  })

export const pointing: Technique = {
  id: "pointing",
  name: "Pointing",
  reminder: "A digit's places in a box all line up: the rest of that row or column can't have it.",
  level: 2,
  find: (grid, units) => intersections(grid, units, true),
}

export const claiming: Technique = {
  id: "claiming",
  name: "Claiming",
  reminder: "A digit's places in a row or column all sit in one box: the rest of that box can't have it.",
  level: 2,
  find: (grid, units) => intersections(grid, units, false),
}

// ---------------------------------------------------------------------------
// Subsets

const nakedSubsets = (grid: CandidateGrid, units: ReadonlyArray<Unit>, k: number, technique: TechniqueId): Array<Step> => {
  const found = new Map<string, Step>()
  for (const unit of units) {
    const open = unit.cells.filter((c) => empty(grid, c) && grid.candidates[c]!.size >= 2 && grid.candidates[c]!.size <= k)
    for (const cells of combinations(open, k)) {
      const digits = new Set(cells.flatMap((c) => [...grid.candidates[c]!]))
      if (digits.size !== k) continue
      const key = [...cells].sort((a, b) => a - b).join(",")
      if (found.has(key)) continue
      const holders = unitsHolding(units, cells)
      const eliminations = holders.flatMap((u) =>
        u.cells
          .filter((c) => !cells.includes(c) && empty(grid, c))
          .flatMap((cell) => [...digits].filter((d) => grid.candidates[cell]!.has(d)).map((digit) => ({ cell, digit }))),
      )
      if (eliminations.length === 0) continue
      found.set(key, step({ technique, where: holders, cells, digits: [...digits], eliminations }))
    }
  }
  return [...found.values()]
}

const hiddenSubsets = (grid: CandidateGrid, units: ReadonlyArray<Unit>, k: number, technique: TechniqueId): Array<Step> =>
  units.flatMap((unit) => {
    if (!isFull(grid, unit)) return []
    const placed = placedIn(grid, unit)
    const spots = new Map(grid.digits.filter((d) => !placed.has(d)).map((d) => [d, where(grid, unit, d)] as const))
    const eligible = [...spots].filter(([, s]) => s.length >= 2 && s.length <= k).map(([d]) => d)
    return [...combinations(eligible, k)].flatMap((digits) => {
      const cells = [...new Set(digits.flatMap((d) => spots.get(d)!))]
      if (cells.length !== k) return []
      const eliminations = cells.flatMap((cell) =>
        [...grid.candidates[cell]!].filter((d) => !digits.includes(d)).map((digit) => ({ cell, digit })),
      )
      if (eliminations.length === 0) return []
      return [step({ technique, where: [unit], cells, digits, eliminations })]
    })
  })

const subset = (id: TechniqueId, name: string, reminder: string, level: Technique["level"], k: number, hidden: boolean): Technique => ({
  id,
  name,
  reminder,
  level,
  find: (grid, units) => (hidden ? hiddenSubsets(grid, units, k, id) : nakedSubsets(grid, units, k, id)),
})

export const nakedPair = subset("naked-pair", "Naked pair", "Two cells in a unit that hold the same two digits: the rest of the unit can't have them.", 2, 2, false)
export const hiddenPair = subset("hidden-pair", "Hidden pair", "Two digits with the same two places in a unit: those cells hold nothing else.", 2, 2, true)
export const nakedTriple = subset("naked-triple", "Naked triple", "Three cells in a unit with only three digits between them: the rest of the unit can't have them.", 2, 3, false)
export const hiddenTriple = subset("hidden-triple", "Hidden triple", "Three digits with only three places in a unit: those cells hold nothing else.", 2, 3, true)
export const nakedQuad = subset("naked-quad", "Naked quad", "Four cells in a unit with only four digits between them.", 3, 4, false)
export const hiddenQuad = subset("hidden-quad", "Hidden quad", "Four digits with only four places in a unit.", 3, 4, true)

// ---------------------------------------------------------------------------
// Fish

const fish = (grid: CandidateGrid, units: ReadonlyArray<Unit>, n: number, technique: TechniqueId): Array<Step> => {
  const { cols } = grid.puzzle
  const out: Array<Step> = []
  for (const [baseKind, coverKind] of [["row", "column"], ["column", "row"]] as const) {
    const bases = units.filter((u) => u.kind === baseKind && isFull(grid, u))
    const covers = new Map(units.filter((u) => u.kind === coverKind).map((u) => [u.index, u]))
    const lineOf = (cell: CellIndex) => (coverKind === "column" ? cell % cols : Math.floor(cell / cols))
    for (const d of grid.digits) {
      const lines = bases
        .filter((u) => !placedIn(grid, u).has(d))
        .map((u) => ({ unit: u, spots: where(grid, u, d) }))
        .filter((b) => b.spots.length >= 2 && b.spots.length <= n)
      for (const chosen of combinations(lines, n)) {
        const coverIdx = [...new Set(chosen.flatMap((b) => b.spots.map(lineOf)))]
        if (coverIdx.length !== n) continue
        const coverUnits = coverIdx.map((i) => covers.get(i)).filter((u): u is Unit => u !== undefined)
        if (coverUnits.length !== n) continue
        const baseCells = new Set(chosen.flatMap((b) => b.unit.cells))
        const eliminations = coverUnits.flatMap((u) =>
          u.cells.filter((c) => !baseCells.has(c) && empty(grid, c) && grid.candidates[c]!.has(d)).map((cell) => ({ cell, digit: d })),
        )
        if (eliminations.length === 0) continue
        out.push(step({ technique, where: [...chosen.map((b) => b.unit), ...coverUnits], cells: chosen.flatMap((b) => b.spots), digits: [d], eliminations }))
      }
    }
  }
  return out
}

export const xWing: Technique = {
  id: "x-wing",
  name: "X-wing",
  reminder: "A digit confined to the same two columns in two rows (or rows in two columns): the rest of those lines can't have it.",
  level: 3,
  find: (grid, units) => fish(grid, units, 2, "x-wing"),
}

export const swordfish: Technique = {
  id: "swordfish",
  name: "Swordfish",
  reminder: "A digit confined to the same three columns in three rows (or the other way round).",
  level: 3,
  find: (grid, units) => fish(grid, units, 3, "swordfish"),
}

// ---------------------------------------------------------------------------
// Variant propagators as techniques

const fromPropagator = <C extends Constraint>(
  id: TechniqueId,
  name: string,
  reminder: string,
  propagator: Propagator<C>,
  unitKind: Unit["kind"],
  cellsOf: (c: C) => ReadonlyArray<CellIndex>,
): Technique => ({
  id,
  name,
  reminder,
  level: 2,
  find: (grid, units) =>
    grid.puzzle.constraints.flatMap((c) => {
      if (c._tag !== propagator.tag) return []
      const con = c as C
      const narrowed: Array<Narrowing> = propagator.narrow(con, grid)
      if (narrowed.length === 0) return []
      const cells = cellsOf(con)
      const key = [...cells].sort((a, b) => a - b).join(",")
      const unit = units.find((u) => u.kind === unitKind && [...u.cells].sort((a, b) => a - b).join(",") === key)
      return [
        step({
          technique: id,
          where: unit ? [unit] : [],
          cells,
          digits: [...new Set(narrowed.map((n) => n.digit))],
          eliminations: narrowed.map(({ cell, digit }) => ({ cell, digit })),
          reason: narrowed[0]!.reason,
        }),
      ]
    }),
})

export const thermoBounds = fromPropagator(
  "thermo-bounds",
  "Thermometer bounds",
  "Digits rise from the bulb, so each cell sits above everything before it and below everything after.",
  thermometer,
  "thermo",
  (c) => c.path,
)

export const cageSum = fromPropagator(
  "cage-sum",
  "Cage sum",
  "Only some sets of different digits add up to a cage's total.",
  killerSum,
  "cage",
  (c) => c.cells,
)

/** The catalogue, in the order the ladder tries it: cheapest and most teachable first. */
export const techniques: ReadonlyArray<Technique> = [
  alreadyPlaced,
  fullHouse,
  hiddenSingle,
  nakedSingle,
  pointing,
  claiming,
  nakedPair,
  hiddenPair,
  nakedTriple,
  hiddenTriple,
  thermoBounds,
  cageSum,
  nakedQuad,
  hiddenQuad,
  xWing,
  swordfish,
]
