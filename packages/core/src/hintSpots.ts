/**
 * Hints, step 2 (design/hints/decision.md, rounds 2 and 3): the hint ladder's
 * spots and the hint a room shares.
 *
 * - `hintSpots`: every place with a next step (9A), easiest first, at most 5.
 *   A place is a unit (box, row, column, line), never a single cell. When the
 *   player's digits or marks don't add up, the mistakes come back instead
 *   (decision 5), each graded unit first, then cells.
 * - `SharedHint`: the hint as room state (decision 10A). One value, replaced
 *   on every change, cleared on close or when the board changes under it
 *   (`hintHolds`). It is not a solve event and never enters the log.
 * - `applyHintOps`: "Cross them out" as one SolveOp batch (one undo step).
 */
import { Schema } from "effect"
import type { CellView, SolveOp } from "./board"
import { candidateGrid, ruleCoverage, withoutCandidates, type RuleCoverage } from "./candidates"
import { houses, type Unit } from "./hints"
import { checkMistakes, type Mistake } from "./mistakes"
import { movesBoard } from "./nextHint"
import type { CellIndex, Puzzle } from "./puzzle"
import { techniques as catalogue, type Step, type Technique } from "./techniques"

// ---------------------------------------------------------------------------
// Wire shapes (also the in-app shapes: a spot is plain data)

const UnitSchema = Schema.Struct({
  kind: Schema.Literals(["row", "column", "region", "diagonal", "disjoint", "cage", "thermo", "renban"]),
  index: Schema.Number,
  cells: Schema.Array(Schema.Number),
})

const CellDigitSchema = Schema.Struct({ cell: Schema.Number, digit: Schema.String })

/** One place on the board with a next step, or a mistake. */
export const HintSpot = Schema.Struct({
  /** The unit outlined on the board: rung 1, "look here". */
  place: UnitSchema,
  /** The technique's id, or "mistake". */
  technique: Schema.String,
  /** Rough difficulty (a mistake is 0). */
  level: Schema.Number,
  /** The construct (the pair's cells, the single's cell), or a mistake's cells. */
  cells: Schema.Array(Schema.Number),
  digits: Schema.Array(Schema.String),
  eliminations: Schema.Array(CellDigitSchema),
  placements: Schema.Array(CellDigitSchema),
  reason: Schema.optional(Schema.String),
  /** For a mistake: what kind (`Mistake["kind"]`). */
  mistake: Schema.optional(Schema.Literals(["wrong-digit", "wrong-marks", "conflict"])),
})
export type HintSpot = typeof HintSpot.Type

/**
 * A sure cell as the room sees it (design/sure-cell): its chain as spots, the
 * first opening at "what". `follows` counts the cells implied by it, which are
 * never sent or drawn. The chain's last spot places the cell; its digit is
 * shown only on "Show me".
 */
export const SureSpot = Schema.Struct({
  cell: Schema.Number,
  level: Schema.Number,
  depth: Schema.Number,
  chain: Schema.Array(HintSpot),
  follows: Schema.Number,
})
export type SureSpot = typeof SureSpot.Type

/**
 * The hint a room shares (decision 10A). `rung`: 0 the spots, 1 a mistake's
 * unit, 2 what (a technique's name, or a mistake's cell), 3 show.
 * With `sure` (design/sure-cell 1A): 1 the ringed cell, 2 what (its chain's
 * first step), 3 show.
 * `watch` and `key` say which cells it was made for and what they held, so
 * every device can tell when the board has changed under it.
 */
export const SharedHint = Schema.Struct({
  /** Who tapped the bulb (actor id). */
  asker: Schema.String,
  spots: Schema.Array(HintSpot),
  /** The spot being looked at, by index; absent on the spots rung. */
  open: Schema.optional(Schema.Number),
  rung: Schema.Number,
  /** The cell rung: up to 3 sure cells, easiest first, and which one is ringed. */
  sure: Schema.optional(Schema.Struct({ cells: Schema.Array(SureSpot), at: Schema.Number })),
  /** The count under the spots (3A): sure cells one step away, and the nearest one's depth. */
  reach: Schema.optional(Schema.Struct({ near: Schema.Number, nearest: Schema.Number })),
  watch: Schema.Array(Schema.Number),
  key: Schema.String,
})
export type SharedHint = typeof SharedHint.Type

// ---------------------------------------------------------------------------
// Spots

export const MAX_SPOTS = 5

export interface HintSpots {
  /**
   * - `Spots`: places with a next step (`spots` may be empty: nothing found).
   * - `Mistakes`: the board doesn't add up; `spots` are the mistakes, most serious first.
   * - `Solved`: every cell is filled and nothing is wrong.
   */
  readonly _tag: "Spots" | "Mistakes" | "Solved"
  readonly spots: ReadonlyArray<HintSpot>
  /** When not `complete`, the panel says hints use the sudoku rules only. */
  readonly coverage: RuleCoverage
}

export interface HintSpotsOptions {
  readonly techniques?: ReadonlyArray<Technique>
  readonly max?: number
  /** How many silent steps (in cells without marks) to chain before giving up. */
  readonly maxVia?: number
}

const placeKey = (u: Unit) => [...u.cells].sort((a, b) => a - b).join(",")

/** The box holding a cell, else its row. */
const homeOf = (units: ReadonlyArray<Unit>, cell: CellIndex): Unit | undefined =>
  units.find((u) => u.kind === "region" && u.cells.includes(cell)) ?? units.find((u) => u.kind === "row" && u.cells.includes(cell))

const toUnit = (u: Unit): HintSpot["place"] => ({ kind: u.kind, index: u.index, cells: [...u.cells] })

/** A technique step as a spot: its place is its first unit, else the box of what changes. */
export const stepSpot = (step: Step, level: number, units: ReadonlyArray<Unit>): HintSpot | undefined => {
  // Where to look: the step's first unit, else the box of what changes.
  const anchor = step.eliminations[0]?.cell ?? step.placements[0]?.cell ?? step.cells[0]
  const place = step.where[0] ?? (anchor === undefined ? undefined : homeOf(units, anchor))
  if (place === undefined) return undefined
  return {
    place: toUnit(place),
    technique: step.technique,
    level,
    cells: [...step.cells],
    digits: [...step.digits],
    eliminations: step.eliminations.map((e) => ({ cell: e.cell, digit: e.digit })),
    placements: step.placements.map((p) => ({ cell: p.cell, digit: p.digit })),
    ...(step.reason === undefined ? {} : { reason: step.reason }),
  }
}

const fromMistake = (m: Mistake, units: ReadonlyArray<Unit>): HintSpot | undefined => {
  const place = m.where ?? homeOf(units, m.cells[0]!)
  if (place === undefined) return undefined
  return { place: toUnit(place), technique: "mistake", level: 0, cells: [...m.cells], digits: [], eliminations: [], placements: [], mistake: m.kind }
}

/** Keep the first spot per place, up to `max`. */
const distinctPlaces = (spots: ReadonlyArray<HintSpot>, max: number): Array<HintSpot> => {
  const seen = new Set<string>()
  const out: Array<HintSpot> = []
  for (const s of spots) {
    const k = placeKey(s.place)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(s)
    if (out.length >= max) break
  }
  return out
}

/**
 * The places on the board with a next step, easiest first (decision 9A).
 * Only steps that move the player's board count (a placement, or a mark they
 * wrote); steps that only touch unmarked cells are applied silently first,
 * as in `nextHint`. Mistakes come first and replace the spots.
 */
export const hintSpots = (puzzle: Puzzle, view: ReadonlyArray<CellView>, options: HintSpotsOptions = {}): HintSpots => {
  const coverage = ruleCoverage(puzzle)
  const units = houses(puzzle)
  const max = options.max ?? MAX_SPOTS
  const mistakes = checkMistakes(puzzle, view, units)
  if (mistakes.length > 0) {
    const spots = distinctPlaces(mistakes.flatMap((m) => fromMistake(m, units) ?? []), max)
    return { _tag: "Mistakes", spots, coverage }
  }
  if (view.every((c) => c.value !== null)) return { _tag: "Solved", spots: [], coverage }

  const list = [...(options.techniques ?? catalogue)]
    .map((t, order) => ({ t, order }))
    .sort((a, b) => a.t.level - b.t.level || a.order - b.order)
    .map(({ t }) => t)
  const maxVia = options.maxVia ?? 50
  let grid = candidateGrid(puzzle, view, units)
  for (let via = 0; via <= maxVia; via++) {
    const found = list.flatMap((t) => t.find(grid, units).map((step) => ({ step, level: t.level })))
    const moving = found.filter(({ step }) => movesBoard(step, view))
    if (moving.length > 0) {
      const spots = moving.flatMap(({ step, level }) => stepSpot(step, level, units) ?? [])
      return { _tag: "Spots", spots: distinctPlaces(spots, max), coverage }
    }
    // Nothing the player can see yet: apply the cheapest silent step and look again.
    const silent = found.find(({ step }) => step.eliminations.length > 0)
    if (silent === undefined) break
    grid = withoutCandidates(grid, silent.step.eliminations)
  }
  return { _tag: "Spots", spots: [], coverage }
}

// ---------------------------------------------------------------------------
// The shared hint

/** The cells a hint depends on: every spot's place, construct and changes. */
export const hintWatch = (spots: ReadonlyArray<HintSpot>): Array<CellIndex> =>
  [...new Set(spots.flatMap((s) => [...s.place.cells, ...s.cells, ...s.eliminations.map((e) => e.cell), ...s.placements.map((p) => p.cell)]))].sort(
    (a, b) => a - b,
  )

/** What the watched cells hold now: digits and both kinds of marks. */
export const hintKey = (view: ReadonlyArray<CellView>, watch: ReadonlyArray<CellIndex>): string =>
  watch
    .map((i) => {
      const c = view[i]
      return c === undefined ? "" : `${c.value ?? ""}/${[...c.centre].sort().join("")}/${[...c.corner].sort().join("")}`
    })
    .join("|")

/** A fresh shared hint for `spots`, asked by `asker`, on the spots rung. */
export const newSharedHint = (asker: string, spots: ReadonlyArray<HintSpot>, view: ReadonlyArray<CellView>): SharedHint => {
  const watch = hintWatch(spots)
  return { asker, spots: [...spots], rung: 0, watch, key: hintKey(view, watch) }
}

/** Whether the board under a hint is still the one it was made for. */
export const hintHolds = (hint: SharedHint, view: ReadonlyArray<CellView>): boolean => hintKey(view, hint.watch) === hint.key

/**
 * The board edits a spot's "Cross them out" (or "Write it in") makes, as one
 * batch: remove each eliminated digit from the centre and corner marks that
 * hold it, and write each proven placement. Nothing for cells that wouldn't change.
 */
export const applyHintOps = (spot: HintSpot, view: ReadonlyArray<CellView>): Array<SolveOp> => {
  const ops: Array<SolveOp> = []
  for (const e of spot.eliminations) {
    const c = view[e.cell]
    if (c === undefined || c.value !== null) continue
    if (c.centre.includes(e.digit)) ops.push({ _tag: "SetMark", cells: [e.cell], mode: "centre", digit: e.digit, on: false })
    if (c.corner.includes(e.digit)) ops.push({ _tag: "SetMark", cells: [e.cell], mode: "corner", digit: e.digit, on: false })
  }
  for (const p of spot.placements) {
    if (view[p.cell]?.value === null) ops.push({ _tag: "SetValue", cells: [p.cell], digit: p.digit })
  }
  return ops
}

/**
 * A mistake's "Clear it", as one batch: the wrong digit (never a given), or
 * the centre marks that leave out the cell's digit. A conflict names cells
 * without saying which is wrong, so it clears nothing.
 */
export const clearMistakeOps = (spot: HintSpot, view: ReadonlyArray<CellView>): Array<SolveOp> => {
  const cells = spot.cells.filter((c) => view[c] !== undefined && !view[c]!.given)
  if (cells.length === 0) return []
  if (spot.mistake === "wrong-digit") return [{ _tag: "SetValue", cells, digit: null }]
  if (spot.mistake === "wrong-marks") return [{ _tag: "ClearMarks", cells, mode: "centre" }]
  return []
}

/** The eliminations a player would see struck out: digits they actually wrote. */
export const visibleEliminations = (spot: HintSpot, view: ReadonlyArray<CellView>): Array<{ cell: CellIndex; digit: string }> =>
  spot.eliminations.filter((e) => {
    const c = view[e.cell]
    return c !== undefined && c.value === null && (c.centre.includes(e.digit) || c.corner.includes(e.digit))
  })

