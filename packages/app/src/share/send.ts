/** Send a link or a file through the system share sheet (native). */
import { File, Paths } from "expo-file-system"
import * as Sharing from "expo-sharing"
import { Share } from "react-native"

/** "copied" when the platform had no share sheet and the link went to the clipboard instead. */
export const sendLink = async (url: string, message: string, title: string): Promise<"shared" | "copied"> => {
  await Share.share({ message: message ? `${message} ${url}` : url, title })
  return "shared"
}

export const sendFile = async (name: string, text: string, title: string): Promise<void> => {
  const file = new File(Paths.cache, name)
  file.create({ overwrite: true })
  file.write(text)
  await Sharing.shareAsync(file.uri, { mimeType: "application/json", dialogTitle: title })
}

/** Text of a file shared into the app (a content:// or file:// uri). */
export const readSharedFile = async (uri: string): Promise<string> => new File(uri).text()
