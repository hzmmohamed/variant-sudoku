/**
 * Solve story (decision 8A): how the solve went. A progress curve over
 * solving time with stuck stretches and break-ins shaded, dots coloured by
 * who placed each digit, a few stats, and a replay of the board you can
 * scrub through.
 */
import { compareStamps, SolveState, solveArc, stampTime } from "@variant-sudoku/core"
import { Canvas, Circle, Path, Rect, Skia } from "@shopify/react-native-skia"
import { useMemo, useState } from "react"
import { type GestureResponderEvent, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { Board } from "./Board"
import type { SavedPuzzle } from "./storage/types"
import type { Theme } from "./theme"

const mmss = (ms: number) => {
  const s = Math.round(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${m}:${String(s % 60).padStart(2, "0")}`
}

export function StoryScreen({ saved, theme, me, onBack }: { saved: SavedPuzzle; theme: Theme; me: string; onBack: () => void }) {
  const { width } = useWindowDimensions()
  const s = styles(theme)
  const contentW = Math.min(width, 640) - 32
  const events = useMemo(() => [...saved.events].sort((a, b) => compareStamps(a.stamp, b.stamp)), [saved.events])
  const arc = useMemo(() => solveArc(saved.puzzle, events), [saved.puzzle, events])
  const [step, setStep] = useState(events.length)

  // Solving time of each event, matching solveArc's squeezed clock.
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

  const H = 180
  const total = Math.max(arc.totalMs, 1)
  const x = (t: number) => 8 + (t / total) * (contentW - 16)
  const y = (n: number) => H - 20 - (n / Math.max(arc.toFill, 1)) * (H - 36)
  const curve = useMemo(() => {
    const b = Skia.PathBuilder.Make()
    b.moveTo(x(0), y(0))
    for (const p of arc.points) b.lineTo(x(p.t), y(p.filled))
    return b.detach()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arc, contentW])

  const actors = Object.keys(arc.placedBy)
  const names = (a: string) => (a === me ? "you" : actors.length > 1 ? "partner" : a)
  const longestStuck = arc.stuck.reduce((m, sp) => Math.max(m, sp.to - sp.from), 0)
  const scrubTo = (e: GestureResponderEvent, w: number) => {
    const frac = Math.max(0, Math.min(1, e.nativeEvent.locationX / w))
    const target = frac * total
    let i = 0
    while (i < times.length && times[i]! <= target) i++
    setStep(i)
  }
  const nowT = step === 0 ? 0 : (times[step - 1] ?? 0)

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16, paddingTop: 36, maxWidth: 640, width: "100%", alignSelf: "center" }}>
      <View style={s.topbar}>
        <Pressable onPress={onBack} style={s.iconBtn} accessibilityLabel="Back">
          <Text style={{ fontSize: 22, color: theme.ink }}>‹</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.title} numberOfLines={1}>{saved.puzzle.meta.title ?? "Untitled puzzle"}</Text>
          <Text style={s.sub}>{saved.solved ? "Solved" : "In progress"} · {mmss(saved.elapsedMs ?? arc.totalMs)} on the clock</Text>
        </View>
      </View>

      <View style={s.chips}>
        <Text style={s.chip}>{arc.points.length ? `${arc.points[arc.points.length - 1]!.filled}/${arc.toFill} digits` : "No digits yet"}</Text>
        {actors.length > 0 && <Text style={s.chip}>{actors.map((a) => `${names(a)} ${arc.placedBy[a]}`).join(" · ")}</Text>}
        {longestStuck > 0 && <Text style={s.chip}>longest stuck {mmss(longestStuck)}</Text>}
        {arc.breakthroughs.length > 0 && <Text style={s.chip}>{arc.breakthroughs.length} break-in{arc.breakthroughs.length > 1 ? "s" : ""}</Text>}
      </View>

      <Text style={s.section}>Progress over solving time</Text>
      <Canvas style={{ width: contentW, height: H }}>
        {arc.stuck.map((sp, i) => (
          <Rect key={`st${i}`} x={x(sp.from)} y={10} width={Math.max(2, x(sp.to) - x(sp.from))} height={H - 30} color={theme.partner} opacity={0.14} />
        ))}
        {arc.breakthroughs.map((sp, i) => (
          <Rect key={`br${i}`} x={x(sp.from)} y={10} width={Math.max(2, x(sp.to) - x(sp.from))} height={H - 30} color={theme.me} opacity={0.16} />
        ))}
        <Rect x={8} y={H - 20} width={contentW - 16} height={1} color={theme.line} />
        <Path path={curve} style="stroke" strokeWidth={2} color={theme.ink} strokeJoin="round" />
        {arc.points.map((p, i) => (
          <Circle key={i} cx={x(p.t)} cy={y(p.filled)} r={2.5} color={p.actor === me ? theme.me : theme.partner} />
        ))}
        <Rect x={x(nowT) - 1} y={10} width={2} height={H - 30} color={theme.ink2} />
      </Canvas>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={s.axis}>0:00</Text>
        <Text style={s.axis}>{arc.stuck.length ? "orange: stuck · blue: break-in" : ""}</Text>
        <Text style={s.axis}>{mmss(arc.totalMs)}</Text>
      </View>

      <Text style={s.section}>Replay</Text>
      <View style={{ alignItems: "center" }}>
        <Board puzzle={saved.puzzle} view={replay.view} pen={replay.pen} me={me} theme={theme} size={Math.min(contentW, 360)} />
      </View>
      <View
        style={s.track}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => scrubTo(e, contentW)}
        onResponderMove={(e) => scrubTo(e, contentW)}
        accessibilityLabel="Replay position"
      >
        <View style={[s.trackFill, { width: `${(nowT / total) * 100}%` }]} />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
        <Pressable onPress={() => setStep(Math.max(0, step - 1))} style={s.btn}>
          <Text style={s.btnText}>‹ Step</Text>
        </Pressable>
        <Text style={s.sub}>
          {mmss(nowT)} · move {step}/{events.length}
        </Text>
        <Pressable onPress={() => setStep(Math.min(events.length, step + 1))} style={s.btn}>
          <Text style={s.btnText}>Step ›</Text>
        </Pressable>
      </View>
    </ScrollView>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    topbar: { height: 52, flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
    title: { fontSize: 16, fontWeight: "700", color: t.ink },
    sub: { fontSize: 12, color: t.ink2 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
    chip: { fontSize: 12, color: t.ink2, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5, overflow: "hidden" },
    section: { fontSize: 12, fontWeight: "600", letterSpacing: 0.6, color: t.ink3, marginTop: 20, marginBottom: 6, textTransform: "uppercase" },
    axis: { fontSize: 11, color: t.ink3 },
    track: { height: 28, justifyContent: "center", marginTop: 12, backgroundColor: t.line, borderRadius: 4, overflow: "hidden" },
    trackFill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: t.ink2 },
    btn: { height: 40, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, justifyContent: "center" },
    btnText: { fontSize: 14, fontWeight: "600", color: t.ink },
  })
