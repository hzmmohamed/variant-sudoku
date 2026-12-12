import { assert, describe, it } from "@effect/vitest"
import type { CellView, Constraint, Puzzle, Step, Technique } from "../src"
import {
  alreadyPlaced,
  candidateGrid,
  cageSum,
  checkMistakes,
  claiming,
  defaultRegions,
  fullHouse,
  hiddenPair,
  hiddenSingle,
  hiddenTriple,
  houses,
  killerSum,
  nakedPair,
  nakedSingle,
  nakedTriple,
  nextHint,
  pointing,
  ruleCoverage,
  swordfish,
  thermoBounds,
  thermometer,
  xWing,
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

/** A view: digits from `values` (cell → digit), centre marks from `centre`, corner marks from `corner`. */
const board = (
  opts: { values?: Record<number, string>; centre?: Record<number, string>; corner?: Record<number, string>; given?: ReadonlyArray<number> } = {},
): Array<CellView> =>
  Array.from({ length: 81 }, (_, i) => ({
    value: opts.values?.[i] ?? null,
    given: opts.given?.includes(i) ?? false,
    corner: opts.corner?.[i] ? [...opts.corner[i]!] : [],
    centre: opts.centre?.[i] ? [...opts.centre[i]!] : [],
    colours: [],
  }))

/** Centre marks for a whole row: `marks[c]` per column, skipping empty strings. */
const row = (r: number, marks: ReadonlyArray<string>): Record<number, string> =>
  Object.fromEntries(marks.flatMap((m, c) => (m ? [[at(r, c), m]] : [])))

const run = (t: Technique, p: Puzzle, view: ReadonlyArray<CellView>): Array<Step> => {
  const units = houses(p)
  return t.find(candidateGrid(p, view, units), units)
}

const elims = (s: Step) => s.eliminations.map((e) => `${e.cell}:${e.digit}`)

describe("candidateGrid", () => {
  it("removes digits the placed digits see, and trusts centre marks narrowed by the rules", () => {
    const p = puzzle()
    const g = candidateGrid(p, board({ values: { [at(0, 0)]: "5" }, centre: { [at(0, 1)]: "157" } }))
    assert.deepStrictEqual([...g.candidates[at(0, 1)]!].sort(), ["1", "7"])
    assert.isTrue(g.fromMarks[at(0, 1)])
    assert.isFalse(g.candidates[at(0, 8)]!.has("5"))
    assert.strictEqual(g.candidates[at(8, 8)]!.size, 9)
    assert.strictEqual(g.candidates[at(0, 0)]!.size, 0)
  })

  it("ignores corner marks and applies antiknight", () => {
    const p = puzzle([{ _tag: "Global", rule: "antiknight" }])
    const g = candidateGrid(p, board({ values: { [at(4, 4)]: "3" }, corner: { [at(0, 0)]: "1" } }))
    assert.strictEqual(g.candidates[at(0, 0)]!.size, 9)
    assert.isFalse(g.candidates[at(2, 3)]!.has("3"))
    assert.isTrue(g.candidates[at(2, 2)]!.has("3"))
  })
})

describe("level 1", () => {
  it("already placed: marks of a digit its unit already holds", () => {
    const s = run(alreadyPlaced, puzzle(), board({ values: { [at(1, 0)]: "5" }, centre: { [at(1, 6)]: "58" }, corner: { [at(1, 7)]: "5" } }))
    assert.strictEqual(s.length, 1)
    assert.deepStrictEqual(s[0]!.where.map((u) => `${u.kind} ${u.index}`), ["row 1"])
    assert.deepStrictEqual(s[0]!.cells, [at(1, 0)])
    assert.deepStrictEqual(elims(s[0]!), [`${at(1, 6)}:5`, `${at(1, 7)}:5`])
  })

  it("full house: the one empty cell of a unit", () => {
    const values = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((c) => [at(0, c), PATTERN[at(0, c)]!]))
    const s = run(fullHouse, puzzle(), board({ values }))
    assert.deepStrictEqual(s.map((x) => x.placements), [[{ cell: 0, digit: PATTERN[0]! }]])
    assert.strictEqual(s[0]!.where[0]!.kind, "row")
  })

  it("hidden single: a digit with one place in a unit", () => {
    const marks = Array.from({ length: 9 }, (_, c) => (c === 4 ? "123456789" : "23456789"))
    const s = run(hiddenSingle, puzzle(), board({ centre: row(0, marks) }))
    assert.deepStrictEqual(s.map((x) => x.placements), [[{ cell: at(0, 4), digit: "1" }]])
  })

  it("hidden techniques skip units smaller than the digit count", () => {
    const p = puzzle([{ _tag: "Killer", cells: [0, 1, 2] }])
    const s = run(hiddenSingle, p, board({ centre: { 0: "19", 1: "29", 2: "39" } }))
    assert.deepStrictEqual(s, [])
  })

  it("naked single: a cell with one candidate", () => {
    const s = run(nakedSingle, puzzle(), board({ centre: { [at(3, 3)]: "7" } }))
    assert.deepStrictEqual(s.map((x) => x.placements), [[{ cell: at(3, 3), digit: "7" }]])
    assert.strictEqual(s[0]!.where[0]!.kind, "region")
  })
})

describe("level 2", () => {
  it("pointing: a digit's places in a box on one row", () => {
    const centre = { [at(0, 0)]: "1235", [at(0, 1)]: "1235", [at(0, 5)]: "59" } as Record<number, string>
    for (const c of [at(0, 2), at(1, 0), at(1, 1), at(1, 2), at(2, 0), at(2, 1), at(2, 2)]) centre[c] = "12346789"
    const s = run(pointing, puzzle(), board({ centre }))
    const hit = s.find((x) => x.digits[0] === "5")!
    assert.deepStrictEqual(hit.where.map((u) => u.kind), ["region", "row"])
    assert.deepStrictEqual(hit.cells, [at(0, 0), at(0, 1)])
    assert.include(elims(hit), `${at(0, 5)}:5`)
  })

  it("claiming: a digit's places in a row inside one box", () => {
    const centre = row(0, ["", "", "", "1234", "1234", "1234", "1234", "1234", "1234"])
    centre[at(2, 2)] = "57"
    const s = run(claiming, puzzle(), board({ centre }))
    const hit = s.find((x) => x.digits[0] === "5" && x.where[0]!.kind === "row")!
    assert.deepStrictEqual(hit.where.map((u) => u.kind), ["row", "region"])
    assert.include(elims(hit), `${at(2, 2)}:5`)
    assert.notInclude(elims(hit), `${at(0, 0)}:5`)
  })

  it("naked pair: eliminates from every unit holding both cells", () => {
    const s = run(nakedPair, puzzle(), board({ centre: { 0: "12", 1: "12", [at(0, 5)]: "1234", [at(2, 2)]: "29" } }))
    assert.strictEqual(s.length, 1)
    assert.deepStrictEqual(s[0]!.cells, [0, 1])
    assert.deepStrictEqual(s[0]!.digits, ["1", "2"])
    assert.deepStrictEqual(s[0]!.where.map((u) => u.kind), ["region", "row"])
    assert.includeMembers(elims(s[0]!), [`${at(0, 5)}:1`, `${at(0, 5)}:2`, `${at(2, 2)}:2`])
  })

  it("hidden pair: two digits with the same two places", () => {
    const s = run(hiddenPair, puzzle(), board({ centre: row(0, ["1234", "125", ...Array(7).fill("3456789")]) }))
    assert.strictEqual(s.length, 1)
    assert.deepStrictEqual(s[0]!.digits, ["1", "2"])
    assert.deepStrictEqual(elims(s[0]!), ["0:3", "0:4", "1:5"])
  })

  it("naked triple", () => {
    const s = run(nakedTriple, puzzle(), board({ centre: row(0, ["12", "23", "13", "1234"]) }))
    const hit = s.find((x) => x.cells.join() === "0,1,2")!
    assert.deepStrictEqual(hit.digits, ["1", "2", "3"])
    assert.includeMembers(elims(hit), [`${at(0, 3)}:1`, `${at(0, 3)}:2`, `${at(0, 3)}:3`])
  })

  it("hidden triple", () => {
    const s = run(hiddenTriple, puzzle(), board({ centre: row(0, ["1249", "2358", "1367", ...Array(6).fill("456789")]) }))
    assert.strictEqual(s.length, 1)
    assert.deepStrictEqual(s[0]!.cells, [0, 1, 2])
    assert.deepStrictEqual(elims(s[0]!), ["0:4", "0:9", "1:5", "1:8", "2:6", "2:7"])
  })
})

describe("fish", () => {
  it("x-wing on rows", () => {
    const rest = "23456789"
    const centre = {
      ...row(0, ["13", rest, rest, rest, "14", rest, rest, rest, rest]),
      ...row(4, ["17", rest, rest, rest, "18", rest, rest, rest, rest]),
      [at(2, 0)]: "15",
    }
    const s = run(xWing, puzzle(), board({ centre }))
    const hit = s.find((x) => x.digits[0] === "1")!
    assert.deepStrictEqual(hit.where.map((u) => `${u.kind} ${u.index}`), ["row 0", "row 4", "column 0", "column 4"])
    assert.include(elims(hit), `${at(2, 0)}:1`)
    assert.notInclude(elims(hit), `${at(0, 0)}:1`)
  })

  it("swordfish on rows", () => {
    const rest = "23456789"
    const line = (cols: Record<number, string>) => Array.from({ length: 9 }, (_, c) => cols[c] ?? rest)
    const centre = { ...row(0, line({ 0: "13", 3: "14" })), ...row(3, line({ 3: "15", 6: "16" })), ...row(6, line({ 0: "17", 6: "18" })) }
    const p = puzzle()
    assert.isUndefined(run(xWing, p, board({ centre })).find((x) => x.digits[0] === "1" && x.where[0]!.kind === "row"))
    const hit = run(swordfish, p, board({ centre })).find((x) => x.digits[0] === "1")!
    assert.deepStrictEqual(hit.where.map((u) => `${u.kind} ${u.index}`), ["row 0", "row 3", "row 6", "column 0", "column 3", "column 6"])
    assert.include(elims(hit), `${at(1, 0)}:1`)
  })
})

describe("variant propagators", () => {
  it("thermometer bounds from bulb and tip", () => {
    const p = puzzle([{ _tag: "Thermometer", path: [0, 1, 2] }])
    const n = thermometer.narrow({ _tag: "Thermometer", path: [0, 1, 2] }, candidateGrid(p, board()))
    const at0 = n.filter((x) => x.cell === 0).map((x) => x.digit)
    const at2 = n.filter((x) => x.cell === 2).map((x) => x.digit)
    assert.deepStrictEqual(at0, ["8", "9"])
    assert.deepStrictEqual(at2, ["1", "2"])
    const s = run(thermoBounds, p, board())
    assert.strictEqual(s[0]!.where[0]!.kind, "thermo")
  })

  it("thermometer narrows from a placed digit", () => {
    const p = puzzle([{ _tag: "Thermometer", path: [0, 1, 2] }])
    const n = thermometer.narrow({ _tag: "Thermometer", path: [0, 1, 2] }, candidateGrid(p, board({ values: { 1: "7" } })))
    assert.deepStrictEqual(n.filter((x) => x.cell === 2).map((x) => x.digit), ["1", "2", "3", "4", "5", "6"])
  })

  it("killer sum keeps only digits in a valid combination", () => {
    const cage = { _tag: "Killer", cells: [0, 1, 2], sum: 24 } as const
    const n = killerSum.narrow(cage, candidateGrid(puzzle([cage]), board()))
    assert.deepStrictEqual([...new Set(n.filter((x) => x.cell === 0).map((x) => x.digit))], ["1", "2", "3", "4", "5", "6"])
    const two = { _tag: "Killer", cells: [9, 10], sum: 4 } as const
    const m = killerSum.narrow(two, candidateGrid(puzzle([two]), board({ centre: { 9: "123" } })))
    assert.deepStrictEqual(m.filter((x) => x.cell === 9).map((x) => x.digit), ["2"])
    assert.strictEqual(run(cageSum, puzzle([two]), board()).length, 1)
  })

  it("an Unknown constraint claims nothing and marks coverage incomplete", () => {
    const p = puzzle([{ _tag: "Unknown", key: "mystery" }])
    assert.deepStrictEqual(ruleCoverage(p), { complete: false, unknown: true, unused: [] })
    assert.deepStrictEqual(ruleCoverage(puzzle([{ _tag: "Whispers", path: [0, 1], difference: 5 }])), {
      complete: false,
      unknown: false,
      unused: ["Whispers"],
    })
    assert.isTrue(ruleCoverage(puzzle([{ _tag: "Thermometer", path: [0, 1] }])).complete)
  })
})

describe("checkMistakes", () => {
  it("with a solution: wrong digits first, then marks that leave out the digit, never the right digit", () => {
    const wrong = PATTERN[0] === "1" ? "2" : "1"
    const markCell = at(5, 5)
    const marks = ["1", "2", "3"].filter((d) => d !== PATTERN[markCell]).join("")
    const view = board({ centre: { [markCell]: marks }, values: { [at(7, 7)]: wrong === PATTERN[at(7, 7)] ? "9" : wrong } })
    const m = checkMistakes(puzzle([], PATTERN), view)
    assert.deepStrictEqual(m.map((x) => x.kind), ["wrong-digit", "wrong-marks"])
    assert.deepStrictEqual(m[0]!.cells, [at(7, 7)])
    assert.strictEqual(m[0]!.where!.kind, "region")
    assert.strictEqual(m[0]!.where!.index, 8)
    assert.deepStrictEqual(Object.keys(m[0]!).sort(), ["cells", "kind", "rule", "where"])
  })

  it("without a solution: rule conflicts", () => {
    const m = checkMistakes(puzzle(), board({ values: { 0: "5", 4: "5" } }))
    assert.deepStrictEqual(m.map((x) => [x.kind, x.where?.kind, x.cells]), [["conflict", "row", [0, 4]]])
    const k = checkMistakes(puzzle([{ _tag: "Global", rule: "antiknight" }]), board({ values: { [at(0, 2)]: "5", [at(1, 4)]: "5" } }))
    assert.deepStrictEqual(k.map((x) => [x.rule, x.where]), [["antiknight", null]])
    const t = checkMistakes(puzzle([{ _tag: "Thermometer", path: [0, 1, 2] }]), board({ values: { 0: "4", 2: "5" } }))
    assert.deepStrictEqual(t.map((x) => [x.rule, x.where?.kind]), [["thermometer", "thermo"]])
    const c = checkMistakes(puzzle([{ _tag: "Killer", cells: [0, 1], sum: 5 }]), board({ values: { 0: "5" } }))
    assert.deepStrictEqual(c.map((x) => x.rule), ["cage sum"])
  })

  it("without a solution: marks that the placed digits rule out entirely", () => {
    const m = checkMistakes(puzzle(), board({ values: { 0: "5", 1: "6" }, centre: { 8: "56" } }))
    assert.deepStrictEqual(m.map((x) => [x.kind, x.where?.kind, x.cells]), [["wrong-marks", "row", [8]]])
  })

  it("ignores clashes between givens", () => {
    assert.deepStrictEqual(checkMistakes(puzzle(), board({ values: { 0: "5", 4: "5" }, given: [0, 4] })), [])
  })
})

describe("nextHint", () => {
  it("returns mistakes before any technique", () => {
    const marks = Array.from({ length: 9 }, (_, c) => (c === 4 ? "123456789" : "23456789"))
    const view = board({ centre: row(0, marks), values: { [at(8, 8)]: "5", [at(8, 0)]: "5" } })
    const h = nextHint(puzzle(), view)
    assert.strictEqual(h.hint._tag, "Mistakes")
    const clean = nextHint(puzzle(), board({ centre: row(0, marks) }))
    assert.strictEqual(clean.hint._tag, "Step")
    if (clean.hint._tag === "Step") assert.strictEqual(clean.hint.step.technique, "hidden-single")
    assert.isTrue(clean.coverage.complete)
  })

  it("prefers a step that removes the player's marks over a cheaper-listed one in unmarked cells", () => {
    // A pointing 5 in box 1 eliminates only in unmarked cells; the naked pair in row 8 removes written marks.
    const centre: Record<number, string> = { [at(0, 0)]: "1235", [at(0, 1)]: "1235", [at(8, 0)]: "46", [at(8, 1)]: "46", [at(8, 5)]: "467" }
    for (const c of [at(0, 2), at(1, 0), at(1, 1), at(1, 2), at(2, 0), at(2, 1), at(2, 2)]) centre[c] = "12346789"
    const h = nextHint(puzzle(), board({ centre }))
    assert.strictEqual(h.hint._tag, "Step")
    if (h.hint._tag === "Step") {
      assert.strictEqual(h.hint.step.technique, "naked-pair")
      assert.deepStrictEqual(h.hint.via, [])
    }
  })

  it("chains silent steps (in unmarked cells) and returns them as via", () => {
    const p = puzzle([{ _tag: "Killer", cells: [0, 1], sum: 3 }])
    const h = nextHint(p, board({ centre: { [at(0, 5)]: "123" } }))
    assert.strictEqual(h.hint._tag, "Step")
    if (h.hint._tag === "Step") {
      assert.deepStrictEqual(h.hint.via.map((s) => s.technique), ["cage-sum"])
      assert.strictEqual(h.hint.step.technique, "naked-pair")
      assert.includeMembers(elims(h.hint.step), [`${at(0, 5)}:1`, `${at(0, 5)}:2`])
    }
  })

  it("reports a solved board and flags rules it can't check", () => {
    const values = Object.fromEntries([...PATTERN].map((d, i) => [i, d]))
    assert.strictEqual(nextHint(puzzle(), board({ values })).hint._tag, "Solved")
    const h = nextHint(puzzle([{ _tag: "Unknown", key: "mystery" }]), board({ values }))
    assert.isFalse(h.coverage.complete)
  })

  it("walks a near-complete grid to placements", () => {
    const values = Object.fromEntries([...PATTERN].map((d, i) => [i, d]).filter(([i]) => Number(i) % 7 !== 0))
    const h = nextHint(puzzle([], PATTERN), board({ values }))
    assert.strictEqual(h.hint._tag, "Step")
    if (h.hint._tag === "Step") assert.strictEqual(h.hint.step.placements.length, 1)
  })
  it("following hints solves a synthetic board without ever making a mistake", () => {
    // Blank about half the cells of the pattern grid; apply each hint the way the UI would.
    const values: Record<number, string> = Object.fromEntries([...PATTERN].map((d, i) => [i, d]).filter(([i]) => (Number(i) * 7) % 11 < 6))
    const centre: Record<number, string> = {}
    const p = puzzle([], PATTERN)
    for (let n = 0; n < 200; n++) {
      const { hint } = nextHint(p, board({ values, centre }))
      if (hint._tag === "Solved") return
      assert.strictEqual(hint._tag, "Step")
      if (hint._tag !== "Step") return
      for (const pl of hint.step.placements) values[pl.cell] = pl.digit
      for (const e of hint.step.eliminations) if (centre[e.cell]) centre[e.cell] = centre[e.cell]!.replace(e.digit, "")
    }
    assert.fail("did not finish")
  })
})
