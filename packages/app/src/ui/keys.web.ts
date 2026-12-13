/**
 * Keyboard and mouse on the web (design/multi-select 3A / 4A): Ctrl/Cmd and
 * Shift held while clicking, and Esc.
 */
import { type RefObject, useEffect, useRef } from "react"
import type { Modifiers } from "./keys"

export type { Modifiers } from "./keys"

const read = (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): Modifiers => ({ toggle: e.ctrlKey || e.metaKey, add: e.shiftKey })

/** The modifier keys held right now, kept current from every key and pointer event (read it inside a gesture). */
export const useModifiers = (): RefObject<Modifiers> => {
  const held = useRef<Modifiers>({ toggle: false, add: false })
  useEffect(() => {
    const update = (e: KeyboardEvent | PointerEvent) => {
      held.current = read(e)
    }
    const reset = () => {
      held.current = { toggle: false, add: false }
    }
    // capture: the pointer's own modifiers land before the board's gesture sees the press
    window.addEventListener("pointerdown", update, true)
    window.addEventListener("keydown", update, true)
    window.addEventListener("keyup", update, true)
    window.addEventListener("blur", reset)
    return () => {
      window.removeEventListener("pointerdown", update, true)
      window.removeEventListener("keydown", update, true)
      window.removeEventListener("keyup", update, true)
      window.removeEventListener("blur", reset)
    }
  }, [])
  return held
}

/** Esc pressed while `enabled`. */
export const useEscape = (enabled: boolean, onEscape: () => void): void => {
  const handler = useRef(onEscape)
  handler.current = onEscape
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return
      handler.current()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [enabled])
}
