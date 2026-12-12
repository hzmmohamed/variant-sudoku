import { assert, describe, it } from "@effect/vitest"
import type { Puzzle, SolveEvent } from "../src"
import {
  acceptPathSummary, aggregatePaths, defaultRegions, foldBranches, meanRanks, OTHERS, parsePathsMap, pathSummary, type PathsMap,
  puzzleKey, regionDoneAt, regionName, routeDistance, routeHeadline, routeKey, routeTree, settleOrder, solveRoute,
} from "../src"

// 4x4, boxes: 0 = cells 0,1,4,5; 1 = 2,3,6,7; 2 = 8,9,12,13; 3 = 10,11,14,15
const puzzle: Puzzle = {
  rows: 4, cols: 4, meta: { source: "f-puzzles" }, givens: [{ cell: 0, digit: "1" }],
  regions: defaultRegions(4, 4), constraints: [], drawing: [],
}

let tick = 0
const set = (actor: string, cell: number, digit: string | null): SolveEvent => ({
  stamp: { t: `${String(1_000_000 + tick++).padStart(13, "0")}.0000`, actor },
  op: { _tag: "SetValue", cells: [cell], digit },
})
const fill = (actor: string, cells: ReadonlyArray<number>) => cells.map((c) => set(actor, c, "1"))

const BOX = { 0: [1, 4, 5], 1: [2, 3, 6, 7], 2: [8, 9, 12, 13], 3: [10, 11, 14, 15] } as const

describe("settleOrder", () => {
  it("ranks cells by when their final digit was written, ignoring givens, corrections and empties", () => {
    const events = [set("a", 5, "2"), set("a", 6, "3"), set("a", 5, null), set("b", 7, "4"), set("a", 5, "4"), set("a", 0, "9")]
    const ranks = settleOrder(puzzle, events)
    assert.strictEqual(ranks[0], null) // given
    assert.strictEqual(ranks[1], null) // never filled
    assert.strictEqual(ranks[6], 0)
    assert.strictEqual(ranks[7], 0.5)
    assert.strictEqual(ranks[5], 1) // settled when rewritten, not first written
  })

  it("does not depend on arrival order", () => {
    const events = fill("a", [...BOX[3], ...BOX[1], ...BOX[0], ...BOX[2]])
    const shuffled = [...events].reverse()
    assert.deepStrictEqual(settleOrder(puzzle, shuffled), settleOrder(puzzle, events))
  })
})

describe("solveRoute", () => {
  it("orders regions by median settle rank, so a stray early digit does not move a box", () => {
    // one digit of box 2 first, then box 3, box 1, the rest of box 2, box 0
    const events = fill("a", [8, ...BOX[3], ...BOX[1], 9, 12, 13, ...BOX[0]])
    assert.deepStrictEqual(solveRoute(puzzle, events).map((s) => s.region), [3, 1, 2, 0])
  })

  it("is empty for a puzzle without regions", () => {
    const free = { ...puzzle, regions: puzzle.regions.map(() => -1) }
    assert.deepStrictEqual(solveRoute(free, fill("a", [1, 2])), [])
  })
})

describe("routeDistance", () => {
  it("is 0 for the same order, 1 for the reverse, and between for a swap", () => {
    assert.strictEqual(routeDistance([0, 1, 2, 3], [0, 1, 2, 3]), 0)
    assert.strictEqual(routeDistance([0, 1, 2, 3], [3, 2, 1, 0]), 1)
    assert.strictEqual(routeDistance([0, 1, 2, 3], [1, 0, 2, 3]), 1 / 6)
  })
})

describe("routeTree", () => {
  it("merges shared openings and branches where solves differ", () => {
    const tree = routeTree([[4, 1, 7], [4, 1, 3], [2, 4, 1]], 2)
    assert.strictEqual(tree.count, 3)
    assert.deepStrictEqual(tree.children.map((c) => [c.region, c.count]), [[4, 2], [2, 1]])
    assert.deepStrictEqual(tree.children[0]!.children.map((c) => [c.region, c.count]), [[1, 2]])
    assert.deepStrictEqual(tree.children[0]!.children[0]!.children, []) // cut at depth 2
    assert.deepStrictEqual(tree.children[1]!.solves, [2])
  })

  it("is a single chain for one solve", () => {
    const tree = routeTree([[5, 2]])
    assert.strictEqual(tree.children.length, 1)
    assert.strictEqual(tree.children[0]!.children[0]!.region, 2)
  })
})

describe("pathSummary", () => {
  it("keeps only the route and quantised ranks: no actors or times", () => {
    const summary = pathSummary(puzzle, fill("alice", [...BOX[1], ...BOX[0]]))
    assert.deepStrictEqual(summary.route, [1, 0])
    assert.strictEqual(summary.ranks.length, 16)
    assert.strictEqual(summary.ranks[0], 255)
    assert.strictEqual(summary.ranks[2], 0)
    assert.strictEqual(summary.ranks[5], 254)
    assert.notInclude(JSON.stringify(summary), "alice")
  })

  it("averages ranks across solves", () => {
    const a = pathSummary(puzzle, fill("a", [1, 2]))
    const b = pathSummary(puzzle, fill("b", [2, 1]))
    const mean = meanRanks([a, b], 16)
    assert.strictEqual(mean[1], 0.5)
    assert.strictEqual(mean[2], 0.5)
    assert.strictEqual(mean[3], null)
  })
})

describe("puzzleKey and routeKey", () => {
  it("ignores where the puzzle came from, and changes with its content", () => {
    const k = puzzleKey(puzzle)
    assert.match(k, /^[0-9a-f]{16}$/)
    assert.strictEqual(puzzleKey({ ...puzzle, meta: { source: "sudokupad", origin: "https://x", title: "T" } }), k)
    assert.notStrictEqual(puzzleKey({ ...puzzle, givens: [{ cell: 1, digit: "1" }] }), k)
  })
  it("gives a room one key whoever sends it, and a different one per puzzle", () => {
    assert.strictEqual(routeKey("room1", "aaaa"), routeKey("room1", "aaaa"))
    assert.notStrictEqual(routeKey("room1", "aaaa"), routeKey("room1", "bbbb"))
    assert.notInclude(routeKey("room1", "aaaa"), "room1")
  })
})

describe("acceptPathSummary", () => {
  it("accepts a summary and rejects malformed ones", () => {
    assert.deepStrictEqual(acceptPathSummary({ v: 1, route: [1, 0], ranks: [255, 3] }), { v: 1, route: [1, 0], ranks: [255, 3] })
    assert.isUndefined(acceptPathSummary({ v: 2, route: [], ranks: [] }))
    assert.isUndefined(acceptPathSummary({ v: 1, route: [1, 1], ranks: [] })) // repeated region
    assert.isUndefined(acceptPathSummary({ v: 1, route: [0], ranks: [300] }))
    assert.isUndefined(acceptPathSummary({ v: 1, route: [0.5], ranks: [] }))
    assert.isUndefined(acceptPathSummary("nope"))
  })
})

const route = (r: ReadonlyArray<number>) => ({ v: 1 as const, route: [...r], ranks: [] })

describe("aggregatePaths and parsePathsMap", () => {
  it("counts routes into an opening tree that survives JSON", () => {
    const map = aggregatePaths([route([4, 1, 7, 0]), route([4, 1, 3]), route([2, 4])])
    assert.strictEqual(map.count, 3)
    assert.deepStrictEqual(map.tree.children.map((c) => [c.region, c.count]), [[4, 2], [2, 1]])
    assert.deepStrictEqual(parsePathsMap(JSON.parse(JSON.stringify(map))), map)
    assert.isUndefined(parsePathsMap({ v: 1, count: 1, tree: { region: "x" } }))
  })
})

describe("foldBranches", () => {
  it("keeps the busiest branches and yours, folding the rest", () => {
    const tree = { region: -1, count: 10, children: [5, 4, 3, 2, 1].map((c, i) => ({ region: i, count: c, children: [] })) }
    const folded = foldBranches(tree, 3, [4])
    assert.deepStrictEqual(folded.children.map((c) => [c.region, c.count]), [[0, 5], [4, 1], [OTHERS, 9]])
  })
})

describe("regionName", () => {
  it("names the nine boxes of a classic grid and numbers other regions", () => {
    const classic = { ...puzzle, rows: 9, cols: 9, regions: defaultRegions(9, 9) }
    assert.strictEqual(regionName(classic, 4), "the centre box")
    assert.strictEqual(regionName(classic, 0), "the top-left box")
    assert.strictEqual(regionName(puzzle, 2), "region 3")
  })
})

describe("routeHeadline", () => {
  const name = (r: number) => `box ${r + 1}`
  const map = (routes: ReadonlyArray<ReadonlyArray<number>>): PathsMap => aggregatePaths(routes.map(route))
  it("welcomes the first route", () => {
    const h = routeHeadline(map([[4, 1, 7]]), [4, 1, 7], true, name)
    assert.strictEqual(h.title, "You broke in at box 5.")
    assert.include(h.detail, "first to share")
  })
  it("compares with a few others one by one", () => {
    const h = routeHeadline(map([[4, 1, 7], [4, 7, 1], [2, 5, 8]]), [4, 1, 7], true, name)
    assert.strictEqual(h.title, "You broke in at box 5, like one other solver.")
  })
  it("speaks of most solvers from five", () => {
    const routes = [[4, 7], [4, 7], [4, 7], [4, 1], [4, 1], [2, 5]]
    const h = routeHeadline(map(routes), [4, 1], true, name)
    assert.strictEqual(h.title, "You broke in at box 5, like 5 of 6 solvers.")
    assert.strictEqual(h.detail, "Most went on to box 8; you and one other took box 2.")
  })
  it("says when no one else started where you did", () => {
    const h = routeHeadline(map([[4, 1], [2, 5], [2, 5]]), [4, 1], true, name)
    assert.strictEqual(h.title, "You broke in at box 5; no one else started there.")
    assert.strictEqual(h.detail, "Most of the other 2 started at box 3.")
  })
  it("invites you to add yours when it is not counted", () => {
    assert.strictEqual(routeHeadline(map([]), [4], false, name).title, "No routes shared yet.")
    assert.strictEqual(routeHeadline(map([[2], [2], [2], [4], [2]]), [4], false, name).title, "Most solvers broke in at box 3.")
  })
})

describe("regionDoneAt", () => {
  it("gives the replay step when a region's last cell was settled; unfinished regions have none", () => {
    const events = fill("a", [...BOX[1], 1, 4]) // box 0 still lacks cell 5
    const done = regionDoneAt(puzzle, events)
    assert.strictEqual(done.get(1), 4)
    assert.isFalse(done.has(0))
    assert.isFalse(done.has(2))
  })
})
