/**
 * Tips over the real solve screen on the first puzzle (design/onboarding, 1C):
 * a scrim with a hole around one control and a card that explains it.
 *
 * The scrim swallows touches (the board stays still while you read); Next
 * moves on, "Skip tips" ends them all, Android back skips too. Targets are
 * window rects measured by the solve screen.
 */
import { useEffect, useState } from "react"
import { BackHandler, Platform, Pressable, Text, useWindowDimensions, View } from "react-native"
import Animated, { useReducedMotion } from "react-native-reanimated"
import { fadeIn, fadeOut } from "../ui/motion"
import { font, alpha, radius, type Theme } from "../theme"
import { Button } from "../ui/kit"

export interface Rect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface Tip {
  readonly title: string
  readonly body: string
  /** Where the hole goes; undefined tips are skipped. */
  readonly target: Rect | undefined
  readonly radius?: number
}

const PAD = 6
const CARD_H = 150

export function Tips({ theme, tips, onDone }: { theme: Theme; tips: ReadonlyArray<Tip>; onDone: () => void }) {
  const reduced = useReducedMotion()
  const { width: W, height: H } = useWindowDimensions()
  const shown = tips.filter((t) => t.target)
  const [i, setI] = useState(0)

  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = BackHandler.addEventListener("hardwareBackPress", () => (onDone(), true))
    return () => sub.remove()
  }, [onDone])

  const tip = shown[i]
  if (!tip?.target) return null
  const r = { x: tip.target.x - PAD, y: tip.target.y - PAD, w: tip.target.w + 2 * PAD, h: tip.target.h + 2 * PAD }
  const scrim = alpha(theme.scrim, theme.scheme === "dark" ? 0.66 : 0.62)
  // The card goes on the side of the hole with more room.
  const below = H - (r.y + r.h) > r.y
  const cardTop = below ? Math.min(r.y + r.h + 12, H - CARD_H - 24) : Math.max(24, r.y - CARD_H - 12)
  const next = () => (i + 1 < shown.length ? setI(i + 1) : onDone())

  return (
    <View style={{ position: "absolute", left: 0, top: 0, width: W, height: H }} accessibilityViewIsModal>
      {/* four bands around the hole */}
      <Pressable style={{ position: "absolute", left: 0, top: 0, width: W, height: Math.max(0, r.y), backgroundColor: scrim }} accessible={false} />
      <Pressable style={{ position: "absolute", left: 0, top: r.y + r.h, width: W, bottom: 0, backgroundColor: scrim }} accessible={false} />
      <Pressable style={{ position: "absolute", left: 0, top: r.y, width: Math.max(0, r.x), height: r.h, backgroundColor: scrim }} accessible={false} />
      <Pressable style={{ position: "absolute", left: r.x + r.w, top: r.y, right: 0, height: r.h, backgroundColor: scrim }} accessible={false} />
      {/* the hole: a ring, and a cover so the control can't be used mid-tip */}
      <Pressable style={{ position: "absolute", left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: tip.radius ?? 12, borderWidth: 2, borderColor: theme.selectEdge }} accessible={false} />
      <Animated.View
        key={i}
        entering={fadeIn(reduced)}
        exiting={fadeOut(reduced)}
        style={{ position: "absolute", left: 16, right: 16, top: cardTop, maxWidth: 480, alignSelf: "center", backgroundColor: theme.surface, borderRadius: radius.md, padding: 16, borderWidth: 1, borderColor: theme.line }}
        accessibilityLiveRegion="polite"
      >
        <Text style={{ ...font.caption, color: theme.ink3 }}>
          {i + 1} of {shown.length}
        </Text>
        <Text style={{ ...font.bodyL, fontWeight: "700", color: theme.ink, marginTop: 2 }} accessibilityRole="header">
          {tip.title}
        </Text>
        <Text style={{ ...font.body, lineHeight: 21, color: theme.ink2, marginTop: 4 }}>{tip.body}</Text>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
          <Button theme={theme} kind="text" label="Skip tips" height={44} onPress={onDone} style={{ paddingHorizontal: 0 }} />
          <Button theme={theme} label={i + 1 < shown.length ? "Next" : "Got it"} height={44} onPress={next} />
        </View>
      </Animated.View>
    </View>
  )
}
