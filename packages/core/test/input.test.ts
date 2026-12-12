import { assert, describe, it } from "@effect/vitest"
import type { Puzzle, SolveOp } from "../src"
import { defaultRegions, inverseOps, isLetter, isSolved, letterKeys, makeClock, opsForDelete, opsForKey, opsForResolveLetter, SolveState } from "../src"

const puzzle: Puzzle = {
  rows: 9,
  cols: 9,
  meta: { source: "f-puzzles" },
  givens: [{ cell: 0, digit: "5" }],
  regions: defaultRegions(9, 9),
  constraints: [],
  drawing: [],
}

const session = () => {
  const s = new SolveState(puzzle)
  const clock = makeClock("me", () => 1)
  const run = (ops: ReadonlyArray<SolveOp>) => {
    for (const op of ops) s.apply({ stamp: clock.next(), op })
  }
  return { s, run }
}

describe("opsForKey", () => {
  it("writes a digit, skipping givens, and clears when all already show it", () => {
    const { s, run } = session()
    run(opsForKey(s.view(), [0, 1, 2], "digit", "4"))
    assert.deepStrictEqual([s.cell(0).value, s.cell(1).value, s.cell(2).value], ["5", "4", "4"])
    run(opsForKey(s.view(), [1, 2], "digit", "4"))
    assert.deepStrictEqual([s.cell(1).value, s.cell(2).value], [null, null])
  })

  it("toggles marks on when any cell lacks them, off when all have them", () => {
    const { s, run } = session()
    run(opsForKey(s.view(), [3], "corner", "2"))
    run(opsForKey(s.view(), [3, 4], "corner", "2"))
    assert.deepStrictEqual([s.cell(3).corner, s.cell(4).corner], [["2"], ["2"]])
    run(opsForKey(s.view(), [3, 4], "corner", "2"))
    assert.deepStrictEqual([s.cell(3).corner, s.cell(4).corner], [[], []])
  })

  it("does not mark cells that hold a digit", () => {
    const { s, run } = session()
    run(opsForKey(s.view(), [5], "digit", "9"))
    assert.deepStrictEqual(opsForKey(s.view(), [5], "centre", "1"), [])
  })
})

describe("undo via inverseOps", () => {
  it("restores values, marks and colours exactly", () => {
    const { s, run } = session()
    run(opsForKey(s.view(), [10], "centre", "1"))
    run(opsForKey(s.view(), [10], "centre", "3"))
    run(opsForKey(s.view(), [10, 11], "colour", "4"))
    const before = s.view()
    const ops = [
      ...opsForDelete(s.view(), [10], "centre"),
      ...opsForKey(s.view(), [10, 11], "colour", "4"),
      ...opsForKey(s.view(), [12], "digit", "7"),
    ]
    run(ops)
    assert.notDeepEqual(s.view(), before)
    run(inverseOps(before, ops))
    assert.deepStrictEqual(s.view(), before)
  })
})

describe("isSolved", () => {
  it("checks against the solution when present, otherwise fullness", () => {
    const cell = (value: string | null) => ({ value, given: false, corner: [], centre: [], colours: [] })
    assert.isTrue(isSolved([cell("1"), cell("2")], "12"))
    assert.isFalse(isSolved([cell("1"), cell("3")], "12"))
    assert.isTrue(isSolved([cell("1"), cell("3")]))
    assert.isFalse(isSolved([cell("1"), cell(null)]))
  })

  it("never counts a letter placeholder as solved", () => {
    const cell = (value: string | null) => ({ value, given: false, corner: [], centre: [], colours: [] })
    assert.isFalse(isSolved([cell("1"), cell("A")]))
  })
})

describe("letter placeholders", () => {
  it("offers one letter per digit of the grid", () => {
    assert.deepStrictEqual(letterKeys(9), ["A", "B", "C", "D", "E", "F", "G", "H", "I"])
    assert.deepStrictEqual(letterKeys(6), ["A", "B", "C", "D", "E", "F"])
    assert.isTrue(isLetter("C"))
    assert.isFalse(isLetter("3"))
  })

  it("letters go in as values only, never as corner or centre marks", () => {
    const { s, run } = session()
    run(opsForKey(s.view(), [1, 2], "digit", "A"))
    assert.deepStrictEqual([s.cell(1).value, s.cell(2).value], ["A", "A"])
    assert.deepStrictEqual(opsForKey(s.view(), [3], "centre", "A"), [])
    assert.deepStrictEqual(opsForKey(s.view(), [3], "corner", "B"), [])
    run(opsForKey(s.view(), [3], "centre", "4"))
    assert.deepStrictEqual(s.view()[3]!.centre, ["4"])
  })

  it("resolving a letter turns every A, digit or mark, into the digit, as one undoable step", () => {
    const { s, run } = session()
    run(opsForKey(s.view(), [1, 2], "digit", "A"))
    run(opsForKey(s.view(), [3], "digit", "B"))
    // Letter marks can no longer be typed, but marks written before letters
    // became values-only (or by an older client) still resolve.
    run([{ _tag: "SetMark", cells: [4, 5], mode: "centre", digit: "A", on: true }])
    run(opsForKey(s.view(), [5], "centre", "4"))
    run([{ _tag: "SetMark", cells: [6], mode: "corner", digit: "A", on: true }])
    const before = s.view()
    const ops = opsForResolveLetter(before, "A", "4")
    run(ops)
    const v = s.view()
    assert.deepStrictEqual([v[1]!.value, v[2]!.value, v[3]!.value], ["4", "4", "B"])
    assert.deepStrictEqual([v[4]!.centre, v[5]!.centre, v[6]!.corner], [["4"], ["4"], ["4"]])
    run(inverseOps(before, ops))
    assert.deepStrictEqual(s.view(), before)
  })

  it("resolving a letter nobody wrote does nothing", () => {
    const { s } = session()
    assert.deepStrictEqual(opsForResolveLetter(s.view(), "C", "7"), [])
  })
})
