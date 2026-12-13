/**
 * Tools under the board (decisions 1A / 2A, design/ux-audit items 2 and 10).
 *
 * - One row: the mode bar (six equal icon tabs; the active one an outlined
 *   pill that slides, 180 ms; its name shows above the bar for a moment on
 *   change) and the aids, one segmented control: the lens, the bulb, Add
 *   (design/multi-select 6A). Every tab stays >= 42 px wide (44 to the touch,
 *   with a 1 px side slop), and >= 60 side by side; where three aids would
 *   break that (ui/solveLayout `lensInRow`) the lens moves to the ⋯ menu and
 *   Add takes its place before the bulb. Turning Add on shows "Add · tap
 *   cells to add or remove" above the bar for a moment, like a mode name,
 *   where the gap under the board holds it (caption "above").
 *   Where every name fits (measured, at the font scale; see ui/tabLabels)
 *   and the tabs are at least 60 wide (design/tablet-tools 3), the tabs show
 *   their names, beside the icon or under it, and the caption stays away.
 * - The pad has the same height in every mode (3 × keyH + 2 × 6), so nothing
 *   jumps when switching: digits (3×3 + undo / redo / delete), colours
 *   (Alternate row + 5×2 swatches), pen (hint, undo / redo, clear mine).
 * - Keys scale to 0.96 on press; optional haptic tick on digit entry.
 * - A digit placed in every row (all `size` cells) dims its key.
 * - Hold Undo to repeat (120 ms after a 400 ms delay).
 * - Letters (design/letters, round 2 1A): the second tab. Its pad writes
 *   A–I (A–F on 6×6) as values; corner and centre stay digits only. Holding
 *   a letter key selects its cells and turns the pad into "A =": a digit
 *   there replaces every A.
 * - Pad, hint panel, letters and "A =" swap with one short cross-fade
 *   (ui/motion), only ever on the player's own tap.
 */
import * as Haptics from "expo-haptics"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { letterKeys } from "@variant-sudoku/core"
import { Platform, Pressable, type PressableProps, StyleSheet, Text, View } from "react-native"
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated"
import { Swatch } from "./patterns"
import { font, radius, space, type Theme } from "./theme"
import { Icon } from "./ui/Icon"
import type { IconName } from "./ui/icons"
import { MODE_ICON, ModeIcon } from "./ui/ModeIcon"
import { dur, ease, fadeIn, fadeOut, riseIn } from "./ui/motion"
import { AID_W, GAP, MODE_GAP, MODE_H, MODES, padHeight, TAB_NAMED } from "./ui/solveLayout"
import { type TabLabels, tabLabels } from "./ui/tabLabels"
import type { Solve } from "./useSolve"

export { MODE_GAP, MODE_H, MODE_H_TALL, padHeight } from "./ui/solveLayout"
/** A key's glyph: the one size formula on the pads (digits, letters, "A ="). */
const glyph = (keyH: number) => ({ fontSize: Math.min(28, Math.round(keyH * 0.45)) })

interface ToolsProps {
  readonly solve: Solve
  readonly theme: Theme
  readonly keyH: number
  /** Mode bar height (MODE_H or MODE_H_TALL). */
  readonly modeH?: number
  readonly haptics: boolean
  /** Show each colour's pattern on its key (Settings → Patterns on colours). */
  readonly patterns?: boolean
  /**
   * The pairs-and-triples lens (design/hints 2A): a toggle after the mode tabs,
   * not a mode. Left out on small phones: it lives in the ⋯ menu there.
   */
  readonly lens?: { readonly on: boolean; readonly onToggle: () => void }
  /** Add to selection (design/multi-select 1A / 6A): a switch beside the bulb. */
  readonly add?: { readonly on: boolean; readonly onToggle: () => void }
  /**
   * The hint bulb (design/hints 8B), after the lens. `dot`: "partner" when a
   * partner asked and this device hasn't looked yet (10A); "hint" when a hint
   * is parked (its outline still on the board, the panel closed).
   */
  readonly bulb?: {
    readonly on: boolean
    readonly dot: Dot | undefined
    /** The stuck glow: a quiet hint-coloured ring inside the bulb's segment, faded in; nothing moves. */
    readonly glow?: boolean
    readonly label: string
    readonly onPress: () => void
  }
  /** The hint panel: while set, it stands in the pad's place at the pad's height. */
  readonly panel?: ReactNode
  /** A mode tab was tapped (the panel flips back to the pad). */
  readonly onMode?: () => void
  /**
   * Where a new mode's name shows for a moment: "above" the bar (only when the
   * gap under the board holds it clear of every cell), "inside" the active tab
   * (short gaps, small phones), or "none" (a sheet is open over the tools).
   */
  readonly caption?: Caption
}

export type Caption = "above" | "inside" | "none"
type Dot = "partner" | "hint"
/** The room the caption needs above the bar: its 20 px pill and a space.xs gap each side. */
export const CAPTION_ROOM = 20 + 2 * space.xs

export function Tools({ solve, theme, keyH, modeH = MODE_H, haptics, patterns = false, lens, add, bulb, panel, onMode, caption = "above" }: ToolsProps) {
  const fill = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } as const
  const reduced = useReducedMotion()
  // What the pad shows; every swap is the same short cross-fade, never on first show.
  const face = panel ? "panel" : solve.mode === "colour" ? "colour" : solve.mode === "pen" ? "pen" : solve.resolving !== null ? "resolve" : solve.mode === "letters" ? "letters" : "digits"
  const first = useRef(face)
  const swapped = useRef(false)
  if (face !== first.current) swapped.current = true
  const addAid: Array<Aid> = add ? [{ key: "add", icon: "addCell", on: add.on, role: "switch", label: "Add to selection", onPress: add.onToggle }] : []
  // with the lens in the row, Add goes after the bulb; without it, Add takes the lens's place (6A)
  const aids: Array<Aid> = [
    ...(lens ? [{ key: "lens", icon: "lens" as const, on: lens.on, role: "switch" as const, label: "Highlight pairs and triples", onPress: lens.onToggle }] : addAid),
    ...(bulb ? [{ key: "bulb", icon: "bulb" as const, on: bulb.on, dot: bulb.dot, glow: bulb.glow, role: "button" as const, label: bulb.label, onPress: bulb.onPress }] : []),
    ...(lens ? addAid : []),
  ]
  // "Add · tap cells to add or remove" for a moment after Add turns on (only where the mode name would show above)
  const [addNote, setAddNote] = useState(false)
  const addOn = !!add?.on
  const wasOn = useRef(addOn)
  useEffect(() => {
    const turnedOn = addOn && !wasOn.current
    wasOn.current = addOn
    if (!turnedOn) return setAddNote(false)
    setAddNote(true)
    const t = setTimeout(() => setAddNote(false), ADD_NOTE_MS)
    return () => clearTimeout(t)
  }, [addOn])
  const s = styles(theme)
  return (
    <View style={{ gap: MODE_GAP }}>
      <View style={{ flexDirection: "row", gap: GAP }}>
        <View style={{ flex: 1 }}>
          <ModeBar solve={solve} theme={theme} height={modeH} onMode={onMode} reduced={reduced} caption={caption} />
        </View>
        {aids.length > 0 && <Aids theme={theme} aids={aids} height={modeH} />}
        {addNote && caption === "above" && (
          <Animated.View entering={riseIn(reduced, 4)} exiting={fadeOut(reduced)} pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[s.addNote, { bottom: modeH + space.xs }]}>
            <Text style={s.modeNameText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {ADD_NOTE}
            </Text>
          </Animated.View>
        )}
      </View>
      <View style={{ height: padHeight(keyH) }}>
        <Animated.View key={face} entering={swapped.current ? fadeIn(reduced, dur.fast) : undefined} exiting={fadeOut(reduced, 100)} style={fill}>
          {panel ? (
            panel
          ) : solve.mode === "colour" ? (
            <ColourPad solve={solve} theme={theme} keyH={keyH} patterns={patterns} />
          ) : solve.mode === "pen" ? (
            <PenPad solve={solve} theme={theme} keyH={keyH} />
          ) : (
            <DigitPad solve={solve} theme={theme} keyH={keyH} haptics={haptics} />
          )}
        </Animated.View>
      </View>
    </View>
  )
}

const SLIDE = { duration: 180, easing: ease.out }
/** How long a new mode's name stays above the bar. */
const NAME_MS = 1200
const NAME_W = 80
/** What turning Add on says, and for how long (a little longer than a mode name: it's a sentence). */
const ADD_NOTE = "Add · tap cells to add or remove"
const ADD_NOTE_MS = 1800

/**
 * Six equal icon tabs (design/solve-layout 2A, revised: no tab grows, so no
 * name is ever cut off). The active one is an outlined pill that slides; on a
 * change its name shows for a moment, above the bar when the gap under the
 * board holds it, else in the active tab's place (the pill turns ink, the icon cross-fades
 * with the name in the same box, so nothing moves). Where every name fits in
 * its tab (ui/tabLabels), the tabs carry their names and there's no caption.
 */
function ModeBar({ solve, theme, height, onMode, reduced, caption: wanted }: { solve: Solve; theme: Theme; height: number; onMode?: (() => void) | undefined; reduced: boolean; caption: Caption }) {
  const s = styles(theme)
  const [w, setW] = useState(0)
  const index = MODES.findIndex(([m]) => m === solve.mode)
  const unit = (w - 8) / MODES.length
  // Each name's box, measured off-screen in the tab's own font (so at the device's font scale).
  const [boxes, setBoxes] = useState<ReadonlyArray<{ width: number; height: number } | undefined>>(() => MODES.map(() => undefined))
  const measured = boxes.every((b) => b !== undefined) ? (boxes as ReadonlyArray<{ width: number; height: number }>) : undefined
  const shown = useRef<TabLabels>("none")
  // the content box: the bar's 4 px padding, then a space.xs clear of the pill's outline (top and bottom together)
  const layout = w > 0 ? tabLabels({ tab: unit, height: height - 8 - space.xs, icon: MODE_ICON, gap: space.xs, inset: space.xs, labels: measured, margin: space.sm, min: TAB_NAMED, shown: shown.current }) : "none"
  shown.current = layout
  const names = layout !== "none"
  // names on the tabs already say which mode is on: no caption then
  const caption: Caption = names ? "none" : wanted
  const x = useSharedValue(0)
  useEffect(() => {
    x.value = reduced ? index * unit : withTiming(index * unit, SLIDE)
  }, [index, unit, x, reduced])
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  const [named, setNamed] = useState<number | undefined>()
  const last = useRef(index)
  // icons fade back only after a name has stood in for one (never on first show)
  const changed = useRef(false)
  const inside = caption === "inside" && named !== undefined ? MODES[named]![0] : undefined
  useEffect(() => {
    if (index === last.current) return
    last.current = index
    changed.current = true
    setNamed(index)
    const t = setTimeout(() => setNamed(undefined), NAME_MS)
    return () => clearTimeout(t)
  }, [index])
  return (
    <View style={[s.modebar, { height }]} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="tablist">
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={s.measure}>
        {MODES.map(([mode, label], i) => (
          <Text
            key={mode}
            style={s.modeLabel}
            numberOfLines={1}
            onLayout={(e) => {
              const box = { width: Math.ceil(e.nativeEvent.layout.width), height: Math.ceil(e.nativeEvent.layout.height) }
              setBoxes((b) => (b[i]?.width === box.width && b[i]?.height === box.height ? b : b.map((x, j) => (j === i ? box : x))))
            }}
          >
            {label}
          </Text>
        ))}
      </View>
      {w > 0 && <Animated.View style={[s.modeOn, { width: unit }, slide]} />}
      {MODES.map(([mode, label]) => (
        <Pressable
          key={mode}
          onPress={() => (solve.setMode(mode), onMode?.())}
          hitSlop={{ top: 4, bottom: 4, left: 1, right: 1 }}
          // a press previews the pill where it will slide
          style={({ pressed }) => [s.mode, pressed && solve.mode !== mode && { backgroundColor: theme.surface, borderRadius: radius.sm }]}
          accessibilityRole="tab"
          accessibilityLabel={label}
          accessibilityState={{ selected: solve.mode === mode }}
        >
          {inside === mode ? (
            // the name takes the tab's place for a moment: the pill, outlined in ink, holds the name, and the icon
            // cross-fades with it in the same box, so nothing in the row moves (on/off ink stays the lens's language)
            <Animated.View key="name" entering={fadeIn(reduced, dur.fast)} exiting={fadeOut(reduced)} pointerEvents="none" style={s.modeNameInside}>
              <Text style={s.modeNameInsideText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1} importantForAccessibility="no" accessibilityElementsHidden>
                {label}
              </Text>
            </Animated.View>
          ) : (
            <Animated.View key="icon" entering={changed.current ? fadeIn(reduced, dur.fast) : undefined} exiting={fadeOut(reduced)} pointerEvents="none" style={names && (layout === "beside" ? s.modeBeside : s.modeBelow)}>
              <ModeIcon mode={mode} color={solve.mode === mode ? theme.ink : theme.ink2} theme={theme} />
              {names && (
                // wide enough for every name (ui/tabLabels): the name beside the icon; the tab's label already says it
                <Text style={[s.modeLabel, { color: solve.mode === mode ? theme.ink : theme.ink2 }]} numberOfLines={1} importantForAccessibility="no" accessibilityElementsHidden>
                  {label}
                </Text>
              )}
            </Animated.View>
          )}
        </Pressable>
      ))}
      {caption === "above" && named !== undefined && w > 0 && (
        <Animated.View
          key={named}
          entering={riseIn(reduced, 4)}
          exiting={fadeOut(reduced)}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          style={[s.modeName, { left: Math.max(0, Math.min(w - NAME_W, 4 + (named + 0.5) * unit - NAME_W / 2)), bottom: height + space.xs }]}
        >
          <Text style={s.modeNameText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {MODES[named]![1]}
          </Text>
        </Animated.View>
      )}
    </View>
  )
}

interface Aid {
  readonly key: string
  readonly label: string
  readonly role: "switch" | "button"
  readonly on: boolean
  readonly onPress: () => void
  readonly icon: IconName
  readonly dot?: Dot | undefined
  /** The stuck glow: a quiet hint-coloured ring inside this segment (and its icon in the hint colour); it fades in. */
  readonly glow?: boolean
}

/**
 * The aids, one bordered control (radius.md, lineStrong, hairline dividers):
 * the pairs-and-triples lens, the hint bulb. A segment fills with ink
 * while on; the bulb carries a partner-coloured dot when a partner asked (a
 * hint-coloured one while a hint is parked), and
 * the stuck glow as a hint-coloured ring inside its segment.
 */
function Aids({ theme, aids, height }: { theme: Theme; aids: ReadonlyArray<Aid>; height: number }) {
  const reduced = useReducedMotion()
  return (
    <View>
      <View style={{ flexDirection: "row", height, borderRadius: radius.md, borderWidth: 1, borderColor: theme.lineStrong, backgroundColor: theme.surface, overflow: "hidden" }}>
        {aids.map((a, i) => {
          const glow = !!a.glow && !a.on
          const fg = a.on ? theme.bg : glow ? theme.hint : theme.ink
          return (
            <Pressable
              key={a.key}
              onPress={a.onPress}
              style={({ pressed }) => [
                { width: AID_W, alignItems: "center", justifyContent: "center" },
                i > 0 && { borderLeftWidth: 1, borderLeftColor: a.on || aids[i - 1]!.on ? theme.ink : theme.line },
                a.on ? { backgroundColor: theme.ink } : pressed && { backgroundColor: theme.surface2 },
                pressed && a.on && { opacity: 0.86 },
              ]}
              accessibilityRole={a.role}
              accessibilityState={a.role === "switch" ? { checked: a.on } : { expanded: a.on }}
              accessibilityLabel={a.label}
            >
              <Icon name={a.icon} color={fg} size={24} />
              {glow && <Animated.View entering={fadeIn(reduced, dur.sheet)} exiting={fadeOut(reduced)} pointerEvents="none" style={styles(theme).glow} />}
              {a.dot && <View style={{ position: "absolute", top: 7, right: 7, width: 9, height: 9, borderRadius: radius.pill, backgroundColor: a.dot === "hint" ? theme.hint : theme.partner, borderWidth: 1.5, borderColor: a.on ? theme.ink : theme.surface }} />}
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

/** A key that scales down a touch while pressed. */
function Key({ style, children, ...rest }: PressableProps & { style?: object; children: React.ReactNode }) {
  const scale = useSharedValue(1)
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  return (
    <Animated.View style={[{ flex: 1 }, anim]}>
      <Pressable
        accessibilityRole="button"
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
  const letters = solve.mode === "letters"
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
                <Text style={[s.keyText, glyph(keyH), done && { color: theme.ink3, textDecorationLine: "underline" }]} maxFontSizeMultiplier={1.3}>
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

/**
 * "A =": pick the digit every A becomes (design/letters). The digits keep
 * their places; the last column is one card over two rows (the letter in an
 * outlined badge, "=", and what a tap does) above Cancel. The A cells stay
 * selected on the board.
 */
function ResolvePad({ solve, theme, keyH, size }: { solve: Solve; theme: Theme; keyH: number; size: number }) {
  const s = styles(theme)
  const letter = solve.resolving ?? ""
  const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9"]
  // Column-major, so the card can span two rows of the last column.
  const cols = [0, 1, 2].map((c) => [0, 1, 2].map((r) => (r * 3 + c < size ? digits[r * 3 + c]! : "")))
  return (
    <View style={{ flexDirection: "row", gap: GAP }}>
      {cols.map((col, c) => (
        <View key={c} style={{ flex: 1, gap: GAP }}>
          {col.map((d, r) =>
            d ? (
              <View key={d} style={{ height: keyH }}>
                <Key onPress={() => solve.resolveLetter(d)} style={({ pressed }: { pressed: boolean }) => [s.key, pressed && s.keyPressed]} accessibilityLabel={`${letter} is ${d}`}>
                  <Text style={[s.keyText, glyph(keyH)]} maxFontSizeMultiplier={1.3}>
                    {d}
                  </Text>
                </Key>
              </View>
            ) : (
              <View key={`b${r}`} style={{ height: keyH }} />
            ),
          )}
        </View>
      ))}
      <View style={{ flex: 1, gap: GAP }}>
        <View
          style={{ height: 2 * keyH + GAP, borderRadius: radius.md, backgroundColor: theme.surface2, alignItems: "center", justifyContent: "center", gap: space.sm, paddingHorizontal: space.xs }}
          accessible
          accessibilityRole="header"
          accessibilityLabel={`${letter} is which digit? Every ${letter} becomes the digit you tap.`}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
            <View style={{ width: 36, height: 36, borderRadius: radius.sm, borderWidth: 1.5, borderColor: theme.ink, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ ...font.title, color: theme.ink }} maxFontSizeMultiplier={1.15}>
                {letter}
              </Text>
            </View>
            <Text style={{ ...font.title, color: theme.ink }} maxFontSizeMultiplier={1.15}>
              =
            </Text>
          </View>
          {keyH >= 60 && (
            // short, so it sets as one line or two even ones in the narrow card; the full sentence is the label
            <Text style={{ ...font.caption, color: theme.ink2, textAlign: "center" }} numberOfLines={2} maxFontSizeMultiplier={1.15}>
              Tap {letter}’s digit
            </Text>
          )}
        </View>
        <View style={{ height: keyH }}>
          <Key onPress={solve.cancelResolve} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, pressed && s.keyPressed]} accessibilityLabel="Cancel">
            <Text style={s.keyFnText}>Cancel</Text>
          </Key>
        </View>
      </View>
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
        <Text style={{ ...font.footnote, color: theme.ink3, textAlign: "center" }}>Drag on the board to draw. Tap a line to erase it.</Text>
      </View>
      <View style={{ flexDirection: "row", gap: GAP, height: keyH }}>
        <Key {...undo} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, s.keyRow, pressed && s.keyPressed]} accessibilityLabel="Undo">
          <Icon name="undo" color={theme.ink} size={24} />
          <Text style={s.keyFnText}>Undo</Text>
        </Key>
        <Key {...redo} style={({ pressed }: { pressed: boolean }) => [s.key, s.keyFn, s.keyRow, pressed && s.keyPressed]} accessibilityLabel="Redo">
          <Icon name="redo" color={theme.ink} size={24} />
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
      {icon && <Icon name={icon} color={on ? theme.bg : theme.ink2} size={20} />}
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
    mode: { flex: 1, alignItems: "center", justifyContent: "center" },
    // a tab's name beside its icon, where every name fits (ink2, or ink when on: >= 4.5:1 on surface and surface2)
    modeBeside: { flexDirection: "row", alignItems: "center", gap: space.xs },
    modeBelow: { alignItems: "center" },
    // the caption step, set tight (as the digit and letter in the icons) so icon and name stack inside a 52 bar
    modeLabel: { ...font.caption, lineHeight: 14, fontWeight: "600" },
    // the names, set off-screen to measure them (invisible, untouchable, hidden from readers)
    measure: { position: "absolute", left: 0, top: 0, opacity: 0, alignItems: "flex-start" },
    // the new mode's name, for a moment: a small ink label over the bar (the snackbar's look)
    modeName: { position: "absolute", width: NAME_W, alignItems: "center" },
    addNote: { position: "absolute", right: 0, alignItems: "flex-end" },
    modeNameText: { ...font.caption, fontWeight: "600", color: t.bg, backgroundColor: t.ink, borderRadius: radius.sm, overflow: "hidden", paddingHorizontal: space.sm, paddingVertical: 2 },
    // the same name inside the active tab, in its place (no room above the bar): the pill's own box with an ink
    // outline, not an ink fill, so it reads as a label and never as a second "on" block beside the lens
    modeNameInside: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.surface, borderWidth: 1.5, borderColor: t.ink, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", paddingHorizontal: 1 },
    // adjustsFontSizeToFit (min 0.85) on the Text: Android's Roboto 600 sets wider than web, and the tab is 42 wide
    modeNameInsideText: { ...font.caption, fontWeight: "600", color: t.ink, letterSpacing: -0.2 },
    key: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, borderRadius: radius.md },
    keyPressed: { backgroundColor: t.surface2, borderColor: t.ink3 },
    keyText: { fontWeight: "500", color: t.ink },
    keyFn: { backgroundColor: t.surface2 },
    keyRow: { flexDirection: "row", gap: 8 },
    keyFnText: { ...font.body, fontWeight: "600", color: t.ink },
    chip: { height: 36, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.surface, flexDirection: "row", alignItems: "center", gap: 6 },
    chipOn: { backgroundColor: t.ink, borderColor: t.ink },
    chipText: { ...font.footnote, fontWeight: "500", color: t.ink2 },
    // the stuck glow: a full ring inset in the bulb's segment, clear of the control's edge and dividers
    glow: { position: "absolute", top: 3, bottom: 3, left: 3, right: 3, borderRadius: radius.md - 3, borderWidth: 2, borderColor: t.hint },
    chipSwatch: { width: 16, height: 16, borderRadius: radius.xs },
  })
