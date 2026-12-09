import { assert, describe, it } from "@effect/vitest"
import type { Puzzle, SolveEvent } from "../src"
import { boardAfter, defaultRegions, makeClock, SolveState } from "../src"

const puzzle: Puzzle = {
  rows: 9,
  cols: 9,
  meta: { source: "f-puzzles" },
  givens: [{ cell: 0, digit: "5" }],
  regions: defaultRegions(9, 9),
  constraints: [],
  drawing: [],
}

const build = (events: ReadonlyArray<SolveEvent>) => {
  const s = new SolveState(puzzle)
  for (const e of events) s.apply(e)
  return s
}

/** Deterministic shuffle (mulberry32) so failures reproduce. */
const shuffle = <A>(xs: ReadonlyArray<A>, seed: number): Array<A> => {
  let a = seed
  const rand = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const out = [...xs]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

describe("SolveState", () => {
  it("converges regardless of delivery order", () => {
    // Two players, same wall clock, editing overlapping cells.
    const now = () => 1_000
    const a = makeClock("alice", now)
    const b = makeClock("bob", now)
    const events: Array<SolveEvent> = [
      { stamp: a.next(), op: { _tag: "SetValue", cells: [1, 2], digit: "3" } },
      { stamp: b.next(), op: { _tag: "SetValue", cells: [2], digit: "4" } },
      { stamp: a.next(), op: { _tag: "SetMark", cells: [10], mode: "centre", digit: "1", on: true } },
      { stamp: b.next(), op: { _tag: "SetMark", cells: [10], mode: "centre", digit: "2", on: true } },
    ]
    // Bob has seen Alice's mark before clearing the cell.
    b.observe(events[2]!.stamp)
    const clear: SolveEvent = { stamp: b.next(), op: { _tag: "ClearMarks", cells: [10], mode: "centre" } }
    events.push(clear)
    // Alice sees Bob's clear, then marks a 9: hers is causally later and must survive.
    a.observe(clear.stamp)
    events.push(
      { stamp: a.next(), op: { _tag: "SetMark", cells: [10], mode: "centre", digit: "9", on: true } },
      { stamp: a.next(), op: { _tag: "SetColour", cells: [20, 21], colour: 3, on: true } },
      { stamp: b.next(), op: { _tag: "SetColour", cells: [21], colour: 5, on: true } },
      { stamp: b.next(), op: { _tag: "SetValue", cells: [0], digit: "9" } },
    )
    const reference = build(events).view()
    for (let seed = 1; seed <= 50; seed++) {
      assert.deepStrictEqual(build(shuffle(events, seed)).view(), reference, `seed ${seed}`)
    }
    // Same stamp wall time: bob's counter-1 write beats alice's counter-0 write on cell 2.
    assert.strictEqual(reference[2]!.value, "4")
    assert.strictEqual(reference[1]!.value, "3")
    // Clear removed 1 and 2 but alice's later 9 survives.
    assert.deepStrictEqual(reference[10]!.centre, ["9"])
    // Concurrent colours on one cell both stay.
    assert.deepStrictEqual(reference[21]!.colours, [3, 5])
    // Givens can't be overwritten.
    assert.deepStrictEqual(reference[0], { value: "5", given: true, corner: [], centre: [], colours: [] })
  })

  it("ignores redelivered events", () => {
    const c = makeClock("alice", () => 5)
    const e: SolveEvent = { stamp: c.next(), op: { _tag: "SetMark", cells: [3], mode: "corner", digit: "7", on: true } }
    const s = new SolveState(puzzle)
    assert.isTrue(s.apply(e))
    assert.isFalse(s.apply(e))
    assert.strictEqual(s.history().length, 1)
  })

  it("orders after observed stamps even when the local clock is behind", () => {
    const fast = makeClock("fast", () => 10_000)
    const slow = makeClock("slow", () => 1_000)
    const remote = fast.next()
    slow.observe(remote)
    const local = slow.next()
    assert.isTrue(local.t > remote.t)
  })
})

describe("pen strokes", () => {
  it("merges concurrent strokes and lets the later erase win", () => {
    const a = makeClock("alice", () => 7)
    const b = makeClock("bob", () => 7)
    const drawA: SolveEvent = { stamp: a.next(), op: { _tag: "SetPen", cells: [], id: "s1", points: [[0.5, 0.5], [1.5, 1.5]] } }
    const drawB: SolveEvent = { stamp: b.next(), op: { _tag: "SetPen", cells: [], id: "s2", points: [[2.5, 2.5], [2.5, 3.5]] } }
    b.observe(drawA.stamp)
    const erase: SolveEvent = { stamp: b.next(), op: { _tag: "SetPen", cells: [], id: "s1", points: null } }
    for (const order of [[drawA, drawB, erase], [erase, drawB, drawA]]) {
      const s = build(order)
      assert.deepStrictEqual(s.penStrokes().map((p) => p.id), ["s2"])
    }
  })
})

describe("boardAfter", () => {
  it("shows the digits, marks and colours written, over the givens", () => {
    const clock = makeClock("a")
    const events: Array<SolveEvent> = [
      { stamp: clock.next(), op: { _tag: "SetValue", cells: [1, 0], digit: "3" } },
      { stamp: clock.next(), op: { _tag: "SetMark", cells: [2], mode: "corner", digit: "7", on: true } },
      { stamp: clock.next(), op: { _tag: "SetColour", cells: [3], colour: 4, on: true } },
    ]
    const view = boardAfter(puzzle, shuffle(events, 7))
    assert.strictEqual(view[0]!.value, "5")
    assert.isTrue(view[0]!.given)
    assert.strictEqual(view[1]!.value, "3")
    assert.deepStrictEqual(view[2]!.corner, ["7"])
    assert.deepStrictEqual(view[3]!.colours, [4])
    assert.strictEqual(view[4]!.value, null)
  })

  it("is the starting grid when nothing was written", () => {
    const view = boardAfter(puzzle, [])
    assert.strictEqual(view.filter((c) => c.value !== null).length, 1)
  })
})
