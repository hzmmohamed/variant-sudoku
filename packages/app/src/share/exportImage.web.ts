/** Web: render offscreen, then the Web Share API with the file, or a download. */
import { drawAsImage } from "@shopify/react-native-skia"
import type { ReactElement } from "react"

export const shareImage = async (element: ReactElement, width: number, height: number, title: string, message: string): Promise<void> => {
  const image = await drawAsImage(element, { width, height })
  if (!image) throw new Error("Couldn't draw the card.")
  const b64 = image.encodeToBase64()
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  const file = new File([bytes], "variant-sudoku.png", { type: "image/png" })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.share && nav.canShare?.({ files: [file] })) {
    await nav.share({ files: [file], title, text: message })
    return
  }
  const a = document.createElement("a")
  a.href = `data:image/png;base64,${b64}`
  a.download = "variant-sudoku.png"
  document.body.appendChild(a)
  a.click()
  a.remove()
}
