import { assert, describe, it } from "@effect/vitest"
import type { CellView, Constraint, Puzzle } from "../src"
import { defaultRegions, tidyMarks, tidyOps } from "../src"

// Synthetic boards only: no real puzzles.
const puzzle = (constraints: ReadonlyArray<Constraint> = []): Puzzle => ({
  rows: 9, cols: 9, meta: { source: "f-puzzles" }, givens: [], regions: defaultRegions(9, 9), constraints, drawing: [],
})
const at = (r: number, c: number) => r * 9 + c
const board = (opts: { values?: Record<number, string>; centre?: Record<number, string>; corner?: Record<number, string> } = {}): Array<CellView> =>
  Array.from({ length: 81 }, (_, i) => ({
    value: opts.values?.[i] ?? null,
    given: false,
    corner: [...(opts.corner?.[i] ?? "")],
    centre: [...(opts.centre?.[i] ?? "")],
    colours: [],
  }))
const brief = (rs: ReturnType<typeof tidyMarks>) => rs.map((r) => `${r.cell}:${r.digit}:${r.marks.join("+")}:${r.level}`)

describe("tidyMarks", () => {
  it("seen digits: a placed digit leaves every cell that sees it, with the unit as the reason", () => {
    const v = board({ values: { [at(1, 4)]: "5" }, centre: { [at(1, 0)]: "15", [at(0, 3)]: "56", [at(7, 4)]: "59", [at(8, 8)]: "5" }, corner: { [at(1, 8)]: "5" } })
    const r = tidyMarks(puzzle(), v, "seen")
    assert.deepStrictEqual(brief(r), [`${at(0, 3)}:5:centre:seen`, `${at(1, 0)}:5:centre:seen`, `${at(1, 8)}:5:corner:seen`, `${at(7, 4)}:5:centre:seen`])
    assert.strictEqual(r.find((x) => x.cell === at(1, 0))!.reason, "5 is already in row 2")
    assert.strictEqual(r.find((x) => x.cell === at(7, 4))!.reason, "5 is already in column 5")
    assert.match(r.find((x) => x.cell === at(0, 3))!.reason, /^5 is already in (box 2|row 1)$/)
  })

  it("never touches filled cells, never adds, and is empty on a tidy board", () => {
    const v = board({ values: { 0: "1", 1: "2" }, centre: { 2: "34" } })
    assert.deepStrictEqual(tidyMarks(puzzle(), v, "rules"), [])
  })

  it("reads global rules: antiknight and nonconsecutive", () => {
    const p = puzzle([{ _tag: "Global", rule: "antiknight" }, { _tag: "Global", rule: "nonconsecutive" }])
    const v = board({ values: { [at(4, 4)]: "5" }, centre: { [at(2, 3)]: "57", [at(4, 5)]: "467" } })
    const r = tidyMarks(p, v, "seen")
    assert.deepStrictEqual(brief(r), [`${at(2, 3)}:5:centre:seen`, `${at(4, 5)}:4:centre:seen`, `${at(4, 5)}:6:centre:seen`])
    assert.strictEqual(r[0]!.reason, "a 5 is a knight’s move away (r5c5)")
    assert.strictEqual(r[1]!.reason, "it’s next to a 5 (r5c5)")
  })

  it("rules too: thermometers and cages, to a fixed point, only at that level", () => {
    // A 3-cell thermo from r1c1; a 2-cell cage of 3 in r9c8-r9c9.
    const p = puzzle([
      { _tag: "Thermometer", path: [at(0, 0), at(0, 1), at(0, 2)] },
      { _tag: "Killer", cells: [at(8, 7), at(8, 8)], sum: 3 },
    ])
    const v = board({ centre: { [at(0, 0)]: "189", [at(0, 2)]: "13", [at(8, 7)]: "123" } })
    assert.deepStrictEqual(tidyMarks(p, v, "seen"), [])
    const r = tidyMarks(p, v, "rules")
    assert.deepStrictEqual(brief(r), [`${at(0, 0)}:8:centre:rules`, `${at(0, 0)}:9:centre:rules`, `${at(0, 2)}:1:centre:rules`, `${at(8, 7)}:3:centre:rules`])
    assert.match(r[0]!.reason, /thermometer: at most 7/)
    assert.match(r[3]!.reason, /cage of 2 adding to 3/)
  })

  it("never trusts the player's other marks: a wrong mark can't remove a right one", () => {
    // The bulb is marked 8 9: trusting that would force the tip to 9 and strike its 3.
    // From the rules alone, only the bulb's 9 and the tip's 1 go.
    const p = puzzle([{ _tag: "Thermometer", path: [at(0, 0), at(0, 1)] }])
    const v = board({ centre: { [at(0, 0)]: "89", [at(0, 1)]: "139" } })
    assert.deepStrictEqual(brief(tidyMarks(p, v, "rules")), [`${at(0, 0)}:9:centre:rules`, `${at(0, 1)}:1:centre:rules`])
  })

  it("tidyOps is one batch that removes exactly those marks", () => {
    const v = board({ values: { [at(1, 4)]: "5" }, centre: { [at(1, 0)]: "15" }, corner: { [at(1, 0)]: "5", [at(1, 1)]: "25" } })
    assert.deepStrictEqual(tidyOps(tidyMarks(puzzle(), v, "seen")), [
      { _tag: "SetMark", cells: [at(1, 0)], mode: "centre", digit: "5", on: false },
      { _tag: "SetMark", cells: [at(1, 0)], mode: "corner", digit: "5", on: false },
      { _tag: "SetMark", cells: [at(1, 1)], mode: "corner", digit: "5", on: false },
    ])
  })
})
