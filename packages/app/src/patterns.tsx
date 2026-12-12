/**
 * Colour patterns (design/board-contrast 3B): a faint ink pattern per solver
 * colour, so colours can be told apart without colour vision. Off by default;
 * Settings → "Colour patterns". Colour 1 stays plain.
 */
import { Canvas, Circle, Group, Path, Skia, type SkPath } from "@shopify/react-native-skia"
import { useState } from "react"
import { View } from "react-native"
import { radius, type Theme } from "./theme"

/** Stroke opacity of the pattern ink: a cue, not a mark (text keeps its halo). */
export const PATTERN_OPACITY = 0.32

/** The pattern's lines for colour `k` in the box (x, y, w, h); dots are separate. */
export function patternPath(k: number, x: number, y: number, w: number, h: number): SkPath | null {
  const b = Skia.PathBuilder.Make()
  const qx = w / 4
  const qy = h / 4
  switch (k) {
    case 2: // diagonal /
    case 5: // diagonal \
      for (let i = -3; i <= 3; i++) {
        const o = i * qx
        if (k === 2) b.moveTo(x + o, y + h).lineTo(x + o + w, y)
        else b.moveTo(x + o, y).lineTo(x + o + w, y + h)
      }
      break
    case 4: // rows
      for (const i of [1, 2, 3]) b.moveTo(x, y + i * qy).lineTo(x + w, y + i * qy)
      break
    case 6: // cross
      b.moveTo(x, y).lineTo(x + w, y + h).moveTo(x + w, y).lineTo(x, y + h)
      break
    case 7: // columns
      for (const i of [1, 2, 3]) b.moveTo(x + i * qx, y).lineTo(x + i * qx, y + h)
      break
    case 8: // ring
      b.addCircle(x + w / 2, y + h / 2, Math.min(w, h) * 0.3)
      break
    case 9: // plus
      b.moveTo(x + w / 2, y).lineTo(x + w / 2, y + h).moveTo(x, y + h / 2).lineTo(x + w, y + h / 2)
      break
    default:
      return null
  }
  return b.detach()
}

/** Colour 3: a 4×4 grid of dots (enough stay visible around pencil marks). */
const GRID = [0.125, 0.375, 0.625, 0.875]
export const patternDots = (k: number, x: number, y: number, w: number, h: number) =>
  k === 3 ? GRID.flatMap((a) => GRID.map((c) => ({ cx: x + a * w, cy: y + c * h }))) : []

/** Draws colour `k`'s pattern clipped to the box. */
export function Pattern({ k, x, y, w, h, theme, stroke }: { k: number; x: number; y: number; w: number; h: number; theme: Theme; stroke: number }) {
  const path = patternPath(k, x, y, w, h)
  const dots = patternDots(k, x, y, w, h)
  if (!path && dots.length === 0) return null
  return (
    <Group clip={{ x, y, width: w, height: h }} opacity={PATTERN_OPACITY}>
      {path && <Path path={path} style="stroke" strokeWidth={stroke} color={theme.ink} />}
      {dots.map((d, i) => (
        <Circle key={i} cx={d.cx} cy={d.cy} r={Math.max(1.4, w * 0.04)} color={theme.ink} />
      ))}
    </Group>
  )
}

/** A colour key's swatch, with its pattern when patterns are on. */
export function Swatch({ k, theme, patterns }: { k: number; theme: Theme; patterns: boolean }) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  return (
    <View
      style={{ flex: 1, alignSelf: "stretch", borderRadius: radius.sm, overflow: "hidden", backgroundColor: theme.colours[k] }}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {patterns && size.w > 0 && (
        <Canvas style={{ width: size.w, height: size.h }} pointerEvents="none">
          <Pattern k={k} x={0} y={0} w={size.w} h={size.h} theme={theme} stroke={1.2} />
        </Canvas>
      )}
    </View>
  )
}
