/**
 * Tools under the board (decisions 1A / 2A, design/ux-audit items 2 and 10).
 *
 * - Mode bar with one sliding active segment (180 ms).
 * - The pad has the same height in every mode (3 × keyH + 2 × 6), so nothing
 *   jumps when switching: digits (3×3 + undo / redo / delete), colours
 *   (Alternate row + 5×2 swatches), pen (hint, undo / redo, clear mine).
 * - Keys scale to 0.96 on press; optional haptic tick on digit entry.
 * - A digit placed in every row (all `size` cells) dims its key.
 * - Hold Undo to repeat (120 ms after a 400 ms delay).
 */
import * as Haptics from "expo-haptics"
import { useEffect, useRef, useState } from "react"
import { Platform, Pressable, type PressableProps, StyleSheet, Text, View } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import type { Theme } from "./theme"
import type { Mode, Solve } from "./useSolve"

const MODES: ReadonlyArray<readonly [Mode, string]> = [
  ["digit", "Digit"],
  ["corner", "Corner"],
  ["centre", "Centre"],
  ["colour", "Colour"],
  ["pen", "Pen"],
]
const GAP = 6

export const padHeight = (keyH: number) => 3 * keyH + 2 * GAP

interface ToolsProps {
  readonly solve: Solve
  readonly theme: Theme
  readonly keyH: number
  readonly haptics: boolean
  /** The pairs-and-triples lens (design/hints 2A): a toggle after the mode tabs, not a mode. */
  readonly lens?: { readonly on: boolean; readonly onToggle: () => void }
}

export function Tools({ solve, theme, keyH, haptics, lens }: ToolsProps) {
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", gap: GAP }}>
        <View style={{ flex: 1 }}>
          <ModeBar solve={solve} theme={theme} />
        </View>
        {lens && <LensKey theme={theme} on={lens.on} onToggle={lens.onToggle} />}
      </View>
      <View style={{ height: padHeight(keyH) }}>
        {solve.mode === "colour" ? (
          <ColourPad solve={solve} theme={theme} keyH={keyH} />
        ) : solve.mode === "pen" ? (
          <PenPad solve={solve} theme={theme} keyH={keyH} />
        ) : (
          <DigitPad solve={solve} theme={theme} keyH={keyH} haptics={haptics} />
        )}
      </View>
    </View>
  )
}

function ModeBar({ solve, theme }: { solve: Solve; theme: Theme }) {
  const s = styles(theme)
  const [w, setW] = useState(0)
  const index = MODES.findIndex(([m]) => m === solve.mode)
  const x = useSharedValue(0)
  const segW = (w - 8) / MODES.length
  useEffect(() => {
    x.value = withTiming(index * segW, { duration: 180, easing: Easing.out(Easing.cubic) })
  }, [index, segW, x])
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  return (
    <View style={s.modebar} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="tablist">
      {w > 0 && <Animated.View style={[s.modeOn, { width: segW }, slide]} />}
      {MODES.map(([mode, label]) => {
        const on = solve.mode === mode
        return (
          <Pressable key={mode} onPress={() => solve.setMode(mode)} style={s.mode} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Text style={[s.modeText, on && { color: theme.ink }]}>{label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Two capsules: the pairs-and-triples lens. Filled with ink while on. */
function LensKey({ theme, on, onToggle }: { theme: Theme; on: boolean; onToggle: () => void }) {
  const fg = on ? theme.bg : theme.ink
  const capsule = { width: 9, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: fg }
  return (
    <Pressable
      onPress={onToggle}
      style={({ pressed }) => [
        { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 3 },
        on ? { backgroundColor: theme.ink, borderColor: theme.ink } : { backgroundColor: theme.surface, borderColor: theme.line },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel="Highlight pairs and triples"
    >
      <View style={capsule} />
      <View style={capsule} />
    </Pressable>
  )
}

/** A key that scales down a touch while pressed. */
function Key({ style, children, ...rest }: PressableProps & { style?: object; children: React.ReactNode }) {
  const scale = useSharedValue(1)
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  return (
    <Animated.View style={[{ flex: 1 }, anim]}>
      <Pressable
        {...rest}
        onPressIn={(e) => {
          scale.value = withTiming(0.96, { duration: 60 })
          rest.onPressIn?.(e)
        }}
        onPressOut={(e) => {
          scale.value = withTiming(1, { duration: 120 })
          rest.onPressOut?.(e)
        }}
        style={style}
      >
        {children}
      </Pressable>
    </Animated.View>
  )
}

/** Press-and-hold repeats `action` (Undo / Redo). */
const useRepeat = (action: () => void) => {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const stop = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = undefined
  }
  useEffect(() => stop, [])
  return {
    onPress: action,
    onLongPress: () => {
      const tick = () => {
        action()
        timer.current = setTimeout(tick, 120)
      }
      tick()
    },
    delayLongPress: 400,
    onPressOut: stop,
  }
}

function DigitPad({ solve, theme, keyH, haptics }: { solve: Solve; theme: Theme; keyH: number; haptics: boolean }) {
  const s = styles(theme)
  const size = Math.min(9, Math.max(solve.puzzle.rows, solve.puzzle.cols))
  const undo = useRepeat(solve.pressUndo)
  const redo = useRepeat(solve.pressRedo)
  const counts = new Map<string, number>()
  for (const c of solve.view) if (c.value) counts.set(c.value, (counts.get(c.value) ?? 0) + 1)
  const fn = [
    { label: "↶", a11y: "Undo", props: undo },
    { label: "↷", a11y: "Redo", props: redo },
    { label: "⌫", a11y: "Delete", props: { onPress: solve.pressDelete } },
  ]
  const rows = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"]].map((r) => r.map((d) => (Number(d) <= size ? d : "")))
  return (
    <View style={{ gap: GAP }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: GAP, height: keyH }}>
          {row.map((d, i) => {
            if (!d) return <View key={`b${i}`} style={{ flex: 1 }} />
            const done = (counts.get(d) ?? 0) >= size
            return (
              <Key
                key={d}
                onPress={() => {
                  if (haptics && Platform.OS !== "web") void Haptics.selectionAsync()
                  solve.pressKey(d)
                }}
                onLongPress={() => solve.selectDigit(d)}
                style={({ pressed }: { pressed: boolean }) => [s.key, pressed && s.keyPressed]}
                accessibilityLabel={`Digit ${d}${done ? ", all placed" : ""}`}
              >
                <Text style={[s.keyText, { fontSize: Math.min(26, keyH * 0.45) }, done && { color: theme.ink3, textDecorationLine: "underline" }]}>{d}</Text>
              </Key>
            )
          })}
          <Key {...fn[r]!.props} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, pressed && s.keyPressed]} accessibilityLabel={fn[r]!.a11y}>
            <Text style={s.keyFnText}>{fn[r]!.label}</Text>
          </Key>
        </View>
      ))}
    </View>
  )
}

function PenPad({ solve, theme, keyH }: { solve: Solve; theme: Theme; keyH: number }) {
  const s = styles(theme)
  const mine = solve.pen.filter((p) => p.actor === solve.actor).length
  const undo = useRepeat(solve.pressUndo)
  const redo = useRepeat(solve.pressRedo)
  return (
    <View style={{ gap: GAP }}>
      <View style={{ height: keyH, justifyContent: "center" }}>
        <Text style={{ fontSize: 13, lineHeight: 18, color: theme.ink3, textAlign: "center" }}>Drag on the board to draw. Tap a line to erase it.</Text>
      </View>
      <View style={{ flexDirection: "row", gap: GAP, height: keyH }}>
        <Key {...undo} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, pressed && s.keyPressed]} accessibilityLabel="Undo">
          <Text style={s.keyFnText}>↶ Undo</Text>
        </Key>
        <Key {...redo} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, pressed && s.keyPressed]} accessibilityLabel="Redo">
          <Text style={s.keyFnText}>↷ Redo</Text>
        </Key>
      </View>
      <View style={{ height: keyH }}>
        <Key onPress={solve.pressDelete} disabled={mine === 0} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, pressed && s.keyPressed]} accessibilityLabel="Clear my pen lines">
          <Text style={[s.keyFnText, mine === 0 && { color: theme.ink3 }]}>Clear my lines{mine ? ` (${mine})` : ""}</Text>
        </Key>
      </View>
    </View>
  )
}

function ColourPad({ solve, theme, keyH }: { solve: Solve; theme: Theme; keyH: number }) {
  const s = styles(theme)
  const { chain } = solve
  const chip = (label: string, on: boolean, onPress: () => void, colour?: string) => (
    <Pressable onPress={onPress} style={[s.chip, on && s.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
      {colour && <View style={[s.chipSwatch, { backgroundColor: colour }]} />}
      <Text style={[s.chipText, on && { color: theme.bg }]}>{label}</Text>
    </Pressable>
  )
  const swatches = [1, 2, 3, 4, 5, 6, 7, 8, 9]
  return (
    <View style={{ gap: GAP }}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center", height: keyH }}>
        {chip("⇄ Alternate", chain.on, () => solve.setChainOn(!chain.on))}
        {chain.on && chip("A", chain.next === "a", () => solve.setChainNext("a"), theme.colours[chain.a])}
        {chain.on && chip("B", chain.next === "b", () => solve.setChainNext("b"), theme.colours[chain.b])}
        {chain.on && chain.cells.length > 1 && chip("Swap", false, solve.swapChain)}
      </View>
      {[swatches.slice(0, 5), [...swatches.slice(5), 0]].map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: GAP, height: keyH }}>
          {row.map((k) =>
            k === 0 ? (
              <Key key="del" onPress={solve.pressDelete} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, pressed && s.keyPressed]} accessibilityLabel="Clear colours">
                <Text style={s.keyFnText}>⌫</Text>
              </Key>
            ) : (
              <Key key={k} onPress={() => solve.pressKey(String(k))} style={({ pressed }: { pressed: boolean }) => [s.key, { padding: 5 }, pressed && s.keyPressed]} accessibilityLabel={`Colour ${k}`}>
                <View style={{ flex: 1, alignSelf: "stretch", borderRadius: 8, backgroundColor: theme.colours[k] }} />
              </Key>
            ),
          )}
        </View>
      ))}
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    modebar: { flexDirection: "row", padding: 4, height: 44, backgroundColor: t.surface2, borderRadius: 12 },
    modeOn: { position: "absolute", left: 4, top: 4, bottom: 4, backgroundColor: t.surface, borderRadius: 8, borderWidth: 1, borderColor: t.line },
    mode: { flex: 1, alignItems: "center", justifyContent: "center" },
    modeText: { fontSize: 13, fontWeight: "600", color: t.ink2 },
    key: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, borderRadius: 12 },
    keyPressed: { backgroundColor: t.surface2, borderColor: t.ink3 },
    keyText: { fontWeight: "500", color: t.ink },
    keyFn: { backgroundColor: t.surface2 },
    keyFnText: { fontSize: 17, color: t.ink2 },
    chip: { height: 34, paddingHorizontal: 12, borderRadius: 99, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, flexDirection: "row", alignItems: "center", gap: 6 },
    chipOn: { backgroundColor: t.ink, borderColor: t.ink },
    chipText: { fontSize: 13, fontWeight: "500", color: t.ink2 },
    chipSwatch: { width: 16, height: 16, borderRadius: 4 },
  })
