/**
 * The Solved panel (design/ux-audit §4): replaces the mode bar and pad after
 * the solved moment. Big time (counting up when animated), one line about
 * how it went, the arc drawing itself, and what to do next. Adding the
 * route to the puzzle's map is a quiet text action beside "Back to puzzles"
 * (design/solve-paths 3A, revised): asked after the moment, never over it.
 */
import type { SolveArc } from "@variant-sudoku/core"
import { useEffect, useState } from "react"
import { Text, View } from "react-native"
import Animated, { useReducedMotion } from "react-native-reanimated"
import { dur, fadeIn } from "../ui/motion"
import { font, space, type Theme } from "../theme"
import { Button, labelText } from "../ui/kit"
import { formatClock } from "./PauseCover"
import { Sparkline } from "./Sparkline"

const SPARK_MIN = 56
const SPARK_MAX = 120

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
  /**
   * The height from just under the board to the bottom of the tools. The panel fills it, anchored to the
   * board, and the arc takes the spare height (56 to 120), so no empty band opens between board and panel.
   */
  readonly room?: number | undefined
  readonly onStory: () => void
  readonly onShare: () => void
  readonly onBack: () => void
  /** Offer to add the route to the puzzle's map (opens the route sheet). */
  readonly onRoute?: (() => void) | undefined
}

export function SolvedPanel({ theme, arc, elapsedMs, width, animate, together, me, names, compact, room, onStory, onShare, onBack, onRoute }: Props) {
  const reduced = useReducedMotion()
  const [arcH, setArcH] = useState(0)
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

  const spark = enoughHistory && !compact
  // fill the room only when the arc is there to take the spare height (else the panel sits on the tools' floor)
  const fill = spark && room !== undefined && room > 0

  return (
    <Animated.View entering={animate ? fadeIn(reduced, dur.base).delay(40) : undefined} style={[{ gap: space.xs }, fill && { height: room }]}>
      <Text style={{ ...labelText(theme), color: theme.ink3 }}>{together ? "Solved together" : "Solved"}</Text>
      <Text style={{ ...font.display, color: theme.ink, fontVariant: ["tabular-nums"] }} accessibilityLabel={`Solved in ${formatClock(elapsedMs)}`}>
        {formatClock(shown)}
      </Text>
      {line && !compact && <Text style={{ ...font.body, color: theme.ink2 }} numberOfLines={1}>{line}</Text>}
      {spark &&
        (fill ? (
          <View style={{ flex: 1, minHeight: SPARK_MIN, justifyContent: "center" }} onLayout={(e) => setArcH(Math.round(e.nativeEvent.layout.height))}>
            {arcH > 0 && <Sparkline arc={arc} width={width} height={Math.min(SPARK_MAX, arcH)} theme={theme} animate={animate} />}
          </View>
        ) : (
          <Sparkline arc={arc} width={width} height={SPARK_MIN} theme={theme} animate={animate} />
        ))}
      <View style={{ flexDirection: "row", gap: space.sm, marginTop: space.xs }}>
        <Button theme={theme} label="See the story" onPress={onStory} style={{ flex: 2 }} />
        <Button theme={theme} kind="secondary" label="Share" onPress={onShare} style={{ flex: 1 }} />
      </View>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Button theme={theme} kind="text" label="Back to puzzles" onPress={onBack} height={44} style={{ flex: 1 }} />
        {onRoute && <Button theme={theme} kind="link" label="Add your route" accessibilityLabel="Add your route to the puzzle's map" onPress={onRoute} height={44} style={{ flex: 1 }} />}
      </View>
    </Animated.View>
  )
}
