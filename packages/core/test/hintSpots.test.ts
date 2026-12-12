import { assert, describe, it } from "@effect/vitest"
import type { CellView, Constraint, Puzzle } from "../src"
import {
  applyHintOps,
  clearMistakeOps,
  defaultRegions,
  hintHolds,
  hintSpots,
  makeClock,
  MAX_SPOTS,
  newSharedHint,
  nextHint,
  parseClientMessage,
  parseServerMessage,
  SolveState,
  visibleEliminations,
} from "../src"

// Synthetic boards only: no real puzzles.
const puzzle = (constraints: ReadonlyArray<Constraint> = [], solution?: string): Puzzle => ({
  rows: 9,
  cols: 9,
  meta: { source: "f-puzzles", ...(solution ? { solution } : {}) },
  givens: [],
  regions: defaultRegions(9, 9),
  constraints,
  drawing: [],
})

const at = (r: number, c: number) => r * 9 + c

/** A valid synthetic grid (shifted rows), row-major. */
const PATTERN = Array.from({ length: 81 }, (_, i) => {
  const r = Math.floor(i / 9)
  const c = i % 9
  return String(((r * 3 + Math.floor(r / 3) + c) % 9) + 1)
}).join("")

const board = (opts: { values?: Record<number, string>; centre?: Record<number, string>; corner?: Record<number, string> } = {}): Array<CellView> =>
  Array.from({ length: 81 }, (_, i) => ({
    value: opts.values?.[i] ?? null,
    given: false,
    corner: opts.corner?.[i] ? [...opts.corner[i]!] : [],
    centre: opts.centre?.[i] ? [...opts.centre[i]!] : [],
    colours: [],
  }))

/** Half the pattern grid blanked: plenty of steps in plenty of places. */
const halfDone = () => Object.fromEntries([...PATTERN].map((d, i) => [i, d]).filter(([i]) => (Number(i) * 7) % 11 < 6))

describe("hintSpots", () => {
  it("returns up to 5 places, each a unit, easiest first, each place once", () => {
    const r = hintSpots(puzzle([], PATTERN), board({ values: halfDone() }))
    assert.strictEqual(r._tag, "Spots")
    assert.isAtMost(r.spots.length, MAX_SPOTS)
    assert.isAtLeast(r.spots.length, 2)
    const keys = r.spots.map((s) => [...s.place.cells].sort((a, b) => a - b).join(","))
    assert.strictEqual(new Set(keys).size, keys.length)
    for (const s of r.spots) assert.isAtLeast(s.place.cells.length, 2)
    const levels = r.spots.map((s) => s.level)
    assert.deepStrictEqual(levels, [...levels].sort((a, b) => a - b))
  })

  it("its first spot is the step nextHint would give", () => {
    const p = puzzle([], PATTERN)
    const view = board({ values: halfDone() })
    const h = nextHint(p, view)
    const r = hintSpots(p, view)
    assert.strictEqual(h.hint._tag, "Step")
    if (h.hint._tag === "Step") {
      assert.strictEqual(r.spots[0]!.technique, h.hint.step.technique)
      assert.deepStrictEqual(r.spots[0]!.cells, [...h.hint.step.cells])
    }
  })

  it("a naked pair in the player's marks is a spot in its row", () => {
    const marks = { [at(3, 0)]: "28", [at(3, 3)]: "28", [at(3, 5)]: "258" }
    const r = hintSpots(puzzle(), board({ centre: marks }))
    const pair = r.spots.find((s) => s.technique === "naked-pair")
    assert.isDefined(pair)
    assert.strictEqual(pair!.place.kind, "row")
    assert.strictEqual(pair!.place.index, 3)
    assert.deepStrictEqual(pair!.digits, ["2", "8"])
  })

  it("returns mistakes instead of spots, unit first", () => {
    const values = halfDone()
    const wrong = Object.keys(values).map(Number).find((i) => i > 40)!
    values[wrong] = values[wrong] === "1" ? "2" : "1"
    const r = hintSpots(puzzle([], PATTERN), board({ values }))
    assert.strictEqual(r._tag, "Mistakes")
    assert.strictEqual(r.spots[0]!.technique, "mistake")
    assert.strictEqual(r.spots[0]!.mistake, "wrong-digit")
    assert.deepStrictEqual(r.spots[0]!.cells, [wrong])
    assert.include(r.spots[0]!.place.cells, wrong)
    // never the right digit
    assert.deepStrictEqual(r.spots[0]!.digits, [])
    assert.deepStrictEqual(clearMistakeOps(r.spots[0]!, board({ values })), [{ _tag: "SetValue", cells: [wrong], digit: null }])
  })

  it("says when nothing is found, and when the board is solved", () => {
    assert.deepStrictEqual(hintSpots(puzzle(), board()).spots, [])
    assert.strictEqual(hintSpots(puzzle(), board())._tag, "Spots")
    const values = Object.fromEntries([...PATTERN].map((d, i) => [i, d]))
    assert.strictEqual(hintSpots(puzzle(), board({ values }))._tag, "Solved")
  })

  it("flags rules it can't read", () => {
    const r = hintSpots(puzzle([{ _tag: "Unknown", key: "mystery" }]), board({ values: halfDone() }))
    assert.isTrue(r.coverage.unknown)
    assert.isFalse(r.coverage.complete)
  })
})

describe("shared hint", () => {
  const marks = { [at(3, 0)]: "28", [at(3, 3)]: "28", [at(3, 5)]: "258", [at(3, 8)]: "1289" }

  it("holds until the board changes under it, and ignores changes elsewhere", () => {
    const view = board({ centre: marks })
    const { spots } = hintSpots(puzzle(), view)
    const hint = newSharedHint("me", spots, view)
    assert.isTrue(hintHolds(hint, view))
    const watched = hint.watch[0]!
    const unwatched = Array.from({ length: 81 }, (_, i) => i).find((i) => !hint.watch.includes(i))!
    assert.isTrue(hintHolds(hint, board({ centre: marks, values: { [unwatched]: "5" } })))
    assert.isFalse(hintHolds(hint, board({ centre: marks, values: { [watched]: "5" } })))
    assert.isFalse(hintHolds(hint, board({ centre: { ...marks, [at(3, 5)]: "58" } })))
  })

  it("Cross them out is one batch that removes only marks the player wrote", () => {
    const view = board({ centre: marks, corner: { [at(3, 8)]: "2" } })
    const pair = hintSpots(puzzle(), view).spots.find((s) => s.technique === "naked-pair")!
    const ops = applyHintOps(pair, view)
    assert.isTrue(ops.every((o) => o._tag === "SetMark" && !o.on))
    const state = new SolveState(puzzle())
    const clock = makeClock("a")
    for (const [cell, m] of Object.entries(marks))
      for (const digit of m) state.apply({ stamp: clock.next(), op: { _tag: "SetMark", cells: [Number(cell)], mode: "centre", digit, on: true } })
    state.apply({ stamp: clock.next(), op: { _tag: "SetMark", cells: [at(3, 8)], mode: "corner", digit: "2", on: true } })
    for (const op of ops) state.apply({ stamp: clock.next(), op })
    const after = state.view()
    assert.deepStrictEqual(after[at(3, 5)]!.centre, ["5"])
    assert.deepStrictEqual(after[at(3, 8)]!.centre, ["1", "9"])
    assert.deepStrictEqual(after[at(3, 8)]!.corner, [])
    assert.deepStrictEqual(visibleEliminations(pair, after), [])
  })

  it("rides the room protocol both ways", () => {
    const view = board({ centre: marks })
    const hint = { ...newSharedHint("me", hintSpots(puzzle(), view).spots, view), open: 0, rung: 2 }
    const c = parseClientMessage(JSON.stringify({ _tag: "Hint", hint }))
    assert.strictEqual(c._tag, "Hint")
    if (c._tag === "Hint") assert.deepStrictEqual(c.hint, hint)
    const s = parseServerMessage(JSON.stringify({ _tag: "Hint", actor: "me", hint: null }))
    assert.strictEqual(s._tag, "Hint")
    assert.throws(() => parseClientMessage(JSON.stringify({ _tag: "Hint", hint: { asker: "me" } })))
  })
})
