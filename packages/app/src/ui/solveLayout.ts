/**
 * Where the board and the tools go on the solving screen (design/solve-layout,
 * design/tablet-tools). Pure: window size and insets in, sizes out, so it can
 * be checked without a device.
 *
 * - Phone column (narrow screens): the board on top, sized against the
 *   smallest keys (48), then the keys grow into what's left, up to 80.
 * - Side by side (tablet-tools 2A): only when the window is at least
 *   700 wide, at least as wide as tall, and the tabs beside the board keep
 *   44 to the touch (a square split-screen window stacks). Portrait tablets and foldables
 *   stack like phones instead, with tablet keys (60) and no 600 cap: the board
 *   is as big as the height allows, the tools under it 480 to 720 wide.
 * - Side by side, the board yields (1A): the tools column keeps room for six
 *   60 px tabs with their names plus the lens and bulb, and the board takes
 *   the rest, capped at 58% of the width as before. It yields at most 15%, so
 *   a small landscape phone never gets a cramped board for the sake of names
 *   (the tabs there stay >= 44 and show names only where they fit).
 * - Three aids (lens, hint, Add; design/multi-select 6A): the lens stays in
 *   the row only where the six tabs keep 42 px (44 to the touch) in a column,
 *   or 60 px (their names) side by side and on big stacked screens; elsewhere
 *   it lives in the ⋯ menu. The tools never shrink the board for it.
 */
import type { Mode } from "../useSolve"

/** The mode tabs, in order (design/letters 1A). */
export const MODES: ReadonlyArray<readonly [Mode, string]> = [
  ["digit", "Digit"],
  ["letters", "Letters"],
  ["corner", "Corner"],
  ["centre", "Centre"],
  ["colour", "Colour"],
  ["pen", "Pen"],
]
/** Between keys, and between the mode bar and the aids. */
export const GAP = 6
/** Mode bar height (and the aids beside it): 52, or 56 beside the tallest keys. */
export const MODE_H = 52
export const MODE_H_TALL = 56
/** Gap between the mode bar and the pad. */
export const MODE_GAP = 10
/** One segment of the aids control (lens, bulb). */
export const AID_W = 44
/** The narrowest tab that shows its name (design/tablet-tools 3: yes): "Corner" at normal text size. */
export const TAB_NAMED = 60
export const padHeight = (keyH: number) => 3 * keyH + 2 * GAP

export const TOP_BAR = 48
/** Space the column always keeps between the board and the tools. */
export const COL_GAP = 16
/** The screen's own padding, either side. */
const SCREEN_PAD = 8
/** The tools column's padding, either side. */
const TOOLS_PAD = 4
const MODE_BAR = MODE_H + MODE_GAP
const KEY_MIN = 48
const KEY_TABLET = 60
const KEY_MAX = 80
/** Side by side from this width (and only when the window is landscape-ish). */
export const SIDE_MIN_WIDTH = 700
/** Phones: the column is never wider than this. */
const PHONE_MAX_W = 600
/** Stacked on a big screen: the tools are never wider than this. */
const STACK_TOOLS_MAX_W = 720
/** ... and never narrower than this (six named tabs, the lens and bulb, with room to spare). */
const STACK_TOOLS_MIN_W = 480
/** Side by side, the board yields at most this share of its natural size. */
const MAX_YIELD = 0.15

/** The tools column, side by side: six named tabs, the bar's padding, a gap, the lens and bulb (bordered), its own padding. */
export const TOOLS_COLUMN_MIN = MODES.length * TAB_NAMED + 8 + GAP + (2 * AID_W + 2) + 2 * TOOLS_PAD

export interface SolveLayoutInput {
  readonly width: number
  readonly height: number
  readonly insetTop: number
  readonly insetBottom: number
}

export interface SolveLayout {
  /** Board and tools side by side (rules docked beside the board); else one column with the rules in a sheet. */
  readonly side: boolean
  /** One column on a big screen (portrait tablet or foldable). */
  readonly wide: boolean
  readonly boardSize: number
  readonly keyH: number
  readonly modeH: number
  readonly toolsH: number
  /** Height left over once board and tools fit (column layouts). */
  readonly free: number
  readonly boardTop: number
  /** Between the board and the tools (column layouts; side by side: unlimited). */
  readonly gapUnderBoard: number
  /** The content column's max width (phones), if any. */
  readonly maxWidth: number | undefined
  /** The tools column's width, padding included (big stacked screens), if fixed. */
  readonly toolsWidth: number | undefined
  /** The pairs lens fits in the row beside the hint and Add (6A); else it lives in ⋯. */
  readonly lensInRow: boolean
}

/** The touch size every tab keeps. */
const TAB_TOUCH = 44
/** The tools column's width beside a board of this size. */
const columnBeside = (width: number, board: number) => width - 2 * SCREEN_PAD - COL_GAP - board
/** One tab's width in a tools column this wide beside `aids` aid segments (with 2, the inverse of TOOLS_COLUMN_MIN). */
const tabIn = (column: number, aids = 2) => (column - 2 * TOOLS_PAD - (aids * AID_W + aids) - GAP - 8) / MODES.length
/** The narrowest a tab may be drawn in a column (44 to the touch with its 1 px side slop). */
const TAB_DRAWN = 42

/** Side by side, the board yields to the tools (1A), at most MAX_YIELD of its natural size. */
const sideBoard = (width: number, height: number, insetTop: number, insetBottom: number) => {
  const natural = Math.min(height - insetTop - insetBottom - TOP_BAR - 24, width * 0.58)
  const yielded = columnBeside(width, 0) - TOOLS_COLUMN_MIN
  return Math.floor(Math.min(natural, Math.max(yielded, natural * (1 - MAX_YIELD))))
}

export function solveLayout({ width, height, insetTop, insetBottom }: SolveLayoutInput): SolveLayout {
  const side = width >= SIDE_MIN_WIDTH && width >= height && tabIn(columnBeside(width, sideBoard(width, height, insetTop, insetBottom))) >= TAB_TOUCH
  const wide = !side && width >= SIDE_MIN_WIDTH
  const avail = height - insetTop - insetBottom - TOP_BAR - COL_GAP
  let boardSize: number
  let keyH: number
  if (side) {
    boardSize = sideBoard(width, height, insetTop, insetBottom)
    keyH = KEY_TABLET
  } else if (wide) {
    // as big as the height allows with tablet keys; the keys grow only if the width stops the board first
    boardSize = Math.floor(Math.min(width - 2 * SCREEN_PAD, avail - MODE_BAR - padHeight(KEY_TABLET) - 8))
    keyH = Math.max(KEY_TABLET, Math.min(KEY_MAX, Math.floor((avail - boardSize - MODE_BAR - 8 - 2 * GAP) / 3)))
  } else {
    // board first (3A): sized against the smallest tools, then the keys grow into what's left
    boardSize = Math.floor(Math.min(Math.min(width, PHONE_MAX_W) - 2 * SCREEN_PAD, avail - MODE_BAR - padHeight(KEY_MIN), 560))
    keyH = Math.max(KEY_MIN, Math.min(KEY_MAX, Math.floor((avail - boardSize - MODE_BAR - 4 - 48) / 3)))
  }
  const modeH = keyH >= 76 ? MODE_H_TALL : MODE_H
  const toolsH = modeH + MODE_GAP + padHeight(keyH)
  // split evenly: above the board, and above the tools, where the toast and the lens line float
  const free = avail - boardSize - toolsH - 8
  const boardTop = side ? 0 : Math.max(0, Math.min(free, Math.floor((free + COL_GAP) / 2) - COL_GAP / 2))
  const gapUnderBoard = side ? Number.POSITIVE_INFINITY : free + COL_GAP - boardTop
  const toolsWidth = wide ? Math.min(Math.max(boardSize, STACK_TOOLS_MIN_W), width - 2 * SCREEN_PAD - 2 * TOOLS_PAD, STACK_TOOLS_MAX_W) + 2 * TOOLS_PAD : undefined
  const column = side ? columnBeside(width, boardSize) : toolsWidth ?? Math.min(width, PHONE_MAX_W) - 2 * SCREEN_PAD
  const lensInRow = tabIn(column, 3) >= (side || wide ? TAB_NAMED : TAB_DRAWN)
  return {
    side,
    wide,
    boardSize,
    keyH,
    modeH,
    toolsH,
    free,
    boardTop,
    gapUnderBoard,
    maxWidth: side || wide ? undefined : PHONE_MAX_W,
    // as wide as the board, but never so narrow the tabs lose their names (a small board in a square window)
    toolsWidth,
    lensInRow,
  }
}
