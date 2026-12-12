/**
 * Snackbar (design/ux-audit §2): a short inline message with an optional
 * action. Never blocks the board. One at a time; a new one replaces the old.
 * Life: 4 s, 6 s with an action, or until dismissed when `sticky`.
 *
 * `SnackbarProvider` holds the message; each screen places a `SnackbarSlot`
 * where it should appear (solve: above the mode bar; library: bottom).
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { Pressable, StyleSheet, Text } from "react-native"
import Animated, { FadeIn, FadeOut, SlideInDown } from "react-native-reanimated"
import type { Theme } from "../theme"

export interface Snack {
  readonly text: string
  readonly action?: { readonly label: string; readonly onPress: () => void }
  readonly sticky?: boolean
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

export function SnackbarSlot({ theme }: { theme: Theme }) {
  const { hide } = useSnackbar()
  const current = useContext(CurrentCtx)
  if (!current) return null
  return (
    <Animated.View key={current.key} entering={SlideInDown.duration(200).withInitialValues({ originY: 12 }).springify().damping(30)} exiting={FadeOut.duration(160)} style={[styles.bar, { backgroundColor: theme.ink }]} accessibilityLiveRegion="polite">
      <Animated.View entering={FadeIn.duration(200)} style={{ flex: 1 }}>
        <Text style={[styles.text, { color: theme.bg }]}>{current.text}</Text>
      </Animated.View>
      {current.action && (
        <Pressable
          onPress={() => {
            current.action?.onPress()
            hide()
          }}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={[styles.action, { color: theme.bg, textDecorationLine: "underline" }]}>{current.action.label}</Text>
        </Pressable>
      )}
      {current.sticky && !current.action && (
        <Pressable onPress={hide} hitSlop={8} accessibilityLabel="Dismiss">
          <Text style={[styles.action, { color: theme.bg }]}>✕</Text>
        </Pressable>
      )}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  bar: { minHeight: 48, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12 },
  text: { fontSize: 14, fontWeight: "500" },
  action: { fontSize: 14, fontWeight: "700" },
})
