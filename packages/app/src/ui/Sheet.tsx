/**
 * Bottom sheet: one component for every sheet (design/ux-audit §2).
 *
 * - Open 280 ms (bezier 0.2, 0.8, 0.2, 1), close 220 ms (0.4, 0, 1, 1), then
 *   unmount. Reduced motion: a 120 ms fade instead.
 * - Snap points: px heights, fractions of the screen (≤ 1), or "content"
 *   (measured), ascending. Opens at `initialSnap`.
 * - Drag the handle zone or header to move it (finger-tracked); release
 *   projects the flick and settles on the nearest snap with a spring;
 *   dragging well below the lowest snap, or flicking down, closes it.
 * - Scrim (solid ink, no blur) fades with position from `scrimFrom`; tapping
 *   it closes. `modal={false}` has no scrim and lets taps through above it.
 * - `peek` > 0: a docked sheet that "closes" to a peek bar instead of
 *   unmounting (the rules).
 * - Keyboard: the sheet lifts with it (`keyboard="lift"`).
 * - Width ≥ 700: modal sheets are 480 wide and centred.
 * - Height: a sheet never reaches into the screen's header row (it stops
 *   `TOP_CLEAR` below the safe area, so the header stays whole above the
 *   scrim), and a modal sheet is at least as tall as the `SheetFloor` its
 *   screen sets (the solve screen: its tools), so nothing peeks out half-cut;
 *   a shorter "content" sheet keeps its content at the bottom of that height.
 * The parent owns `open`: set it false (Android back, a button) and the sheet
 * animates out.
 */
import { createContext, type ReactNode, useContext, useEffect, useState } from "react"
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { scheduleOnRN } from "react-native-worklets"
import { font, radius, type Theme } from "../theme"
import { dur, ease } from "./motion"

export type Snap = number | "content"

export interface SheetProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly theme: Theme
  readonly title?: string
  readonly snapPoints?: ReadonlyArray<Snap>
  readonly initialSnap?: number
  readonly modal?: boolean
  /** Index of the snap where the scrim reaches full strength (default 0). */
  readonly scrimFrom?: number
  /** Docked sheet: px left visible when closed. */
  readonly peek?: number
  /** Content of the peek bar (docked sheets). */
  readonly peekContent?: ReactNode
  readonly headerRight?: ReactNode
  /**
   * Pinned under the content, above the bottom inset. Visible at the highest
   * snap only (the panel is sized for it); use with single-snap sheets.
   */
  readonly footer?: ReactNode
  readonly keyboard?: "lift" | "none"
  /** Wrap children in a ScrollView (default true). */
  readonly scroll?: boolean
  readonly onSnap?: (index: number) => void
  readonly children: ReactNode
}

const OPEN = { duration: dur.sheet, easing: ease.sheet }
const CLOSE = { duration: dur.close, easing: ease.in }
const SPRING = { damping: 28, stiffness: 320, mass: 0.9 }
const HANDLE = 28
const HEADER = 44
/** Kept clear above every sheet: a screen header row (48) and a gap. */
export const TOP_CLEAR = 56

/** The least height a modal sheet opens to on this screen (px from the bottom edge). */
export const SheetFloor = createContext(0)

export function Sheet(props: SheetProps) {
  const { open, onClose, theme, title, snapPoints = ["content"], initialSnap = 0, modal = true, scrimFrom = 0, peek = 0, peekContent, headerRight, footer, keyboard = "none", scroll = true, onSnap, children } =
    props
  const { height: H, width: W } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const reduced = useReducedMotion()
  const docked = peek > 0
  const [mounted, setMounted] = useState(open || docked)
  const [contentH, setContentH] = useState(0)
  const [kb, setKb] = useState(0)
  const floor = useContext(SheetFloor)
  const maxH = H - insets.top - TOP_CLEAR - kb
  const chrome = HANDLE + (title || headerRight ? HEADER : 0) + Math.max(16, insets.bottom)
  const heights = snapPoints.map((p) => Math.min(maxH, Math.max(modal ? floor : 0, p === "content" ? chrome + contentH + (footer ? 64 : 0) : p <= 1 ? H * p : p)))
  const maxSnapH = Math.max(...heights, peek)
  // A short content sheet raised to the floor: the spare height goes above its title, so the title and its
  // content stay one group at the bottom (by the thumbs), with no empty band under the actions or the title.
  const lifted = modal && contentH > 0 && snapPoints.every((p) => p === "content") && maxSnapH > chrome + contentH + (footer ? 64 : 0) + 1
  const spare = lifted ? Math.max(0, maxSnapH - (chrome + contentH + (footer ? 64 : 0))) : 0
  // y = translateY of a panel whose height is maxSnapH: 0 = highest snap open.
  const yFor = (h: number) => maxSnapH - h
  const closedY = docked ? yFor(peek) : maxSnapH + 24
  const y = useSharedValue(closedY)
  const start = useSharedValue(0)
  const fade = useSharedValue(reduced ? (open ? 1 : 0) : 1)
  const s = styles(theme, insets.bottom)

  // Keyboard lift.
  useEffect(() => {
    if (keyboard !== "lift") return
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (e) => setKb(e.endCoordinates.height))
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKb(0))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [keyboard])

  useEffect(() => {
    const target = yFor(heights[initialSnap] ?? heights[0] ?? 0)
    if (open) {
      setMounted(true)
      if (reduced) {
        y.value = target
        fade.value = withTiming(1, { duration: 120 })
      } else {
        if (!docked) y.value = closedY
        y.value = withTiming(target, OPEN)
      }
    } else if (mounted) {
      const done = (finished?: boolean) => {
        "worklet"
        if (finished && !docked) scheduleOnRN(setMounted, false)
      }
      if (reduced) {
        fade.value = withTiming(docked ? 1 : 0, { duration: 120 }, done)
        if (docked) y.value = closedY
      } else {
        y.value = withTiming(closedY, CLOSE, done)
      }
    }
    // heights derive from layout; re-run when they change while open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, H, contentH, kb, maxSnapH])

  const snapYs = heights.map(yFor)
  const lowestY = Math.max(...snapYs)
  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    failOffsetX: [-16, 16],
    onBegin: () => {
      "worklet"
      start.value = y.value
    },
    onUpdate: (e) => {
      "worklet"
      const next = start.value + e.translationY
      y.value = next < 0 ? next * 0.15 : next
    },
    onDeactivate: (e) => {
      "worklet"
      const projected = y.value + e.velocityY * 0.15
      const lowestH = maxSnapH - lowestY
      const closeLine = lowestY + lowestH * 0.35
      if ((projected > closeLine || (e.velocityY > 900 && y.value > lowestY)) && !(docked && y.value <= closedY)) {
        y.value = withTiming(closedY, CLOSE, (finished) => {
          if (finished) scheduleOnRN(onClose)
        })
        return
      }
      let best = snapYs[0]!
      let index = 0
      snapYs.forEach((p, i) => {
        if (Math.abs(p - projected) < Math.abs(best - projected)) {
          best = p
          index = i
        }
      })
      y.value = withSpring(best, { ...SPRING, velocity: e.velocityY })
      if (onSnap) scheduleOnRN(onSnap, index)
    },
  })

  const scrimTopY = snapYs[Math.min(scrimFrom, snapYs.length - 1)] ?? 0
  const scrimStartY = scrimFrom > 0 ? (snapYs[scrimFrom - 1] ?? closedY) : closedY
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [scrimStartY, scrimTopY], [0, theme.scrimOpacity], "clamp") * fade.value,
  }))
  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }], opacity: fade.value }))
  const peekStyle = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [closedY - 40, closedY], [0, 1], "clamp") }))

  if (!mounted) return null
  const wide = W >= 700 && modal
  const body = (
    <View onLayout={scroll ? undefined : (e) => setContentH(e.nativeEvent.layout.height)}>{children}</View>
  )
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {modal && (
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.scrim }, scrimStyle]} pointerEvents={open ? "auto" : "none"}>
          <Pressable style={{ flex: 1 }} onPress={() => (kb > 0 ? Keyboard.dismiss() : onClose())} accessibilityRole="button" accessibilityLabel="Close" />
        </Animated.View>
      )}
      <Animated.View
        style={[s.panel, { height: maxSnapH + 24, bottom: -24 - kb }, wide && { width: 480, left: (W - 480) / 2, right: undefined }, panelStyle]}
        accessibilityViewIsModal={modal}
      >
        <GestureDetector gesture={pan}>
          <View>
            <Pressable
              style={s.handle}
              onPress={docked && !open ? onSnap && (() => onSnap(0)) : undefined}
              accessibilityRole="adjustable"
              accessibilityLabel="Sheet handle"
              accessibilityActions={[{ name: "activate" }]}
              onAccessibilityAction={() => onClose()}
            >
              <View style={s.grabber} />
            </Pressable>
            {spare > 0 && <View style={{ height: spare }} />}
            {docked && peekContent && (
              <Animated.View style={[s.peekRow, peekStyle]} pointerEvents={open ? "none" : "auto"}>
                {peekContent}
              </Animated.View>
            )}
            {(title || headerRight) && (
              <View style={s.header}>
                <Text style={s.title} accessibilityRole="header" numberOfLines={1}>
                  {title}
                </Text>
                {headerRight}
              </View>
            )}
          </View>
        </GestureDetector>
        <View style={{ flex: 1, paddingHorizontal: 16 }}>
          {scroll ? (
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 8 }}>
              <View onLayout={(e) => setContentH(e.nativeEvent.layout.height + 8)}>{children}</View>
            </ScrollView>
          ) : (
            body
          )}
        </View>
        {footer && <View style={s.footer}>{footer}</View>}
        <View style={{ height: 24 + Math.max(16, insets.bottom) }} />
      </Animated.View>
    </View>
  )
}

const styles = (t: Theme, bottomInset: number) =>
  StyleSheet.create({
    panel: {
      position: "absolute",
      left: 0,
      right: 0,
      // a layer over the page: one step up from the surface in dark
      backgroundColor: t.raised,
      borderTopLeftRadius: radius.lg,
      borderTopRightRadius: radius.lg,
      borderWidth: 1,
      borderBottomWidth: 0,
      borderColor: t.line,
      overflow: "hidden",
    },
    handle: { height: HANDLE, alignItems: "center", justifyContent: "center" },
    grabber: { width: 36, height: 4, borderRadius: radius.pill, backgroundColor: t.line },
    peekRow: { position: "absolute", left: 16, right: 16, top: 2, height: 40, flexDirection: "row", alignItems: "center" },
    header: { height: HEADER, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
    title: { ...font.title, color: t.ink, flex: 1 },
    footer: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: Math.max(0, 8 - bottomInset) },
  })
