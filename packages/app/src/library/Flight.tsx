/**
 * The board flying between the solve screen and its library thumbnail
 * (design/progress-trust, 2A): on back it shrinks into its card, on open it
 * grows out of it. Drawn above everything, in window coordinates, and
 * touch-transparent.
 *
 * The board is drawn once at the larger of the two sizes and scaled, so the
 * flight costs one Skia picture, not one per frame.
 */
import { useEffect } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import type { SavedPuzzle } from "../storage/types"
import { radius, type Theme } from "../theme"
import { BoardThumb } from "./BoardThumb"

export interface BoardRect {
  readonly x: number
  readonly y: number
  readonly size: number
}

export const FLIGHT_MS = 320

interface Props {
  readonly saved: SavedPuzzle
  readonly theme: Theme
  readonly from: BoardRect
  /** Where it lands; until known, the board holds still at `from`. */
  readonly to?: BoardRect | undefined
  readonly onLanded: () => void
}

export function Flight({ saved, theme, from, to, onLanded }: Props) {
  const S = Math.round(Math.max(from.size, to?.size ?? from.size))
  const p = useSharedValue(0)
  useEffect(() => {
    if (!to) return
    p.value = withTiming(1, { duration: FLIGHT_MS, easing: Easing.out(Easing.cubic) })
    const t = setTimeout(onLanded, FLIGHT_MS + 20)
    return () => clearTimeout(t)
    // onLanded is called once per landing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to, p])
  const end = to ?? from
  const style = useAnimatedStyle(() => {
    const t = p.value
    const size = from.size + (end.size - from.size) * t
    const x = from.x + (end.x - from.x) * t
    const y = from.y + (end.y - from.y) * t
    return { transform: [{ translateX: x + size / 2 - S / 2 }, { translateY: y + size / 2 - S / 2 }, { scale: size / S }] }
  })
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: S, height: S, shadowColor: theme.ink, shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8, borderRadius: radius.sm }, style]}>
        <BoardThumb puzzle={saved.puzzle} events={saved.events} theme={theme} size={S} selection={saved.lastSelection ?? []} />
      </Animated.View>
    </View>
  )
}
