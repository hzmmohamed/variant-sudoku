/**
 * What the hint panel says (design/hints, rounds 2 and 3). Copy only: the
 * steps themselves come from core's `hintSpots`. A line is a list of runs;
 * `b` runs are bold. The panel speaks like a friend, not an error message.
 */
import { type CellView, type HintSpot, type RuleCoverage, type SharedHint, type SureSpot, unitLabel, visibleEliminations } from "@variant-sudoku/core"

export type Run = string | { readonly b: string }
export type Line = ReadonlyArray<Run>

const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]
const Num = (n: number) => {
  const w = NUM[n] ?? String(n)
  return w[0]!.toUpperCase() + w.slice(1)
}

export const cellLabel = (cell: number, cols: number) => `row ${Math.floor(cell / cols) + 1}, column ${(cell % cols) + 1}`
const list = (xs: ReadonlyArray<string>) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`)
const place = (s: HintSpot) => unitLabel(s.place)

/** Rung 0: the spots. */
export const spotsLine = (n: number): Line =>
  n === 1
    ? ["There’s ", { b: "one place" }, " you can make progress."]
    : ["I see ", { b: `${n} places` }, " where you can make progress. Tap a numbered spot to open it."]

export const nothingLine: Line = [
  "I can’t find a next step with the rules I know. This one may need an idea of the setter’s; the rules text is worth a re-read.",
]

export const solvedLine: Line = ["Every cell is filled and nothing’s wrong. Nicely done."]

/** One line under the spots when hints can't use every rule (from `ruleCoverage`). */
export const coverageLine = (c: RuleCoverage): string | undefined =>
  c.unknown
    ? "This puzzle has rules I can’t read yet, so my hints use the sudoku rules only."
    : !c.complete
      ? "My hints use the sudoku rules here, not every rule on this puzzle."
      : undefined

/** Rung 1 of a mistake: the unit. */
export const mistakeWhereLine = (s: HintSpot): Line => ["Before anything new: something in ", { b: place(s) }, " doesn’t add up."]

/** Rung 2 of a mistake: the cell, never the right digit. */
export const mistakeCellLine = (s: HintSpot, view: ReadonlyArray<CellView>, cols: number): Line => {
  const cell = s.cells[0] ?? 0
  if (s.mistake === "wrong-marks") return ["It’s the centre marks in ", { b: cellLabel(cell, cols) }, ": none of them is the digit that goes there."]
  if (s.mistake === "conflict") {
    const v = view[cell]?.value ?? "?"
    return ["The ", { b: `${v}s` }, " in ", { b: list(s.cells.map((c) => cellLabel(c, cols))) }, " can’t both stay."]
  }
  return ["It’s the ", { b: view[cell]?.value ?? "digit" }, " in ", { b: cellLabel(cell, cols) }, ". It can’t stay, but I won’t tell you what goes there."]
}

const NAMES: Record<string, string> = {
  "already-placed": "already placed",
  "full-house": "full house",
  "hidden-single": "hidden single",
  "naked-single": "naked single",
  pointing: "pointing",
  claiming: "claiming",
  "naked-pair": "naked pair",
  "hidden-pair": "hidden pair",
  "naked-triple": "naked triple",
  "hidden-triple": "hidden triple",
  "naked-quad": "naked quad",
  "hidden-quad": "hidden quad",
  "x-wing": "X-wing",
  swordfish: "swordfish",
  "thermo-bounds": "thermometer bounds",
  "cage-sum": "cage sum",
}
export const techniqueName = (id: string) => NAMES[id] ?? id

/** Rung 2: what to look for, named. */
export const whatLine = (s: HintSpot): Line => {
  const P = place(s)
  const name = { b: techniqueName(s.technique) }
  const digits = s.digits.join(" ")
  const k = s.cells.length
  switch (s.technique) {
    case "already-placed":
      return ["A ", { b: digits }, ` is already placed in ${P}, and you still have it marked there.`]
    case "full-house":
      return [`${cap(P)} has just one empty cell left: a `, name, "."]
    case "hidden-single":
      return [`One digit has only one place left in ${P}: a `, name, "."]
    case "naked-single":
      return [`One cell in ${P} has only one digit left: a `, name, "."]
    case "pointing":
    case "claiming":
      return [`In ${P}, every place for `, { b: digits }, ` lies in one ${s.technique === "pointing" ? "row or column" : "box"}: `, name, "."]
    case "naked-pair":
    case "naked-triple":
    case "naked-quad":
      return [`${Num(k)} cells in ${P} share just `, { b: digits }, ": a ", name, "."]
    case "hidden-pair":
    case "hidden-triple":
    case "hidden-quad":
      return [{ b: list(s.digits) }, ` have only ${NUM[k] ?? k} places in ${P}: a `, name, "."]
    case "x-wing":
    case "swordfish":
      return ["Every ", { b: digits }, ` in some lines sits in the same ${s.technique === "x-wing" ? "two" : "three"} crossing lines: ${s.technique === "x-wing" ? "an" : "a"} `, name, "."]
    case "thermo-bounds":
      return ["The ", { b: "thermometer" }, " rises from its bulb, so some marks on it can’t stay", s.reason ? ` (${s.reason})` : "", "."]
    case "cage-sum":
      return ["Only some sets of digits add up to this ", { b: "cage" }, "’s total", s.reason ? ` (${s.reason})` : "", "."]
    default:
      return [`There’s a step in ${P}: `, name, "."]
  }
}

/** Rung 3: what it proves, in the player's own marks. */
export const showLine = (s: HintSpot, view: ReadonlyArray<CellView>, cols: number): Line => {
  if (s.placements.length > 0) {
    const p = s.placements[0]!
    return ["So ", { b: cellLabel(p.cell, cols) }, " is a ", { b: p.digit }, "."]
  }
  const seen = visibleEliminations(s, view)
  const byCell = new Map<number, Array<string>>()
  for (const e of seen) byCell.set(e.cell, [...(byCell.get(e.cell) ?? []), e.digit])
  const parts: Array<Run> = []
  ;[...byCell].forEach(([cell, ds], i) => {
    if (i > 0) parts.push(i === byCell.size - 1 ? " and " : ", ")
    parts.push({ b: list(ds) }, " out of ", { b: cellLabel(cell, cols) })
  })
  const lead = s.technique.startsWith("naked-")
    ? `So ${list(s.digits)} belong to those ${NUM[s.cells.length] ?? s.cells.length} cells: cross `
    : s.technique.startsWith("hidden-")
      ? `So those cells hold only ${list(s.digits)}: cross `
      : "So cross "
  return [lead, ...parts, "."]
}


const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1)

// ---------------------------------------------------------------------------
// The sure cell (design/sure-cell 1A 3A): never its digit, counted in steps, never minutes.

const cells = (n: number) => `${n} cell${n === 1 ? "" : "s"}`

/** The count under the spots (3A), on asking only. */
export const reachLine = (reach: NonNullable<SharedHint["reach"]>): Line =>
  reach.near > 0
    ? [{ b: cells(reach.near) }, ` ${reach.near === 1 ? "is" : "are"} one step from your board. Tap “Which cell is next?” to see one.`]
    : ["Your nearest sure cell is ", { b: `${reach.nearest} steps away` }, ". Tap “Which cell is next?” to see it."]

/** The cell rung: which cell, how far, and how many follow. */
export const sureCellLine = (s: SureSpot, first: boolean, cols: number): Line => {
  const where = { b: cap(cellLabel(s.cell, cols)) }
  const which = first ? " is the next cell you can be sure of" : " is another cell you can be sure of"
  const more = s.follows === 1 ? "1 more cell follows from it" : `${s.follows} more cells follow from it`
  if (s.depth <= 1) return [where, `${which}. It’s one step from your board${s.follows > 0 ? `, and ${more}` : ""}.`]
  return [where, `${which}, but it’s `, { b: `${s.depth} steps away` }, `: some marks need crossing out first.${s.follows > 0 ? ` ${more}.` : ""}`]
}

/** Under the cell when hints can't use every rule: the real next cell may be closer, never further. */
export const sureCoverageLine = (c: RuleCoverage): string | undefined =>
  c.unknown
    ? "This puzzle has rules I can’t read, so I use the sudoku rules only. The real next cell may be closer."
    : !c.complete
      ? "I use the sudoku rules here, not every rule on this puzzle, so the real next cell may be closer."
      : undefined

export const noCellLine: Line = [
  "I can’t find a cell I’m sure of with the rules I know. This one may need an idea of the setter’s; the rules text is worth a re-read.",
]

/** Plain text of a line, for screen readers and snapshots. */
export const plain = (line: Line) => line.map((r) => (typeof r === "string" ? r : r.b)).join("")
