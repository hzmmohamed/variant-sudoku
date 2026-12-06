/**
 * Feedback client (design/ux-audit §3 Feedback). A rating is posted at once;
 * the optional note re-posts the same id. When offline, the body is queued
 * in settings and retried on the next start.
 */
import type { Feedback } from "@variant-sudoku/core"
import * as Application from "expo-application"
import { Appearance, Dimensions, Platform } from "react-native"

export const appVersion = (): string => Application.nativeApplicationVersion ?? "web"

/** Context every feedback carries; screens add puzzle/solve/room. */
export const baseContext = (screen: string): Feedback["context"] => {
  const { width, height } = Dimensions.get("window")
  return {
    app: appVersion(),
    platform: Platform.OS,
    os: String(Platform.Version),
    screen,
    theme: Appearance.getColorScheme() ?? "light",
    window: [Math.round(width), Math.round(height)],
  }
}

const post = async (server: string, body: string): Promise<void> => {
  const res = await fetch(`${server.replace(/\/+$/, "")}/feedback`, { method: "POST", headers: { "content-type": "application/json" }, body })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}

/** "sent", or "queued" when it couldn't reach the server (kept for later). */
export const sendFeedback = async (server: string, feedback: Feedback, queue: (body: string) => void): Promise<"sent" | "queued"> => {
  const body = JSON.stringify(feedback)
  if (!server) {
    queue(body)
    return "queued"
  }
  try {
    await post(server, body)
    return "sent"
  } catch {
    queue(body)
    return "queued"
  }
}

/** Retry queued feedback; returns what is still unsent. */
export const flushFeedback = async (server: string, pending: ReadonlyArray<string>): Promise<Array<string>> => {
  const left: Array<string> = []
  for (const body of pending) {
    try {
      await post(server, body)
    } catch {
      left.push(body)
    }
  }
  return left
}
