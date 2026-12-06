import { assert, describe, it } from "@effect/vitest"
import type { Puzzle, SolveEvent } from "../src"
import { defaultRegions, solveArc } from "../src"

const puzzle: Puzzle = {
  rows: 4, cols: 4, meta: { source: "f-puzzles" }, givens: [{ cell: 0, digit: "1" }],
  regions: defaultRegions(4, 4), constraints: [], drawing: [],
}

const at = (ms: number, actor: string, cell: number, digit: string | null): SolveEvent => ({
  stamp: { t: `${String(ms).padStart(13, "0")}.0000`, actor },
  op: { _tag: "SetValue", cells: [cell], digit },
})

describe("solveArc", () => {
  it("finds a stuck stretch followed by a breakthrough, and squeezes pauses", () => {
    const s = 1000
    const events = [
      at(10 * s, "a", 1, "2"), at(20 * s, "b", 2, "3"), at(30 * s, "a", 3, "4"),
      // stuck for 5 minutes of solving
      at(330 * s, "b", 4, "3"), at(340 * s, "b", 5, "4"), at(350 * s, "a", 6, "1"), at(360 * s, "a", 7, "2"),
      // app closed overnight, then one more digit
      at(90_000 * s, "a", 8, "4"),
      // a correction doesn't count as a placement
      at(90_010 * s, "a", 8, null),
    ]
    const arc = solveArc(puzzle, events)
    assert.strictEqual(arc.toFill, 15)
    assert.deepStrictEqual(arc.points.map((p) => p.filled), [1, 2, 3, 4, 5, 6, 7, 8, 7])
    assert.deepStrictEqual(arc.stuck, [{ from: 20 * s, to: 320 * s }])
    assert.deepStrictEqual(arc.breakthroughs, [{ from: 320 * s, to: 350 * s }])
    // overnight gap squeezed to 10 minutes, and not reported as stuck
    assert.strictEqual(arc.totalMs, 350 * s + 600 * s + 10 * s)
    assert.deepStrictEqual(arc.placedBy, { a: 5, b: 3 })
  })
})
