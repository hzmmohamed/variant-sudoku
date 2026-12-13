import { assert, describe, it } from "@effect/vitest"
import { addCells, backClearsSelection, extendSelection, toggleCell } from "../src"

// design/multi-select: adding cells that aren't connected.
describe("toggleCell", () => {
  it("adds a cell that isn't selected, at the end", () => {
    assert.deepStrictEqual(toggleCell([3, 7], 20), [3, 7, 20])
  })
  it("removes a cell that is selected", () => {
    assert.deepStrictEqual(toggleCell([3, 7, 20], 7), [3, 20])
  })
  it("removing the last cell leaves nothing selected", () => {
    assert.deepStrictEqual(toggleCell([4], 4), [])
  })
})

describe("addCells", () => {
  it("keeps the selection's order and appends new cells once", () => {
    assert.deepStrictEqual(addCells([5, 1], [1, 9, 9, 2]), [5, 1, 9, 2])
  })
  it("adding nothing changes nothing", () => {
    assert.deepStrictEqual(addCells([5, 1], []), [5, 1])
  })
})

describe("extendSelection", () => {
  const base = [0, 10, 20]
  it("touch with Add on: a tap on an unselected cell adds it", () => {
    assert.deepStrictEqual(extendSelection(base, [40], "tap-toggle"), [0, 10, 20, 40])
  })
  it("touch with Add on: a tap on a selected cell removes it", () => {
    assert.deepStrictEqual(extendSelection(base, [10], "tap-toggle"), [0, 20])
  })
  it("touch with Add on: a drag adds every cell it crosses, even one it started on", () => {
    assert.deepStrictEqual(extendSelection(base, [10, 11, 12], "tap-toggle"), [0, 10, 20, 11, 12])
  })
  it("Ctrl/Cmd: a click toggles", () => {
    assert.deepStrictEqual(extendSelection(base, [40], "toggle"), [0, 10, 20, 40])
    assert.deepStrictEqual(extendSelection(base, [20], "toggle"), [0, 10])
  })
  it("Ctrl/Cmd: a drag from an unselected cell adds", () => {
    assert.deepStrictEqual(extendSelection(base, [30, 20, 21], "toggle"), [0, 10, 20, 30, 21])
  })
  it("Ctrl/Cmd: a drag from a selected cell removes", () => {
    assert.deepStrictEqual(extendSelection(base, [10, 11, 20], "toggle"), [0])
  })
  it("Shift: a click or drag only adds, never removes", () => {
    assert.deepStrictEqual(extendSelection(base, [10], "add"), base)
    assert.deepStrictEqual(extendSelection(base, [10, 11], "add"), [0, 10, 20, 11])
  })
  it("an empty gesture leaves the selection as it was", () => {
    for (const how of ["add", "toggle", "tap-toggle"] as const) assert.deepStrictEqual(extendSelection(base, [], how), base)
  })
})

describe("backClearsSelection (3A)", () => {
  it("clears two or more cells", () => {
    assert.isTrue(backClearsSelection([1, 2], false))
  })
  it("clears while Add is on, whatever is selected", () => {
    assert.isTrue(backClearsSelection([], true))
    assert.isTrue(backClearsSelection([5], true))
  })
  it("one cell or none, Add off: Back leaves as before", () => {
    assert.isFalse(backClearsSelection([5], false))
    assert.isFalse(backClearsSelection([], false))
  })
})
