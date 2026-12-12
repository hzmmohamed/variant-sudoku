/**
 * The solve arc, small (design/ux-audit §4): 8A's curve with stuck and
 * break-in spans, no dots, no axis. Draws itself left to right when `animate`.
 */
import type { SolveArc } from "@variant-sudoku/core"
import { Canvas, Path, Rect, Skia } from "@shopify/react-native-skia"
import { useEffect, useMemo } from "react"
import { Easing, useSharedValue, withTiming } from "react-native-reanimated"
import type { Theme } from "../theme"

export function Sparkline({ arc, width, height, theme, animate = false, stroke = 2 }: { arc: SolveArc; width: number; height: number; theme: Theme; animate?: boolean; stroke?: number }) {
  const total = Math.max(arc.totalMs, 1)
  const x = (t: number) => 2 + (t / total) * (width - 4)
  const y = (n: number) => height - 2 - (n / Math.max(arc.toFill, 1)) * (height - 6)
  const path = useMemo(() => {
    const b = Skia.PathBuilder.Make()
    b.moveTo(x(0), y(0))
    for (const p of arc.points) b.lineTo(x(p.t), y(p.filled))
    return b.detach()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arc, width, height])
  const end = useSharedValue(animate ? 0 : 1)
  useEffect(() => {
    if (animate) end.value = withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) })
  }, [animate, end])
  return (
    <Canvas style={{ width, height }}>
      {arc.stuck.map((sp, i) => (
        <Rect key={`s${i}`} x={x(sp.from)} y={0} width={Math.max(2, x(sp.to) - x(sp.from))} height={height} color={theme.partner} opacity={0.14} />
      ))}
      {arc.breakthroughs.map((sp, i) => (
        <Rect key={`b${i}`} x={x(sp.from)} y={0} width={Math.max(2, x(sp.to) - x(sp.from))} height={height} color={theme.me} opacity={0.16} />
      ))}
      <Rect x={0} y={height - 1} width={width} height={1} color={theme.line} />
      <Path path={path} style="stroke" strokeWidth={stroke} color={theme.accent} strokeJoin="round" strokeCap="round" end={end} />
    </Canvas>
  )
}
