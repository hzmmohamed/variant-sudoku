/**
 * "What's that?" explainers (design/hints 6A): one scripted example per
 * technique on a mini board. Each technique is just data here; the sheet
 * (ExplainerSheet.tsx) plays any of them. Examples are synthetic.
 *
 * An example is a small grid (one box, or one row) given as strings, one per
 * row: "." an empty cell, a digit a given, "[268]" centre marks. `construct`
 * is the cells to ring, `eliminate` what gets struck, `place` a digit it proves.
 */
export interface Explainer {
  readonly title: string
  /** One or two sentences: the construct and why it works. */
  readonly body: string
  readonly example: {
    readonly rows: ReadonlyArray<string>
    readonly construct: ReadonlyArray<number>
    readonly eliminate?: ReadonlyArray<{ readonly cell: number; readonly digit: string }>
    readonly place?: { readonly cell: number; readonly digit: string }
  }
  /** What each press of Play shows, in order: spot it, then what it proves. */
  readonly steps: readonly [string, string]
}

export const EXPLAINERS: Readonly<Record<string, Explainer>> = {
  "naked-pair": {
    title: "Naked pair",
    body: "Two cells in one box, row or column that can only hold the same two digits. Those two digits must go in those two cells, so they leave every other cell of the group.",
    example: {
      rows: ["[28] . [28]", "[2589] 4 [589]", "7 1 3"],
      construct: [0, 2],
      eliminate: [
        { cell: 3, digit: "2" },
        { cell: 3, digit: "8" },
        { cell: 5, digit: "8" },
      ],
    },
    steps: ["These two cells hold only 2 and 8.", "So 2 and 8 can’t go anywhere else in the box."],
  },
  "naked-triple": {
    title: "Naked triple",
    body: "Three cells in one box, row or column that hold only three digits between them. Those digits must go in those cells, so they leave every other cell of the group.",
    example: {
      rows: ["[268] . [68]", "[2569] . 4", ". [26] 7"],
      construct: [0, 2, 7],
      eliminate: [
        { cell: 3, digit: "2" },
        { cell: 3, digit: "6" },
      ],
    },
    steps: ["Three cells share just 2, 6 and 8.", "So 2 and 6 leave the other cell."],
  },
  "hidden-single": {
    title: "Hidden single",
    body: "A digit with only one place left in a box, row or column. Every group needs each digit once, so it goes there, whatever else that cell could hold.",
    example: {
      rows: ["[35] 1 [356]", "2 [35] 4", "8 7 9"],
      construct: [2],
      place: { cell: 2, digit: "6" },
    },
    steps: ["Where can the 6 go in this box?", "Only one cell has it: the 6 goes there."],
  },
}

export interface ExampleCell {
  readonly value: string | null
  readonly centre: ReadonlyArray<string>
}

/** Parse an example's rows into cells, row-major. */
export const parseExample = (rows: ReadonlyArray<string>): { cells: Array<ExampleCell>; rows: number; cols: number } => {
  const grid = rows.map((r) =>
    r
      .trim()
      .split(/\s+/)
      .map((tok): ExampleCell => (tok === "." ? { value: null, centre: [] } : tok.startsWith("[") ? { value: null, centre: [...tok.slice(1, -1)] } : { value: tok, centre: [] })),
  )
  return { cells: grid.flat(), rows: grid.length, cols: grid[0]?.length ?? 0 }
}
