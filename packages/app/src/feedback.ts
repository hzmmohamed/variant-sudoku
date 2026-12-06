/** Send feedback to the room server (Cloudflare: R2; self-hosted: files). */
import type { Feedback } from "@variant-sudoku/core"
import * as Application from "expo-application"
import { Platform } from "react-native"

export const appVersion = (): string => Application.nativeApplicationVersion ?? "web"

export const sendFeedback = async (server: string, feedback: Feedback): Promise<void> => {
  if (!server) throw new Error("No room server set (Settings), so feedback has nowhere to go yet.")
  const body: Feedback = {
    ...feedback,
    context: { ...feedback.context, platform: `${Platform.OS} ${String(Platform.Version)}`, appVersion: appVersion() },
  }
  const res = await fetch(`${server.replace(/\/+$/, "")}/feedback`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`The server said ${res.status}. Try again later.`)
}
