import type { CellIndex, Invite, Puzzle, SolveEvent } from "@variant-sudoku/core"

/**
 * A puzzle in the library, with everything written on it.
 *
 * Interim format until sync lands: the event list here becomes the EventLog
 * journal, and `SavedPuzzle` the library index over it.
 */
export interface SavedPuzzle {
  readonly id: string
  readonly puzzle: Puzzle
  readonly events: ReadonlyArray<SolveEvent>
  readonly createdAt: number
  readonly updatedAt: number
  /** Cells holding a digit (givens included), for the library's progress line. */
  readonly filled: number
  readonly solved: boolean
  /** Active solving time on this device. */
  readonly elapsedMs?: number
  /** The shared room this puzzle is solved in, if any. */
  readonly invite?: Invite
  /** The rules were shown once (first open opens them with "Start solving"). */
  readonly rulesSeen?: boolean
  /** Cells selected when you last left the board (the library lights them). */
  readonly lastSelection?: ReadonlyArray<CellIndex>
  /** Shown after the title in the library, e.g. "from a link" for a copy opened from a share. */
  readonly label?: string
  /** Partner names seen in the room, for the solved panel and story. */
  readonly partnerNames?: Readonly<Record<string, string>>
  /** This solve's route was added to the puzzle's map (design/solve-paths). */
  readonly routeShared?: boolean
}

export interface Settings {
  /** Shown to your partner. */
  readonly name: string
  /** Room server base URL; empty means solving together is off. */
  readonly server: string
  /** This device's stable id in solve logs and rooms. */
  readonly actor: string
  readonly showClock: boolean
  /** Pause after 5 minutes without a touch. */
  readonly idlePause: boolean
  /** Offer a share card after a screenshot. */
  readonly screenshotNudge: boolean
  readonly haptics: boolean
  /** Colour palette id (theme.ts `palettes`, design/palettes); missing means Paper. */
  readonly palette?: string
  /** Light or dark, or follow the system (the default). */
  readonly appearance?: "system" | "light" | "dark"
  /** A faint pattern on each solver colour (design/board-contrast 3B). */
  readonly colourPatterns?: boolean
  /** A quiet ring on the hint bulb after a long stuck stretch (design/hints round 3). On unless turned off. */
  readonly stuckGlow?: boolean
  /** Highlight pairs and triples in centre marks (design/hints, 2A lens key). */
  readonly pairs?: boolean
  /** The first-launch cards were shown (design/onboarding). */
  readonly introSeen?: boolean
  /** The first-puzzle tips were shown. */
  readonly tipsSeen?: boolean
  /** The puzzle on screen, so the app reopens on it after being closed (design/progress-trust, 4). */
  readonly openPuzzle?: string | undefined
  /** Feedback that couldn't be sent yet (retried on start). */
  readonly pendingFeedback?: ReadonlyArray<string>
  /** Add each solve's route to the puzzle's map without asking (design/solve-paths 3A). */
  readonly shareRoutes?: boolean
}

export interface Store {
  readonly list: () => Promise<Array<SavedPuzzle>>
  readonly get: (id: string) => Promise<SavedPuzzle | undefined>
  readonly put: (saved: SavedPuzzle) => Promise<void>
  readonly remove: (id: string) => Promise<void>
  readonly getSettings: () => Promise<Partial<Settings>>
  readonly putSettings: (settings: Settings) => Promise<void>
}

/** Stable id for a puzzle: from its link when it has one, so re-importing reopens it. */
export const puzzleId = (puzzle: Puzzle): string => {
  const key = puzzle.meta.origin ?? `${puzzle.meta.title ?? ""}|${puzzle.meta.author ?? ""}|${JSON.stringify(puzzle.givens)}`
  // FNV-1a, 32-bit, as hex.
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, "0")
}
