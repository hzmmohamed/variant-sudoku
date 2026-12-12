/**
 * What a key press means, as SolveOps, and how to undo them.
 *
 * Rules follow SudokuPad, so solvers don't have to relearn them:
 * - Digit mode: write the digit in every selected empty-or-filled cell; if
 *   every selected cell already shows it, clear them instead.
 * - Corner/centre: toggle the mark; on when any selected cell lacks it,
 *   off when all have it. Cells holding a digit are skipped.
 * - Colour: the same toggle for colour index n.
 * Givens are never targeted.
 */
import type { CellView, MarkMode, PenStroke, SolveOp } from "./board"
import type { CellIndex } from "./puzzle"

export type InputMode = "digit" | MarkMode | "colour"

export const opsForKey = (
  view: ReadonlyArray<CellView>,
  selection: ReadonlyArray<CellIndex>,
  mode: InputMode,
  key: string,
): Array<SolveOp> => {
  const open = selection.filter((i) => view[i] !== undefined && !view[i]!.given)
  if (open.length === 0) return []
  switch (mode) {
    case "digit": {
      const all = open.every((i) => view[i]!.value === key)
      return [{ _tag: "SetValue", cells: open, digit: all ? null : key }]
    }
    case "corner":
    case "centre": {
      // Letters are values only (design/letters, round 2): never a mark.
      if (isLetter(key)) return []
      const targets = open.filter((i) => view[i]!.value === null)
      if (targets.length === 0) return []
      const all = targets.every((i) => view[i]![mode].includes(key))
      return [{ _tag: "SetMark", cells: targets, mode, digit: key, on: !all }]
    }
    case "colour": {
      const colour = Number(key)
      const all = open.every((i) => view[i]!.colours.includes(colour))
      return [{ _tag: "SetColour", cells: open, colour, on: !all }]
    }
  }
}

/** Delete: clear what the current mode edits (digits first in digit mode). */
export const opsForDelete = (
  view: ReadonlyArray<CellView>,
  selection: ReadonlyArray<CellIndex>,
  mode: InputMode,
): Array<SolveOp> => {
  const open = selection.filter((i) => view[i] !== undefined && !view[i]!.given)
  if (open.length === 0) return []
  switch (mode) {
    case "digit": {
      const filled = open.filter((i) => view[i]!.value !== null)
      if (filled.length > 0) return [{ _tag: "SetValue", cells: filled, digit: null }]
      return [
        { _tag: "ClearMarks", cells: open, mode: "corner" },
        { _tag: "ClearMarks", cells: open, mode: "centre" },
      ]
    }
    case "corner":
    case "centre":
      return [{ _tag: "ClearMarks", cells: open, mode }]
    case "colour":
      return [{ _tag: "ClearColours", cells: open }]
  }
}

/**
 * Ops that put the touched cells back the way `before` shows them. Applied
 * with newer stamps, they undo `ops` without rewriting history, so undo works
 * the same for one player or two.
 */
export const inverseOps = (
  before: ReadonlyArray<CellView>,
  ops: ReadonlyArray<SolveOp>,
  penBefore: ReadonlyArray<PenStroke> = [],
): Array<SolveOp> => {
  const out: Array<SolveOp> = []
  const restoreMarks = (cells: ReadonlyArray<CellIndex>, mode: MarkMode) => {
    out.push({ _tag: "ClearMarks", cells, mode })
    for (const i of cells) {
      for (const digit of before[i]![mode]) out.push({ _tag: "SetMark", cells: [i], mode, digit, on: true })
    }
  }
  const restoreColours = (cells: ReadonlyArray<CellIndex>) => {
    out.push({ _tag: "ClearColours", cells })
    for (const i of cells) {
      for (const colour of before[i]!.colours) out.push({ _tag: "SetColour", cells: [i], colour, on: true })
    }
  }
  for (const op of ops) {
    switch (op._tag) {
      case "SetValue":
        for (const i of op.cells) out.push({ _tag: "SetValue", cells: [i], digit: before[i]!.value })
        break
      case "SetMark":
      case "ClearMarks":
        restoreMarks(op.cells, op.mode)
        break
      case "SetColour":
      case "ClearColours":
        restoreColours(op.cells)
        break
      case "SetPen": {
        const prev = penBefore.find((p) => p.id === op.id)
        out.push({ _tag: "SetPen", cells: [], id: op.id, points: prev ? prev.points : null })
        break
      }
    }
  }
  return out
}

/**
 * Letter placeholders (design/letters): A–I stand for digits whose relations
 * you know but whose values you don't. They are ordinary values ("A" instead
 * of "1"), so they sync, undo and share like digits. Since round 2 they go in
 * as values only (the Letters tab); `opsForKey` refuses them as marks, but
 * letter marks written earlier still resolve.
 */
const LETTERS = "ABCDEFGHI"

/** The letter keys for a grid whose digits run 1..size. */
export const letterKeys = (size: number): Array<string> => LETTERS.slice(0, Math.min(9, size)).split("")

export const isLetter = (key: string): boolean => key.length === 1 && LETTERS.includes(key)

/**
 * "A is 4": every A, as a cell's value or in its corner or centre marks,
 * becomes the digit. Givens are never touched. Commit as one step so one
 * undo brings every A back.
 */
export const opsForResolveLetter = (view: ReadonlyArray<CellView>, letter: string, digit: string): Array<SolveOp> => {
  const ops: Array<SolveOp> = []
  const values = view.flatMap((c, i) => (!c.given && c.value === letter ? [i] : []))
  if (values.length > 0) ops.push({ _tag: "SetValue", cells: values, digit })
  for (const mode of ["corner", "centre"] as const) {
    const marked = view.flatMap((c, i) => (!c.given && c[mode].includes(letter) ? [i] : []))
    if (marked.length === 0) continue
    ops.push({ _tag: "SetMark", cells: marked, mode, digit: letter, on: false })
    const missing = marked.filter((i) => !view[i]![mode].includes(digit))
    if (missing.length > 0) ops.push({ _tag: "SetMark", cells: missing, mode, digit, on: true })
  }
  return ops
}

/**
 * Solved: matches the setter's solution when there is one, otherwise every
 * cell holds a digit (a letter placeholder is not an answer).
 */
export const isSolved = (view: ReadonlyArray<CellView>, solution?: string): boolean =>
  solution !== undefined && solution.length === view.length
    ? view.every((c, i) => c.value === solution[i])
    : view.every((c) => c.value !== null && !isLetter(c.value))
