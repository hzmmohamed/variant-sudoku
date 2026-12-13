/**
 * Keyboard and mouse (design/multi-select 3A / 4A). Native: nothing held, no
 * Esc; the web build (`keys.web.ts`) reads the real keys.
 */
import { type RefObject, useRef } from "react"

export interface Modifiers {
  /** Ctrl (Cmd on a Mac) is held: a click or drag toggles cells. */
  readonly toggle: boolean
  /** Shift is held: a click or drag only adds cells. */
  readonly add: boolean
}

const NONE: Modifiers = { toggle: false, add: false }

/** The modifier keys held right now (read it inside a gesture). */
export const useModifiers = (): RefObject<Modifiers> => useRef(NONE)

/** Esc pressed while `enabled`. */
export const useEscape = (_enabled: boolean, _onEscape: () => void): void => undefined
