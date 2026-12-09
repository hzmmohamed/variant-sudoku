/** Web: the Web Share API where there is one, else the clipboard / a download. */
import * as Clipboard from "expo-clipboard"

export const sendLink = async (url: string, message: string, title: string): Promise<"shared" | "copied"> => {
  const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> }
  if (nav.share) {
    await nav.share({ title, text: message, url })
    return "shared"
  }
  await Clipboard.setStringAsync(url)
  return "copied"
}

export const sendFile = async (name: string, text: string, _title: string): Promise<void> => {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }))
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

export const readSharedFile = async (uri: string): Promise<string> => (await fetch(uri)).text()
