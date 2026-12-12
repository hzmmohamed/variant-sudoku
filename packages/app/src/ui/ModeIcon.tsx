/**
 * Mode icons (design/solve-layout, 2A): each mode is a small cell that draws
 * what the mode writes: a big digit, marks in the corners, marks across the
 * middle, a two-colour cell, a pen line. 22 px, drawn in `color` so they
 * follow the tab's ink. Marks are dots, not text: nothing under 9 px.
 *
 * Contrast (WCAG 1.4.11): every shape is drawn in `color` (ink / ink2, ≥ 5.9:1
 * on the tab in every palette); the colour icon's fills are decoration, so its
 * split is also drawn as a line in `color`. Tabs carry the mode's name as
 * their accessibility label.
 */
import { Canvas, Path } from "@shopify/react-native-skia"
import { Text, View } from "react-native"
import { font, radius, type Theme } from "../theme"
import type { Mode } from "../useSolve"

const S = 22
const CELL = 18
const OFF = (S - CELL) / 2
const BORDER = 1.5
const INNER = CELL - 2 * BORDER
const DIAG = INNER * Math.SQRT2
const DOT = 3.5

export function ModeIcon({ mode, color, theme }: { mode: Mode; color: string; theme: Theme }) {
  if (mode === "pen") {
    return (
      <Canvas style={{ width: S, height: S }} pointerEvents="none">
        <Path path="M3.3 18.2c2.8-4.4 5-1.1 7.2-5s2.2-6.6 7.2-8.8" color={color} style="stroke" strokeWidth={1.8} strokeCap="round" />
        <Path path="M19.2 4.4a1.6 1.6 0 1 1-3.2 0a1.6 1.6 0 1 1 3.2 0z" color={color} />
      </Canvas>
    )
  }
  const dot = (left: number, top: number) => (
    <View key={`${left},${top}`} style={{ position: "absolute", left, top, width: DOT, height: DOT, borderRadius: radius.pill, backgroundColor: color }} />
  )
  // Mark positions inside the cell's border.
  const near = 2
  const far = INNER - DOT - 2
  const mid = (INNER - DOT) / 2
  return (
    <View style={{ width: S, height: S }} pointerEvents="none">
      <View style={{ position: "absolute", left: OFF, top: OFF, width: CELL, height: CELL, borderRadius: radius.xs, borderWidth: BORDER, borderColor: color, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
        {mode === "colour" && (
          <>
            <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: theme.colours[5] }} />
            {/* a square turned 45° about the top-left corner fills the upper-left half */}
            <View style={{ position: "absolute", left: -DIAG / 2, top: -DIAG / 2, width: DIAG, height: DIAG, backgroundColor: theme.colours[3], transform: [{ rotate: "45deg" }] }} />
            {/* the split drawn in the icon's ink: the shape reads without the fills (palette fills can sit under 3:1) */}
            <View style={{ position: "absolute", left: (INNER - DIAG) / 2, top: INNER / 2 - 0.75, width: DIAG, height: 1.5, backgroundColor: color, transform: [{ rotate: "-45deg" }] }} />
          </>
        )}
        {mode === "digit" && (
          <Text style={{ ...font.caption, lineHeight: 14, fontWeight: "700", color }} maxFontSizeMultiplier={1}>
            5
          </Text>
        )}
        {mode === "corner" && [dot(near, near), dot(far, near), dot(near, far)]}
        {mode === "centre" && [dot(mid - DOT - 1, mid), dot(mid, mid), dot(mid + DOT + 1, mid)]}
      </View>
    </View>
  )
}
