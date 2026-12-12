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
import { Pressable, StyleSheet, Text } from "react-native"
import { font, radius, space, type Theme } from "../theme"
import { Icon } from "../ui/Icon"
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
        hitSlop={{ top: 4, bottom: 4 }}
        style={[s.pill, paused && { backgroundColor: theme.ink, borderColor: theme.ink }]}
        accessibilityRole="button"
        accessibilityLabel={solved ? `Solved in ${exact}` : `Resume, ${exact}`}
      >
        <Icon name={solved ? "check" : "play"} size={14} color={paused ? theme.bg : theme.ink2} />
        <Text style={[s.text, paused && { color: theme.bg }, solved && { color: theme.ink2, fontWeight: "600" }]} maxFontSizeMultiplier={1.3}>{exact}</Text>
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
        <Icon name="clock" size={20} color={theme.ink2} />
      </Pressable>
    )
  }

  if (peek) {
    return (
      <Pressable onPress={onPause} hitSlop={{ top: 4, bottom: 4 }} style={s.pill} accessibilityRole="button" accessibilityLabel={`${exact}, pause`} accessibilityLiveRegion="polite">
        <Icon name="pause" size={14} color={theme.ink2} />
        <Text style={s.text} maxFontSizeMultiplier={1.3}>{exact}</Text>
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
      <Text style={[s.text, { color: theme.ink2 }]} maxFontSizeMultiplier={1.3}>{formatMinutes(elapsedMs)}</Text>
    </Pressable>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    // The header chip: 36 visual, 44 with its hit slop.
    pill: { height: 36, minWidth: 44, flexDirection: "row", gap: 6, paddingHorizontal: 10, borderRadius: radius.pill, borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" },
    // Plain text, but a full 44 px target.
    quiet: { minWidth: 44, height: 44, paddingHorizontal: space.xs, alignItems: "center", justifyContent: "center" },
    text: { ...font.body, color: t.ink, fontVariant: ["tabular-nums"], fontWeight: "500" },
  })
