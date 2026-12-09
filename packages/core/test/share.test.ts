import { assert, describe, it } from "@effect/vitest"
import { Effect, Exit } from "effect"
import LZString from "lz-string"
import {
  decodeShareFile,
  decodeSharePayload,
  encodeShareFile,
  encodeSharePayload,
  loadPuzzle,
  makeClock,
  makeShared,
  openShared,
  parseShareLink,
  progressEvents,
  type Puzzle,
  type SolveEvent,
  SolveState,
  shareAppUrl,
  sharePage,
  shareUrl,
  shortShareUrl,
  snapshotProgress,
} from "../src"

// Fixtures are synthetic: real puzzles belong to their setters.
const noFetch = (url: string) => Effect.die(`unexpected fetch ${url}`)

const fpuzzles = {
  size: 9,
  title: "Share Fixture",
  author: "Tests",
  ruleset: "Normal sudoku rules apply.",
  grid: Array.from({ length: 9 }, (_, r) =>
    Array.from({ length: 9 }, (_, c) => (r === 0 && c === 0 ? { value: 5, given: true } : {})),
  ),
  thermometer: [{ lines: [["R2C1", "R2C2", "R2C3"]] }],
}
const link = `https://f-puzzles.com/?load=${LZString.compressToBase64(JSON.stringify(fpuzzles))}`
const load = () => Effect.runSync(loadPuzzle(link, noFetch))

const solveSome = (puzzle: Puzzle): SolveState => {
  const state = new SolveState(puzzle)
  const clock = makeClock("sender", () => 1_700_000_000_000)
  const ev = (op: SolveEvent["op"]): SolveEvent => ({ stamp: clock.next(), op })
  for (const e of [
    ev({ _tag: "SetValue", cells: [1, 2], digit: "3" }),
    ev({ _tag: "SetValue", cells: [0], digit: "9" }), // a given: ignored
    ev({ _tag: "SetMark", cells: [10, 11], mode: "corner", digit: "1", on: true }),
    ev({ _tag: "SetMark", cells: [10], mode: "centre", digit: "78", on: true }),
    ev({ _tag: "SetMark", cells: [11], mode: "corner", digit: "2", on: true }),
    ev({ _tag: "ClearMarks", cells: [11], mode: "corner" }), // floor clears 11's corner marks
    ev({ _tag: "SetColour", cells: [20, 21], colour: 4, on: true }),
    ev({ _tag: "SetColour", cells: [20], colour: 7, on: true }),
    ev({ _tag: "SetPen", cells: [], id: "a", points: [[0.5, 0.5], [1, 1], [1.5, 1.5]] }),
    ev({ _tag: "SetPen", cells: [], id: "b", points: [[2, 2], [3, 3]] }),
    ev({ _tag: "SetPen", cells: [], id: "b", points: null }), // erased
  ]) state.apply(e)
  return state
}

const boardOf = (state: SolveState) => ({
  cells: state.view(),
  pen: state.penStrokes().map((s) => s.points),
})

describe("share: snapshot", () => {
  it("keeps what is on the board, not givens or cleared marks", () => {
    const p = snapshotProgress(solveSome(load()), 61_234.4)
    assert.deepStrictEqual(p, {
      cells: [
        [1, "3", [], [], []],
        [2, "3", [], [], []],
        [10, null, ["1"], ["78"], []],
        [20, null, [], [], [4, 7]],
        [21, null, [], [], [4]],
      ],
      pen: [[0.5, 0.5, 1, 1, 1.5, 1.5]],
      elapsedMs: 61_234,
    })
  })
})

describe("share: links", () => {
  it.effect("round-trips puzzle and progress through both link forms onto an identical board", () =>
    Effect.gen(function* () {
      const puzzle = load()
      const sent = solveSome(puzzle)
      const payload = encodeSharePayload(makeShared(puzzle, snapshotProgress(sent, 5000)))
      assert.match(payload, /^1[A-Za-z0-9+\-$]+$/)

      for (const url of [shareUrl("https://rooms.example.org/", payload), shareAppUrl(payload)]) {
        const parsed = parseShareLink(url)
        assert.deepStrictEqual(parsed, { _tag: "Payload", payload })
        const shared = yield* decodeSharePayload(payload)
        // links carry the source, not the puzzle
        assert.strictEqual(shared.source, link)
        assert.isUndefined(shared.puzzle)
        assert.strictEqual(shared.title, "Share Fixture")
        assert.strictEqual(shared.author, "Tests")
        const opened = yield* openShared(shared, noFetch)
        assert.strictEqual(opened.puzzle.meta.origin, link)
        assert.strictEqual(opened.progress?.elapsedMs, 5000)

        const received = new SolveState(opened.puzzle)
        const events = progressEvents(opened.progress!, makeClock("receiver"))
        for (const e of events) received.apply(e)
        const a = boardOf(sent)
        const b = boardOf(received)
        assert.deepStrictEqual(b.cells, a.cells)
        assert.deepStrictEqual(b.pen, a.pen)
        // stamped by the receiver, grouped per digit/colour
        assert.isTrue(events.every((e) => e.stamp.actor === "receiver"))
        assert.strictEqual(events.length, 6)
      }
    }))

  it.effect("a fresh share has no progress, and a puzzle without a source embeds itself", () =>
    Effect.gen(function* () {
      const { origin: _origin, ...meta } = load().meta
      const puzzle: Puzzle = { ...load(), meta }
      const shared = yield* decodeSharePayload(encodeSharePayload(makeShared(puzzle)))
      assert.isUndefined(shared.progress)
      assert.isUndefined(shared.source)
      const opened = yield* openShared(shared, noFetch)
      assert.deepStrictEqual(opened.puzzle, puzzle)
    }))

  it("recognises short links and ignores other links", () => {
    assert.deepStrictEqual(parseShareLink(shortShareUrl("https://r.example.org", "abc123defg")), {
      _tag: "Short",
      server: "https://r.example.org",
      id: "abc123defg",
    })
    assert.isUndefined(parseShareLink("https://r.example.org/j/abc123defg?k=x"))
    assert.isUndefined(parseShareLink("https://sudokupad.app/abc123"))
    assert.isUndefined(parseShareLink("https://r.example.org/s"))
    assert.isUndefined(parseShareLink("not a link"))
    // the web app's ?share=<link>
    assert.deepStrictEqual(parseShareLink(`https://r.example.org/?share=${encodeURIComponent("https://r.example.org/s#1abc")}`), {
      _tag: "Payload",
      payload: "1abc",
    })
    // some apps turn '+' into ' ' in query strings
    assert.deepStrictEqual(parseShareLink("cellmates://open?d=1a b"), { _tag: "Payload", payload: "1a+b" })
  })
})

describe("share: files", () => {
  it.effect("embed the puzzle so they open offline, keeping the source", () =>
    Effect.gen(function* () {
      const puzzle = load()
      const text = encodeShareFile(makeShared(puzzle, snapshotProgress(solveSome(puzzle)), { embed: true }))
      assert.strictEqual(JSON.parse(text).format, "cellmates")
      const shared = yield* decodeShareFile(text)
      const opened = yield* openShared(shared, noFetch)
      assert.deepStrictEqual(opened.puzzle, puzzle)
      assert.strictEqual(opened.progress?.cells.length, 5)
    }))
})

describe("share: untrusted input", () => {
  const exit = <A, E>(e: Effect.Effect<A, E>) => Effect.runSyncExit(e)
  const json = (o: unknown) => `1${LZString.compressToEncodedURIComponent(JSON.stringify(o))}`

  it("refuses junk, cut-short, oversized and future payloads", () => {
    const good = encodeSharePayload(makeShared(load()))
    assert.isTrue(Exit.isFailure(exit(decodeSharePayload("1garbage!!"))))
    assert.isTrue(Exit.isFailure(exit(decodeSharePayload(good.slice(0, good.length / 2)))))
    assert.isTrue(Exit.isFailure(exit(decodeSharePayload("1" + "A".repeat(300 * 1024)))))
    assert.isTrue(Exit.isFailure(exit(decodeSharePayload("2" + good.slice(1)))))
    assert.isTrue(Exit.isFailure(exit(decodeSharePayload(json({ v: 2, source: link })))))
    assert.isTrue(Exit.isFailure(exit(decodeSharePayload(json({ v: 1 })))))
    assert.isTrue(Exit.isFailure(exit(decodeSharePayload(json({ v: 1, source: 42 })))))
    assert.isTrue(Exit.isFailure(exit(decodeShareFile("{"))))
  })

  it("refuses embedded puzzles with a bad shape", () => {
    const bad = { ...load(), rows: 1000, cols: 1000 }
    assert.isTrue(Exit.isFailure(exit(decodeSharePayload(json({ v: 1, puzzle: bad })))))
    const badRegions = { ...load(), regions: [0] }
    assert.isTrue(Exit.isFailure(exit(decodeSharePayload(json({ v: 1, puzzle: badRegions })))))
    const badTag = { ...load(), constraints: [{ _tag: "Nope" }] }
    assert.isTrue(Exit.isFailure(exit(decodeSharePayload(json({ v: 1, puzzle: badTag })))))
  })

  it("refuses progress that doesn't fit the puzzle", () => {
    const open = (progress: unknown) =>
      exit(Effect.flatMap(decodeSharePayload(json({ v: 1, source: link, progress })), (s) => openShared(s, noFetch)))
    assert.isTrue(Exit.isSuccess(open({ cells: [[80, "9", [], [], []]], pen: [[0, 0, 9, 9]] })))
    assert.isTrue(Exit.isFailure(open({ cells: [[81, "9", [], [], []]], pen: [] })))
    assert.isTrue(Exit.isFailure(open({ cells: [[1.5, "9", [], [], []]], pen: [] })))
    assert.isTrue(Exit.isFailure(open({ cells: [[1, "12345", [], [], []]], pen: [] })))
    assert.isTrue(Exit.isFailure(open({ cells: [[1, null, [], [], [99]]], pen: [] })))
    assert.isTrue(Exit.isFailure(open({ cells: [], pen: [[0, 0, 10, 0]] })))
    assert.isTrue(Exit.isFailure(open({ cells: [], pen: [[0, 0, 1]] })))
    assert.isTrue(Exit.isFailure(open({ cells: [], pen: [], elapsedMs: -1 })))
    assert.isTrue(Exit.isFailure(open({ cells: "x", pen: [] })))
  })
})

describe("share: page", () => {
  it("builds the app link from the fragment, escapes the title, and auto-opens only without a web app", () => {
    const bare = sharePage({ web: false })
    assert.include(bare, "location.hash")
    assert.include(bare, "setTimeout")
    const short = sharePage({ payload: "1abc", title: "<b>T</b>", author: "A & B", web: true })
    assert.include(short, '"1abc"')
    assert.include(short, "&#60;b&#62;T&#60;/b&#62;")
    assert.include(short, "A &#38; B")
    assert.notInclude(short, "setTimeout")
  })
})
