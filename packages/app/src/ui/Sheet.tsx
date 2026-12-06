/**
 * Bottom sheet: one component for every sheet in the app (rules, invite,
 * call, settings, feedback, menu).
 *
 * - Opens with a short ease-out slide (280 ms) and a fading scrim; closes
 *   faster (220 ms), then unmounts.
 * - Snap points are fractions of the screen height, smallest first; the
 *   sheet opens at `initialSnap` (default: the first).
 * - Drag the grabber/header to move between snap points; drag down past the
 *   lowest one, or flick down, to dismiss. Tapping the scrim dismisses.
 * - Gestures and motion run on the UI thread (Gesture Handler + Reanimated).
 * - `modal={false}`: no scrim, and taps reach the screen behind (used for
 *   the rules sheet, so you can look at the board while reading).
 *
 * The parent owns `open`; set it to false (e.g. from Android back) and the
 * sheet animates out before calling nothing else.
 */
import { type ReactNode, useEffect, useState } from "react"
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"
import type { Theme } from "../theme"

export interface SheetProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly theme: Theme
  readonly title?: string
  /** Fractions of the screen height, ascending. Default: [0.5]. */
  readonly snapPoints?: ReadonlyArray<number>
  readonly initialSnap?: number
  /** Dim and block the screen behind (default true). */
  readonly modal?: boolean
  /** Shown at the right of the header (e.g. a Done button). */
  readonly headerRight?: ReactNode
  readonly children: ReactNode
  readonly accessibilityLabel?: string
}

const OPEN_MS = 280
const CLOSE_MS = 220
const SCRIM_OPACITY = 0.32

export function Sheet({ open, onClose, theme, title, snapPoints = [0.5], initialSnap = 0, modal = true, headerRight, children, accessibilityLabel }: SheetProps) {
  const { height: H } = useWindowDimensions()
  const [mounted, setMounted] = useState(open)
  const snaps = snapPoints.map((f) => H * (1 - f)) // translateY of each snap (descending with f)
  const top = Math.min(...snaps)
  const lowest = Math.max(...snaps)
  const y = useSharedValue(H)
  const start = useSharedValue(H)
  const s = styles(theme)

  useEffect(() => {
    if (open) {
      setMounted(true)
      y.value = H
      y.value = withTiming(snaps[initialSnap] ?? lowest, { duration: OPEN_MS, easing: Easing.out(Easing.cubic) })
    } else if (mounted) {
      y.value = withTiming(H, { duration: CLOSE_MS, easing: Easing.in(Easing.cubic) }, (done) => {
        if (done) scheduleOnRN(setMounted, false)
      })
    }
    // snaps derive from H and snapPoints
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, H])

  const pan = usePanGesture({
    onBegin: () => {
      "worklet"
      start.value = y.value
    },
    onUpdate: (e) => {
      "worklet"
      // Resist dragging above the top snap.
      const next = start.value + e.translationY
      y.value = next < top ? top - (top - next) * 0.2 : next
    },
    onDeactivate: (e) => {
      "worklet"
      const v = e.velocityY
      if (v > 900 || y.value > lowest + (H - lowest) * 0.35) {
        y.value = withTiming(H, { duration: CLOSE_MS, easing: Easing.in(Easing.cubic) }, (done) => {
          if (done) scheduleOnRN(onClose)
        })
        return
      }
      // Nearest snap, biased by the flick direction.
      const target = y.value + v * 0.12
      let best = snaps[0]!
      for (const p of snaps) if (Math.abs(p - target) < Math.abs(best - target)) best = p
      y.value = withSpring(best, { damping: 26, stiffness: 260, mass: 0.9 })
    },
  })

  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }))
  const scrimStyle = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [H, lowest], [0, SCRIM_OPACITY], "clamp") }))

  if (!mounted) return null
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {modal && (
        <Animated.View style={[StyleSheet.absoluteFill, s.scrim, scrimStyle]}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
        </Animated.View>
      )}
      <Animated.View style={[s.panel, { height: H - top + 24 }, panelStyle]} accessibilityViewIsModal={modal} accessibilityLabel={accessibilityLabel ?? title}>
        <GestureDetector gesture={pan}>
          <View style={s.header}>
            <View style={s.grabber} />
            {(title || headerRight) && (
              <View style={s.titleRow}>
                <Text style={s.title} accessibilityRole="header">{title}</Text>
                {headerRight}
              </View>
            )}
          </View>
        </GestureDetector>
        <View style={{ flex: 1, paddingHorizontal: 16 }}>{children}</View>
      </Animated.View>
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    scrim: { backgroundColor: t.ink },
    panel: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 0,
      backgroundColor: t.surface,
      borderTopLeftRadius: 18,
      borderTopRightRadius: 18,
      borderWidth: 1,
      borderColor: t.line,
      paddingBottom: 24,
    },
    header: { paddingTop: 8, paddingBottom: 6, paddingHorizontal: 16 },
    grabber: { width: 40, height: 5, borderRadius: 99, backgroundColor: t.line, alignSelf: "center", marginBottom: 8 },
    titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 32 },
    title: { fontSize: 17, fontWeight: "700", color: t.ink },
  })
