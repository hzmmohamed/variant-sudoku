/** Render a Skia element offscreen to a PNG and open the share sheet (native). */
import { drawAsImage } from "@shopify/react-native-skia"
import { File, Paths } from "expo-file-system"
import * as Sharing from "expo-sharing"
import type { ReactElement } from "react"

export const shareImage = async (element: ReactElement, width: number, height: number, title: string, _message: string): Promise<void> => {
  const image = await drawAsImage(element, { width, height })
  if (!image) throw new Error("Couldn't draw the card.")
  const file = new File(Paths.cache, `share-${Date.now()}.png`)
  file.create({ overwrite: true })
  file.write(image.encodeToBase64(), { encoding: "base64" })
  await Sharing.shareAsync(file.uri, { mimeType: "image/png", dialogTitle: title })
}
