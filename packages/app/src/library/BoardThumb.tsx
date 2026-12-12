/**
 * A saved puzzle as a still board: the setter's drawing plus everything the
 * solver wrote on it (design/progress-trust, 1D). Small sizes leave out the
 * pencil marks, which would only be specks; large ones keep them and light
 * the cells that were selected when you left.
 */
import { boardAfter, type CellIndex, type CellView, type Puzzle, type SolveEvent } from "@variant-sudoku/core"
import { Canvas } from "@shopify/react-native-skia"
import { type Ref, useMemo } from "react"
import { type HostInstance, View } from "react-native"
import { BoardLayers, useBoardFonts } from "../Board"
import { radius, type Theme } from "../theme"

/** Below this size, pencil marks and the selection are left out. */
const DETAIL_FROM = 100

interface Props {
  readonly puzzle: Puzzle
  readonly events: ReadonlyArray<SolveEvent>
  readonly theme: Theme
  readonly size: number
  /** Cells to light (where you were). Drawn only at large sizes. */
  readonly selection?: ReadonlyArray<CellIndex>
  /** Hidden while a board is flying into this spot. */
  readonly hidden?: boolean
  readonly onLayout?: (() => void) | undefined
  readonly ref?: Ref<HostInstance>
}

export function BoardThumb({ puzzle, events, theme, size, selection, hidden, onLayout, ref }: Props) {
  const detail = size >= DETAIL_FROM
  const cell = (size - 4) / puzzle.cols
  const fonts = useBoardFonts(cell)
  const view = useMemo<Array<CellView>>(() => {
    const v = boardAfter(puzzle, events)
    return detail ? v : v.map((c) => (c.corner.length || c.centre.length ? { ...c, corner: [], centre: [] } : c))
  }, [puzzle, events, detail])
  return (
    <View
      ref={ref}
      onLayout={onLayout}
      collapsable={false}
      style={{ width: size, height: size, borderRadius: detail ? radius.sm : radius.xs, overflow: "hidden", backgroundColor: theme.surface, opacity: hidden ? 0 : 1 }}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Canvas style={{ width: size, height: size }}>
        <BoardLayers puzzle={puzzle} view={view} theme={theme} size={size} cell={cell} fonts={fonts} selection={detail ? (selection ?? []) : []} />
      </Canvas>
    </View>
  )
}
