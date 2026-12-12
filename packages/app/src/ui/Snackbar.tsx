/**
 * Snackbar (design/ux-audit §2): a short inline message with an optional
 * action. Never blocks the board. One at a time; a new one replaces the old.
 * Life: 4 s, 6 s with an action, or until dismissed when `sticky`.
 *
 * `SnackbarProvider` holds the message; each screen places a `SnackbarSlot`
 * where it should appear (solve: above the mode bar; library: bottom).
 *
 * Motion (ui/motion.ts): a 200 ms ease-out fade with an 8 px rise from its
 * own slot, out with a 140 ms fade and a small drop; reduced motion fades
 * only. No spring, and nothing travels across the screen.
 *
 * `compact`: 36 px for a one-line message (footnote text, smaller avatar) for slots
 * with little room. `passThrough`: touches go to what's under it (unless it
 * has an action), for a slot laid over other controls.
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import Animated, { useReducedMotion } from "react-native-reanimated"
import { font, radius, space, type Theme } from "../theme"
import { Icon } from "./Icon"
import { riseIn, sinkOut } from "./motion"

export interface Snack {
  readonly text: string
  readonly action?: { readonly label: string; readonly onPress: () => void }
  readonly sticky?: boolean
  /** A partner's name: their initial is shown as an avatar before the text (room events). */
  readonly avatar?: string
}

interface SnackbarApi {
  readonly show: (snack: Snack) => void
  readonly hide: () => void
}

// Two contexts: the API never changes (safe in effect deps); the current
// message changes and only the slot listens to it.
const Ctx = createContext<SnackbarApi>({ show: () => undefined, hide: () => undefined })
const CurrentCtx = createContext<(Snack & { readonly key: number }) | undefined>(undefined)

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<(Snack & { key: number }) | undefined>()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    setCurrent(undefined)
  }, [])
  const show = useCallback((snack: Snack) => {
    if (timer.current) clearTimeout(timer.current)
    setCurrent({ ...snack, key: Date.now() })
    if (!snack.sticky) timer.current = setTimeout(() => setCurrent(undefined), snack.action ? 6000 : 4000)
  }, [])
  useEffect(() => () => timer.current && clearTimeout(timer.current), [])
  const api = useMemo(() => ({ show, hide }), [show, hide])
  return (
    <Ctx.Provider value={api}>
      <CurrentCtx.Provider value={current}>{children}</CurrentCtx.Provider>
    </Ctx.Provider>
  )
}

export const useSnackbar = () => useContext(Ctx)

export function SnackbarSlot({ theme, compact = false, passThrough = false }: { theme: Theme; compact?: boolean; passThrough?: boolean }) {
  const { hide } = useSnackbar()
  const current = useContext(CurrentCtx)
  const reduced = useReducedMotion()
  if (!current) return null
  return (
    <Animated.View
      key={current.key}
      entering={riseIn(reduced)}
      exiting={sinkOut(reduced)}
      style={[styles.bar, compact && styles.barCompact, { backgroundColor: theme.ink, shadowColor: theme.scrim }]}
      pointerEvents={passThrough && !current.action && !current.sticky ? "none" : "auto"}
      accessibilityLiveRegion="polite"
    >
      {current.avatar !== undefined && current.avatar.length > 0 && (
        <View style={[styles.avatar, compact && styles.avatarCompact, { backgroundColor: theme.partner }]}>
          <Text style={[styles.avatarText, { color: theme.surface }]} maxFontSizeMultiplier={1.3}>
            {current.avatar.slice(0, 1).toUpperCase()}
          </Text>
        </View>
      )}
      <Text style={[styles.text, compact && styles.textCompact, { color: theme.bg }]}>
        {current.text}
      </Text>
      {current.action && (
        <Pressable
          onPress={() => {
            current.action?.onPress()
            hide()
          }}
          hitSlop={compact ? 4 : 0}
          style={({ pressed }) => [styles.action, compact && styles.actionCompact, pressed && { opacity: 0.86 }]}
          accessibilityRole="button"
        >
          <Text style={[styles.actionText, { color: theme.bg }]}>{current.action.label}</Text>
        </Pressable>
      )}
      {current.sticky && !current.action && (
        <Pressable onPress={hide} hitSlop={compact ? 4 : 0} style={({ pressed }) => [styles.action, compact && styles.actionCompact, pressed && { opacity: 0.86 }]} accessibilityRole="button" accessibilityLabel="Dismiss">
          <Icon name="close" color={theme.bg} size={20} />
        </Pressable>
      )}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  // Compact and centred: a quiet status line, not a slab across the screen.
  bar: {
    alignSelf: "center",
    maxWidth: 360,
    minHeight: 44,
    borderRadius: radius.md,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    paddingVertical: space.xs,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    elevation: 3,
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  barCompact: { minHeight: 36, paddingVertical: 0, paddingLeft: space.md },
  avatar: { width: 22, height: 22, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", marginLeft: -4 },
  avatarCompact: { width: 20, height: 20, marginLeft: -2 },
  avatarText: { ...font.caption, fontWeight: "700" },
  text: { ...font.body, fontWeight: "500", flexShrink: 1, paddingVertical: 8, paddingRight: space.md },
  textCompact: { ...font.footnote, paddingVertical: space.sm, paddingRight: space.sm },
  // A 44 px target around a short label or the close icon.
  action: { minWidth: 44, minHeight: 44, paddingHorizontal: space.sm, alignItems: "center", justifyContent: "center" },
  // 36 tall in the compact bar; its hit slop keeps the 44 px target
  actionCompact: { minHeight: 36 },
  actionText: { ...font.body, fontWeight: "700", textDecorationLine: "underline" },
})
