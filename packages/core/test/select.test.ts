import { assert, describe, it } from "@effect/vitest"
import type { Puzzle, SolveOp } from "../src"
import { cellsWithDigit, defaultRegions, makeClock, smartSelect, SolveState } from "../src"

// Synthetic 4×4 grid: cell 0 holds a given 1.
const puzzle: Puzzle = {
  rows: 4,
  cols: 4,
  meta: { source: "f-puzzles" },
  givens: [{ cell: 0, digit: "1" }],
  regions: defaultRegions(4, 4),
  constraints: [],
  drawing: [],
}

const board = (ops: ReadonlyArray<SolveOp>) => {
  const s = new SolveState(puzzle)
  const clock = makeClock("me", () => 1)
  for (const op of ops) s.apply({ stamp: clock.next(), op })
  return s.view()
}

const value = (cells: Array<number>, digit: string): SolveOp => ({ _tag: "SetValue", cells, digit })
const mark = (cells: Array<number>, mode: "corner" | "centre", digit: string): SolveOp => ({ _tag: "SetMark", cells, mode, digit, on: true })
const colour = (cells: Array<number>, c: number): SolveOp => ({ _tag: "SetColour", cells, colour: c, on: true })

describe("smartSelect: digits", () => {
  it("a given selects every cell showing that digit, given or entered", () => {
    const view = board([value([5, 10], "1"), value([6], "2")])
    const r = smartSelect(view, 0, "digit")
    assert.deepStrictEqual(r.match, { kind: "digit", digit: "1" })
    assert.deepStrictEqual(r.cells, [0, 5, 10])
  })

  it("an entered digit matches the given too", () => {
    const view = board([value([5, 10], "1")])
    assert.deepStrictEqual(smartSelect(view, 10, "digit").cells, [0, 5, 10])
  })

  it("matches what cellsWithDigit (the digit-key long-press) finds", () => {
    const view = board([value([5, 10], "1")])
    assert.deepStrictEqual(smartSelect(view, 5, "digit").cells, cellsWithDigit(view, "1"))
  })

  it("a digit beats the cell's colour outside the colour tool", () => {
    const view = board([value([5], "1"), colour([5, 7], 2)])
    assert.deepStrictEqual(smartSelect(view, 5, "digit").match.kind, "digit")
    assert.deepStrictEqual(smartSelect(view, 5, "centre").match.kind, "digit")
    assert.deepStrictEqual(smartSelect(view, 5, "corner").match.kind, "digit")
  })
})

describe("smartSelect: marks", () => {
  it("centre marks select empty cells with exactly the same set", () => {
    const view = board([
      mark([1, 2, 3], "centre", "3"),
      mark([1, 2, 3], "centre", "7"),
      mark([3], "centre", "5"), // 357: not the same pair
      mark([4], "centre", "3"), // 3 alone: not the same pair
    ])
    const r = smartSelect(view, 1, "digit")
    assert.deepStrictEqual(r.match, { kind: "centre", digits: ["3", "7"] })
    assert.deepStrictEqual(r.cells, [1, 2])
  })

  it("a single candidate selects cells with exactly that one candidate", () => {
    const view = board([mark([4, 9], "centre", "3"), mark([9], "centre", "4"), mark([12], "centre", "3")])
    assert.deepStrictEqual(smartSelect(view, 4, "digit").cells, [4, 12])
  })

  it("corner marks match the same way", () => {
    const view = board([mark([1, 6], "corner", "2"), mark([1, 6, 7], "corner", "4"), mark([8], "corner", "2")])
    const r = smartSelect(view, 6, "digit")
    assert.deepStrictEqual(r.match, { kind: "corner", digits: ["2", "4"] })
    assert.deepStrictEqual(r.cells, [1, 6])
  })

  it("the current mark tool's marks come first when a cell has both kinds", () => {
    const view = board([mark([1, 2], "centre", "5"), mark([1, 3], "corner", "9")])
    assert.deepStrictEqual(smartSelect(view, 1, "digit").cells, [1, 2])
    assert.deepStrictEqual(smartSelect(view, 1, "centre").cells, [1, 2])
    assert.deepStrictEqual(smartSelect(view, 1, "corner").cells, [1, 3])
  })

  it("marks hidden under a digit never count, on either side", () => {
    // Cell 2 has the pair 37 hidden under a 4; cell 1 is a real 37 pair.
    const view = board([mark([1, 2], "centre", "3"), mark([1, 2], "centre", "7"), value([2], "4")])
    assert.deepStrictEqual(smartSelect(view, 1, "centre").cells, [1])
    assert.deepStrictEqual(smartSelect(view, 2, "centre").match, { kind: "digit", digit: "4" })
  })

  it("marks beat colours outside the colour tool", () => {
    const view = board([mark([1], "centre", "6"), colour([1, 2], 0)])
    assert.deepStrictEqual(smartSelect(view, 1, "digit").match.kind, "centre")
  })
})

describe("smartSelect: colours", () => {
  it("in the colour tool, colour beats the digit", () => {
    const view = board([value([5], "1"), colour([5, 7], 2)])
    const r = smartSelect(view, 5, "colour")
    assert.deepStrictEqual(r.match, { kind: "colour", colours: [2] })
    assert.deepStrictEqual(r.cells, [5, 7])
  })

  it("a plain colour also finds split cells that hold it", () => {
    const view = board([colour([1, 2], 3), colour([2, 4], 6)])
    assert.deepStrictEqual(smartSelect(view, 1, "colour").cells, [1, 2])
  })

  it("a split cell selects cells holding all of its colours", () => {
    const view = board([colour([1, 2, 3], 3), colour([2, 3, 4], 6), colour([3], 1)])
    const r = smartSelect(view, 2, "colour")
    assert.deepStrictEqual(r.match, { kind: "colour", colours: [3, 6] })
    assert.deepStrictEqual(r.cells, [2, 3])
  })

  it("colour is the last resort outside the colour tool", () => {
    const view = board([colour([1, 9], 4)])
    assert.deepStrictEqual(smartSelect(view, 1, "digit").cells, [1, 9])
  })

  it("in the colour tool, an uncoloured cell falls back to its digit, then its marks", () => {
    const view = board([value([5], "1"), mark([6, 7], "corner", "8")])
    assert.deepStrictEqual(smartSelect(view, 5, "colour").cells, [0, 5])
    assert.deepStrictEqual(smartSelect(view, 6, "colour").cells, [6, 7])
  })
})

describe("smartSelect: empty", () => {
  it("a cell with nothing in it selects just itself", () => {
    const view = board([value([5], "1"), colour([6], 0)])
    for (const mode of ["digit", "corner", "centre", "colour"] as const) {
      const r = smartSelect(view, 3, mode)
      assert.deepStrictEqual(r, { match: { kind: "none" }, cells: [3] })
    }
  })

  it("cleared colours and marks count as nothing", () => {
    const view = board([
      colour([3], 0),
      { _tag: "ClearColours", cells: [3] },
      mark([3], "centre", "2"),
      { _tag: "ClearMarks", cells: [3], mode: "centre" },
    ])
    assert.deepStrictEqual(smartSelect(view, 3, "colour").cells, [3])
  })

  it("a cell outside the grid selects nothing", () => {
    assert.deepStrictEqual(smartSelect(board([]), 99, "digit").cells, [])
  })
})
