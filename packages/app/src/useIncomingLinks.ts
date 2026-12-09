/**
 * Links and files shared to the app from another app's share sheet (Android
 * SEND intent: text/plain, and application/json for Cellmates share files).
 * Calls `onLink` with the first link in a text, `onFile` with a file's text.
 */
import { useIncomingShare } from "expo-sharing"
import { useEffect, useRef } from "react"
import { readSharedFile } from "./share/send"

export const useIncomingLinks = (onLink: (url: string) => void, onFile?: (text: string) => void) => {
  const { sharedPayloads, clearSharedPayloads } = useIncomingShare()
  const cb = useRef({ onLink, onFile })
  cb.current = { onLink, onFile }
  useEffect(() => {
    const file = sharedPayloads.find((p) => p.shareType === "file" || /json/.test(p.mimeType ?? ""))
    if (file && file.value) {
      // Read before clearing: clearing deletes the shared copy.
      void readSharedFile(file.value)
        .then((text) => cb.current.onFile?.(text))
        .catch(() => cb.current.onFile?.(""))
        .finally(() => clearSharedPayloads())
      return
    }
    const text = sharedPayloads.map((p) => p.value).join(" ")
    const url = /(?:https?|cellmates):\/\/\S+/.exec(text)?.[0]
    if (url) {
      clearSharedPayloads()
      cb.current.onLink(url)
    }
  }, [sharedPayloads, clearSharedPayloads])
}
