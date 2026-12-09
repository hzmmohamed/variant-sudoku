/**
 * Hints, phase 1 (design/hints/plan.md): tools that restate the player's own
 * pencil marks, never add to them.
 *
 * - `houses`: every group of cells the rules say holds different digits. Rows,
 *   columns and regions, plus the variant groups that also can't repeat
 *   (diagonals, disjoint groups, killer cages, thermometers, renban lines).
 *   Classic subset techniques work in any of them.
 * - `markSubsets`: the naked pairs and triples in the player's centre marks.
 *   Corner marks don't count: in Snyder notation they say where a digit goes
 *   in a box, not which digits a cell can hold.
 */
import type { CellView } from "./board"
import type { CellIndex, Puzzle } from "./puzzle"

export type UnitKind = "row" | "column" | "region" | "diagonal" | "disjoint" | "cage" | "thermo" | "renban"

export interface Unit {
  readonly kind: UnitKind
  /** Position among units of the same kind (row number, region id order, constraint order). */
  readonly index: number
  readonly cells: ReadonlyArray<CellIndex>
}

/** How a unit reads to a person: "row 4", "box 7", "cage". */
export const unitLabel = (unit: Unit): string => {
  switch (unit.kind) {
    case "row":
    case "column":
      return `${unit.kind} ${unit.index + 1}`
    case "region":
      return `box ${unit.index + 1}`
    case "diagonal":
      return "diagonal"
    case "disjoint":
      return "disjoint group"
    case "cage":
      return "cage"
    case "thermo":
      return "thermometer"
    case "renban":
      return "renban line"
  }
}

/** All-different groups of a puzzle, in a stable order. Identical cell sets are listed once. */
export const houses = (puzzle: Puzzle): Array<Unit> => {
  const { rows, cols } = puzzle
  const out: Array<Unit> = []
  const seen = new Set<string>()
  const add = (kind: UnitKind, index: number, cells: ReadonlyArray<CellIndex>) => {
    if (cells.length < 2) return
    const key = [...cells].sort((a, b) => a - b).join(",")
    if (seen.has(key)) return
    seen.add(key)
    out.push({ kind, index, cells })
  }
  const range = (n: number) => Array.from({ length: n }, (_, i) => i)

  range(rows).forEach((r) => add("row", r, range(cols).map((c) => r * cols + c)))
  range(cols).forEach((c) => add("column", c, range(rows).map((r) => r * cols + c)))

  const regions = new Map<number, Array<CellIndex>>()
  puzzle.regions.forEach((id, cell) => {
    if (id < 0) return
    regions.set(id, [...(regions.get(id) ?? []), cell])
  })
  const regionList = [...regions].sort(([a], [b]) => a - b).map(([, cells]) => cells)
  regionList.forEach((cells, i) => add("region", i, cells))

  const globals = new Set(puzzle.constraints.flatMap((c) => (c._tag === "Global" ? [c.rule] : [])))
  if (rows === cols) {
    if (globals.has("diagonal+")) add("diagonal", 0, range(rows).map((i) => (rows - 1 - i) * cols + i))
    if (globals.has("diagonal-")) add("diagonal", 1, range(rows).map((i) => i * cols + i))
  }
  // Disjoint groups: the k-th cell (row-major) of every region, when regions are all one size.
  if (globals.has("disjointgroups") && regionList.length > 0 && regionList.every((r) => r.length === regionList[0]!.length)) {
    range(regionList[0]!.length).forEach((k) => add("disjoint", k, regionList.map((r) => r[k]!)))
  }

  let cage = 0
  let thermo = 0
  let renban = 0
  for (const c of puzzle.constraints) {
    if (c._tag === "Killer") add("cage", cage++, c.cells)
    else if (c._tag === "Thermometer") add("thermo", thermo++, c.path)
    else if (c._tag === "Renban") add("renban", renban++, c.path)
  }
  return out
}

export interface MarkSubset {
  readonly kind: "pair" | "triple"
  /** Ascending. */
  readonly cells: ReadonlyArray<CellIndex>
  /** Sorted numerically. */
  readonly digits: ReadonlyArray<string>
  /** Every unit holding all the cells, in `houses` order. */
  readonly units: ReadonlyArray<Unit>
}

const byDigit = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true })

/**
 * Naked pairs and triples in the player's centre marks: 2 (3) empty cells in
 * one unit whose centre marks hold only 2 (3) digits between them. A triple
 * that contains a pair is left out: the pair already says it.
 */
export const markSubsets = (puzzle: Puzzle, view: ReadonlyArray<CellView>, units: ReadonlyArray<Unit> = houses(puzzle)): Array<MarkSubset> => {
  const marks = (i: CellIndex): ReadonlyArray<string> | undefined => {
    const c = view[i]
    if (c === undefined || c.value !== null || c.centre.length < 2 || c.centre.length > 3) return undefined
    return c.centre
  }
  const same = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
    a.length === b.length && a.every((d) => b.includes(d))

  const found = new Map<string, { kind: MarkSubset["kind"]; cells: Array<CellIndex>; digits: Array<string>; units: Array<Unit> }>()
  const record = (kind: MarkSubset["kind"], cells: Array<CellIndex>, digits: Set<string>, unit: Unit) => {
    const sorted = [...cells].sort((a, b) => a - b)
    const key = sorted.join(",")
    const hit = found.get(key)
    if (hit) hit.units.push(unit)
    else found.set(key, { kind, cells: sorted, digits: [...digits].sort(byDigit), units: [unit] })
  }

  for (const unit of units) {
    const open = unit.cells.filter((i) => marks(i) !== undefined)
    for (let a = 0; a < open.length; a++) {
      const ma = marks(open[a]!)!
      for (let b = a + 1; b < open.length; b++) {
        const mb = marks(open[b]!)!
        if (ma.length === 2 && same(ma, mb)) {
          record("pair", [open[a]!, open[b]!], new Set(ma), unit)
          continue
        }
        for (let c = b + 1; c < open.length; c++) {
          const mc = marks(open[c]!)!
          const union = new Set([...ma, ...mb, ...mc])
          if (union.size !== 3) continue
          const twos = [ma, mb, mc].filter((m) => m.length === 2)
          const hasPair = twos.some((m, i) => twos.slice(i + 1).some((n) => same(m, n)))
          if (!hasPair) record("triple", [open[a]!, open[b]!, open[c]!], union, unit)
        }
      }
    }
  }
  return [...found.values()].sort((x, y) => x.cells[0]! - y.cells[0]! || x.cells.length - y.cells.length)
}
