import { assert, describe, it } from "@effect/vitest"
import type { Puzzle, SolveEvent } from "../src"
import { defaultRegions, msUntilGlow, placementTimes, solveArc, stuckGlow, stuckThreshold, usualGap } from "../src"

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

describe("stuckGlow", () => {
  const s = 1000
  // Digits every 20 s: the usual gap is 20 s, so stuck means the 90 s floor.
  const steady = [0, 20 * s, 40 * s, 60 * s]

  it("reads placement times from the history, ignoring corrections and marks", () => {
    const events = [at(10 * s, "a", 1, "2"), at(20 * s, "b", 2, "3"), at(25 * s, "a", 2, null), at(30 * s, "a", 2, "4")]
    assert.deepStrictEqual(placementTimes(puzzle, events), [10 * s, 20 * s, 30 * s])
  })

  it("uses the median gap that wasn't a break, with a 90 s floor", () => {
    assert.strictEqual(usualGap([]), 0)
    assert.strictEqual(usualGap(steady), 20 * s)
    // a 2-hour break is not thinking time
    assert.strictEqual(usualGap([0, 40 * s, 80 * s, 7280 * s]), 40 * s)
    assert.strictEqual(stuckThreshold(steady), 90 * s)
    // a slow solver: 60 s gaps, so stuck is 3 minutes
    assert.strictEqual(stuckThreshold([0, 60 * s, 120 * s, 180 * s]), 180 * s)
  })

  it("glows after well over the usual gap without a new digit", () => {
    assert.isFalse(stuckGlow({ placements: steady, now: 60 * s + 90 * s, since: 0 }))
    assert.isTrue(stuckGlow({ placements: steady, now: 60 * s + 91 * s, since: 0 }))
    assert.strictEqual(msUntilGlow({ placements: steady, now: 100 * s, since: 0 }), 50 * s + 1)
  })

  it("glows once per stretch: a bulb tap clears it until the next digit", () => {
    const now = 200 * s
    assert.isFalse(stuckGlow({ placements: steady, now, since: 0, dismissedAt: 180 * s }))
    assert.strictEqual(msUntilGlow({ placements: steady, now, since: 0, dismissedAt: 180 * s }), Infinity)
    // a tap from an earlier stretch doesn't count
    assert.isTrue(stuckGlow({ placements: steady, now, since: 0, dismissedAt: 50 * s }))
  })

  it("a new digit starts a new stretch and clears the glow", () => {
    const placed = [...steady, 199 * s]
    assert.isFalse(stuckGlow({ placements: placed, now: 200 * s, since: 0, dismissedAt: 180 * s }))
    assert.isTrue(stuckGlow({ placements: placed, now: 300 * s, since: 0, dismissedAt: 180 * s }))
  })

  it("time away doesn't count: the stretch starts when the sitting does", () => {
    // last digit yesterday, app opened 10 s ago
    assert.isFalse(stuckGlow({ placements: steady, now: 90_010 * s, since: 90_000 * s }))
    assert.isTrue(stuckGlow({ placements: steady, now: 90_100 * s, since: 90_000 * s }))
    // no digits yet: stuck from the start of the sitting
    assert.isTrue(stuckGlow({ placements: [], now: 100 * s, since: 0 }))
  })
})
