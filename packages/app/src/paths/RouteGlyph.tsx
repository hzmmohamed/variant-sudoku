/**
 * A route step as a tiny map of the puzzle's regions (design/solve-paths 1A):
 * the step's region solid, the route's earlier regions tinted, region edges
 * outlined. Drawn from the puzzle's own regions, so jigsaw puzzles work too.
 */
import type { Puzzle } from "@variant-sudoku/core"
import { Canvas, Group, Path, Rect, Skia } from "@shopify/react-native-skia"
import { useMemo } from "react"
import { View } from "react-native"
import type { Theme } from "../theme"

export interface GlyphProps {
  readonly puzzle: Puzzle
  readonly region: number
  readonly seen: ReadonlyArray<number>
  readonly mine: boolean
  readonly size: number
  readonly theme: Theme
  readonly x?: number
  readonly y?: number
}

/** The glyph's shapes, for use inside an existing Canvas. */
export function GlyphShapes({ puzzle, region, seen, mine, size, theme, x = 0, y = 0 }: GlyphProps) {
  const { rows, cols, regions } = puzzle
  const c = size / Math.max(rows, cols)
  const edges = useMemo(() => {
    const b = Skia.PathBuilder.Make()
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const here = regions[r * cols + k]
        if (k + 1 < cols && regions[r * cols + k + 1] !== here) b.moveTo((k + 1) * c, r * c).lineTo((k + 1) * c, (r + 1) * c)
        if (r + 1 < rows && regions[(r + 1) * cols + k] !== here) b.moveTo(k * c, (r + 1) * c).lineTo((k + 1) * c, (r + 1) * c)
      }
    }
    b.addRect({ x: 0, y: 0, width: cols * c, height: rows * c })
    return b.detach()
  }, [rows, cols, regions, c])
  const cells: Array<{ i: number; color: string; opacity: number }> = []
  regions.forEach((rg, i) => {
    if (rg === region) cells.push({ i, color: mine ? theme.me : theme.ink, opacity: 1 })
    else if (seen.includes(rg)) cells.push({ i, color: theme.ink, opacity: 0.3 })
  })
  return (
    <Group transform={[{ translateX: x }, { translateY: y }]}>
      <Rect x={0} y={0} width={cols * c} height={rows * c} color={theme.surface} />
      {cells.map(({ i, color, opacity }) => (
        <Rect key={i} x={(i % cols) * c} y={Math.floor(i / cols) * c} width={c + 0.3} height={c + 0.3} color={color} opacity={opacity} />
      ))}
      <Path path={edges} style="stroke" strokeWidth={1} color={theme.ink3} />
    </Group>
  )
}

/** A glyph on its own canvas (the route strip, the consent sheet). */
export function RouteGlyph(props: GlyphProps) {
  return (
    <Canvas style={{ width: props.size + 2, height: props.size + 2 }}>
      <GlyphShapes {...props} x={1} y={1} />
    </Canvas>
  )
}

/** A whole route as a row of glyphs. */
export function RouteStrip({ puzzle, route, mine, size, theme }: { puzzle: Puzzle; route: ReadonlyArray<number>; mine: boolean; size: number; theme: Theme }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }} accessible accessibilityLabel={`Route: ${route.length} regions in order`}>
      {route.map((r, i) => (
        <RouteGlyph key={r} puzzle={puzzle} region={r} seen={route.slice(0, i)} mine={mine} size={size} theme={theme} />
      ))}
    </View>
  )
}
