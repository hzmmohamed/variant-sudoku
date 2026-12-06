/**
 * A small, non-interactive board for the guide's art, drawn by the real
 * BoardLayers so it looks exactly like the app.
 */
import type { CellIndex, CellView, Puzzle } from "@variant-sudoku/core"
import { Canvas } from "@shopify/react-native-skia"
import { useMemo } from "react"
import { View } from "react-native"
import { BoardLayers, useBoardFonts } from "../Board"
import type { Theme } from "../theme"

export function MiniBoard({
  puzzle,
  theme,
  size,
  selection = [],
  partnerSelection = [],
  entered = {},
  partnerEntered = {},
}: {
  puzzle: Puzzle
  theme: Theme
  size: number
  selection?: ReadonlyArray<CellIndex>
  partnerSelection?: ReadonlyArray<CellIndex>
  /** Your digits, by cell. */
  entered?: Readonly<Record<number, number>>
  /** Your partner's digits (they flash in the partner colour). */
  partnerEntered?: Readonly<Record<number, number>>
}) {
  const cell = (size - 4) / puzzle.cols
  const fonts = useBoardFonts(cell)
  const view = useMemo<Array<CellView>>(() => {
    const given = new Map(puzzle.givens.map((g) => [g.cell, g.digit]))
    return Array.from({ length: puzzle.rows * puzzle.cols }, (_, i) => ({
      value: given.get(i) ?? (entered[i] ?? partnerEntered[i])?.toString() ?? null,
      given: given.has(i),
      corner: [],
      centre: [],
      colours: [],
    }))
  }, [puzzle, entered, partnerEntered])
  const flash = useMemo(() => new Set(Object.keys(partnerEntered).map(Number)), [partnerEntered])
  return (
    <View style={{ width: size, height: size }} accessible={false} importantForAccessibility="no-hide-descendants">
      <Canvas style={{ width: size, height: size }}>
        <BoardLayers puzzle={puzzle} view={view} theme={theme} size={size} cell={cell} fonts={fonts} selection={selection} partnerSelection={partnerSelection} flash={flash} />
      </Canvas>
    </View>
  )
}
