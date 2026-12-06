/**
 * The built-in demo puzzle: the fictional "Thermal Drift" from the mockups,
 * written as f-puzzles JSON so it goes through the same importer as real
 * links. It is a layout demo, not a uniquely solvable puzzle.
 */
import { decodeFPuzzles, type Puzzle } from "@variant-sudoku/core"
import { Effect } from "effect"

const givens: Record<string, number> = {
  R1C5: 7, R3C3: 3, R5C1: 1, R5C9: 9, R7C7: 5, R9C5: 2, R4C6: 6, R2C8: 4,
}

const json = {
  size: 9,
  title: "Thermal Drift",
  author: "Ines Moreau",
  ruleset:
    "Normal sudoku rules apply.\nTHERMO: digits increase from the bulb.\nGERMAN WHISPERS: adjacent digits on the green line differ by at least 5.\nKILLER: digits in a cage sum to the total and don't repeat.",
  grid: Array.from({ length: 9 }, (_, r) =>
    Array.from({ length: 9 }, (_, c) => {
      const v = givens[`R${r + 1}C${c + 1}`]
      return v === undefined ? {} : { value: v, given: true }
    }),
  ),
  thermometer: [{ lines: [["R8C1", "R7C1", "R6C2", "R6C3", "R5C4"]] }],
  whispers: [{ lines: [["R1C7", "R2C7", "R3C8", "R4C8", "R4C9"]] }],
  killercage: [
    { cells: ["R1C1", "R1C2", "R2C1"], value: "12" },
    { cells: ["R8C8", "R8C9", "R9C9"], value: "20" },
  ],
}

export const thermalDrift: Puzzle = Effect.runSync(decodeFPuzzles(json, "built-in demo"))
