/**
 * Pause cover (design/ux-audit §3 Pause): a blank sheet of the same paper in
 * place of the board. Only the frame and box lines are drawn; no digits,
 * clues, cages, pen or cursors exist in the tree, so nothing can be read.
 * `notice` says who or what paused, when it wasn't you (a room's shared clock).
 */
import { Canvas, Path, Rect, Skia } from "@shopify/react-native-skia"
import { useMemo } from "react"
import { StyleSheet, Text, View } from "react-native"
import Animated, { useReducedMotion } from "react-native-reanimated"
import { fadeIn, fadeOut } from "../ui/motion"
import type { Theme } from "../theme"

const fmt = (ms: number) => {
  const t = Math.floor(ms / 1000)
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}` : `${m}:${String(t % 60).padStart(2, "0")}`
}

export function PauseCover({ size, theme, regions, cols, rows, elapsedMs, placed, toFill, notice }: { size: number; theme: Theme; regions: ReadonlyArray<number>; rows: number; cols: number; elapsedMs: number; placed: number; toFill: number; notice?: string }) {
  const reduced = useReducedMotion()
  const cell = (size - 4) / cols
  const lines = useMemo(() => {
    const b = Skia.PathBuilder.Make()
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c
        if (c + 1 < cols && regions[i] !== regions[i + 1]) b.moveTo(2 + (c + 1) * cell, 2 + r * cell).lineTo(2 + (c + 1) * cell, 2 + (r + 1) * cell)
        if (r + 1 < rows && regions[i] !== regions[i + cols]) b.moveTo(2 + c * cell, 2 + (r + 1) * cell).lineTo(2 + (c + 1) * cell, 2 + (r + 1) * cell)
      }
    }
    return b.detach()
  }, [regions, rows, cols, cell])
  return (
    <Animated.View entering={fadeIn(reduced)} exiting={fadeOut(reduced)} style={{ width: size, height: size }}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Rect x={2} y={2} width={size - 4} height={size - 4} color={theme.surface2} />
        <Path path={lines} style="stroke" strokeWidth={1.5} color={theme.line} />
        <Rect x={2} y={2} width={size - 4} height={size - 4} style="stroke" strokeWidth={Math.max(2, cell * 0.06)} color={theme.line} />
      </Canvas>
      <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", gap: 4 }]} accessibilityLabel={`Paused at ${fmt(elapsedMs)}`}>
        <Text style={{ fontSize: 20, fontWeight: "700", color: theme.ink }}>Paused</Text>
        <Text style={{ fontSize: 44, lineHeight: 48, fontWeight: "700", color: theme.ink, fontVariant: ["tabular-nums"] }}>{fmt(elapsedMs)}</Text>
        <Text style={{ fontSize: 15, color: theme.ink2 }}>
          {placed} of {toFill} placed
        </Text>
        {notice && <Text style={{ fontSize: 15, color: theme.ink2, marginTop: 4 }}>{notice}</Text>}
      </View>
    </Animated.View>
  )
}

export { fmt as formatClock }
