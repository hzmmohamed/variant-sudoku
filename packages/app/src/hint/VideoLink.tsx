/**
 * "▶ Watch one being found · Cracking the Cryptic, 14:20 ↗" (design/hints
 * 6B): opens the video at the moment, outside the app, crediting the
 * channel. Nothing renders for a technique without an entry (core's
 * videos.ts, empty until entries are checked by hand).
 */
import { clockTime, VIDEO_CHANNEL, videoFor, videoUrl } from "@variant-sudoku/core"
import { Linking, Pressable, Text } from "react-native"
import type { Theme } from "../theme"

export function VideoLink({ technique, theme }: { technique: string; theme: Theme }) {
  const v = videoFor(technique)
  if (!v) return null
  const at = clockTime(v.startSeconds)
  return (
    <Pressable
      onPress={() => void Linking.openURL(videoUrl(v))}
      style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}
      accessibilityRole="link"
      accessibilityLabel={`Watch one being found: ${v.title}, ${VIDEO_CHANNEL}, from ${at}. Opens YouTube`}
    >
      <Text style={{ fontSize: 13.5, lineHeight: 19 }}>
        <Text style={{ color: theme.ink, fontWeight: "600", textDecorationLine: "underline" }}>▶ Watch one being found</Text>
        <Text style={{ color: theme.ink2 }}>{` · ${VIDEO_CHANNEL}, ${at} ↗`}</Text>
      </Text>
    </Pressable>
  )
}
