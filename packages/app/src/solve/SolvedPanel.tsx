/**
 * The Solved panel (design/ux-audit §4): replaces the mode bar and pad after
 * the solved moment. Big time (counting up when animated), one line about
 * how it went, the arc drawing itself, and what to do next.
 */
import type { SolveArc } from "@variant-sudoku/core"
import { useEffect, useState } from "react"
import { Text, View } from "react-native"
import Animated, { useReducedMotion } from "react-native-reanimated"
import { dur, fadeIn } from "../ui/motion"
import type { Theme } from "../theme"
import { Button } from "../ui/kit"
import { formatClock } from "./PauseCover"
import { Sparkline } from "./Sparkline"

interface Props {
  readonly theme: Theme
  readonly arc: SolveArc
  readonly elapsedMs: number
  readonly width: number
  readonly animate: boolean
  readonly together: boolean
  readonly me: string
  readonly names: Readonly<Record<string, string>>
  readonly compact: boolean
  readonly onStory: () => void
  readonly onShare: () => void
  readonly onBack: () => void
}

export function SolvedPanel({ theme, arc, elapsedMs, width, animate, together, me, names, compact, onStory, onShare, onBack }: Props) {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(animate ? 0 : elapsedMs)
  useEffect(() => {
    if (!animate) return
    const start = Date.now()
    const id = setInterval(() => {
      const f = Math.min(1, (Date.now() - start) / 600)
      setShown(Math.round(elapsedMs * (1 - (1 - f) ** 3)))
      if (f >= 1) clearInterval(id)
    }, 16)
    return () => clearInterval(id)
  }, [animate, elapsedMs])

  const longest = arc.stuck.reduce((m, s) => Math.max(m, s.to - s.from), 0)
  const actors = Object.keys(arc.placedBy)
  const enoughHistory = arc.points.length >= 5
  const line = !enoughHistory
    ? undefined
    : together && actors.length > 1
      ? `With ${actors.filter((a) => a !== me).map((a) => names[a] ?? "your partner").join(", ")} · ${actors.map((a) => `${a === me ? "you" : (names[a] ?? "partner")} ${arc.placedBy[a]}`).join(", ")}`
      : longest > 0
        ? `Longest stuck ${formatClock(longest)}${arc.breakthroughs.length ? ` · ${arc.breakthroughs.length} break-in${arc.breakthroughs.length > 1 ? "s" : ""}` : ""}`
        : "Never stuck for long"

  return (
    <Animated.View entering={animate ? fadeIn(reduced, dur.base).delay(40) : undefined} style={{ gap: 6 }}>
      <Text style={{ fontSize: 12, fontWeight: "600", letterSpacing: 0.6, color: theme.ink3 }}>{together ? "SOLVED TOGETHER" : "SOLVED"}</Text>
      <Text style={{ fontSize: 44, fontWeight: "700", color: theme.ink, fontVariant: ["tabular-nums"] }} accessibilityLabel={`Solved in ${formatClock(elapsedMs)}`}>
        {formatClock(shown)}
      </Text>
      {line && !compact && <Text style={{ fontSize: 15, lineHeight: 21, color: theme.ink2 }} numberOfLines={1}>{line}</Text>}
      {enoughHistory && !compact && <Sparkline arc={arc} width={width} height={56} theme={theme} animate={animate} />}
      <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
        <Button theme={theme} label="See the story" onPress={onStory} style={{ flex: 2 }} />
        <Button theme={theme} kind="secondary" label="Share" onPress={onShare} style={{ flex: 1 }} />
      </View>
      <Button theme={theme} kind="text" label="Back to puzzles" onPress={onBack} height={44} />
    </Animated.View>
  )
}
