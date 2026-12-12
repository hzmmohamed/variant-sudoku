/**
 * "What's that?" explainers (design/hints 6A): one per technique the engine
 * finds, each pure data. The sheet (app: hint/ExplainerSheet.tsx) plays the
 * worked example (Play: the construct, then what it proves) and offers a
 * practice board (Try one) on a different example.
 *
 * Examples use the `practice.ts` format. Their answers are not written here:
 * the engine works them out (`exampleAnswer`), and `explainers.test.ts`
 * checks every example has one and that every technique has an explainer.
 *
 * Examples are synthetic: invented for this file, never a real puzzle's grid.
 */
import { houses } from "./hints"
import { type Example, examplePuzzle } from "./practice"
import type { CellIndex } from "./puzzle"
import type { TechniqueId } from "./techniques"

export interface ExplainerExample extends Example {
  /** The technique's construct, in window cells: ringed on Play's first step. */
  readonly construct: ReadonlyArray<CellIndex>
  /** Houses of the construct's first cell that Play's first step tints, when its copy points at them. */
  readonly look?: ReadonlyArray<"row" | "column" | "box">
}

/** The cells Play's first step tints: the `look` houses of the construct's first cell, less that cell. */
export const exampleLook = (example: ExplainerExample): Array<CellIndex> => {
  const cell = example.construct[0]
  if (!example.look || cell === undefined) return []
  const kinds = new Set<string>(example.look.map((k) => (k === "box" ? "region" : k)))
  const out = new Set<CellIndex>()
  for (const u of houses(examplePuzzle(example).puzzle)) if (kinds.has(u.kind) && u.cells.includes(cell)) for (const c of u.cells) out.add(c)
  out.delete(cell)
  return [...out].sort((a, b) => a - b)
}

export interface Explainer {
  readonly title: string
  /** One or two sentences: the construct and why it works. */
  readonly body: string
  /** The worked example Play steps through. */
  readonly example: ExplainerExample
  /** What each press of Play says, in order: spot it, then what it proves. */
  readonly steps: readonly [string, string]
  /** The practice board. */
  readonly tryOne: ExplainerExample & {
    /** What to tap. */
    readonly prompt: string
    /** A nudge after a wrong tap: what to look for, never the answer. */
    readonly nudge: string
  }
}

export const EXPLAINERS: Readonly<Record<TechniqueId, Explainer>> = {
  "already-placed": {
    title: "Already placed",
    body: "A digit appears once in every row, column and box. Once it’s placed, any mark of that digit in the cells it sees can go.",
    example: { rows: ["[25] [13] .", "[36] 5 [89]", "[17] . [58]"], construct: [4] },
    steps: ["There’s a 5 in this box already.", "So the 5s marked elsewhere in the box can go."],
    tryOne: {
      rows: ["[39] [15] 8 [45] . 5 [57] [25] [19]"],
      construct: [5],
      prompt: "Tap each mark that can’t stay in this row.",
      nudge: "That one can stay. Look for a digit that’s already written in the row.",
    },
  },
  "full-house": {
    title: "Full house",
    body: "A row, column or box with only one empty cell left. Eight digits are there already, so the cell takes the one that’s missing.",
    example: { rows: ["1 2 3", "4 . 6", "7 8 9"], construct: [4], look: ["box"] },
    steps: ["This box has one empty cell.", "Only 5 is missing, so the 5 goes there."],
    tryOne: {
      rows: ["1 . 3 4 5 . 7 8 9", "4 5 6 7 8 9 1 . 3", "7 . 9 . 2 3 4 5 6"],
      construct: [16],
      prompt: "Tap the cell that’s the last one empty in its row, column or box.",
      nudge: "Not that one. Find a row, column or box with just one empty cell.",
    },
  },
  "hidden-single": {
    title: "Hidden single",
    body: "A digit with only one place left in a box, row or column. Every group needs each digit once, so it goes there, whatever else that cell could hold.",
    example: { rows: ["[35] 1 [356]", "2 [35] 4", "8 7 9"], construct: [2], look: ["box"] },
    steps: ["Where can the 6 go in this box?", "Only one cell has it: the 6 goes there."],
    tryOne: {
      rows: ["[25] 7 [258] 9 [25] 1 3 6 4"],
      construct: [2],
      prompt: "Which digit has only one place in this row? Tap that cell.",
      nudge: "Not there. Go through the missing digits: which one fits only one cell?",
    },
  },
  "naked-single": {
    title: "Naked single",
    body: "A cell whose row, column and box already hold eight different digits. Only one digit is left for it.",
    example: { rows: [". . . 2 3 . 4 5 9", "1 . . . . . . . .", "6 . . . . . . . .", "7 . . . . . . . ."], construct: [0], look: ["row", "column", "box"] },
    steps: ["Look at this cell’s row, column and box.", "They hold every digit but 8, so it’s an 8."],
    tryOne: {
      rows: ["5 . 1 . . 7 . 2 .", ". . . 3 8 . . . .", ". . . . . 9 . . .", ". . . . 4 . . . ."],
      construct: [4],
      prompt: "Tap the cell in the top row with only one digit left.",
      nudge: "That cell still has more than one choice. Count what its row, column and box hold.",
    },
  },
  pointing: {
    title: "Pointing",
    body: "Inside a box, every place for a digit lies in one row (or column). The box’s digit must be in that line, so the rest of the line can’t have it.",
    example: {
      rows: ["[148] [14] 9 [47] . [34] . [46] .", "2 [58] 3 . . . . . .", "[58] 6 7 . . . . . ."],
      construct: [0, 1],
    },
    steps: ["In the first box, the 4 can only go in the top row.", "So the rest of that row can’t have a 4."],
    tryOne: {
      rows: [". . . 5 [19] 8 . . .", ". . . [129] 3 6 . . .", "[67] [37] . [279] [27] 4 [17] . [78]"],
      construct: [21, 22],
      prompt: "In the middle box, one digit fits only the bottom row. Tap the marks of it that go.",
      nudge: "That mark can stay. Which digit is stuck in one row of the middle box?",
    },
  },
  claiming: {
    title: "Claiming",
    body: "Inside a row (or column), every place for a digit lies in one box. The row’s digit must be in that box, so the rest of the box can’t have it.",
    example: {
      rows: ["[37] 1 [389] 2 [58] 6 [58] 4 [79]", "[24] [35] . . . . . . .", "[68] . [39] . . . . . ."],
      construct: [0, 2],
    },
    steps: ["In the top row, the 3 can only go in the first box.", "So the rest of that box can’t have a 3."],
    tryOne: {
      rows: [". . . . . . [39] [489] [26]", "[459] 2 [56] 7 3 [469] [48] 1 [589]", ". . . . . . [38] . [78]"],
      construct: [15, 17],
      prompt: "In the middle row, one digit fits only the right-hand box. Tap the marks of it that go.",
      nudge: "That mark can stay. Which digit of the middle row sits only in one box?",
    },
  },
  "naked-pair": {
    title: "Naked pair",
    body: "Two cells in one box, row or column that can only hold the same two digits. Those two digits must go in those two cells, so they leave every other cell of the group.",
    example: { rows: ["[28] . [28]", "[2589] 4 [589]", "7 1 3"], construct: [0, 2] },
    steps: ["These two cells hold only 2 and 8.", "So 2 and 8 can’t go anywhere else in the box."],
    tryOne: {
      rows: ["[37] 5 [1379] [37] 8 [139] 2 6 [149]"],
      construct: [0, 3],
      prompt: "Find the pair, then tap each mark it rules out.",
      nudge: "That mark can stay. Look for two cells with the same two marks.",
    },
  },
  "hidden-pair": {
    title: "Hidden pair",
    body: "Two digits with only the same two places in a box, row or column. Those cells must hold those two digits, so their other marks can go.",
    example: { rows: ["[1257] 3 [269]", "[2569] 8 [1567]", "4 [25] [69]"], construct: [0, 5] },
    steps: ["1 and 7 fit only these two cells in the box.", "So those cells hold 1 and 7: their other marks go."],
    tryOne: {
      rows: ["[349] 1 [2358] 6 [2349] 7 [258] [358] [23]"],
      construct: [0, 4],
      prompt: "Two digits share the same two cells. Tap the other marks in those cells.",
      nudge: "That mark can stay. Which two digits appear in exactly the same two cells?",
    },
  },
  "naked-triple": {
    title: "Naked triple",
    body: "Three cells in one box, row or column that hold only three digits between them. Those digits must go in those cells, so they leave every other cell of the group.",
    example: { rows: ["[268] . [68]", "[2569] . 4", ". [26] 7"], construct: [0, 2, 7] },
    steps: ["Three cells share just 2, 6 and 8.", "So 2 and 6 leave the other cell."],
    tryOne: {
      rows: ["[15] 3 [19] 7 [1456] [59] 2 8 [469]"],
      construct: [0, 2, 5],
      prompt: "Find three cells with three digits between them, then tap the marks they rule out.",
      nudge: "That mark can stay. Look for three cells that use only three digits.",
    },
  },
  "hidden-triple": {
    title: "Hidden triple",
    body: "Three digits with only three places between them in a box, row or column. Those cells must hold those digits, so their other marks can go.",
    example: { rows: ["[1258] [137] [259] 4 [1367] [1589] [369] [37] [1679]"], construct: [0, 2, 5] },
    steps: ["2, 5 and 8 fit only these three cells.", "So those cells hold 2, 5 and 8: their other marks go."],
    tryOne: {
      rows: ["[1369] 4 [127]", "[39] [127] 8", "5 [27] [1269]"],
      construct: [0, 3, 8],
      prompt: "Three digits share three cells. Tap the other marks in those cells.",
      nudge: "That mark can stay. Which three digits fit only three cells?",
    },
  },
  "naked-quad": {
    title: "Naked quad",
    body: "Four cells in one box, row or column that hold only four digits between them. Those digits must go in those cells, so they leave the rest of the group.",
    example: { rows: ["[15] [49] [2457] [145] 3 [19] [1789] [28] 6"], construct: [0, 1, 3, 5] },
    steps: ["Four cells share just 1, 4, 5 and 9.", "So 1, 4, 5 and 9 leave the other cells."],
    tryOne: {
      rows: ["[23] 5 [78]", "9 [237] [2468]", "1 [3467] [28]"],
      construct: [0, 2, 4, 8],
      prompt: "Find four cells with four digits between them, then tap the marks they rule out.",
      nudge: "That mark can stay. Look for four cells that use only four digits.",
    },
  },
  "hidden-quad": {
    title: "Hidden quad",
    body: "Four digits with only four places between them in a box, row or column. Those cells must hold those digits, so their other marks can go.",
    example: { rows: ["[1268] [137] [249] [179] [4689] [139] [368] [37] 5"], construct: [0, 2, 4, 6] },
    steps: ["2, 4, 6 and 8 fit only these four cells.", "So those cells hold 2, 4, 6 and 8: their other marks go."],
    tryOne: {
      rows: ["[136] [26] [359]", "[78] 4 [267]", "[1578] [68] [39]"],
      construct: [0, 2, 6, 8],
      prompt: "Four digits share four cells. Tap the other marks in those cells.",
      nudge: "That mark can stay. Which four digits fit only four cells?",
    },
  },
  "x-wing": {
    title: "X-wing",
    body: "In two rows, a digit fits only the same two columns. Each column gets one of them, so the rest of both columns can’t have it (and the same with rows and columns swapped).",
    example: {
      rows: ["3 [56] 1 [48] 2 [48] 9 [56] 7", "[26] [57] . . . . . [15] .", "8 [59] 4 [17] 3 [17] 2 [59] 6"],
      construct: [1, 7, 19, 25],
    },
    steps: ["In the top and bottom rows, the 5 fits only these two columns.", "Each column takes one, so the rest of both columns can’t have a 5."],
    tryOne: {
      rows: ["6 1 [38] 7 [29] [34] [28] 5 [49]", ". . [35] . . [13] . . .", ". . [39] . . [38] . . .", "2 4 [37] 8 1 [36] 9 [67] 5"],
      construct: [2, 5, 29, 32],
      prompt: "Two rows hold one digit in the same two columns. Tap the marks of it that go.",
      nudge: "That mark can stay. Look at the top and bottom rows: which digit fits only two columns in both?",
    },
  },
  swordfish: {
    title: "Swordfish",
    body: "In three rows, a digit fits only the same three columns. Those columns each get one of them, so the rest of the three columns can’t have it.",
    example: {
      rows: ["[47] 2 9 [48] [17] 6 [18] 3 5", "[578] [48] . . [479] . . . [17]", "6 1 3 5 [78] 2 [89] 4 [79]", "[47] 5 2 6 3 1 [48] 9 [78]"],
      construct: [0, 4, 22, 26, 27, 35],
    },
    steps: ["In three rows, the 7 fits only the first, middle and last columns.", "Each of those columns takes one, so the 7s left in them go."],
    tryOne: {
      rows: ["7 1 [56] 4 [36] [25] 9 8 [23]", "[39] 2 [59] 8 [35] 7 1 6 4", "[36] . . . [239] . . [25] [357]", "[35] 9 [25] 6 1 4 8 7 [23]"],
      construct: [4, 8, 9, 13, 27, 35],
      prompt: "Three rows hold one digit in the same three columns. Tap the marks of it that go.",
      nudge: "That mark can stay. Which digit fits only three columns across three rows?",
    },
  },
  "thermo-bounds": {
    title: "Thermometer bounds",
    body: "Digits rise from the bulb to the tip. So each cell is at least one more than the cell before it, and at least one less than the cell after it.",
    example: { rows: ["[2789] [3489] [1459]"], thermo: [0, 1, 2], construct: [0, 1, 2] },
    steps: ["The digits rise from the bulb on the left.", "So the bulb can’t be 8 or 9, the middle can’t be 9, and the tip can’t be 1."],
    tryOne: {
      rows: ["[1356] [1247] [2368] [3479]"],
      thermo: [0, 1, 2, 3],
      construct: [0, 1, 2, 3],
      prompt: "Tap each mark too low for its place on the thermometer.",
      nudge: "That mark can stay. Each cell must be bigger than the smallest choice before it.",
    },
  },
  "cage-sum": {
    title: "Cage sum",
    body: "The digits in a cage are different and add up to its total. Often only a few sets of digits can, and every other mark in the cage goes.",
    example: { rows: ["[1234] [123] ."], cage: { cells: [0, 1], sum: 4 }, construct: [0, 1] },
    steps: ["Two different digits that add up to 4: only 1 and 3.", "So the 2s and the 4 leave the cage."],
    tryOne: {
      rows: ["[5689] [6789] [689]"],
      cage: { cells: [0, 1, 2], sum: 23 },
      construct: [0, 1, 2],
      prompt: "Which three different digits add up to 23? Tap the marks that can’t be part of it.",
      nudge: "That digit can be part of 23. Try the biggest digits first.",
    },
  },
}

/** The explainer for a technique id, if there is one. */
export const explainerFor = (technique: string): Explainer | undefined => (EXPLAINERS as Readonly<Record<string, Explainer>>)[technique]
