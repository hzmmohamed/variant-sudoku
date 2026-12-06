/**
 * Links shared to the app from another app's share sheet (Android SEND
 * intent, text/plain). Calls `onLink` with the first URL in the text.
 */
import { useIncomingShare } from "expo-sharing"
import { useEffect, useRef } from "react"

export const useIncomingLinks = (onLink: (url: string) => void) => {
  const { sharedPayloads, clearSharedPayloads } = useIncomingShare()
  const cb = useRef(onLink)
  cb.current = onLink
  useEffect(() => {
    const text = sharedPayloads.map((p) => p.value).join(" ")
    const url = /https?:\/\/\S+/.exec(text)?.[0]
    if (url) {
      clearSharedPayloads()
      cb.current(url)
    }
  }, [sharedPayloads, clearSharedPayloads])
}
