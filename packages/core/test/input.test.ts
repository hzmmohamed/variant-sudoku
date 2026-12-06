import { assert, describe, it } from "@effect/vitest"
import type { Puzzle, SolveOp } from "../src"
import { defaultRegions, inverseOps, isSolved, makeClock, opsForDelete, opsForKey, SolveState } from "../src"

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
})
