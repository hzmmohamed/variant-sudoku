import { assert, describe, it } from "@effect/vitest"
import type { PenPoint } from "../src"
import { extendPenStroke, penCentre } from "../src"

const drag = (path: ReadonlyArray<PenPoint>, rows = 9, cols = 9): ReadonlyArray<PenPoint> =>
  path.reduce<ReadonlyArray<PenPoint>>((s, [y, x]) => extendPenStroke(s, y, x, rows, cols), [])

const isCentre = ([r, c]: PenPoint) => r % 1 === 0.5 && c % 1 === 0.5

describe("pen strokes", () => {
  it("a drag down a column gives collinear centre points, one per cell", () => {
    const path: Array<PenPoint> = []
    // Finger wanders a little left and right of the column's centre line.
    for (let y = 0.3; y <= 5.7; y += 0.05) path.push([y, 2.5 + 0.3 * Math.sin(y * 7)])
    const stroke = drag(path)
    assert.deepStrictEqual(stroke, [0, 1, 2, 3, 4, 5].map((r): PenPoint => [r + 0.5, 2.5]))
  })

  it("a jittery drag along a row adds no corner or edge points", () => {
    const path: Array<PenPoint> = []
    // Hugging the bottom edge of row 3 (y up to 3.9) and crossing cell boundaries.
    for (let x = 0.5; x <= 6.5; x += 0.04) path.push([3.5 + 0.38 * Math.sin(x * 11), x])
    const stroke = drag(path)
    assert.isTrue(stroke.every(isCentre))
    assert.isTrue(stroke.every(([r]) => r === 3.5))
    for (let i = 1; i < stroke.length; i++) assert.notDeepEqual(stroke[i], stroke[i - 1])
  })

  it("a diagonal drag that clips neighbours near corners stays diagonal", () => {
    const path: Array<PenPoint> = []
    // Slightly off the true diagonal, so the finger crosses into (0,1), (1,2)… near corners.
    for (let t = 0.5; t <= 4.5; t += 0.02) path.push([t - 0.06, t + 0.06])
    assert.deepStrictEqual(drag(path), [0, 1, 2, 3, 4].map((i): PenPoint => [i + 0.5, i + 0.5]))
  })

  it("dedupes consecutive repeats but allows returning to a cell", () => {
    const stroke = drag([[0.5, 0.5], [0.5, 0.6], [0.5, 1.5], [0.5, 1.4], [0.5, 0.5]])
    assert.deepStrictEqual(stroke, [[0.5, 0.5], [0.5, 1.5], [0.5, 0.5]])
  })

  it("the first touch clamps onto the grid; later points off the grid are ignored", () => {
    assert.deepStrictEqual(penCentre(-0.2, 9.3, 9, 9), [0.5, 8.5])
    assert.deepStrictEqual(drag([[-0.2, 9.3], [-0.5, 9.5], [1.5, 8.5]]), [[0.5, 8.5], [1.5, 8.5]])
  })
})
