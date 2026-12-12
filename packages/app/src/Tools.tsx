/**
 * Tools under the board (decisions 1A / 2A, design/ux-audit items 2 and 10).
 *
 * - Mode bar: icon tabs, the active one wider and named (design/solve-layout
 *   2A); the active segment slides and grows (180 ms).
 * - The pad has the same height in every mode (3 × keyH + 2 × 6), so nothing
 *   jumps when switching: digits (3×3 + undo / redo / delete), colours
 *   (Alternate row + 5×2 swatches), pen (hint, undo / redo, clear mine).
 * - Keys scale to 0.96 on press; optional haptic tick on digit entry.
 * - A digit placed in every row (all `size` cells) dims its key.
 * - Hold Undo to repeat (120 ms after a 400 ms delay).
 * - Letters (design/letters): the ABC key swaps 1–9 for A–I on the digit,
 *   corner and centre pads. Holding a letter key selects its cells and turns
 *   the pad into "A is …": a digit there replaces every A.
 */
import * as Haptics from "expo-haptics"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { letterKeys } from "@variant-sudoku/core"
import { Platform, Pressable, type PressableProps, StyleSheet, Text, View } from "react-native"
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { Swatch } from "./patterns"
import { radius, type Theme } from "./theme"
import { Icon } from "./ui/Icon"
import type { IconName } from "./ui/icons"
import { ModeIcon } from "./ui/ModeIcon"
import type { Mode, Solve } from "./useSolve"

const MODES: ReadonlyArray<readonly [Mode, string]> = [
  ["digit", "Digit"],
  ["corner", "Corner"],
  ["centre", "Centre"],
  ["colour", "Colour"],
  ["pen", "Pen"],
]
const GAP = 6
/** Mode bar height (and the lens key beside it): 52, or 56 beside the tallest keys. */
export const MODE_H = 52
export const MODE_H_TALL = 56
/** Gap between the mode bar and the pad. */
export const MODE_GAP = 10

export const padHeight = (keyH: number) => 3 * keyH + 2 * GAP

interface ToolsProps {
  readonly solve: Solve
  readonly theme: Theme
  readonly keyH: number
  /** Mode bar height (MODE_H or MODE_H_TALL). */
  readonly modeH?: number
  readonly haptics: boolean
  /** Show each colour's pattern on its key (Settings → Patterns on colours). */
  readonly patterns?: boolean
  /** The pairs-and-triples lens (design/hints 2A): a toggle after the mode tabs, not a mode. */
  readonly lens?: { readonly on: boolean; readonly onToggle: () => void }
  /**
   * The hint bulb (design/hints 8B), after the lens. `dot`: a partner asked
   * and this device hasn't looked yet (10A).
   */
  readonly bulb?: {
    readonly on: boolean
    readonly dot: boolean
    /** The stuck glow: a quiet ring round the key, drawn outside it so nothing moves. */
    readonly glow?: boolean
    readonly label: string
    readonly onPress: () => void
  }
  /** The hint panel: while set, it stands in the pad's place at the pad's height. */
  readonly panel?: ReactNode
  /** A mode tab was tapped (the panel flips back to the pad). */
  readonly onMode?: () => void
}

/** The pad / panel flip: a short cross-fade, only ever on the player's own tap. */
const FLIP_IN = FadeIn.duration(140)
const FLIP_OUT = FadeOut.duration(100)

export function Tools({ solve, theme, keyH, modeH = MODE_H, haptics, patterns = false, lens, bulb, panel, onMode }: ToolsProps) {
  const fill = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } as const
  // The pad fades back in only after the player flipped it away, never on first show.
  const flipped = useRef(false)
  if (panel) flipped.current = true
  return (
    <View style={{ gap: MODE_GAP }}>
      <View style={{ flexDirection: "row", gap: GAP }}>
        <View style={{ flex: 1 }}>
          <ModeBar solve={solve} theme={theme} height={modeH} onMode={onMode} />
        </View>
        <LetterKey theme={theme} on={solve.letters} onToggle={() => solve.setLetters(!solve.letters)} size={modeH} />
        {lens && <LensKey theme={theme} on={lens.on} onToggle={lens.onToggle} size={modeH} />}
        {bulb && <BulbKey theme={theme} {...bulb} size={modeH} />}
      </View>
      <View style={{ height: padHeight(keyH) }}>
        {panel ? (
          <Animated.View key="panel" entering={FLIP_IN} exiting={FLIP_OUT} style={fill}>
            {panel}
          </Animated.View>
        ) : (
          <Animated.View key="pad" entering={flipped.current ? FLIP_IN : undefined} exiting={FLIP_OUT} style={fill}>
            {solve.mode === "colour" ? (
              <ColourPad solve={solve} theme={theme} keyH={keyH} patterns={patterns} />
            ) : solve.mode === "pen" ? (
              <PenPad solve={solve} theme={theme} keyH={keyH} />
            ) : (
              <DigitPad solve={solve} theme={theme} keyH={keyH} haptics={haptics} />
            )}
          </Animated.View>
        )}
      </View>
    </View>
  )
}

const ACTIVE = 1.7 // the active tab's width, in shares of an idle tab (2A)
const SLIDE = { duration: 180, easing: Easing.out(Easing.cubic) }

/** Icon tabs; the active one is wider and adds its name (design/solve-layout 2A). */
function ModeBar({ solve, theme, height, onMode }: { solve: Solve; theme: Theme; height: number; onMode?: (() => void) | undefined }) {
  const s = styles(theme)
  const [w, setW] = useState(0)
  const index = MODES.findIndex(([m]) => m === solve.mode)
  const unit = (w - 8) / (MODES.length - 1 + ACTIVE)
  const x = useSharedValue(0)
  const width = useSharedValue(0)
  useEffect(() => {
    x.value = withTiming(index * unit, SLIDE)
    width.value = withTiming(ACTIVE * unit, SLIDE)
  }, [index, unit, x, width])
  const slide = useAnimatedStyle(() => ({ width: width.value, transform: [{ translateX: x.value }] }))
  return (
    <View style={[s.modebar, { height }]} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="tablist">
      {w > 0 && <Animated.View style={[s.modeOn, slide]} />}
      {MODES.map(([mode, label]) => (
        <ModeTab key={mode} mode={mode} label={label} on={solve.mode === mode} theme={theme} onPress={() => (solve.setMode(mode), onMode?.())} />
      ))}
    </View>
  )
}

function ModeTab({ mode, label, on, theme, onPress }: { mode: Mode; label: string; on: boolean; theme: Theme; onPress: () => void }) {
  const s = styles(theme)
  const grow = useSharedValue(on ? ACTIVE : 1)
  useEffect(() => {
    grow.value = withTiming(on ? ACTIVE : 1, SLIDE)
  }, [on, grow])
  const flex = useAnimatedStyle(() => ({ flex: grow.value }))
  const color = on ? theme.ink : theme.ink2
  return (
    <Animated.View style={flex}>
      <Pressable onPress={onPress} style={s.mode} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }}>
        <ModeIcon mode={mode} color={color} theme={theme} />
        {on && (
          <Text style={[s.modeText, { color }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {label}
          </Text>
        )}
      </Pressable>
    </Animated.View>
  )
}

/** Two capsules: the pairs-and-triples lens. Filled with ink while on. */
function LensKey({ theme, on, onToggle, size }: { theme: Theme; on: boolean; onToggle: () => void; size: number }) {
  const fg = on ? theme.bg : theme.ink
  return (
    <Pressable
      onPress={onToggle}
      style={({ pressed }) => [
        { width: 44, height: size, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
        on ? { backgroundColor: theme.ink, borderColor: theme.ink } : { backgroundColor: theme.surface, borderColor: theme.lineStrong },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel="Highlight pairs and triples"
    >
      <Icon name="lens" color={fg} size={24} />
    </Pressable>
  )
}

/** A light bulb: the hint panel. Filled with ink while the panel is up; a partner-coloured dot when a partner asked; a hint-coloured ring after a long stuck stretch. */
function BulbKey({ theme, on, dot, glow = false, label, onPress, size }: { theme: Theme; on: boolean; dot: boolean; glow?: boolean; label: string; onPress: () => void; size: number }) {
  const fg = on ? theme.bg : theme.ink
  return (
    <View style={{ width: 44, height: size }}>
      {glow && !on && (
        <View
          pointerEvents="none"
          style={{ position: "absolute", top: -4, left: -4, right: -4, bottom: -4, borderRadius: 15, borderWidth: 2.5, borderColor: theme.hint }}
        />
      )}
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        { width: 44, height: size, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
        on ? { backgroundColor: theme.ink, borderColor: theme.ink } : { backgroundColor: theme.surface, borderColor: theme.lineStrong },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
      accessibilityRole="button"
      accessibilityState={{ expanded: on }}
      accessibilityLabel={label}
    >
      <Icon name="bulb" color={fg} size={24} />
      {dot && <View style={{ position: "absolute", top: 5, right: 6, width: 9, height: 9, borderRadius: 5, backgroundColor: theme.partner, borderWidth: 1.5, borderColor: on ? theme.ink : theme.surface }} />}
    </Pressable>
    </View>
  )
}

/** "ABC": the pad writes letter placeholders instead of digits. Filled with ink while on. */
function LetterKey({ theme, on, onToggle, size }: { theme: Theme; on: boolean; onToggle: () => void; size: number }) {
  return (
    <Pressable
      onPress={onToggle}
      style={({ pressed }) => [
        { width: 44, height: size, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
        on ? { backgroundColor: theme.ink, borderColor: theme.ink } : { backgroundColor: theme.surface, borderColor: theme.lineStrong },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel="Letters instead of digits"
    >
      <Text style={{ fontSize: 12.5, fontWeight: "700", letterSpacing: 0.5, color: on ? theme.bg : theme.ink }}>ABC</Text>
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
  if (solve.resolving !== null) return <ResolvePad solve={solve} theme={theme} keyH={keyH} size={size} />
  const letters = solve.letters
  const counts = new Map<string, number>()
  for (const c of solve.view) if (c.value) counts.set(c.value, (counts.get(c.value) ?? 0) + 1)
  const fn = [
    { icon: "undo", a11y: "Undo", props: undo },
    { icon: "redo", a11y: "Redo", props: redo },
    { icon: "backspace", a11y: "Delete", props: { onPress: solve.pressDelete } },
  ] as const
  const glyphs = letters ? letterKeys(9) : ["1", "2", "3", "4", "5", "6", "7", "8", "9"]
  const rows = [0, 1, 2].map((r) => glyphs.slice(r * 3, r * 3 + 3).map((d, i) => (r * 3 + i < size ? d : "")))
  return (
    <View style={{ gap: GAP }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: GAP, height: keyH }}>
          {row.map((d, i) => {
            if (!d) return <View key={`b${i}`} style={{ flex: 1 }} />
            const done = !letters && (counts.get(d) ?? 0) >= size
            return (
              <Key
                key={d}
                onPress={() => {
                  if (haptics && Platform.OS !== "web") void Haptics.selectionAsync()
                  solve.pressKey(d)
                }}
                onLongPress={() => (letters ? solve.startResolve(d) : solve.selectDigit(d))}
                style={({ pressed }: { pressed: boolean }) => [s.key, pressed && s.keyPressed]}
                accessibilityLabel={letters ? `Letter ${d}` : `Digit ${d}${done ? ", all placed" : ""}`}
                accessibilityHint={letters ? "Hold to set which digit it is" : undefined}
              >
                <Text style={[s.keyText, { fontSize: Math.min(28, keyH * 0.45) }, done && { color: theme.ink3, textDecorationLine: "underline" }]} maxFontSizeMultiplier={1.3}>
                  {d}
                </Text>
              </Key>
            )
          })}
          <Key {...fn[r]!.props} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, pressed && s.keyPressed]} accessibilityLabel={fn[r]!.a11y}>
            <Icon name={fn[r]!.icon} color={theme.ink} size={24} />
          </Key>
        </View>
      ))}
    </View>
  )
}

/** "A is …": pick the digit every A becomes (design/letters). */
function ResolvePad({ solve, theme, keyH, size }: { solve: Solve; theme: Theme; keyH: number; size: number }) {
  const s = styles(theme)
  const letter = solve.resolving ?? ""
  const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9"]
  const rows = [0, 1, 2].map((r) => digits.slice(r * 3, r * 3 + 3).map((d, i) => (r * 3 + i < size ? d : "")))
  return (
    <View style={{ gap: GAP }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: GAP, height: keyH }}>
          {row.map((d, i) =>
            d ? (
              <Key key={d} onPress={() => solve.resolveLetter(d)} style={({ pressed }: { pressed: boolean }) => [s.key, pressed && s.keyPressed]} accessibilityLabel={`${letter} is ${d}`}>
                <Text style={[s.keyText, { fontSize: Math.min(26, keyH * 0.45) }]}>{d}</Text>
              </Key>
            ) : (
              <View key={`b${i}`} style={{ flex: 1 }} />
            ),
          )}
          {r === 0 ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }} accessibilityRole="header">
              <Text style={[s.keyText, { fontSize: Math.min(22, keyH * 0.38) }]}>{letter} is</Text>
            </View>
          ) : r === 1 ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 11.5, lineHeight: 15, color: theme.ink3, textAlign: "center" }}>replaces every {letter}</Text>
            </View>
          ) : (
            <Key onPress={solve.cancelResolve} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, pressed && s.keyPressed]} accessibilityLabel="Cancel">
              <Text style={[s.keyFnText, { fontSize: 14 }]}>Cancel</Text>
            </Key>
          )}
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
        <Key {...undo} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, s.keyRow, pressed && s.keyPressed]} accessibilityLabel="Undo">
          <Icon name="undo" color={theme.ink} size={22} />
          <Text style={s.keyFnText}>Undo</Text>
        </Key>
        <Key {...redo} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, s.keyRow, pressed && s.keyPressed]} accessibilityLabel="Redo">
          <Icon name="redo" color={theme.ink} size={22} />
          <Text style={s.keyFnText}>Redo</Text>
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

function ColourPad({ solve, theme, keyH, patterns }: { solve: Solve; theme: Theme; keyH: number; patterns: boolean }) {
  const s = styles(theme)
  const { chain } = solve
  const chip = (label: string, on: boolean, onPress: () => void, colour?: string, icon?: IconName) => (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [s.chip, pressed && !on && { backgroundColor: theme.surface2 }, on && s.chipOn]}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
    >
      {icon && <Icon name={icon} color={on ? theme.bg : theme.ink2} size={18} />}
      {colour && <View style={[s.chipSwatch, { backgroundColor: colour }]} />}
      <Text style={[s.chipText, on && { color: theme.bg }]}>{label}</Text>
    </Pressable>
  )
  const swatches = [1, 2, 3, 4, 5, 6, 7, 8, 9]
  return (
    <View style={{ gap: GAP }}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center", height: keyH }}>
        {chip("Alternate", chain.on, () => solve.setChainOn(!chain.on), undefined, "swap")}
        {chain.on && chip("A", chain.next === "a", () => solve.setChainNext("a"), theme.colours[chain.a])}
        {chain.on && chip("B", chain.next === "b", () => solve.setChainNext("b"), theme.colours[chain.b])}
        {chain.on && chain.cells.length > 1 && chip("Swap", false, solve.swapChain)}
      </View>
      {[swatches.slice(0, 5), [...swatches.slice(5), 0]].map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: GAP, height: keyH }}>
          {row.map((k) =>
            k === 0 ? (
              <Key key="del" onPress={solve.pressDelete} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, pressed && s.keyPressed]} accessibilityLabel="Clear colours">
                <Icon name="backspace" color={theme.ink} size={24} />
              </Key>
            ) : (
              <Key key={k} onPress={() => solve.pressKey(String(k))} style={({ pressed }: { pressed: boolean }) => [s.key, { padding: 5 }, pressed && s.keyPressed]} accessibilityLabel={`Colour ${k}`}>
                <Swatch k={k} theme={theme} patterns={patterns} />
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
    modebar: { flexDirection: "row", padding: 4, height: MODE_H, backgroundColor: t.surface2, borderRadius: radius.md },
    // ink2 outline: the active segment must stand out at ≥ 3:1 (WCAG 1.4.11); line on surface2 is ~1.2:1
    modeOn: { position: "absolute", left: 4, top: 4, bottom: 4, backgroundColor: t.surface, borderRadius: radius.sm, borderWidth: 1.5, borderColor: t.ink2 },
    mode: { flex: 1, flexDirection: "row", gap: 5, alignItems: "center", justifyContent: "center", overflow: "hidden" },
    modeText: { fontSize: 13, fontWeight: "600", color: t.ink2 },
    key: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, borderRadius: radius.md },
    keyPressed: { backgroundColor: t.surface2, borderColor: t.ink3 },
    keyText: { fontWeight: "500", color: t.ink },
    keyFn: { backgroundColor: t.surface2 },
    keyRow: { flexDirection: "row", gap: 8 },
    keyFnText: { fontSize: 15, fontWeight: "600", color: t.ink },
    chip: { height: 36, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.surface, flexDirection: "row", alignItems: "center", gap: 6 },
    chipOn: { backgroundColor: t.ink, borderColor: t.ink },
    chipText: { fontSize: 13, fontWeight: "500", color: t.ink2 },
    chipSwatch: { width: 16, height: 16, borderRadius: radius.xs },
  })
