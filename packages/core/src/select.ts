/**
 * Smart selection: what a long-press on a cell selects (design/long-press/decision.md).
 *
 * The pressed cell's most visible content picks the match, and the current
 * tool decides which content counts first:
 * - Colour tool: the cell's colours, then its digit, centre marks, corner marks.
 * - Any other tool: its digit, then its marks (the current tool's kind of
 *   mark first), then its colours.
 *
 * How each kind matches:
 * - digit: every cell showing that digit, given or entered alike.
 * - marks: every empty cell with exactly the same set of that kind of mark,
 *   so pressing a 37 pair finds the other 37 pairs. Marks under a digit are
 *   hidden, so they never count.
 * - colours: every cell holding all of the pressed cell's colours. A plain
 *   red cell finds split red/blue cells too, because they are red as well.
 * A cell with nothing in it selects just itself.
 */
import type { CellView } from "./board"
import type { InputMode } from "./input"
import type { CellIndex } from "./puzzle"

export type SmartMatch =
  | { readonly kind: "digit"; readonly digit: string }
  | { readonly kind: "centre" | "corner"; readonly digits: ReadonlyArray<string> }
  | { readonly kind: "colour"; readonly colours: ReadonlyArray<number> }
  | { readonly kind: "none" }

export interface SmartSelection {
  /** What the pressed cell matched on. */
  readonly match: SmartMatch
  /** The cells to select, row-major; always includes the pressed cell. */
  readonly cells: ReadonlyArray<CellIndex>
}

type Kind = Exclude<SmartMatch["kind"], "none">

const ORDER: Record<InputMode, ReadonlyArray<Kind>> = {
  digit: ["digit", "centre", "corner", "colour"],
  centre: ["digit", "centre", "corner", "colour"],
  corner: ["digit", "corner", "centre", "colour"],
  colour: ["colour", "digit", "centre", "corner"],
}

const sameSet = <A>(a: ReadonlyArray<A>, b: ReadonlyArray<A>) => a.length === b.length && a.every((x) => b.includes(x))

/** Every cell showing `digit` (the digit-key long-press uses this too). */
export const cellsWithDigit = (view: ReadonlyArray<CellView>, digit: string): Array<CellIndex> =>
  view.flatMap((c, i) => (c.value === digit ? [i] : []))

const matchOf = (c: CellView, kind: Kind): SmartMatch | undefined => {
  switch (kind) {
    case "digit":
      return c.value === null ? undefined : { kind, digit: c.value }
    case "centre":
    case "corner":
      return c.value !== null || c[kind].length === 0 ? undefined : { kind, digits: c[kind] }
    case "colour":
      return c.colours.length === 0 ? undefined : { kind, colours: c.colours }
  }
}

const matches = (c: CellView, m: SmartMatch): boolean => {
  switch (m.kind) {
    case "digit":
      return c.value === m.digit
    case "centre":
    case "corner":
      return c.value === null && sameSet(c[m.kind], m.digits)
    case "colour":
      return m.colours.every((k) => c.colours.includes(k))
    case "none":
      return false
  }
}

export const smartSelect = (view: ReadonlyArray<CellView>, cell: CellIndex, mode: InputMode): SmartSelection => {
  const pressed = view[cell]
  if (pressed === undefined) return { match: { kind: "none" }, cells: [] }
  for (const kind of ORDER[mode]) {
    const match = matchOf(pressed, kind)
    if (match) return { match, cells: view.flatMap((c, i) => (matches(c, match) ? [i] : [])) }
  }
  return { match: { kind: "none" }, cells: [cell] }
}
