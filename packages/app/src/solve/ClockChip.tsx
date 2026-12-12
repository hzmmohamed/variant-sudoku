/**
 * The solve clock in the top bar (design/quiet-clock: 1A, 2A, 3 no).
 *
 * - Shown: plain grey "12 min", no pill, so nothing ticks while you think.
 *   Tap pauses.
 * - Hidden: a small clock icon. A tap peeks: the pill with the exact time for
 *   4 s, and a tap on that pauses.
 * - Paused and solved always show the exact time, as a pill.
 */
import { useEffect, useRef, useState } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import type { Theme } from "../theme"
import { formatClock } from "./PauseCover"

const PEEK_MS = 4000

/** "12 min", "1 h 05": the quiet clock, which changes once a minute. */
export const formatMinutes = (ms: number): string => {
  const m = Math.floor(ms / 60_000)
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min`
}

const spokenMinutes = (ms: number): string => {
  const m = Math.floor(ms / 60_000)
  const h = Math.floor(m / 60)
  const mins = `${m % 60} minute${m % 60 === 1 ? "" : "s"}`
  return h > 0 ? `${h} hour${h === 1 ? "" : "s"} ${mins}` : mins
}

interface Props {
  readonly theme: Theme
  readonly elapsedMs: number
  readonly started: boolean
  readonly paused: boolean
  readonly solved: boolean
  readonly showClock: boolean
  readonly onPause: () => void
  readonly onResume: () => void
}

export function ClockChip({ theme, elapsedMs, started, paused, solved, showClock, onPause, onResume }: Props) {
  const s = styles(theme)
  const [peek, setPeek] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  // A pause, solve or setting change ends the peek.
  useEffect(() => {
    clearTimeout(timer.current)
    setPeek(false)
  }, [paused, solved, showClock])

  const exact = formatClock(elapsedMs)
  const running = started && !paused && !solved

  if (solved || paused) {
    return (
      <Pressable
        onPress={solved ? undefined : onResume}
        disabled={solved}
        style={[s.pill, paused && { backgroundColor: theme.ink, borderColor: theme.ink }]}
        accessibilityRole="button"
        accessibilityLabel={solved ? `Solved in ${exact}` : `Resume, ${exact}`}
      >
        <Text style={[s.text, paused && { color: theme.bg }, solved && { color: theme.me, fontWeight: "700" }]}>{solved ? `✓ ${exact}` : `▶ ${exact}`}</Text>
      </Pressable>
    )
  }

  if (!showClock && !peek) {
    return (
      <Pressable
        onPress={() => {
          setPeek(true)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => setPeek(false), PEEK_MS)
        }}
        style={s.quiet}
        accessibilityRole="button"
        accessibilityLabel="Show the time"
      >
        <ClockIcon color={theme.ink2} />
      </Pressable>
    )
  }

  if (peek) {
    return (
      <Pressable onPress={onPause} style={s.pill} accessibilityRole="button" accessibilityLabel={`${exact}, pause`} accessibilityLiveRegion="polite">
        <Text style={s.text}>⏸ {exact}</Text>
      </Pressable>
    )
  }

  return (
    <Pressable
      onPress={running ? onPause : undefined}
      disabled={!running}
      style={s.quiet}
      accessibilityRole="button"
      accessibilityLabel={running ? `Pause, ${spokenMinutes(elapsedMs)}` : "Clock, not started"}
    >
      <Text style={[s.text, { color: theme.ink2 }]}>{formatMinutes(elapsedMs)}</Text>
    </Pressable>
  )
}

/** A 16 px clock face, drawn with views (no icon set on main yet). */
function ClockIcon({ color }: { color: string }) {
  return (
    <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 1.6, borderColor: color }}>
      <View style={{ position: "absolute", left: 5.6, top: 2.4, width: 1.6, height: 4.8, borderRadius: 1, backgroundColor: color }} />
      <View style={{ position: "absolute", left: 5.6, top: 5.6, width: 3.6, height: 1.6, borderRadius: 1, backgroundColor: color }} />
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    pill: { height: 32, paddingHorizontal: 10, borderRadius: 99, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, justifyContent: "center" },
    // Plain text, but a full 44 px target.
    quiet: { minWidth: 44, height: 44, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
    text: { fontSize: 14, color: t.ink, fontVariant: ["tabular-nums"], fontWeight: "500" },
  })
