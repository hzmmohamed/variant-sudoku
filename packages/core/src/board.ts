/**
 * Solve state: what the players have written on the board.
 *
 * Every edit is a {@link SolveEvent}. State is a fold over events in which
 * each field is a last-writer-wins register keyed by its {@link Stamp}. The
 * result therefore does not depend on the order events arrive in, which is
 * what lets two players edit at once over any transport (WebRTC data channel,
 * EventLog sync) and end up with the same board.
 *
 * Granularity is chosen so concurrent edits merge instead of clobbering:
 * - value: one register per cell
 * - pencil marks and colours: one register per (cell, mode, digit/colour), so
 *   one player adding a 3 while the other adds a 7 keeps both
 * - "clear" ops raise a per-cell floor; registers older than the floor read as off
 */
import { Schema } from "effect"
import type { CellIndex, Puzzle } from "./puzzle"

// ---------------------------------------------------------------------------
// Stamps: a hybrid logical clock, so events order sensibly across devices
// whose wall clocks disagree, while still carrying real time for replay.

export const Stamp = Schema.Struct({
  /** `<wall ms, 13 digits>.<counter, 4 digits>`: sorts as a string. */
  t: Schema.String,
  actor: Schema.String,
})
export type Stamp = typeof Stamp.Type

export const compareStamps = (a: Stamp, b: Stamp): number =>
  a.t < b.t ? -1 : a.t > b.t ? 1 : a.actor < b.actor ? -1 : a.actor > b.actor ? 1 : 0

const encodeT = (wall: number, counter: number): string =>
  `${String(wall).padStart(13, "0")}.${String(counter).padStart(4, "0")}`

const decodeT = (t: string): readonly [wall: number, counter: number] => {
  const [w, c] = t.split(".")
  return [Number(w), Number(c)]
}

/** Wall-clock milliseconds of a stamp, for replay and analytics. */
export const stampTime = (s: Stamp): number => decodeT(s.t)[0]

export interface Clock {
  /** A new stamp, greater than every stamp issued or observed so far. */
  readonly next: () => Stamp
  /** Fold in a stamp received from another player. */
  readonly observe: (s: Stamp) => void
}

export const makeClock = (actor: string, now: () => number = Date.now): Clock => {
  let wall = 0
  let counter = 0
  return {
    next: () => {
      const t = now()
      if (t > wall) {
        wall = t
        counter = 0
      } else {
        counter += 1
      }
      return { t: encodeT(wall, counter), actor }
    },
    observe: (s) => {
      const [w, c] = decodeT(s.t)
      if (w > wall || (w === wall && c > counter)) {
        wall = w
        counter = c
      }
    },
  }
}

// ---------------------------------------------------------------------------
// Events

const Cells = Schema.Array(Schema.Number)
export const MarkMode = Schema.Literals(["corner", "centre"])
export type MarkMode = typeof MarkMode.Type

export const SolveOp = Schema.Union([
  /** Write a digit, or clear it with `null`. */
  Schema.TaggedStruct("SetValue", { cells: Cells, digit: Schema.NullOr(Schema.String) }),
  Schema.TaggedStruct("SetMark", { cells: Cells, mode: MarkMode, digit: Schema.String, on: Schema.Boolean }),
  Schema.TaggedStruct("ClearMarks", { cells: Cells, mode: MarkMode }),
  /** Colours are palette indices; a cell can hold several, like SudokuPad. */
  Schema.TaggedStruct("SetColour", { cells: Cells, colour: Schema.Number, on: Schema.Boolean }),
  Schema.TaggedStruct("ClearColours", { cells: Cells }),
  /**
   * Pen: draw (points) or erase (null) the stroke with this id. Points are
   * [row, col] in cell units, snapped to cell centres and corners by the app.
   * `cells` is unused (empty) for pen ops.
   */
  Schema.TaggedStruct("SetPen", {
    cells: Cells,
    id: Schema.String,
    points: Schema.NullOr(Schema.Array(Schema.Tuple([Schema.Number, Schema.Number]))),
  }),
])
export type SolveOp = typeof SolveOp.Type

export const SolveEvent = Schema.Struct({ stamp: Stamp, op: SolveOp })
export type SolveEvent = typeof SolveEvent.Type

// ---------------------------------------------------------------------------
// State

interface Register<A> {
  readonly value: A
  readonly stamp: Stamp
}

interface CellState {
  value?: Register<string | null>
  readonly marks: Record<MarkMode, Map<string, Register<boolean>>>
  readonly markFloor: Partial<Record<MarkMode, Stamp>>
  readonly colours: Map<number, Register<boolean>>
  colourFloor?: Stamp
}

export interface PenStroke {
  readonly id: string
  readonly points: ReadonlyArray<readonly [number, number]>
  readonly actor: string
}

export interface CellView {
  readonly value: string | null
  readonly given: boolean
  readonly corner: ReadonlyArray<string>
  readonly centre: ReadonlyArray<string>
  readonly colours: ReadonlyArray<number>
}

const newer = (incoming: Stamp, current: Stamp | undefined) =>
  current === undefined || compareStamps(incoming, current) > 0

const writeRegister = <K, A>(map: Map<K, Register<A>>, key: K, value: A, stamp: Stamp) => {
  if (newer(stamp, map.get(key)?.stamp)) map.set(key, { value, stamp })
}

const liveKeys = <K>(map: Map<K, Register<boolean>>, floor: Stamp | undefined): Array<K> =>
  [...map]
    .filter(([, reg]) => reg.value && (floor === undefined || compareStamps(reg.stamp, floor) > 0))
    .map(([k]) => k)

/** Mutable, order-independent solve state for one puzzle. */
export class SolveState {
  private readonly cells: Array<CellState>
  private readonly given: Map<CellIndex, string>
  private readonly pen = new Map<string, Register<ReadonlyArray<readonly [number, number]> | null>>()
  private readonly seen = new Set<string>()
  private readonly log: Array<SolveEvent> = []

  constructor(readonly puzzle: Puzzle) {
    this.cells = Array.from({ length: puzzle.rows * puzzle.cols }, () => ({
      marks: { corner: new Map(), centre: new Map() },
      markFloor: {},
      colours: new Map(),
    }))
    this.given = new Map(puzzle.givens.map((g) => [g.cell, g.digit]))
  }

  /** Apply an event. Duplicates (same stamp) are ignored, so redelivery is harmless. */
  apply(event: SolveEvent): boolean {
    const key = `${event.stamp.t}|${event.stamp.actor}`
    if (this.seen.has(key)) return false
    this.seen.add(key)
    this.log.push(event)
    const { stamp, op } = event
    if (op._tag === "SetPen") {
      writeRegister(this.pen, op.id, op.points, stamp)
      return true
    }
    for (const index of op.cells) {
      const cell = this.cells[index]
      if (cell === undefined) continue
      switch (op._tag) {
        case "SetValue":
          if (!this.given.has(index) && newer(stamp, cell.value?.stamp)) cell.value = { value: op.digit, stamp }
          break
        case "SetMark":
          writeRegister(cell.marks[op.mode], op.digit, op.on, stamp)
          break
        case "ClearMarks":
          if (newer(stamp, cell.markFloor[op.mode])) cell.markFloor[op.mode] = stamp
          break
        case "SetColour":
          writeRegister(cell.colours, op.colour, op.on, stamp)
          break
        case "ClearColours":
          if (newer(stamp, cell.colourFloor)) cell.colourFloor = stamp
          break
      }
    }
    return true
  }

  cell(index: CellIndex): CellView {
    const cell = this.cells[index]!
    const given = this.given.get(index)
    const sortDigits = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true })
    return {
      value: given ?? cell.value?.value ?? null,
      given: given !== undefined,
      corner: liveKeys(cell.marks.corner, cell.markFloor.corner).sort(sortDigits),
      centre: liveKeys(cell.marks.centre, cell.markFloor.centre).sort(sortDigits),
      colours: liveKeys(cell.colours, cell.colourFloor).sort((a, b) => a - b),
    }
  }

  /** Pen strokes currently drawn, oldest first. */
  penStrokes(): Array<PenStroke> {
    return [...this.pen]
      .filter(([, reg]) => reg.value !== null)
      .sort(([, a], [, b]) => compareStamps(a.stamp, b.stamp))
      .map(([id, reg]) => ({ id, points: reg.value!, actor: reg.stamp.actor }))
  }

  /** All cells, row-major. */
  view(): Array<CellView> {
    return this.cells.map((_, i) => this.cell(i))
  }

  /** Every event applied so far, in causal (stamp) order: the replay / analytics log. */
  history(): Array<SolveEvent> {
    return [...this.log].sort((a, b) => compareStamps(a.stamp, b.stamp))
  }
}

/**
 * The board after a list of events, for a still picture of a solve (the
 * library's thumbnails). Order does not matter, as with `SolveState`.
 */
export const boardAfter = (puzzle: Puzzle, events: ReadonlyArray<SolveEvent>): Array<CellView> => {
  const s = new SolveState(puzzle)
  for (const e of events) s.apply(e)
  return s.view()
}
