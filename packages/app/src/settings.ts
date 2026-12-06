/**
 * App settings: your name, the room server, and this device's actor id.
 * The default room server comes from EXPO_PUBLIC_ROOM_SERVER at build time.
 */
import { randomId } from "@variant-sudoku/core"
import { useCallback, useEffect, useState } from "react"
import { store } from "./storage/store"
import type { Settings } from "./storage/types"

const DEFAULT_SERVER = process.env.EXPO_PUBLIC_ROOM_SERVER ?? ""

export const useSettings = () => {
  const [settings, setSettings] = useState<Settings | undefined>()
  useEffect(() => {
    void store.getSettings().then((saved) => {
      const full: Settings = {
        name: saved.name ?? "",
        server: saved.server ?? DEFAULT_SERVER,
        actor: saved.actor ?? randomId(12),
      }
      setSettings(full)
      if (!saved.actor) void store.putSettings(full)
    })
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
