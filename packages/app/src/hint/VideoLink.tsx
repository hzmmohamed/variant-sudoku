/**
 * "Watch one being found · Cracking the Cryptic, 14:20", between play and external icons (design/hints
 * 6B): opens the video at the moment, outside the app, crediting the
 * channel. Nothing renders for a technique without an entry (core's
 * videos.ts, empty until entries are checked by hand).
 */
import { clockTime, VIDEO_CHANNEL, videoFor, videoUrl } from "@variant-sudoku/core"
import { Linking, Pressable, Text } from "react-native"
import { font, radius, space, type Theme } from "../theme"
import { Icon } from "../ui/Icon"

export function VideoLink({ technique, theme }: { technique: string; theme: Theme }) {
  const v = videoFor(technique)
  if (!v) return null
  const at = clockTime(v.startSeconds)
  return (
    <Pressable
      onPress={() => void Linking.openURL(videoUrl(v))}
      style={({ pressed }) => [{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: space.xs, alignSelf: "flex-start", borderRadius: radius.md, paddingHorizontal: space.xs, marginHorizontal: -space.xs }, pressed && { backgroundColor: theme.surface2 }]}
      accessibilityRole="link"
      accessibilityLabel={`Watch one being found: ${v.title}, ${VIDEO_CHANNEL}, from ${at}. Opens YouTube`}
    >
      <Icon name="play" color={theme.accent} size={16} />
      <Text style={{ ...font.footnote, flexShrink: 1 }}>
        <Text style={{ color: theme.accent, fontWeight: "600" }}>Watch one being found</Text>
        <Text style={{ color: theme.ink2 }}>{` · ${VIDEO_CHANNEL}, ${at}`}</Text>
      </Text>
      <Icon name="external" color={theme.ink2} size={16} />
    </Pressable>
  )
}
