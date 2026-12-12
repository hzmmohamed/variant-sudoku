import { assert, describe, it } from "@effect/vitest"
import { EXPLAINERS, exampleAnswer, exampleLook, examplePuzzle, judgeTap, parseExample, practiceKind, techniques } from "../src"

const fmt = (a: ReturnType<typeof exampleAnswer>) =>
  a ? [...a.eliminations.map((e) => `-${e.cell}:${e.digit}`), ...a.placements.map((p) => `=${p.cell}:${p.digit}`)].join(" ") : "none"

describe("explainers", () => {
  it("every technique the engine finds has an explainer", () => {
    const missing = techniques.map((t) => t.id).filter((id) => !(id in EXPLAINERS))
    assert.deepStrictEqual(missing, [])
  })

  for (const [id, ex] of Object.entries(EXPLAINERS)) {
    describe(id, () => {
      for (const [which, example] of [["example", ex.example], ["try one", ex.tryOne]] as const) {
        it(`the engine finds the ${which}'s step, on cells the player can see`, () => {
          const parsed = parseExample(example.rows)
          for (const c of example.construct) assert.isBelow(c, parsed.cells.length)
          const a = exampleAnswer(example, id as keyof typeof EXPLAINERS, example.construct)
          assert.isDefined(a, `${which}: no ${id} step on cells ${example.construct.join(",")}`)
          // draws as its own small puzzle
          const { puzzle, view } = examplePuzzle(example)
          assert.strictEqual(view.length, puzzle.rows * puzzle.cols)
        })
      }

      it("Try one: every target is right once, anything else is wrong", () => {
        const a = exampleAnswer(ex.tryOne, id as keyof typeof EXPLAINERS, ex.tryOne.construct)!
        const parsed = parseExample(ex.tryOne.rows)
        const targets = practiceKind(a) === "place" ? a.placements.map((p) => ({ cell: p.cell })) : a.eliminations
        const found: Array<{ cell: number; digit?: string }> = []
        targets.forEach((t, i) => {
          const v = judgeTap(a, found, t)
          assert.strictEqual(v._tag, "Right")
          if (v._tag === "Right") assert.strictEqual(v.left, targets.length - i - 1)
          found.push(t)
          assert.strictEqual(judgeTap(a, found, t)._tag, "Again")
        })
        // Every other visible mark (or cell) is wrong.
        parsed.cells.forEach((c, cell) => {
          if (practiceKind(a) === "place") {
            if (!targets.some((t) => t.cell === cell)) assert.strictEqual(judgeTap(a, [], { cell })._tag, "Wrong")
          } else
            for (const digit of c.centre)
              if (!targets.some((t) => t.cell === cell && "digit" in t && t.digit === digit)) assert.strictEqual(judgeTap(a, [], { cell, digit })._tag, "Wrong")
        })
      })
    })
  }

  it("Play's first step tints the houses its copy names", () => {
    assert.deepStrictEqual(exampleLook(EXPLAINERS["naked-single"].example), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 18, 19, 20, 27])
    assert.deepStrictEqual(exampleLook(EXPLAINERS["full-house"].example), [0, 1, 2, 3, 5, 6, 7, 8])
    assert.deepStrictEqual(exampleLook(EXPLAINERS.pointing.example), [])
  })

  // The steps' copy names these digits; a change to an example shows up here.
  it("answers match what the copy says", () => {
    const got = Object.fromEntries(Object.entries(EXPLAINERS).flatMap(([id, ex]) => [
      [`${id}`, fmt(exampleAnswer(ex.example, id as keyof typeof EXPLAINERS, ex.example.construct))],
      [`${id} try`, fmt(exampleAnswer(ex.tryOne, id as keyof typeof EXPLAINERS, ex.tryOne.construct))],
    ]))
    assert.deepStrictEqual(got, {
      "already-placed": "-0:5 -8:5",
      "already-placed try": "-1:5 -3:5 -6:5 -7:5",
      "full-house": "=4:5",
      "full-house try": "=16:2",
      "hidden-single": "=2:6",
      "hidden-single try": "=2:8",
      "naked-single": "=0:8",
      "naked-single try": "=4:6",
      pointing: "-3:4 -5:4 -7:4",
      "pointing try": "-18:7 -19:7 -24:7 -26:7",
      claiming: "-10:3 -20:3",
      "claiming try": "-7:8 -24:8 -26:8",
      "naked-pair": "-3:2 -3:8 -5:8",
      "naked-pair try": "-2:3 -2:7 -5:3",
      "hidden-pair": "-0:2 -0:5 -5:5 -5:6",
      "hidden-pair try": "-0:3 -4:2 -4:3",
      "naked-triple": "-3:2 -3:6",
      "naked-triple try": "-4:1 -4:5 -8:9",
      "hidden-triple": "-0:1 -2:9 -5:1 -5:9",
      "hidden-triple try": "-0:1 -8:1 -8:2",
      "naked-quad": "-2:4 -2:5 -6:1 -6:9",
      "naked-quad try": "-5:2 -5:8 -7:3 -7:7",
      "hidden-quad": "-0:1 -2:9 -4:9 -6:3",
      "hidden-quad try": "-0:6 -6:7 -6:8",
      "x-wing": "-10:5 -16:5",
      "x-wing try": "-11:3 -14:3 -20:3 -23:3",
      swordfish: "-9:7 -13:7 -17:7",
      "swordfish try": "-18:3 -22:3 -26:3",
      "thermo-bounds": "-0:8 -0:9 -1:9 -2:1",
      "thermo-bounds try": "-1:1 -2:2 -3:3",
      "cage-sum": "-0:2 -0:4 -1:2",
      "cage-sum try": "-0:5 -1:7",
    })
  })
})
