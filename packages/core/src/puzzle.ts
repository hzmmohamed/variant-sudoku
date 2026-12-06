/**
 * The puzzle model.
 *
 * A puzzle is stored as three layers, so that anything the ecosystem can
 * express still renders, while the app understands as much as it can:
 *
 * - `drawing`: what to paint, in cell coordinates. Always present. It is what
 *   the board renders, so a puzzle looks the way its setter drew it, even when
 *   we don't understand its rules.
 * - `constraints`: the rules we recognised (thermo, cage, whispers, …), used
 *   for checking, highlighting and hints. May be empty.
 * - `meta.rules`: the setter's rules text. Always authoritative for humans.
 *
 * Coordinates: a point is `[row, col]` in cell units from the grid's top-left
 * corner, so the centre of cell (r, c) is `[r + 0.5, c + 0.5]`. Widths and sizes
 * are fractions of a cell.
 */

/** Index of a cell: `row * cols + col`. */
export type CellIndex = number

export type Point = readonly [row: number, col: number]

export interface PuzzleMeta {
  readonly title?: string
  readonly author?: string
  readonly rules?: string
  /** Solution digits, row-major, one character per cell. */
  readonly solution?: string
  readonly source: "f-puzzles" | "sudokupad"
  /** The link or payload the puzzle came from, kept for attribution. */
  readonly origin?: string
}

export interface Given {
  readonly cell: CellIndex
  readonly digit: string
}

// ---------------------------------------------------------------------------
// Drawing layer

export interface LineShape {
  readonly _tag: "Line"
  readonly points: ReadonlyArray<Point>
  readonly color: string
  /** Stroke width as a fraction of a cell. */
  readonly width: number
  /** Arrowhead length as a fraction of a cell; absent for plain lines. */
  readonly arrowHead?: number
  readonly layer: "under" | "over"
}

export interface BoxShape {
  readonly _tag: "Box"
  readonly center: Point
  readonly width: number
  readonly height: number
  /** `true` for a circle/ellipse, otherwise a rectangle. */
  readonly rounded: boolean
  readonly fill?: string
  readonly stroke?: string
  readonly strokeWidth?: number
  readonly text?: string
  readonly textColor?: string
  readonly fontSize?: number
  readonly angle?: number
  readonly layer: "under" | "over"
}

export interface CageShape {
  readonly _tag: "Cage"
  readonly cells: ReadonlyArray<CellIndex>
  readonly label?: string
  readonly color?: string
}

export type Shape = LineShape | BoxShape | CageShape

// ---------------------------------------------------------------------------
// Semantic constraints

type Path = ReadonlyArray<CellIndex>

export type Constraint =
  | { readonly _tag: "Thermometer"; readonly path: Path }
  | { readonly _tag: "Arrow"; readonly bulb: Path; readonly path: Path }
  | { readonly _tag: "Killer"; readonly cells: Path; readonly sum?: number }
  | { readonly _tag: "Whispers"; readonly path: Path; readonly difference: number }
  | { readonly _tag: "Renban"; readonly path: Path }
  | { readonly _tag: "Palindrome"; readonly path: Path }
  | { readonly _tag: "Between"; readonly path: Path }
  | { readonly _tag: "Kropki"; readonly kind: "white" | "black"; readonly cells: readonly [CellIndex, CellIndex] }
  | { readonly _tag: "XV"; readonly value: "X" | "V"; readonly cells: readonly [CellIndex, CellIndex] }
  | { readonly _tag: "Global"; readonly rule: GlobalRule }
  /** A constraint key the importer saw but does not understand yet. */
  | { readonly _tag: "Unknown"; readonly key: string }

export type GlobalRule =
  | "antiknight"
  | "antiking"
  | "diagonal+"
  | "diagonal-"
  | "nonconsecutive"
  | "disjointgroups"

// ---------------------------------------------------------------------------

export interface Puzzle {
  readonly rows: number
  readonly cols: number
  readonly meta: PuzzleMeta
  readonly givens: ReadonlyArray<Given>
  /** Region id per cell (row-major); `-1` when the cell is in no region. */
  readonly regions: ReadonlyArray<number>
  readonly constraints: ReadonlyArray<Constraint>
  readonly drawing: ReadonlyArray<Shape>
}

export const cellIndex = (cols: number, row: number, col: number): CellIndex => row * cols + col

export const cellCenter = (cols: number, cell: CellIndex): Point => [
  Math.floor(cell / cols) + 0.5,
  (cell % cols) + 0.5,
]

/** Box shape for the usual sizes, or `undefined` when a size has no standard boxes. */
const STANDARD_BOXES: Record<number, readonly [rows: number, cols: number]> = {
  4: [2, 2],
  6: [2, 3],
  8: [2, 4],
  9: [3, 3],
  12: [3, 4],
  16: [4, 4],
}

/** Default regions: standard boxes for square grids of a known size, otherwise none. */
export const defaultRegions = (rows: number, cols: number): ReadonlyArray<number> => {
  const box = rows === cols ? STANDARD_BOXES[rows] : undefined
  return Array.from({ length: rows * cols }, (_, i) => {
    if (box === undefined) return -1
    const r = Math.floor(i / cols)
    const c = i % cols
    return Math.floor(r / box[0]) * (cols / box[1]) + Math.floor(c / box[1])
  })
}
