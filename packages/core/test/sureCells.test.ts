import { assert, describe, it } from "@effect/vitest"
import type { CellView, Constraint, Puzzle } from "../src"
import {
  defaultRegions,
  forbiddenByPlaced,
  hintHolds,
  hintSpots,
  newSharedHint,
  nextSureCells,
  parseServerMessage,
  sureDigit,
  withSureCells,
} from "../src"

// Synthetic boards only: no real puzzles.
const puzzle = (opts: { solution?: string; constraints?: ReadonlyArray<Constraint> } = {}): Puzzle => ({
  rows: 9,
  cols: 9,
  meta: { source: "f-puzzles", ...(opts.solution ? { solution: opts.solution } : {}) },
  givens: [],
  regions: defaultRegions(9, 9),
  constraints: opts.constraints ?? [],
  drawing: [],
})

const at = (r: number, c: number) => r * 9 + c

/** A valid synthetic grid (shifted rows), row-major. */
const PATTERN = Array.from({ length: 81 }, (_, i) => {
  const r = Math.floor(i / 9)
  const c = i % 9
  return String(((r * 3 + Math.floor(r / 3) + c) % 9) + 1)
}).join("")

const board = (opts: { values?: Record<number, string>; centre?: Record<number, string> } = {}): Array<CellView> =>
  Array.from({ length: 81 }, (_, i) => ({
    value: opts.values?.[i] ?? null,
    given: false,
    corner: [],
    centre: opts.centre?.[i] ? [...opts.centre[i]!] : [],
    colours: [],
  }))

const filled = (except: ReadonlyArray<number>) => Object.fromEntries([...PATTERN].map((d, i) => [i, d]).filter(([i]) => !except.includes(Number(i))))
/** Half the pattern grid blanked: plenty of sure cells. */
const halfDone = () => Object.fromEntries([...PATTERN].map((d, i) => [i, d]).filter(([i]) => (Number(i) * 7) % 11 < 6))

/**
 * A board with no single at all, where one pointing step (or the naked
 * triple beside it) makes r1c1 a hidden single 1. Valid, hand-built:
 * 1s at r2c5 and r3c8 clear rows 2 and 3; r1c2 holds an 8; box 7's left two
 * columns are full, so box 7's 1 lies in column 3, which clears r1c3.
 */
const POINTING: Record<number, string> = {
  [at(1, 4)]: "1",
  [at(2, 7)]: "1",
  [at(0, 1)]: "8",
  [at(6, 0)]: "2",
  [at(6, 1)]: "3",
  [at(7, 0)]: "4",
  [at(7, 1)]: "5",
  [at(8, 0)]: "6",
  [at(8, 1)]: "7",
}

describe("nextSureCells", () => {
  it("two cells that resolve together give one root implying the other", () => {
    const r = nextSureCells(puzzle(), board({ values: filled([at(0, 0), at(0, 1)]) }))
    assert.strictEqual(r._tag, "Cells")
    if (r._tag !== "Cells") return
    assert.strictEqual(r.cells.length, 1)
    assert.strictEqual(r.cells[0]!.cell, at(0, 0))
    assert.strictEqual(r.cells[0]!.depth, 1)
    assert.deepStrictEqual([...r.cells[0]!.implies], [at(0, 1)])
    assert.strictEqual(r.reachable, 1)
  })

  it("a board that needs a pointing step first gives depth 2", () => {
    const r = nextSureCells(puzzle(), board({ values: POINTING }))
    assert.strictEqual(r._tag, "Cells")
    if (r._tag !== "Cells") return
    assert.strictEqual(r.reachable, 0)
    const c = r.cells.find((s) => s.cell === at(0, 0))
    assert.isDefined(c)
    assert.strictEqual(c!.depth, 2)
    assert.strictEqual(c!.level, 2)
    assert.strictEqual(c!.chain.length, 2)
    assert.strictEqual(c!.chain[0]!.placements.length, 0)
    assert.isTrue(c!.chain[0]!.eliminations.some((e) => e.cell === at(0, 2) && e.digit === "1"))
    assert.strictEqual(sureDigit(c!), "1")
    // easiest first: every root ranks by (level, depth)
    const ranks = r.cells.map((s) => s.level * 100 + s.depth)
    assert.deepStrictEqual(ranks, [...ranks].sort((a, b) => a - b))
  })

  it("no result contradicts the solution, roots are at most 3 and never implied by another", () => {
    const p = puzzle({ solution: PATTERN })
    const r = nextSureCells(p, board({ values: halfDone() }))
    assert.strictEqual(r._tag, "Cells")
    if (r._tag !== "Cells") return
    assert.isAtLeast(r.cells.length, 2)
    assert.isAtMost(r.cells.length, 3)
    const roots = new Set(r.cells.map((s) => s.cell))
    for (const s of r.cells) {
      assert.strictEqual(sureDigit(s), PATTERN[s.cell])
      for (const step of s.chain) for (const pl of step.placements) assert.strictEqual(pl.digit, PATTERN[pl.cell])
      for (const i of s.implies) assert.isFalse(roots.has(i))
    }
    assert.isAtLeast(r.reachable, 1)
  })

  it("agrees with the solution without one too", () => {
    const r = nextSureCells(puzzle(), board({ values: halfDone() }))
    assert.strictEqual(r._tag, "Cells")
    if (r._tag === "Cells") for (const s of r.cells) assert.strictEqual(sureDigit(s), PATTERN[s.cell])
  })

  it("a wrong mark without a solution produces no false cell", () => {
    const values = halfDone()
    const forbidden = forbiddenByPlaced(puzzle(), board({ values }).map((c) => c.value))
    // an empty cell, marked with one digit the rules allow but the grid doesn't hold
    const cell = [...Array(81).keys()].find((i) => values[i] === undefined && ["1", "2", "3", "4", "5", "6", "7", "8", "9"].some((d) => d !== PATTERN[i] && !forbidden[i]!.has(d)))!
    const wrong = ["1", "2", "3", "4", "5", "6", "7", "8", "9"].find((d) => d !== PATTERN[cell] && !forbidden[cell]!.has(d))!
    const r = nextSureCells(puzzle(), board({ values, centre: { [cell]: wrong } }))
    assert.strictEqual(r._tag, "Cells")
    if (r._tag !== "Cells") return
    for (const s of r.cells) assert.strictEqual(sureDigit(s), PATTERN[s.cell])
    assert.isFalse(r.cells.some((s) => s.cell === cell && sureDigit(s) === wrong))
  })

  it("uses the player's marks when a solution vouches for them", () => {
    const p = puzzle({ solution: PATTERN })
    const none = nextSureCells(p, board())
    assert.strictEqual(none._tag === "Cells" && none.cells.length, 0)
    // r1c1 marked with its own digit only: a naked single on the player's board, one step away
    const r = nextSureCells(p, board({ centre: { [at(0, 0)]: PATTERN[0]! } }))
    assert.strictEqual(r._tag, "Cells")
    if (r._tag !== "Cells") return
    assert.strictEqual(r.cells[0]?.cell, at(0, 0))
    assert.strictEqual(r.cells[0]?.depth, 1)
    // without a solution the same mark proves nothing
    const blind = nextSureCells(puzzle(), board({ centre: { [at(0, 0)]: PATTERN[0]! } }))
    assert.strictEqual(blind._tag === "Cells" && blind.cells.length, 0)
  })

  it("mistakes come first", () => {
    const values = halfDone()
    const cell = [...Array(81).keys()].find((i) => values[i] === undefined)!
    const wrong = PATTERN[cell] === "1" ? "2" : "1"
    const r = nextSureCells(puzzle({ solution: PATTERN }), board({ values: { ...values, [cell]: wrong } }))
    assert.strictEqual(r._tag, "Mistakes")
  })

  it("a solved board is Solved; an empty board finds nothing", () => {
    assert.strictEqual(nextSureCells(puzzle(), board({ values: filled([]) }))._tag, "Solved")
    const r = nextSureCells(puzzle(), board())
    assert.strictEqual(r._tag, "Cells")
    if (r._tag === "Cells") {
      assert.strictEqual(r.cells.length, 0)
      assert.strictEqual(r.reachable, 0)
    }
  })

  it("says when the rules aren't all read", () => {
    const r = nextSureCells(puzzle({ constraints: [{ _tag: "Unknown", key: "mystery" }] }), board({ values: halfDone() }))
    assert.isFalse(r.coverage.complete)
  })
})

describe("the sure cell as shared hint", () => {
  it("watches every cell on the chain and survives the room", () => {
    const p = puzzle()
    const view = board({ values: POINTING })
    const spots = hintSpots(p, view)
    const r = nextSureCells(p, view)
    assert.strictEqual(r._tag, "Cells")
    if (r._tag !== "Cells") return
    const hint = withSureCells(newSharedHint("me", spots.spots, view), p, r, view)
    assert.strictEqual(hint.rung, 1)
    assert.strictEqual(hint.sure?.at, 0)
    assert.isUndefined(hint.open)
    const shown = hint.sure!.cells[0]!
    assert.notProperty(shown, "implies")
    for (const s of shown.chain) for (const c of [...s.place.cells, ...s.cells]) assert.include(hint.watch, c)
    assert.include(hint.watch, shown.cell)
    assert.isTrue(hintHolds(hint, view))
    // a mark in a chain cell drops it
    const chainCell = shown.chain[0]!.eliminations[0]!.cell
    const changed = view.map((c, i) => (i === chainCell ? { ...c, centre: ["9"] } : c))
    assert.isFalse(hintHolds(hint, changed))

    const msg = parseServerMessage(JSON.stringify({ _tag: "Hint", actor: "me", hint }))
    assert.strictEqual(msg._tag, "Hint")
    if (msg._tag === "Hint") assert.deepStrictEqual(msg.hint?.sure, hint.sure)
  })
})
