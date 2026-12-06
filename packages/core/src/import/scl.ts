/**
 * SudokuPad "SCL" JSON → {@link Puzzle}.
 *
 * SCL describes the drawing, not the rules: a thermometer is just a grey circle
 * and a thick grey line. So this importer fills the `drawing` layer faithfully
 * and only lifts things that have one clear meaning into `constraints` (cages
 * with a numeric sum). Rules live in `metadata.rules` (newer puzzles) or in
 * metadata pseudo-cages such as `{ value: "rules: …" }` (older ones).
 */
import { Effect } from "effect"
import type { BoxShape, CellIndex, Constraint, Given, Point, Puzzle, PuzzleMeta, Shape } from "../puzzle"
import { defaultRegions } from "../puzzle"
import { ImportError } from "./errors"

type Json = Record<string, unknown>

const asArray = (v: unknown): ReadonlyArray<Json> => (Array.isArray(v) ? (v as Array<Json>) : [])
const asString = (v: unknown): string | undefined =>
  typeof v === "string" && v !== "" ? v : typeof v === "number" ? String(v) : undefined
const asNumber = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined)

const META_KEYS = ["title", "author", "rules", "solution"] as const

export const decodeScl = (json: unknown, origin?: string): Effect.Effect<Puzzle, ImportError> =>
  Effect.try({
    try: () => convert(json as Json, origin),
    catch: (cause) => new ImportError({ reason: "Malformed SudokuPad data", cause }),
  })

const convert = (j: Json, origin: string | undefined): Puzzle => {
  const cells = Array.isArray(j.cells) ? (j.cells as Array<Array<Json | null>>) : []
  const rows = cells.length
  const cols = rows > 0 ? Math.max(...cells.map((r) => (Array.isArray(r) ? r.length : 0))) : 0
  if (rows < 1 || cols < 1 || rows > 32 || cols > 32) throw new Error(`bad grid size ${rows}x${cols}`)

  // Thickness and font sizes are in pixels relative to the cell size.
  const cellSize = asNumber(j.cellSize) ?? 64

  const toCell = (rc: unknown): CellIndex | undefined => {
    if (!Array.isArray(rc) || rc.length < 2) return undefined
    const [r, c] = rc as [number, number]
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= rows || c < 0 || c >= cols) return undefined
    return r * cols + c
  }
  const toPoint = (rc: unknown): Point | undefined =>
    Array.isArray(rc) && typeof rc[0] === "number" && typeof rc[1] === "number" ? [rc[0], rc[1]] : undefined
  const cellList = (v: unknown): Array<CellIndex> =>
    (Array.isArray(v) ? v : []).map(toCell).filter((c): c is CellIndex => c !== undefined)

  const givens: Array<Given> = []
  cells.forEach((row, r) =>
    (Array.isArray(row) ? row : []).forEach((cell, c) => {
      const digit = asString(cell?.value)
      if (digit !== undefined) givens.push({ cell: r * cols + c, digit })
    }),
  )

  const regionList = asArray(j.regions) as unknown as ReadonlyArray<unknown>
  const regions: Array<number> =
    regionList.length === 0 ? [...defaultRegions(rows, cols)] : Array.from({ length: rows * cols }, () => -1)
  regionList.forEach((region, id) => {
    for (const cell of cellList(region)) regions[cell] = id
  })

  const meta: { -readonly [K in keyof PuzzleMeta]: PuzzleMeta[K] } = { source: "sudokupad" }
  if (origin !== undefined) meta.origin = origin
  const metadata = (j.metadata ?? {}) as Json
  for (const key of META_KEYS) {
    const v = asString(metadata[key])
    if (v !== undefined) meta[key] = v
  }

  const constraints: Array<Constraint> = []
  const drawing: Array<Shape> = []

  for (const cage of asArray(j.cages)) {
    const value = asString(cage.value)
    const metaMatch = value !== undefined ? /^(title|author|rules|solution):\s?([\s\S]*)$/.exec(value) : null
    if (metaMatch !== null) {
      const key = metaMatch[1] as (typeof META_KEYS)[number]
      if (meta[key] === undefined) meta[key] = metaMatch[2]!
      continue
    }
    const members = cellList(cage.cells)
    if (cage.hidden === true || members.length === 0) continue
    const color = asString(cage.outlineC) ?? asString(cage.borderColor)
    drawing.push({
      _tag: "Cage",
      cells: members,
      ...(value !== undefined && { label: value }),
      ...(color !== undefined && { color }),
    })
    if (cage.unique !== false && value !== undefined && /^\d+$/.test(value)) {
      constraints.push({ _tag: "Killer", cells: members, sum: Number(value) })
    }
  }

  const strokes = (list: unknown, arrows: boolean) => {
    for (const l of asArray(list)) {
      const points = (Array.isArray(l.wayPoints) ? l.wayPoints : []).map(toPoint).filter((p): p is Point => p !== undefined)
      if (points.length < 2) continue
      const headLength = asNumber(l.headLength)
      drawing.push({
        _tag: "Line",
        points,
        color: asString(l.color) ?? "#000000",
        width: (asNumber(l.thickness) ?? 8) / cellSize,
        layer: "under",
        ...(arrows && { arrowHead: headLength ?? 0.3 }),
      })
    }
  }
  strokes(j.lines, false)
  strokes(j.arrows, true)

  const boxes = (list: unknown, layer: "under" | "over") => {
    for (const b of asArray(list)) {
      const center = toPoint(b.center)
      if (center === undefined) continue
      const fill = asString(b.backgroundColor)
      const stroke = asString(b.borderColor)
      const text = asString(b.text)
      const textColor = asString(b.color)
      const fontSize = asNumber(b.fontSize)
      const thickness = asNumber(b.thickness)
      const angle = asNumber(b.angle)
      const shape: BoxShape = {
        _tag: "Box",
        center,
        width: asNumber(b.width) ?? 1,
        height: asNumber(b.height) ?? 1,
        rounded: b.rounded === true,
        layer,
        ...(fill !== undefined && { fill }),
        ...(stroke !== undefined && { stroke, strokeWidth: (thickness ?? 2) / cellSize }),
        ...(text !== undefined && { text }),
        ...(textColor !== undefined && { textColor }),
        ...(fontSize !== undefined && { fontSize: fontSize / cellSize }),
        ...(angle !== undefined && { angle }),
      }
      drawing.push(shape)
    }
  }
  boxes(j.underlays, "under")
  boxes(j.overlays, "over")

  return { rows, cols, meta, givens, regions, constraints, drawing }
}
