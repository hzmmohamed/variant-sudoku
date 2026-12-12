/**
 * Solve story (decision 8A; entry points per design/ux-audit §3 Story: only
 * after solving). Stat chips, the progress curve (stuck stretches and
 * break-ins shaded, dots by player), and a replay you scrub on the chart
 * itself or on the slider, or play from start to end. A second tab, Routes,
 * maps how everyone played the puzzle (design/solve-paths, 1A in 2A).
 */
import { checkMistakes, compareStamps, regionDoneAt, SolveState, solveArc, stampTime } from "@variant-sudoku/core"
import { Canvas, Circle, Path, Rect, Skia } from "@shopify/react-native-skia"
import { useEffect, useMemo, useRef, useState } from "react"
import { BackHandler, type GestureResponderEvent, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { Easing, useSharedValue, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Board } from "./Board"
import { RoutesView } from "./paths/RoutesView"
import { usePaths } from "./paths/routes"
import { ShareSheet } from "./sheets/ShareSheet"
import { formatClock } from "./solve/PauseCover"
import type { SavedPuzzle } from "./storage/types"
import { font, radius, space, type Theme } from "./theme"
import { Icon } from "./ui/Icon"
import { Button, IconButton, Segmented } from "./ui/kit"

export type StoryTab = "solve" | "routes"

export function StoryScreen({ saved: initial, theme, me, server, tab: initialTab = "solve", onSaved, onBack }: {
  saved: SavedPuzzle
  theme: Theme
  me: string
  server?: string
  tab?: StoryTab
  /** The puzzle changed (its route was added to the map). */
  onSaved?: (saved: SavedPuzzle) => void
  onBack: () => void
}) {
  const [saved, setSaved] = useState(initial)
  const [tab, setTab] = useState<StoryTab>(initialTab)
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const s = styles(theme)
  const contentW = Math.min(width, 640) - 32
  const THUMB = 20
  const events = useMemo(() => [...saved.events].sort((a, b) => compareStamps(a.stamp, b.stamp)), [saved.events])
  const arc = useMemo(() => solveArc(saved.puzzle, events), [saved.puzzle, events])
  const [step, setStep] = useState(events.length)
  const [playing, setPlaying] = useState(false)
  const [sharing, setSharing] = useState(false)
  const names = saved.partnerNames ?? {}
  const paths = usePaths(saved, server ?? "", me, tab === "routes")
  const doneAt = useMemo(() => regionDoneAt(saved.puzzle, events), [saved.puzzle, events])
  // the Solved panel's gate: a route comes only from a board with no clashes
  const clean = useMemo(() => {
    const st = new SolveState(saved.puzzle)
    for (const e of events) st.apply(e)
    return checkMistakes(saved.puzzle, st.view()).length === 0
  }, [saved.puzzle, events])
  const addRoute = async () => {
    if (!(await paths.add())) return
    const next = { ...saved, routeShared: true }
    setSaved(next)
    onSaved?.(next)
  }

  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (sharing) setSharing(false)
      else onBack()
      return true
    })
    return () => sub.remove()
  }, [sharing, onBack])

  const times = useMemo(() => {
    let t = 0
    let last: number | undefined
    return events.map((e) => {
      const wall = stampTime(e.stamp)
      if (last !== undefined) t += Math.min(Math.max(0, wall - last), 600_000)
      last = wall
      return t
    })
  }, [events])

  const replay = useMemo(() => {
    const st = new SolveState(saved.puzzle)
    for (const e of events.slice(0, step)) st.apply(e)
    return { view: st.view(), pen: st.penStrokes() }
  }, [saved.puzzle, events, step])

  // Play: the whole solve in clamp(8 s, events × 60 ms, 25 s).
  const playTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  useEffect(() => () => playTimer.current && clearInterval(playTimer.current), [])
  const play = () => {
    if (playing) {
      setPlaying(false)
      if (playTimer.current) clearInterval(playTimer.current)
      return
    }
    const total = Math.min(25_000, Math.max(8_000, events.length * 60))
    const tick = Math.max(16, total / Math.max(1, events.length))
    let i = step >= events.length ? 0 : step
    setStep(i)
    setPlaying(true)
    playTimer.current = setInterval(() => {
      i += 1
      setStep(i)
      if (i >= events.length) {
        setPlaying(false)
        if (playTimer.current) clearInterval(playTimer.current)
      }
    }, tick)
  }

  const H = 140
  const total = Math.max(arc.totalMs, 1)
  const x = (t: number) => 8 + (t / total) * (contentW - 16)
  const y = (n: number) => H - 14 - (n / Math.max(arc.toFill, 1)) * (H - 28)
  const curve = useMemo(() => {
    const b = Skia.PathBuilder.Make()
    b.moveTo(x(0), y(0))
    for (const p of arc.points) b.lineTo(x(p.t), y(p.filled))
    return b.detach()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arc, contentW])
  const drawn = useSharedValue(0)
  useEffect(() => {
    drawn.value = withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) })
  }, [drawn])

  const actors = Object.keys(arc.placedBy)
  const nameOf = (a: string) => (a === me ? "you" : (names[a] ?? "partner"))
  const longestStuck = arc.stuck.reduce((m, sp) => Math.max(m, sp.to - sp.from), 0)
  const scrubTo = (e: GestureResponderEvent, w: number) => {
    const frac = Math.max(0, Math.min(1, e.nativeEvent.locationX / w))
    const target = frac * total
    let i = 0
    while (i < times.length && times[i]! <= target) i++
    setStep(i)
  }
  const scrubber = (w: number) => ({
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderGrant: (e: GestureResponderEvent) => (setPlaying(false), playTimer.current && clearInterval(playTimer.current), scrubTo(e, w)),
    onResponderMove: (e: GestureResponderEvent) => scrubTo(e, w),
  })
  const nowT = step === 0 ? 0 : (times[step - 1] ?? 0)
  const partner = actors.find((a) => a !== me)
  const elapsed = saved.elapsedMs ?? arc.totalMs

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, overflow: "hidden" }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 4, paddingBottom: insets.bottom + 24, maxWidth: 640, width: "100%", alignSelf: "center" }}>
        <View style={s.topbar}>
          <IconButton theme={theme} icon="chevronLeft" label="Back" onPress={onBack} />
          <View style={{ flex: 1 }}>
            <Text style={s.title} numberOfLines={1}>{saved.puzzle.meta.title ?? "Untitled puzzle"}</Text>
            <Text style={s.sub}>
              Solved in {formatClock(elapsed)}
              {partner ? ` · with ${names[partner] ?? "your partner"}` : ""}
            </Text>
          </View>
          <Button theme={theme} kind="link" label="Share" height={44} onPress={() => setSharing(true)} style={{ paddingHorizontal: space.sm }} />
        </View>

        <View style={{ marginTop: 4 }}>
          <Segmented theme={theme} label="Story view" value={tab} onChange={setTab} options={[["solve", "Your solve"], ["routes", "Routes"]]} />
        </View>

        {tab === "routes" ? (
          <RoutesView
            puzzle={saved.puzzle}
            theme={theme}
            width={contentW}
            state={paths.state}
            route={paths.mine.summary.route}
            shared={!!saved.routeShared}
            together={!!partner}
            adding={paths.adding}
            canAdd={clean}
            onAdd={() => void addRoute()}
            onRetry={paths.reload}
            onJump={(region) => {
              setStep(doneAt.get(region) ?? events.length)
              setTab("solve")
            }}
          />
        ) : (
        <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {actors.length > 1 && <Text style={s.chip}>{actors.map((a) => `${nameOf(a)} ${arc.placedBy[a]}`).join(" · ")}</Text>}
          {longestStuck > 0 && <Text style={s.chip}>longest stuck {formatClock(longestStuck)}</Text>}
          {arc.breakthroughs.length > 0 && <Text style={s.chip}>{arc.breakthroughs.length} break-in{arc.breakthroughs.length > 1 ? "s" : ""}</Text>}
        </ScrollView>

        <View style={{ marginTop: 16 }} {...scrubber(contentW)} accessibilityLabel="Progress over solving time; drag to replay">
          <Canvas style={{ width: contentW, height: H }}>
            {arc.stuck.map((sp, i) => (
              <Rect key={`st${i}`} x={x(sp.from)} y={6} width={Math.max(2, x(sp.to) - x(sp.from))} height={H - 20} color={theme.partner} opacity={0.14} />
            ))}
            {arc.breakthroughs.map((sp, i) => (
              <Rect key={`br${i}`} x={x(sp.from)} y={6} width={Math.max(2, x(sp.to) - x(sp.from))} height={H - 20} color={theme.me} opacity={0.16} />
            ))}
            <Rect x={8} y={H - 14} width={contentW - 16} height={1} color={theme.line} />
            {/* one chart look (the solved panel's sparkline too): the curve in the accent, 2 px */}
            <Path path={curve} style="stroke" strokeWidth={2} color={theme.accent} strokeJoin="round" strokeCap="round" end={drawn} />
            {/* who placed what: only worth dots when two people solved */}
            {actors.length > 1 &&
              arc.points.map((p, i) => <Circle key={i} cx={x(p.t)} cy={y(p.filled)} r={2.5} color={p.actor === me ? theme.me : theme.partner} />)}
            {/* the replay head, while replaying */}
            {nowT < total && <Rect x={x(nowT) - 1} y={6} width={2} height={H - 20} color={theme.ink2} />}
          </Canvas>
        </View>
        <View style={s.legend}>
          {arc.stuck.length > 0 && <Legend theme={theme} color={theme.partner} label="stuck" />}
          {arc.breakthroughs.length > 0 && <Legend theme={theme} color={theme.me} label="break-in" />}
          {actors.length > 1 && actors.map((a) => <Legend key={a} theme={theme} color={a === me ? theme.me : theme.partner} label={nameOf(a)} dot />)}
        </View>

        <View style={{ alignItems: "center", marginTop: 16 }}>
          <Board puzzle={saved.puzzle} view={replay.view} pen={replay.pen} me={me} theme={theme} size={Math.min(contentW, 480)} />
        </View>
        <View style={{ height: 44, justifyContent: "center", marginTop: 8 }} {...scrubber(contentW)} accessibilityRole="adjustable" accessibilityLabel="Replay position">
          {/* the track is inset by the thumb's radius, so the thumb stays inside the content column */}
          <View style={{ height: 4, marginHorizontal: THUMB / 2, borderRadius: radius.pill, backgroundColor: theme.line }}>
            <View style={{ height: 4, borderRadius: radius.pill, backgroundColor: theme.ink, width: `${(nowT / total) * 100}%` }} />
          </View>
          <View style={{ position: "absolute", left: (nowT / total) * (contentW - THUMB), width: THUMB, height: THUMB, borderRadius: radius.pill, backgroundColor: theme.ink }} />
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
          <Pressable onPress={() => setStep(Math.max(0, step - 1))} style={({ pressed }) => [s.btn, pressed && { backgroundColor: theme.surface2 }]} accessibilityRole="button" accessibilityLabel="Step back">
            <Icon name="chevronLeft" color={theme.ink} size={24} />
          </Pressable>
          <Pressable onPress={play} style={({ pressed }) => [s.play, { backgroundColor: theme.ink }, pressed && { opacity: 0.86 }]} accessibilityRole="button" accessibilityLabel={playing ? "Pause replay" : "Play replay"}>
            <Icon name={playing ? "pause" : "play"} color={theme.bg} size={24} />
          </Pressable>
          <Pressable onPress={() => setStep(Math.min(events.length, step + 1))} style={({ pressed }) => [s.btn, pressed && { backgroundColor: theme.surface2 }]} accessibilityRole="button" accessibilityLabel="Step forward">
            <Icon name="chevronRight" color={theme.ink} size={24} />
          </Pressable>
        </View>
        <Text style={[s.sub, { textAlign: "center", marginTop: 6 }]}>
          {formatClock(nowT)} · move {step} of {events.length}
        </Text>
        </>
        )}
      </ScrollView>
      <ShareSheet
        server={server ?? ""}
        open={sharing}
        onClose={() => setSharing(false)}
        theme={theme}
        data={
          sharing
            ? {
                puzzle: saved.puzzle,
                view: replay.view,
                pen: replay.pen,
                solved: saved.solved,
                elapsedMs: elapsed,
                placed: replay.view.filter((c) => !c.given && c.value !== null).length,
                toFill: arc.toFill,
                arc,
                ...(partner ? { partner: names[partner] ?? "a friend" } : {}),
              }
            : undefined
        }
      />
    </View>
  )
}

function Legend({ theme, color, label, dot }: { theme: Theme; color: string; label: string; dot?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: dot ? 8 : 14, height: dot ? 8 : 10, borderRadius: dot ? 4 : 2, backgroundColor: color, opacity: dot ? 1 : 0.35 }} />
      <Text style={{ ...font.caption, color: theme.ink2 }}>{label}</Text>
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    topbar: { height: 52, flexDirection: "row", alignItems: "center", gap: 8 },
    title: { ...font.bodyL, fontWeight: "700", color: t.ink },
    sub: { ...font.caption, color: t.ink2 },
    chips: { flexDirection: "row", gap: 6, marginTop: 8 },
    chip: { ...font.caption, color: t.ink2, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5, overflow: "hidden" },
    legend: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "center", marginTop: 6 },
    btn: { width: 48, height: 48, borderRadius: radius.pill, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" },
    play: { width: 56, height: 56, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  })
