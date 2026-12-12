/**
 * "What's that?" (design/hints 6A): a technique explained on a mini board,
 * drawn by the real BoardLayers. Play steps through the example: the cells,
 * then what they prove. Each technique is data (explainers.ts).
 */
import type { CellView, Puzzle } from "@variant-sudoku/core"
import { Canvas } from "@shopify/react-native-skia"
import { useEffect, useMemo, useState } from "react"
import { Text, View } from "react-native"
import { type BoardHint, BoardLayers, useBoardFonts } from "../Board"
import type { Theme } from "../theme"
import { Button } from "../ui/kit"
import { Sheet } from "../ui/Sheet"
import { EXPLAINERS, parseExample } from "./explainers"

const MINI = 52

export function ExplainerSheet({ technique, onClose, theme }: { technique: string | undefined; onClose: () => void; theme: Theme }) {
  const [shown, setShown] = useState(technique)
  useEffect(() => {
    if (technique) setShown(technique)
  }, [technique])
  const ex = shown ? EXPLAINERS[shown] : undefined
  const [step, setStep] = useState(0)
  useEffect(() => setStep(0), [shown])
  return (
    <Sheet open={!!technique} onClose={onClose} theme={theme} title={ex?.title ?? ""} headerRight={<Button theme={theme} label="Done" kind="text" height={40} onPress={onClose} />}>
      {ex && (
        <View style={{ gap: 12, paddingBottom: 8 }}>
          <Text style={{ fontSize: 14, lineHeight: 20, color: theme.ink2 }}>{ex.body}</Text>
          <MiniHintBoard rows={ex.example.rows} construct={step >= 1 ? ex.example.construct : []} eliminate={step >= 2 ? (ex.example.eliminate ?? []) : []} place={step >= 2 ? ex.example.place : undefined} theme={theme} />
          <Text style={{ fontSize: 13, color: theme.ink2, textAlign: "center", minHeight: 18 }} accessibilityLiveRegion="polite">
            {step === 0 ? "Play it step by step." : ex.steps[step - 1]}
          </Text>
          <Button theme={theme} kind="secondary" label={step === 0 ? "▶ Play" : step === 1 ? "▶ Next" : "↺ Again"} accessibilityLabel={step === 0 ? "Play" : step === 1 ? "Next step" : "Play again"} onPress={() => setStep((n) => (n + 1) % 3)} />
        </View>
      )}
    </Sheet>
  )
}

function MiniHintBoard({
  rows,
  construct,
  eliminate,
  place,
  theme,
}: {
  rows: ReadonlyArray<string>
  construct: ReadonlyArray<number>
  eliminate: ReadonlyArray<{ readonly cell: number; readonly digit: string }>
  place: { readonly cell: number; readonly digit: string } | undefined
  theme: Theme
}) {
  const ex = useMemo(() => parseExample(rows), [rows])
  const size = MINI * ex.cols + 4
  const height = MINI * ex.rows + 4
  const fonts = useBoardFonts(MINI)
  const puzzle = useMemo<Puzzle>(
    () => ({ rows: ex.rows, cols: ex.cols, meta: { source: "f-puzzles" }, givens: [], regions: ex.cells.map(() => 0), constraints: [], drawing: [] }),
    [ex],
  )
  const view = useMemo<Array<CellView>>(
    () =>
      ex.cells.map((c, i) => ({
        value: place?.cell === i ? place.digit : c.value,
        given: c.value !== null,
        corner: [],
        centre: place?.cell === i ? [] : c.centre,
        colours: [],
      })),
    [ex, place],
  )
  const hint: BoardHint = { spots: [], construct, struck: eliminate }
  const summary = ex.cells.map((c) => c.value ?? (c.centre.length ? c.centre.join("") : "empty")).join(", ")
  return (
    <View style={{ alignSelf: "center", width: size, height }} accessible accessibilityLabel={`Example: ${summary}`}>
      <Canvas style={{ width: size, height }}>
        <BoardLayers puzzle={puzzle} view={view} theme={theme} size={size} cell={MINI} fonts={fonts} hint={hint} />
      </Canvas>
    </View>
  )
}
