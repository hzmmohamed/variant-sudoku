import { assert, describe, it } from "@effect/vitest"
import type { CellView, Constraint, Puzzle } from "../src"
import { defaultRegions, houses, markSubsets, unitLabel } from "../src"

// Synthetic boards only: no real puzzles.
const puzzle = (constraints: ReadonlyArray<Constraint> = [], size = 9): Puzzle => ({
  rows: size,
  cols: size,
  meta: { source: "f-puzzles" },
  givens: [],
  regions: defaultRegions(size, size),
  constraints,
  drawing: [],
})

const at = (r: number, c: number, cols = 9) => r * cols + c

/** A view with centre marks (and optional digits) at the given cells. */
const board = (centre: Record<number, string>, values: Record<number, string> = {}, size = 9): Array<CellView> =>
  Array.from({ length: size * size }, (_, i) => ({
    value: values[i] ?? null,
    given: false,
    corner: [],
    centre: centre[i] ? [...centre[i]!] : [],
    colours: [],
  }))

describe("houses", () => {
  it("lists rows, columns and boxes of a classic grid", () => {
    const hs = houses(puzzle())
    assert.strictEqual(hs.filter((h) => h.kind === "row").length, 9)
    assert.strictEqual(hs.filter((h) => h.kind === "column").length, 9)
    assert.strictEqual(hs.filter((h) => h.kind === "region").length, 9)
    assert.strictEqual(hs.length, 27)
    assert.deepStrictEqual(hs.find((h) => h.kind === "column" && h.index === 2)!.cells, [2, 11, 20, 29, 38, 47, 56, 65, 74])
    assert.deepStrictEqual(hs.find((h) => h.kind === "region" && h.index === 4)!.cells, [30, 31, 32, 39, 40, 41, 48, 49, 50])
  })

  it("adds diagonals, disjoint groups and no-repeat constraints", () => {
    const hs = houses(
      puzzle([
        { _tag: "Global", rule: "diagonal+" },
        { _tag: "Global", rule: "diagonal-" },
        { _tag: "Global", rule: "disjointgroups" },
        { _tag: "Killer", cells: [0, 1], sum: 3 },
        { _tag: "Thermometer", path: [10, 11, 12] },
        { _tag: "Renban", path: [20, 21] },
        { _tag: "Whispers", path: [30, 31], difference: 5 },
        { _tag: "Arrow", bulb: [40], path: [41, 42] },
      ]),
    )
    const kinds = (k: string) => hs.filter((h) => h.kind === k)
    assert.deepStrictEqual(kinds("diagonal").map((h) => h.cells), [
      [72, 64, 56, 48, 40, 32, 24, 16, 8],
      [0, 10, 20, 30, 40, 50, 60, 70, 80],
    ])
    assert.strictEqual(kinds("disjoint").length, 9)
    assert.deepStrictEqual(kinds("disjoint")[0]!.cells, [0, 3, 6, 27, 30, 33, 54, 57, 60])
    assert.deepStrictEqual(kinds("cage")[0]!.cells, [0, 1])
    assert.deepStrictEqual(kinds("thermo")[0]!.cells, [10, 11, 12])
    assert.deepStrictEqual(kinds("renban")[0]!.cells, [20, 21])
    // Whispers and arrows allow repeats: not units.
    assert.strictEqual(hs.length, 27 + 2 + 9 + 3)
  })

  it("skips a constraint unit identical to one already listed", () => {
    const hs = houses(puzzle([{ _tag: "Killer", cells: [0, 1, 2, 9, 10, 11, 18, 19, 20], sum: 45 }]))
    assert.strictEqual(hs.length, 27)
  })

  it("labels units for people", () => {
    const hs = houses(puzzle([{ _tag: "Killer", cells: [0, 1] }]))
    assert.deepStrictEqual(
      ["row", "column", "region", "cage"].map((k) => unitLabel(hs.find((h) => h.kind === k && (k === "cage" || h.index === 3))!)),
      ["row 4", "column 4", "box 4", "cage"],
    )
  })
})

describe("markSubsets", () => {
  it("finds a naked pair in a row", () => {
    const found = markSubsets(puzzle(), board({ [at(3, 0)]: "28", [at(3, 4)]: "28", [at(3, 5)]: "1289" }))
    assert.strictEqual(found.length, 1)
    const [pair] = found
    assert.strictEqual(pair!.kind, "pair")
    assert.deepStrictEqual(pair!.cells, [at(3, 0), at(3, 4)])
    assert.deepStrictEqual(pair!.digits, ["2", "8"])
    assert.deepStrictEqual(pair!.units.map(unitLabel), ["row 4"])
  })

  it("reports a pair once, listing every unit it is in", () => {
    const found = markSubsets(puzzle(), board({ [at(6, 1)]: "59", [at(8, 1)]: "59" }))
    assert.strictEqual(found.length, 1)
    assert.deepStrictEqual(found[0]!.units.map(unitLabel), ["column 2", "box 7"])
  })

  it("ignores cells that don't share a unit, or whose marks differ", () => {
    assert.deepStrictEqual(markSubsets(puzzle(), board({ [at(0, 0)]: "12", [at(4, 4)]: "12" })), [])
    assert.deepStrictEqual(markSubsets(puzzle(), board({ [at(0, 0)]: "12", [at(0, 4)]: "13" })), [])
  })

  it("finds a naked triple, including cells with only two of its digits", () => {
    const found = markSubsets(puzzle(), board({ [at(0, 8)]: "26", [at(2, 6)]: "268", [at(2, 8)]: "68", [at(1, 6)]: "2569" }))
    assert.strictEqual(found.length, 1)
    assert.strictEqual(found[0]!.kind, "triple")
    assert.deepStrictEqual(found[0]!.cells, [at(0, 8), at(2, 6), at(2, 8)])
    assert.deepStrictEqual(found[0]!.digits, ["2", "6", "8"])
    assert.deepStrictEqual(found[0]!.units.map(unitLabel), ["box 3"])
  })

  it("finds the classic 12 / 23 / 13 triple", () => {
    const found = markSubsets(puzzle(), board({ [at(0, 0)]: "12", [at(0, 3)]: "23", [at(0, 7)]: "13" }))
    assert.deepStrictEqual(found.map((s) => [s.kind, s.digits.join("")]), [["triple", "123"]])
  })

  it("leaves out a triple that is just a pair plus one cell", () => {
    const found = markSubsets(puzzle(), board({ [at(0, 0)]: "12", [at(0, 1)]: "12", [at(0, 2)]: "13" }))
    assert.deepStrictEqual(found.map((s) => s.kind), ["pair"])
  })

  it("never counts filled cells, single marks or corner marks", () => {
    const view = board({ [at(0, 0)]: "12", [at(0, 1)]: "12", [at(0, 2)]: "3" }, { [at(0, 1)]: "1" })
    view[at(0, 5)] = { ...view[at(0, 5)]!, corner: ["1", "2"] }
    assert.deepStrictEqual(markSubsets(puzzle(), view), [])
  })

  it("does not call four digits in three cells a triple", () => {
    assert.deepStrictEqual(markSubsets(puzzle(), board({ [at(0, 0)]: "12", [at(0, 1)]: "23", [at(0, 2)]: "34" })), [])
  })

  it("finds subsets in variant units: a killer cage across boxes", () => {
    const found = markSubsets(
      puzzle([{ _tag: "Killer", cells: [at(2, 2), at(2, 3)], sum: 4 }]),
      board({ [at(2, 2)]: "13" }),
    )
    assert.deepStrictEqual(found, [])
    const pair = markSubsets(
      puzzle([{ _tag: "Killer", cells: [at(2, 2), at(3, 3)], sum: 4 }]),
      board({ [at(2, 2)]: "13", [at(3, 3)]: "13" }),
    )
    assert.deepStrictEqual(pair.map((s) => s.units.map(unitLabel)), [["cage"]])
  })

  it("works on small grids", () => {
    const found = markSubsets(puzzle([], 4), board({ [at(0, 0, 4)]: "34", [at(1, 1, 4)]: "34" }, {}, 4))
    assert.deepStrictEqual(found.map((s) => s.units.map(unitLabel)), [["box 1"]])
  })

  it("sorts multi-character digits numerically", () => {
    const view = board({}, {}, 16)
    view[0] = { ...view[0]!, centre: ["10", "2"] }
    view[1] = { ...view[1]!, centre: ["2", "10"] }
    const found = markSubsets(puzzle([], 16), view)
    assert.deepStrictEqual(found[0]!.digits, ["2", "10"])
  })
})
