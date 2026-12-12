/**
 * App settings: your name, the room server, and this device's actor id.
 * The default room server comes from EXPO_PUBLIC_ROOM_SERVER at build time.
 */
import { randomId } from "@variant-sudoku/core"
import { useCallback, useEffect, useState } from "react"
import { Platform } from "react-native"
import { store } from "./storage/store"
import type { Settings } from "./storage/types"

// Build-time default; the web app served by the room server uses its own origin.
export const DEFAULT_SERVER =
  process.env.EXPO_PUBLIC_ROOM_SERVER ||
  (Platform.OS === "web" && typeof location !== "undefined" && location.protocol.startsWith("http") ? location.origin : "")

const DEFAULTS = { showClock: true, idlePause: true, screenshotNudge: true, haptics: true }

export const useSettings = () => {
  const [settings, setSettings] = useState<Settings | undefined>()
  useEffect(() => {
    // The app waits for settings before showing anything, so this must always
    // end with settings set: a failure falls back to defaults (not saved, so the
    // next start tries again) instead of leaving a blank screen.
    const load = async (): Promise<Settings> => {
      const saved = await store.getSettings().catch(() => ({}) as Partial<Settings>)
      const full: Settings = {
        ...DEFAULTS,
        ...saved,
        name: saved.name ?? "",
        server: saved.server || DEFAULT_SERVER,
        actor: saved.actor ?? randomId(12),
      }
      if (!saved.actor) await store.putSettings(full)
      return full
    }
    load()
      .catch((e: unknown) => {
        console.error("settings: falling back to defaults", e)
        return { ...DEFAULTS, name: "", server: DEFAULT_SERVER, actor: `device${Date.now().toString(36)}` }
      })
      .then(setSettings)
  }, [])
  const update = useCallback((next: Partial<Settings>) => {
    setSettings((s) => {
      if (!s) return s
      const full = { ...s, ...next }
      void store.putSettings(full)
      return full
    })
  }, [])
  return { settings, update }
}
