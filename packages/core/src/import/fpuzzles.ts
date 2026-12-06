/**
 * f-puzzles JSON → {@link Puzzle}.
 *
 * f-puzzles is the one common format that names rules (thermometer, killer
 * cage, …) rather than only drawing them, so this importer fills both the
 * `constraints` and the `drawing` layer. Key reference:
 * https://github.com/yusitnikov/fpuzzles-data/blob/master/src/FPuzzlesPuzzle.ts
 */
import { Effect } from "effect"
import type { BoxShape, CellIndex, Constraint, Given, GlobalRule, LineShape, Point, Puzzle, Shape } from "../puzzle"
import { cellCenter, defaultRegions } from "../puzzle"
import { ImportError } from "./errors"

type Json = Record<string, unknown>

// Default styles, close to how setters expect each constraint to look.
const STYLE = {
  thermo: "#CFCFCF",
  arrow: "#A1A1A1",
  whispers: "#67F067",
  renban: "#F067F0",
  palindrome: "#C0C0C0",
  between: "#C0C0F0",
  dotStroke: "#000000",
  text: "#000000",
} as const

const GLOBAL_RULES: ReadonlyArray<GlobalRule> = [
  "antiknight",
  "antiking",
  "diagonal+",
  "diagonal-",
  "nonconsecutive",
  "disjointgroups",
]

/** Keys we read (or knowingly skip); anything else becomes an `Unknown` constraint. */
const KNOWN_KEYS = new Set<string>([
  "size", "grid", "title", "author", "ruleset", "solution",
  "thermometer", "arrow", "killercage", "cage", "whispers", "renban", "palindrome", "betweenline",
  "ratio", "difference", "xv", "line", "rectangle", "circle", "text",
  "negative", "highlightConflicts", "disabledlogic", "truecandidatesoptions",
  ...GLOBAL_RULES,
])

const asArray = (v: unknown): ReadonlyArray<Json> => (Array.isArray(v) ? (v as Array<Json>) : [])
const asString = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined)

export const decodeFPuzzles = (json: unknown, origin?: string): Effect.Effect<Puzzle, ImportError> =>
  Effect.try({
    try: () => convert(json as Json, origin),
    catch: (cause) => new ImportError({ reason: "Malformed f-puzzles data", cause }),
  })

const convert = (j: Json, origin: string | undefined): Puzzle => {
  const size = typeof j.size === "number" ? j.size : NaN
  if (!Number.isInteger(size) || size < 1 || size > 32) throw new Error(`bad size: ${String(j.size)}`)
  const rows = size
  const cols = size

  const parseCell = (name: unknown): CellIndex => {
    const m = typeof name === "string" ? /^R(\d+)C(\d+)$/i.exec(name) : null
    if (m === null) throw new Error(`bad cell reference: ${String(name)}`)
    const r = Number(m[1]) - 1
    const c = Number(m[2]) - 1
    if (r < 0 || r >= rows || c < 0 || c >= cols) throw new Error(`cell out of range: ${name as string}`)
    return r * cols + c
  }
  const parsePath = (cells: unknown): Array<CellIndex> => (Array.isArray(cells) ? cells.map(parseCell) : [])
  const centers = (path: ReadonlyArray<CellIndex>): Array<Point> => path.map((c) => cellCenter(cols, c))
  const centroid = (path: ReadonlyArray<CellIndex>): Point => {
    const pts = centers(path)
    const n = Math.max(pts.length, 1)
    return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n]
  }

  // Grid: givens and regions.
  const grid = Array.isArray(j.grid) ? (j.grid as Array<Array<Json>>) : []
  const givens: Array<Given> = []
  const fallback = defaultRegions(rows, cols)
  const regions: Array<number> = [...fallback]
  grid.forEach((row, r) =>
    row.forEach((cell, c) => {
      const i = r * cols + c
      if (typeof cell.value === "number" && cell.given === true) givens.push({ cell: i, digit: String(cell.value) })
      if (typeof cell.region === "number") regions[i] = cell.region
    }),
  )

  const constraints: Array<Constraint> = []
  const drawing: Array<Shape> = []
  const line = (path: ReadonlyArray<CellIndex>, color: string, width: number, extra: Partial<LineShape> = {}) =>
    drawing.push({ _tag: "Line", points: centers(path), color, width, layer: "under", ...extra })
  const box = (shape: Omit<BoxShape, "_tag">) => drawing.push({ _tag: "Box", ...shape })

  for (const t of asArray(j.thermometer)) {
    for (const raw of asArray(t.lines)) {
      const path = parsePath(raw)
      if (path.length === 0) continue
      constraints.push({ _tag: "Thermometer", path })
      box({ center: cellCenter(cols, path[0]!), width: 0.85, height: 0.85, rounded: true, fill: STYLE.thermo, layer: "under" })
      line(path, STYLE.thermo, 0.35)
    }
  }

  for (const a of asArray(j.arrow)) {
    const bulb = parsePath(a.cells)
    if (bulb.length === 0) continue
    box({ center: centroid(bulb), width: 0.8, height: 0.8, rounded: true, fill: "#FFFFFF", stroke: STYLE.arrow, strokeWidth: 0.05, layer: "over" })
    for (const raw of asArray(a.lines)) {
      const path = parsePath(raw)
      constraints.push({ _tag: "Arrow", bulb, path })
      line(path, STYLE.arrow, 0.05, { arrowHead: 0.3 })
    }
  }

  for (const key of ["killercage", "cage"] as const) {
    for (const k of asArray(j[key])) {
      const cells = parsePath(k.cells)
      const label = asString(k.value)
      const sum = label !== undefined && /^\d+$/.test(label) ? Number(label) : undefined
      constraints.push(sum === undefined ? { _tag: "Killer", cells } : { _tag: "Killer", cells, sum })
      drawing.push(label === undefined ? { _tag: "Cage", cells } : { _tag: "Cage", cells, label })
    }
  }

  const lineRule = (key: string, color: string, make: (path: Array<CellIndex>, item: Json) => Constraint) => {
    for (const item of asArray(j[key])) {
      for (const raw of asArray(item.lines)) {
        const path = parsePath(raw)
        constraints.push(make(path, item))
        line(path, asString(item.outlineC) ?? color, 0.25)
      }
    }
  }
  lineRule("whispers", STYLE.whispers, (path, item) => ({
    _tag: "Whispers",
    path,
    difference: typeof item.value === "number" ? item.value : Number(item.value ?? 5) || 5,
  }))
  lineRule("renban", STYLE.renban, (path) => ({ _tag: "Renban", path }))
  lineRule("palindrome", STYLE.palindrome, (path) => ({ _tag: "Palindrome", path }))
  lineRule("betweenline", STYLE.between, (path) => {
    for (const end of [path[0], path[path.length - 1]]) {
      if (end !== undefined) {
        box({ center: cellCenter(cols, end), width: 0.8, height: 0.8, rounded: true, fill: "#FFFFFF", stroke: STYLE.between, strokeWidth: 0.05, layer: "over" })
      }
    }
    return { _tag: "Between", path }
  })

  const pair = (cells: unknown): readonly [CellIndex, CellIndex] => {
    const p = parsePath(cells)
    if (p.length !== 2) throw new Error("dot/XV clue must join exactly two cells")
    return [p[0]!, p[1]!]
  }
  for (const [key, kind] of [["ratio", "black"], ["difference", "white"]] as const) {
    for (const d of asArray(j[key])) {
      const cells = pair(d.cells)
      constraints.push({ _tag: "Kropki", kind, cells })
      box({
        center: centroid(cells), width: 0.25, height: 0.25, rounded: true,
        fill: kind === "black" ? "#000000" : "#FFFFFF", stroke: STYLE.dotStroke, strokeWidth: 0.03, layer: "over",
      })
    }
  }
  for (const x of asArray(j.xv)) {
    const cells = pair(x.cells)
    const value = x.value === "X" ? "X" : "V"
    constraints.push({ _tag: "XV", value, cells })
    box({ center: centroid(cells), width: 0.3, height: 0.3, rounded: false, text: value, textColor: STYLE.text, fontSize: 0.3, layer: "over" })
  }

  // Cosmetic primitives: drawn exactly, no meaning attached.
  for (const l of asArray(j.line)) {
    for (const raw of asArray(l.lines)) {
      line(parsePath(raw), asString(l.outlineC) ?? STYLE.arrow, typeof l.width === "number" ? l.width : 0.1)
    }
  }
  for (const key of ["rectangle", "circle"] as const) {
    for (const s of asArray(j[key])) {
      const cells = parsePath(s.cells)
      const fill = asString(s.baseC)
      const stroke = asString(s.outlineC)
      const text = asString(s.value)
      const textColor = asString(s.fontC)
      const fontSize = typeof s.fontSize === "number" ? s.fontSize / 64 : undefined
      const angle = typeof s.angle === "number" ? s.angle : undefined
      box({
        center: centroid(cells),
        width: typeof s.width === "number" ? s.width : 0.5,
        height: typeof s.height === "number" ? s.height : 0.5,
        rounded: key === "circle",
        layer: "over",
        ...(fill !== undefined && { fill }),
        ...(stroke !== undefined && { stroke, strokeWidth: 0.03 }),
        ...(text !== undefined && { text }),
        ...(textColor !== undefined && { textColor }),
        ...(fontSize !== undefined && { fontSize }),
        ...(angle !== undefined && { angle }),
      })
    }
  }
  for (const t of asArray(j.text)) {
    const value = asString(t.value)
    if (value === undefined) continue
    box({
      center: centroid(parsePath(t.cells)), width: 1, height: 1, rounded: false, text: value,
      textColor: asString(t.fontC) ?? STYLE.text, fontSize: typeof t.size === "number" ? t.size * 0.5 : 0.5, layer: "over",
    })
  }

  for (const rule of GLOBAL_RULES) if (j[rule] === true) constraints.push({ _tag: "Global", rule })
  for (const key of Object.keys(j)) if (!KNOWN_KEYS.has(key)) constraints.push({ _tag: "Unknown", key })

  const title = asString(j.title)
  const author = asString(j.author)
  const rules = asString(j.ruleset)
  const solution = Array.isArray(j.solution) ? j.solution.map(String).join("") : undefined
  return {
    rows,
    cols,
    meta: {
      source: "f-puzzles",
      ...(title !== undefined && { title }),
      ...(author !== undefined && { author }),
      ...(rules !== undefined && { rules }),
      ...(solution !== undefined && solution.length === rows * cols && { solution }),
      ...(origin !== undefined && { origin }),
    },
    givens,
    regions,
    constraints,
    drawing,
  }
}
