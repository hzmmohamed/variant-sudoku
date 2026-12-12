/**
 * Worked examples and "Try one" (design/hints 6A): the small boards an
 * explainer plays and the player practises on, checked by the real engine.
 *
 * An example is a window onto the top-left corner of an otherwise empty 9×9
 * sudoku: one box, a few rows, or a band. Its cells are given as strings, one
 * per row: "." an empty cell, a digit a given, "[268]" centre marks. Cells
 * outside the window are empty and unmarked, so they never decide anything.
 *
 * The answer (what the technique rules out, or the digit it places) is not
 * scripted: `exampleAnswer` runs the technique on the embedded board and
 * keeps what the player can see, the marks in the window. A test checks that
 * every example has one, so an example can't teach a step that isn't real.
 *
 * Examples are synthetic: never a real puzzle's grid.
 */
import type { CellView } from "./board"
import { candidateGrid } from "./candidates"
import { houses } from "./hints"
import type { CellIndex, Constraint, Puzzle, Shape } from "./puzzle"
import { type CellDigit, techniques, type TechniqueId } from "./techniques"

const SIZE = 9

export interface Example {
  readonly rows: ReadonlyArray<string>
  /** A thermometer through these window cells, bulb first. */
  readonly thermo?: ReadonlyArray<CellIndex>
  /** A killer cage on these window cells. */
  readonly cage?: { readonly cells: ReadonlyArray<CellIndex>; readonly sum: number }
}

export interface ExampleCell {
  readonly value: string | null
  readonly centre: ReadonlyArray<string>
}

export interface ParsedExample {
  readonly cells: ReadonlyArray<ExampleCell>
  readonly rows: number
  readonly cols: number
}

/** The example's cells, row-major in the window. */
export const parseExample = (rows: ReadonlyArray<string>): ParsedExample => {
  const grid = rows.map((r) =>
    r
      .trim()
      .split(/\s+/)
      .map((tok): ExampleCell => (tok === "." ? { value: null, centre: [] } : tok.startsWith("[") ? { value: null, centre: [...tok.slice(1, -1)] } : { value: tok, centre: [] })),
  )
  const cols = grid[0]?.length ?? 0
  if (grid.some((r) => r.length !== cols)) throw new Error("example rows differ in length")
  if (grid.length > SIZE || cols > SIZE) throw new Error("example larger than 9×9")
  return { cells: grid.flat(), rows: grid.length, cols }
}

const boxOf = (r: number, c: number) => Math.floor(r / 3) * 3 + Math.floor(c / 3)

/** Window cell → the 9×9 board's cell. */
const toBoard = (ex: ParsedExample, cell: CellIndex) => Math.floor(cell / ex.cols) * SIZE + (cell % ex.cols)
/** The 9×9 board's cell → window cell, or undefined outside the window. */
const toWindow = (ex: ParsedExample, cell: CellIndex): CellIndex | undefined => {
  const r = Math.floor(cell / SIZE)
  const c = cell % SIZE
  return r < ex.rows && c < ex.cols ? r * ex.cols + c : undefined
}

const constraintsOf = (example: Example, map: (cell: CellIndex) => CellIndex): Array<Constraint> => [
  ...(example.thermo ? [{ _tag: "Thermometer" as const, path: example.thermo.map(map) }] : []),
  ...(example.cage ? [{ _tag: "Killer" as const, cells: example.cage.cells.map(map), sum: example.cage.sum }] : []),
]

const viewOf = (cells: ReadonlyArray<ExampleCell>): Array<CellView> =>
  cells.map((c) => ({ value: c.value, given: c.value !== null, corner: [], centre: [...c.centre], colours: [] }))

/** The example embedded in an empty 9×9 sudoku, for the engine. */
export const embedExample = (example: Example): { puzzle: Puzzle; view: Array<CellView> } => {
  const ex = parseExample(example.rows)
  const cells: Array<ExampleCell> = Array.from({ length: SIZE * SIZE }, () => ({ value: null, centre: [] }))
  ex.cells.forEach((c, i) => (cells[toBoard(ex, i)] = c))
  const puzzle: Puzzle = {
    rows: SIZE,
    cols: SIZE,
    meta: { source: "f-puzzles" },
    givens: cells.flatMap((c, cell) => (c.value === null ? [] : [{ cell, digit: c.value }])),
    regions: Array.from({ length: SIZE * SIZE }, (_, i) => boxOf(Math.floor(i / SIZE), i % SIZE)),
    constraints: constraintsOf(example, (c) => toBoard(ex, c)),
    drawing: [],
  }
  return { puzzle, view: viewOf(cells) }
}

/** The example as its own small puzzle, for drawing: the window, its boxes' edges, the thermo or cage. */
export const examplePuzzle = (example: Example): { puzzle: Puzzle; view: Array<CellView> } => {
  const ex = parseExample(example.rows)
  const centre = (cell: CellIndex) => [Math.floor(cell / ex.cols) + 0.5, (cell % ex.cols) + 0.5] as const
  const drawing: Array<Shape> = []
  if (example.thermo && example.thermo.length > 0) {
    drawing.push({ _tag: "Box", center: centre(example.thermo[0]!), width: 0.85, height: 0.85, rounded: true, fill: "#CFCFCF", layer: "under" })
    drawing.push({ _tag: "Line", points: example.thermo.map(centre), color: "#CFCFCF", width: 0.35, layer: "under" })
  }
  if (example.cage) drawing.push({ _tag: "Cage", cells: example.cage.cells, label: String(example.cage.sum) })
  const puzzle: Puzzle = {
    rows: ex.rows,
    cols: ex.cols,
    meta: { source: "f-puzzles" },
    givens: ex.cells.flatMap((c, cell) => (c.value === null ? [] : [{ cell, digit: c.value }])),
    regions: Array.from({ length: ex.rows * ex.cols }, (_, i) => boxOf(Math.floor(i / ex.cols), i % ex.cols)),
    constraints: constraintsOf(example, (c) => c),
    drawing,
  }
  return { puzzle, view: viewOf(ex.cells) }
}

export interface ExampleAnswer {
  /** Marks in the window the technique strikes. */
  readonly eliminations: ReadonlyArray<CellDigit>
  /** Digits it places, in the window. */
  readonly placements: ReadonlyArray<CellDigit>
}

/**
 * What `technique` proves on the example, from the construct on `construct`
 * (window cells): the engine's steps of that technique on exactly those
 * cells, kept to what shows in the window. Undefined when the engine finds
 * no such step, or it changes nothing the player can see.
 */
export const exampleAnswer = (example: Example, technique: TechniqueId, construct: ReadonlyArray<CellIndex>): ExampleAnswer | undefined => {
  const ex = parseExample(example.rows)
  const t = techniques.find((x) => x.id === technique)
  if (!t) return undefined
  const { puzzle, view } = embedExample(example)
  const units = houses(puzzle)
  const want = [...construct].map((c) => toBoard(ex, c)).sort((a, b) => a - b).join(",")
  const steps = t.find(candidateGrid(puzzle, view, units), units).filter((s) => [...s.cells].sort((a, b) => a - b).join(",") === want)
  const seen = new Set<string>()
  const keep = (cds: ReadonlyArray<CellDigit>, visible: (cell: CellIndex, digit: string) => boolean) =>
    cds.flatMap((e) => {
      const w = toWindow(ex, e.cell)
      const k = `${w}:${e.digit}`
      if (w === undefined || seen.has(k) || !visible(w, e.digit)) return []
      seen.add(k)
      return [{ cell: w, digit: e.digit }]
    })
  const eliminations = keep(steps.flatMap((s) => s.eliminations), (w, d) => ex.cells[w]!.centre.includes(d)).sort((a, b) => a.cell - b.cell || a.digit.localeCompare(b.digit))
  const placements = keep(steps.flatMap((s) => s.placements), (w) => ex.cells[w]!.value === null)
  if (eliminations.length === 0 && placements.length === 0) return undefined
  return { eliminations, placements }
}

// ---------------------------------------------------------------------------
// Try one

/** What the player taps: a cell (to place), or one mark in a cell (to strike). */
export interface PracticeTap {
  readonly cell: CellIndex
  readonly digit?: string
}

export type PracticeVerdict =
  /** A mark that goes, or the cell the digit goes in. `left`: how many marks are still to find. */
  | { readonly _tag: "Right"; readonly tap: PracticeTap; readonly left: number }
  /** Already found: nothing changes. */
  | { readonly _tag: "Again"; readonly tap: PracticeTap }
  /** Not ruled out (or not the cell). */
  | { readonly _tag: "Wrong"; readonly tap: PracticeTap }

/** Whether the practice asks for a cell (a single) or for marks. */
export const practiceKind = (answer: ExampleAnswer): "place" | "strike" => (answer.placements.length > 0 ? "place" : "strike")

const key = (t: PracticeTap) => `${t.cell}:${t.digit ?? ""}`

/** Judge one tap against the answer, given the taps already found right. */
export const judgeTap = (answer: ExampleAnswer, found: ReadonlyArray<PracticeTap>, tap: PracticeTap): PracticeVerdict => {
  const targets = practiceKind(answer) === "place" ? answer.placements.map((p) => ({ cell: p.cell })) : answer.eliminations
  const t = practiceKind(answer) === "place" ? { cell: tap.cell } : tap
  if (found.some((f) => key(f) === key(t))) return { _tag: "Again", tap: t }
  if (!targets.some((x) => key(x) === key(t))) return { _tag: "Wrong", tap: t }
  const done = new Set([...found.map(key), key(t)])
  return { _tag: "Right", tap: t, left: targets.filter((x) => !done.has(key(x))).length }
}
