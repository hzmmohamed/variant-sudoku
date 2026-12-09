import { assert, describe, it } from "@effect/vitest"
import { Effect, Exit } from "effect"
import LZString from "lz-string"
import { fetchSudokuPad, isSudokuPadId, loadPuzzle, parsePuzzleRef, SUDOKUPAD_API, sudokuPadFetchUrl } from "../src"

// Fixtures are synthetic: real puzzles belong to their setters.
const noFetch = (url: string) => Effect.die(`unexpected fetch ${url}`)

const fpuzzles = {
  size: 9,
  title: "Fixture",
  author: "Tests",
  ruleset: "Normal sudoku rules apply.",
  grid: Array.from({ length: 9 }, (_, r) =>
    Array.from({ length: 9 }, (_, c) => (r === 0 && c === 0 ? { value: 5, given: true } : {})),
  ),
  thermometer: [{ lines: [["R2C1", "R2C2", "R2C3"]] }],
  killercage: [{ cells: ["R9C8", "R9C9"], value: "17" }],
  whispers: [{ lines: [["R5C5", "R5C6", "R6C6"]] }],
  ratio: [{ cells: ["R3C3", "R3C4"] }],
  xv: [{ cells: ["R4C1", "R5C1"], value: "X" }],
  antiknight: true,
  somethingNew: [{ cells: ["R1C1"] }],
}

describe("f-puzzles import", () => {
  it.effect("reads constraints, givens, meta and drawing from a ?load= link", () =>
    Effect.gen(function* () {
      const link = `https://f-puzzles.com/?load=${LZString.compressToBase64(JSON.stringify(fpuzzles))}`
      const p = yield* loadPuzzle(link, noFetch)
      assert.strictEqual(p.rows, 9)
      assert.deepStrictEqual(p.givens, [{ cell: 0, digit: "5" }])
      assert.strictEqual(p.meta.title, "Fixture")
      assert.strictEqual(p.meta.rules, "Normal sudoku rules apply.")
      // Default 3x3 boxes: R9C9 (index 80) is in box 8.
      assert.strictEqual(p.regions[80], 8)
      const tags = p.constraints.map((c) => c._tag)
      assert.deepStrictEqual(tags.sort(), ["Global", "Killer", "Kropki", "Thermometer", "Unknown", "Whispers", "XV"])
      const thermo = p.constraints.find((c) => c._tag === "Thermometer")
      assert.deepStrictEqual(thermo, { _tag: "Thermometer", path: [9, 10, 11] })
      const killer = p.constraints.find((c) => c._tag === "Killer")
      assert.deepStrictEqual(killer, { _tag: "Killer", cells: [79, 80], sum: 17 })
      // Thermo bulb + line, whispers line, kropki dot, XV label, cage.
      assert.isTrue(p.drawing.some((s) => s._tag === "Line" && s.points.length === 3))
      assert.isTrue(p.drawing.some((s) => s._tag === "Cage" && s.label === "17"))
    }),
  )

  it.effect("rejects malformed cell references", () =>
    Effect.gen(function* () {
      const bad = { ...fpuzzles, thermometer: [{ lines: [["R10C1"]] }] }
      const exit = yield* Effect.exit(
        loadPuzzle(`https://f-puzzles.com/?load=${LZString.compressToBase64(JSON.stringify(bad))}`, noFetch),
      )
      assert.isTrue(Exit.isFailure(exit))
    }),
  )
})

const scl = {
  id: "fixture",
  cellSize: 64,
  cells: Array.from({ length: 6 }, (_, r) => Array.from({ length: 6 }, (_, c) => (r === 5 && c === 5 ? { value: "3" } : {}))),
  regions: [],
  lines: [{ wayPoints: [[0.5, 0.5], [1.5, 1.5], [2.5, 1.5]], color: "#67F067", thickness: 16 }],
  underlays: [{ center: [0.5, 0.5], width: 0.8, height: 0.8, rounded: true, backgroundColor: "#CFCFCF" }],
  cages: [
    { cells: [[0, 0], [5, 5]], unique: false, hidden: true },
    { value: "title: Six" },
    { value: "rules: Lines are whispers." },
    { cells: [[0, 4], [0, 5]], value: "7" },
  ],
}

describe("SudokuPad import", () => {
  it.effect("reads a plain SCL payload pasted on its own", () =>
    Effect.gen(function* () {
      const p = yield* loadPuzzle(`scl${LZString.compressToBase64(JSON.stringify(scl))}`, noFetch)
      assert.strictEqual(p.rows, 6)
      assert.strictEqual(p.meta.title, "Six")
      assert.strictEqual(p.meta.rules, "Lines are whispers.")
      assert.deepStrictEqual(p.givens, [{ cell: 35, digit: "3" }])
      // 6x6 default boxes are 2 rows x 3 cols.
      assert.deepStrictEqual(p.regions.slice(0, 6), [0, 0, 0, 1, 1, 1])
      const line = p.drawing.find((s) => s._tag === "Line")
      assert.deepStrictEqual(line && line._tag === "Line" ? line.width : undefined, 0.25)
      // The hidden bounds cage is skipped; the 7-cage becomes a killer.
      assert.deepStrictEqual(p.constraints, [{ _tag: "Killer", cells: [4, 5], sum: 7 }])
    }),
  )

  it.effect("reads SudokuPad's zipped form", () =>
    Effect.gen(function* () {
      const zipped =
        "{id:'z',ce:[[{v:1},,,],[,,,],[,,,],[,,,]],ca:[{v:'title: Zip'}],l:[{wp:[[0.5,0.5],[3.5,3.5]],c:FF0000,th:32}],u:[{ct:[1,1],w:1,h:1,r:t,c2:#F}]}"
      const p = yield* loadPuzzle(`https://sudokupad.app/scl${LZString.compressToBase64(zipped)}`, noFetch)
      assert.strictEqual(p.rows, 4)
      assert.strictEqual(p.meta.title, "Zip")
      assert.deepStrictEqual(p.givens, [{ cell: 0, digit: "1" }])
      const line = p.drawing.find((s) => s._tag === "Line")
      assert.strictEqual(line?._tag === "Line" ? line.color : undefined, "#FF0000")
      const box = p.drawing.find((s) => s._tag === "Box")
      assert.isTrue(box?._tag === "Box" && box.rounded && box.fill === "#FFFFFF")
    }),
  )

  it.effect("fetches short ids from the SudokuPad API", () =>
    Effect.gen(function* () {
      const fetched: Array<string> = []
      const p = yield* loadPuzzle("https://sudokupad.app/abc123xyz", (url) => {
        fetched.push(url)
        return Effect.succeed(`scl${LZString.compressToBase64(JSON.stringify(scl))}`)
      })
      assert.deepStrictEqual(fetched, [`${SUDOKUPAD_API}abc123xyz`])
      assert.strictEqual(p.meta.origin, "https://sudokupad.app/abc123xyz")
    }),
  )

  it.effect("classifies links", () =>
    Effect.gen(function* () {
      const ref = yield* parsePuzzleRef("https://sudokupad.app/sudoku/m415te028n")
      assert.deepStrictEqual(ref, { _tag: "SudokuPadId", id: "m415te028n" })
      const q = yield* parsePuzzleRef("https://sudokupad.app/?puzzleid=abc12345")
      assert.deepStrictEqual(q, { _tag: "SudokuPadId", id: "abc12345" })
      const bad = yield* Effect.exit(parsePuzzleRef("https://example.com/puzzle"))
      assert.isTrue(Exit.isFailure(bad))
    }),
  )
})

describe("SudokuPad proxy", () => {
  it("routes SudokuPad API fetches through the room server's /puzzle/:id", () => {
    assert.strictEqual(sudokuPadFetchUrl(`${SUDOKUPAD_API}abc123xyz`, "https://rooms.example/"), "https://rooms.example/puzzle/abc123xyz")
  })
  it("leaves the URL alone without a proxy, or for other URLs", () => {
    assert.strictEqual(sudokuPadFetchUrl(`${SUDOKUPAD_API}abc123xyz`, ""), `${SUDOKUPAD_API}abc123xyz`)
    assert.strictEqual(sudokuPadFetchUrl("https://example.com/x", "https://rooms.example"), "https://example.com/x")
  })
  it("knows a SudokuPad id when it sees one", () => {
    assert.isTrue(isSudokuPadId("abc123xyz"))
    assert.isFalse(isSudokuPadId("../etc/passwd"))
    assert.isFalse(isSudokuPadId("a".repeat(65)))
  })
})

describe("fetchSudokuPad", () => {
  const answering = (res: () => Response) => {
    const calls: Array<string> = []
    return { calls, fetch: async (url: string) => (calls.push(url), res()) }
  }
  it("asks SudokuPad's API and returns the text", async () => {
    const up = answering(() => new Response("sclFAKEPAYLOAD"))
    assert.deepStrictEqual(await fetchSudokuPad("abc123xyz", up.fetch), { status: 200, body: "sclFAKEPAYLOAD" })
    assert.deepStrictEqual(up.calls, [`${SUDOKUPAD_API}abc123xyz`])
  })
  it("reports a missing puzzle as 404", async () => {
    assert.strictEqual((await fetchSudokuPad("missing1", answering(() => new Response("", { status: 404 })).fetch)).status, 404)
  })
  it("rejects oversized answers (streamed or declared) and upstream errors", async () => {
    const big = "x".repeat(300_000)
    const streamed = () => new Response(new Blob([big]).stream())
    for (const res of [streamed, () => new Response(big), () => new Response("", { status: 500 })]) {
      const failed = await fetchSudokuPad("abc123xyz", answering(res).fetch).then(() => false, () => true)
      assert.isTrue(failed)
    }
  })
})
