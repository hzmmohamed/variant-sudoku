/**
 * "What's that?" (design/hints 6A): a technique explained on a mini board,
 * drawn by the real BoardLayers. Play steps through the worked example: the
 * construct, then what it proves. Try one gives a practice board: the player
 * taps the cell (a single) or the marks the technique rules out, and hears
 * right or wrong in words. Each technique is data (core's explainers.ts);
 * the answers come from the engine.
 */
import {
  type CellIndex,
  type CellView,
  type Example,
  type ExampleAnswer,
  exampleAnswer,
  exampleLook,
  examplePuzzle,
  type Explainer,
  explainerFor,
  judgeTap,
  type PracticeTap,
  practiceKind,
  type TechniqueId,
} from "@variant-sudoku/core"
import { Canvas } from "@shopify/react-native-skia"
import { useEffect, useMemo, useRef, useState } from "react"
import { Pressable, Text, useWindowDimensions, View } from "react-native"
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated"
import { type BoardHint, BoardLayers, useBoardFonts } from "../Board"
import { font, radius, space, type Theme } from "../theme"
import { Button } from "../ui/kit"
import { dur, ease } from "../ui/motion"
import { Sheet } from "../ui/Sheet"
import { VideoLink } from "./VideoLink"

const MAX_CELL = 52

/**
 * One status line under the board, in both modes: instructions in ink2,
 * right / wrong in ink 600; always two lines tall, so the sheet never
 * changes height as it talks.
 */
function Status({ theme, text, tone }: { theme: Theme; text: string; tone: "say" | "verdict" }) {
  return (
    <Text
      style={{ ...font.body, color: tone === "verdict" ? theme.ink : theme.ink2, fontWeight: tone === "verdict" ? "600" : undefined, textAlign: "center", minHeight: 2 * font.body.lineHeight }}
      accessibilityLiveRegion="polite"
    >
      {text}
    </Text>
  )
}

/** The copy above the board: one style in both modes, two lines held so the board doesn't move. */
const lead = (theme: Theme) => ({ ...font.body, color: theme.ink2, minHeight: 2 * font.body.lineHeight }) as const

export function ExplainerSheet({ technique, onClose, theme }: { technique: string | undefined; onClose: () => void; theme: Theme }) {
  const [shown, setShown] = useState(technique)
  useEffect(() => {
    if (technique) setShown(technique)
  }, [technique])
  const ex = shown ? explainerFor(shown) : undefined
  const [mode, setMode] = useState<"example" | "try">("example")
  useEffect(() => setMode("example"), [shown, technique])
  return (
    <Sheet open={!!technique} onClose={onClose} theme={theme} title={ex?.title ?? ""} headerRight={<Button theme={theme} label="Done" kind="text" height={44} onPress={onClose} />}>
      {ex && shown && (mode === "example" ? <Worked ex={ex} technique={shown as TechniqueId} theme={theme} onTry={() => setMode("try")} /> : <TryOne ex={ex} technique={shown as TechniqueId} theme={theme} onBack={() => setMode("example")} />)}
    </Sheet>
  )
}

function Worked({ ex, technique, theme, onTry }: { ex: Explainer; technique: TechniqueId; theme: Theme; onTry: () => void }) {
  const [step, setStep] = useState(0)
  useEffect(() => setStep(0), [ex])
  const answer = useMemo(() => exampleAnswer(ex.example, technique, ex.example.construct), [ex, technique])
  const look = useMemo(() => exampleLook(ex.example), [ex])
  const hint: BoardHint = {
    spots: [],
    construct: step >= 1 ? ex.example.construct : [],
    struck: step >= 2 ? (answer?.eliminations ?? []) : [],
    // step 1 draws what its copy points at ("look at this cell's row, column and box")
    shade: step === 1 ? look : [],
  }
  const placed = step >= 2 ? answer?.placements : undefined
  // the primary action follows the flow: Play / Next while there's more to see, then Try one
  const seen = step === 2
  // each step's copy fades in (opacity only, so nothing moves; quicker with reduced motion); the line stays
  // mounted, so its live region still announces the new step
  const reduced = useReducedMotion()
  const copy = useSharedValue(1)
  const shownStep = useRef(step)
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    copy.value = 0
    copy.value = withTiming(1, { duration: reduced ? dur.fast : dur.base, easing: ease.out })
  }, [step, copy, reduced])
  const copyStyle = useAnimatedStyle(() => ({ opacity: copy.value }))
  return (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      <Text style={lead(theme)}>{ex.body}</Text>
      <MiniBoard example={ex.example} hint={hint} placed={placed} theme={theme} />
      <Animated.View style={copyStyle}>
        <Status theme={theme} tone="say" text={step === 0 ? "Play it step by step, then try one yourself." : ex.steps[step - 1]!} />
      </Animated.View>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Button
          theme={theme}
          kind={seen ? "secondary" : "primary"}
          style={{ flex: 1 }}
          label={step === 0 ? "Play" : step === 1 ? "Next" : "Play again"}
          accessibilityLabel={step === 0 ? "Play" : step === 1 ? "Next step" : "Play again"}
          onPress={() => setStep((n) => (n + 1) % 3)}
        />
        <Button theme={theme} kind={seen ? "primary" : "secondary"} style={{ flex: 1 }} label="Try one" onPress={onTry} />
      </View>
      <VideoLink technique={technique} theme={theme} />
    </View>
  )
}

const cellName = (cell: CellIndex, cols: number) => `row ${Math.floor(cell / cols) + 1}, column ${(cell % cols) + 1}`

function TryOne({ ex, technique, theme, onBack }: { ex: Explainer; technique: TechniqueId; theme: Theme; onBack: () => void }) {
  const t = ex.tryOne
  const answer = useMemo(() => exampleAnswer(t, technique, t.construct), [t, technique])
  const { view } = useMemo(() => examplePuzzle(t), [t])
  const cols = useMemo(() => examplePuzzle(t).puzzle.cols, [t])
  const [found, setFound] = useState<Array<PracticeTap>>([])
  const [selected, setSelected] = useState<CellIndex | undefined>()
  // nothing under the board until the first tap: the prompt above already says what to tap
  const [said, setSaid] = useState<{ text: string; tone: "say" | "verdict" }>({ text: "", tone: "say" })
  const say = (text: string) => setSaid({ text, tone: "say" })
  const verdict = (text: string) => setSaid({ text, tone: "verdict" })
  const reset = () => {
    setFound([])
    setSelected(undefined)
    say("")
  }
  useEffect(reset, [t])
  if (!answer) return null
  const kind = practiceKind(answer)
  const targets = kind === "place" ? answer.placements.length : answer.eliminations.length
  const done = found.length === targets

  const tap = (cell: CellIndex, digit?: string) => {
    if (done) return
    const c = view[cell]!
    // every tap marks its cell, so what's said under the board points at something you can see
    if (digit === undefined) setSelected(cell)
    if (kind === "strike" && digit === undefined) {
      say(c.value !== null ? "That one’s already filled: no marks there." : c.centre.length === 0 ? "No marks in that cell to cross out." : `Marks in ${cellName(cell, cols)}: tap one to cross it out.`)
      return
    }
    if (kind === "place" && c.value !== null) {
      say("That one’s already filled.")
      return
    }
    const v = judgeTap(answer, found, digit === undefined ? { cell } : { cell, digit })
    if (v._tag === "Again") {
      say("You’ve already got that one.")
      return
    }
    if (v._tag === "Wrong") {
      verdict(t.nudge)
      return
    }
    setFound((f) => [...f, v.tap])
    if (kind === "place") {
      verdict(`Right: it’s a ${answer.placements.find((p) => p.cell === cell)?.digit ?? ""}. Nicely spotted.`)
    } else {
      verdict(v.left === 0 ? `Right: the ${digit} goes. That’s all of them, nicely spotted.` : `Right: the ${digit} goes. ${v.left} more to find.`)
    }
  }

  const struck = kind === "strike" ? found.flatMap((f) => (f.digit === undefined ? [] : [{ cell: f.cell, digit: f.digit }])) : []
  const placed = kind === "place" ? answer.placements.filter((p) => found.some((f) => f.cell === p.cell)) : undefined
  const hint: BoardHint = { spots: [], struck }
  const chips = kind === "strike" && selected !== undefined ? view[selected]!.centre : []

  return (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      <Text style={lead(theme)}>{t.prompt}</Text>
      <MiniBoard example={t} hint={hint} placed={placed} theme={theme} selection={selected === undefined ? [] : [selected]} onTap={(cell) => tap(cell)} describe={(cell, c) => describeCell(cell, c, cols, struck)} />
      <Status theme={theme} tone={said.tone} text={said.text} />
      {kind === "strike" && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm, justifyContent: "center", minHeight: 44 }}>
          {chips.map((d) => {
            const gone = struck.some((s) => s.cell === selected && s.digit === d)
            return (
              <Pressable
                key={d}
                onPress={() => tap(selected!, d)}
                disabled={gone || done}
                style={({ pressed }) => [
                  { minWidth: 44, height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: theme.lineStrong, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center", paddingHorizontal: space.md },
                  pressed && { backgroundColor: theme.surface2 },
                ]}
                accessibilityRole="button"
                accessibilityState={{ disabled: gone || done }}
                accessibilityLabel={gone ? `${d}, crossed out` : `Cross out ${d}`}
              >
                <Text style={{ ...font.bodyL, fontWeight: "600", color: gone ? theme.ink2 : theme.ink, textDecorationLine: gone ? "line-through" : "none" }}>{d}</Text>
              </Pressable>
            )
          })}
        </View>
      )}
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Button theme={theme} kind="secondary" style={{ flex: 1 }} label="Reset" accessibilityLabel="Reset the practice board" onPress={reset} />
        <Button theme={theme} kind="secondary" style={{ flex: 1 }} label="The example" accessibilityLabel="Back to the example" onPress={onBack} />
      </View>
    </View>
  )
}

const describeCell = (cell: CellIndex, c: CellView, cols: number, struck: ReadonlyArray<{ cell: CellIndex; digit: string }>) => {
  const where = cellName(cell, cols)
  if (c.value !== null) return `${where}: ${c.value}`
  if (c.centre.length === 0) return `${where}: empty`
  const out = struck.filter((s) => s.cell === cell).map((s) => s.digit)
  const left = c.centre.filter((d) => !out.includes(d))
  return `${where}: marks ${left.join(" ")}${out.length ? `, crossed out ${out.join(" ")}` : ""}`
}

function MiniBoard({
  example,
  hint,
  placed,
  theme,
  selection = [],
  onTap,
  describe,
}: {
  example: Example
  hint: BoardHint
  placed: ExampleAnswer["placements"] | undefined
  theme: Theme
  selection?: ReadonlyArray<CellIndex>
  onTap?: (cell: CellIndex) => void
  describe?: (cell: CellIndex, c: CellView) => string
}) {
  const { width } = useWindowDimensions()
  const base = useMemo(() => examplePuzzle(example), [example])
  const { puzzle } = base
  // The sheet's padding is 16 a side; cap the cells so a box stays the 6A size.
  const cell = Math.min(MAX_CELL, Math.floor((Math.min(width, 520) - 40 - 4) / puzzle.cols))
  const w = cell * puzzle.cols + 4
  const h = cell * puzzle.rows + 4
  const fonts = useBoardFonts(cell)
  const view = useMemo<Array<CellView>>(
    () =>
      base.view.map((c, i) => {
        const p = placed?.find((x) => x.cell === i)
        return p ? { ...c, value: p.digit, given: false, centre: [] } : c
      }),
    [base, placed],
  )
  const summary = view.map((c) => c.value ?? (c.centre.length ? c.centre.join("") : "empty")).join(", ")
  return (
    <View style={{ alignSelf: "center", width: w, height: h }} accessible={!onTap} accessibilityLabel={onTap ? undefined : `Example: ${summary}`}>
      <Canvas style={{ width: w, height: h }} pointerEvents="none">
        <BoardLayers puzzle={puzzle} view={view} theme={theme} size={w} cell={cell} fonts={fonts} hint={hint} selection={selection} />
      </Canvas>
      {onTap &&
        view.map((c, i) => (
          <Pressable
            key={i}
            onPress={() => onTap(i)}
            style={{ position: "absolute", left: 2 + (i % puzzle.cols) * cell, top: 2 + Math.floor(i / puzzle.cols) * cell, width: cell, height: cell }}
            accessibilityRole="button"
            accessibilityLabel={describe ? describe(i, c) : undefined}
          />
        ))}
    </View>
  )
}
