/**
 * Mode icons (design/solve-layout, 2A): each mode is a small cell that draws
 * what the mode writes: a big digit, a big letter, corner digits, centre
 * digits, a two-colour cell, a pen line. 20 px, drawn in `color` so they follow the
 * tab's ink. No icon font: Views and Text, plus a Skia path for the pen.
 *
 * Contrast (WCAG 1.4.11): every shape is drawn in `color` (ink / ink2, ≥ 5.9:1
 * on the tab in both themes); the colour icon's fills are decoration, so its
 * split is also drawn as a line in `color`. Tabs carry the mode's name as
 * their accessibility label.
 */
import { Canvas, Path } from "@shopify/react-native-skia"
import { Text, View } from "react-native"
import type { Theme } from "../theme"
import type { Mode } from "../useSolve"

const S = 20
const CELL = 15
const OFF = (S - CELL) / 2
const INNER = CELL - 3 // inside the 1.5 px border
const DIAG = INNER * Math.SQRT2

export function ModeIcon({ mode, color, theme }: { mode: Mode; color: string; theme: Theme }) {
  if (mode === "pen") {
    return (
      <Canvas style={{ width: S, height: S }} pointerEvents="none">
        <Path path="M3 16.5c2.5-4 4.5-1 6.5-4.5s2-6 6.5-8" color={color} style="stroke" strokeWidth={1.6} strokeCap="round" />
        <Path path="M17.4 4a1.4 1.4 0 1 1-2.8 0a1.4 1.4 0 1 1 2.8 0z" color={color} />
      </Canvas>
    )
  }
  const tiny = { position: "absolute" as const, fontSize: 6, lineHeight: 7, fontWeight: "700" as const, color }
  return (
    <View style={{ width: S, height: S, alignItems: "center", justifyContent: "center" }} pointerEvents="none">
      <View style={{ position: "absolute", left: OFF, top: OFF, width: CELL, height: CELL, borderRadius: 3, borderWidth: 1.5, borderColor: color, overflow: "hidden" }}>
        {mode === "colour" && (
          <>
            <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: theme.colours[5] }} />
            {/* a square turned 45° about the top-left corner fills the upper-left half */}
            <View style={{ position: "absolute", left: -DIAG / 2, top: -DIAG / 2, width: DIAG, height: DIAG, backgroundColor: theme.colours[3], transform: [{ rotate: "45deg" }] }} />
            {/* the split drawn in the icon's ink: the shape reads without the fills (palette fills can sit under 3:1) */}
            <View style={{ position: "absolute", left: (INNER - DIAG) / 2, top: INNER / 2 - 0.75, width: DIAG, height: 1.5, backgroundColor: color, transform: [{ rotate: "-45deg" }] }} />
          </>
        )}
      </View>
      {mode === "digit" && <Text style={{ fontSize: 11, lineHeight: 13, fontWeight: "700", color }}>5</Text>}
      {mode === "letters" && <Text style={{ fontSize: 11, lineHeight: 13, fontWeight: "700", color }}>A</Text>}
      {mode === "centre" && <Text style={{ fontSize: 6.5, lineHeight: 8, fontWeight: "700", color }}>127</Text>}
      {mode === "corner" && (
        <>
          <Text style={[tiny, { left: 4.5, top: 4 }]}>1</Text>
          <Text style={[tiny, { right: 4.5, top: 4 }]}>2</Text>
          <Text style={[tiny, { left: 4.5, bottom: 4 }]}>7</Text>
        </>
      )}
    </View>
  )
}
