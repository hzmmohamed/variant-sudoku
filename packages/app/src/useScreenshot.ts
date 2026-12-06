/**
 * Calls `onShot` when the user takes a screenshot (Android 14+ detects it
 * without any permission; older Android would need a media permission, so
 * the nudge is simply skipped there, as the UX audit asks).
 */
import * as ScreenCapture from "expo-screen-capture"
import { useEffect, useRef } from "react"
import { Platform } from "react-native"

export const useScreenshot = (enabled: boolean, onShot: () => void) => {
  const cb = useRef(onShot)
  cb.current = onShot
  useEffect(() => {
    if (!enabled || (Platform.OS === "android" && Number(Platform.Version) < 34)) return
    const sub = ScreenCapture.addScreenshotListener(() => cb.current())
    return () => sub.remove()
  }, [enabled])
}
