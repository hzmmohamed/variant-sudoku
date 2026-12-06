/**
 * The board: one Skia canvas drawing, bottom to top, the solver's colours,
 * the selection fill, the setter's "under" drawing (thermos, lines), the
 * grid, cages, the "over" drawing (circles, dots, labels), digits and marks,
 * then the selection outline.
 *
 * Touch: one pan gesture. Touching a cell selects it; dragging adds cells
 * whose centre zone the finger passes through (so diagonal drags don't catch
 * corner cells). In colour mode with Alternate on, a tap paints instead.
 */
import type { BoxShape, CellIndex, LineShape, Point, Puzzle } from "@variant-sudoku/core"
import {
  Canvas,
  Circle,
  DashPathEffect,
  Group,
  Oval,
  Path,
  Rect,
  Skia,
  type SkFont,
  type SkPath,
  Text,
  useTypeface,
} from "@shopify/react-native-skia"
import { type ReactElement, useMemo, useRef } from "react"
import { View } from "react-native"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import type { Theme } from "./theme"
import type { Solve } from "./useSolve"

const FONT_MEDIUM = require("@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf")
const FONT_REGULAR = require("@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf")
const FONT_BOLD = require("@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf")

interface Props {
  readonly solve: Solve
  readonly theme: Theme
  /** Board width and height in px. */
  readonly size: number
}

const PAD = 2 // room for the outer thick line

export function Board({ solve, theme, size }: Props) {
  const { puzzle, view, selection, mode, chain } = solve
  const inner = size - PAD * 2
  const cell = inner / puzzle.cols

  const medium = useTypeface(FONT_MEDIUM)
  const regular = useTypeface(FONT_REGULAR)
  const bold = useTypeface(FONT_BOLD)
  const fonts = useMemo(() => {
    if (!medium || !regular || !bold) return null
    return {
      given: Skia.Font(medium, cell * 0.62),
      entered: Skia.Font(regular, cell * 0.62),
      corner: Skia.Font(medium, cell * 0.25),
      centre: Skia.Font(medium, cell * 0.27),
      cage: Skia.Font(bold, cell * 0.24),
      order: Skia.Font(bold, cell * 0.22),
    }
  }, [medium, regular, bold, cell])

  const staticLayer = useMemo(() => buildStatic(puzzle, cell, theme), [puzzle, cell, theme])

  // Gesture -------------------------------------------------------------
  const dragging = useRef<Array<CellIndex>>([])
  const hit = (x: number, y: number, strict: boolean): CellIndex | undefined => {
    const fx = (x - PAD) / cell
    const fy = (y - PAD) / cell
    const c = Math.floor(fx)
    const r = Math.floor(fy)
    if (r < 0 || c < 0 || r >= puzzle.rows || c >= puzzle.cols) return undefined
    if (strict) {
      const dx = fx - c - 0.5
      const dy = fy - r - 0.5
      if (dx * dx + dy * dy > 0.42 * 0.42) return undefined
    }
    return r * puzzle.cols + c
  }
  const pan = usePanGesture({
    minDistance: 0,
    runOnJS: true,
    onBegin: (e) => {
      const target = hit(e.x, e.y, false)
      if (target === undefined) return
      if (mode === "colour" && chain.on) {
        solve.paintChain(target)
        dragging.current = []
        return
      }
      dragging.current = [target]
      solve.setSelection([target])
    },
    onUpdate: (e) => {
      if (dragging.current.length === 0) return
      const target = hit(e.x, e.y, true)
      if (target === undefined || dragging.current.includes(target)) return
      dragging.current = [...dragging.current, target]
      solve.setSelection(dragging.current)
    },
    onFinalize: () => {
      dragging.current = []
    },
  })

  // Dynamic layers ------------------------------------------------------
  const at = (i: CellIndex) => ({ x: PAD + (i % puzzle.cols) * cell, y: PAD + Math.floor(i / puzzle.cols) * cell })
  const selectionEdges = useMemo(() => edgesPath(selection, puzzle.cols, cell), [selection, puzzle.cols, cell])
  const chainOrder = mode === "colour" && chain.on ? chain.cells : []

  return (
    <GestureDetector gesture={pan}>
      <View style={{ width: size, height: size }}>
        <Canvas style={{ width: size, height: size }}>
          <Rect x={PAD} y={PAD} width={inner} height={inner} color={theme.surface} />
          {view.map((c, i) => {
            if (c.colours.length === 0) return null
            const { x, y } = at(i)
            const w = cell / c.colours.length
            return c.colours.map((k, j) => (
              <Rect key={`${i}-${k}`} x={x + j * w} y={y} width={w} height={cell} color={theme.colours[k] ?? theme.ink3} />
            ))
          })}
          {selection.map((i) => {
            const { x, y } = at(i)
            return <Rect key={`s${i}`} x={x} y={y} width={cell} height={cell} color={theme.select} opacity={0.45} />
          })}
          <Group transform={[{ translateX: PAD }, { translateY: PAD }]}>
            {staticLayer.under}
            {staticLayer.grid}
            {staticLayer.cages}
            {fonts && cageLabels(puzzle, cell, theme, fonts.cage)}
            {staticLayer.over}
            {fonts && boxTexts(puzzle, cell, fonts.centre)}
          </Group>
          {fonts &&
            view.map((c, i) => {
              const { x, y } = at(i)
              const cx = x + cell / 2
              const cy = y + cell / 2
              if (c.value !== null) {
                const font = c.given ? fonts.given : fonts.entered
                return (
                  <CenteredText key={`v${i}`} text={c.value} x={cx} y={cy} font={font} color={c.given ? theme.given : theme.entered} />
                )
              }
              const marks: Array<ReactElement> = []
              const pos = [[0.22, 0.22], [0.78, 0.22], [0.22, 0.78], [0.78, 0.78], [0.5, 0.22], [0.5, 0.78], [0.22, 0.5], [0.78, 0.5]]
              c.corner.slice(0, 8).forEach((d, j) => {
                const [px, py] = pos[j]!
                marks.push(
                  <CenteredText key={`c${i}-${d}`} text={d} x={x + px! * cell} y={y + py! * cell} font={fonts.corner} color={theme.entered} />,
                )
              })
              if (c.centre.length > 0) {
                marks.push(<CenteredText key={`m${i}`} text={c.centre.join("")} x={cx} y={cy} font={fonts.centre} color={theme.entered} />)
              }
              return marks
            })}
          {fonts &&
            chainOrder.map((i, n) => {
              const { x, y } = at(i)
              return <CenteredText key={`o${i}`} text={String(n + 1)} x={x + cell - cell * 0.18} y={y + cell * 0.18} font={fonts.order} color={theme.ink2} />
            })}
          {selection.length > 0 && (
            <Path path={selectionEdges} transform={[{ translateX: PAD }, { translateY: PAD }]} style="stroke" strokeWidth={Math.max(3, cell * 0.09)} strokeCap="round" color={theme.select} />
          )}
        </Canvas>
      </View>
    </GestureDetector>
  )
}

function CenteredText({ text, x, y, font, color }: { text: string; x: number; y: number; font: SkFont; color: string }) {
  const bounds = font.measureText(text)
  return <Text text={text} font={font} color={color} x={x - bounds.width / 2 - bounds.x} y={y - bounds.height / 2 - bounds.y} />
}

// --- static layers (depend only on the puzzle, size and theme) -------------

const pt = (p: Point, cell: number) => ({ x: p[1] * cell, y: p[0] * cell })

function linePath(line: LineShape, cell: number): SkPath {
  const path = Skia.PathBuilder.Make()
  line.points.forEach((p, i) => {
    const { x, y } = pt(p, cell)
    if (i === 0) path.moveTo(x, y)
    else path.lineTo(x, y)
  })
  if (line.arrowHead !== undefined && line.points.length >= 2) {
    const a = pt(line.points[line.points.length - 2]!, cell)
    const b = pt(line.points[line.points.length - 1]!, cell)
    const angle = Math.atan2(b.y - a.y, b.x - a.x)
    const len = line.arrowHead * cell
    for (const side of [-1, 1]) {
      path.moveTo(b.x, b.y)
      path.lineTo(b.x - len * Math.cos(angle + side * 0.5), b.y - len * Math.sin(angle + side * 0.5))
    }
  }
  return path.detach()
}

function box(shape: BoxShape, cell: number, key: string) {
  const c = pt(shape.center, cell)
  const w = shape.width * cell
  const h = shape.height * cell
  const rect = { x: c.x - w / 2, y: c.y - h / 2, width: w, height: h }
  const Shape = shape.rounded ? Oval : Rect
  return (
    <Group key={key} transform={shape.angle ? [{ rotate: (shape.angle * Math.PI) / 180 }] : undefined} origin={{ x: c.x, y: c.y }}>
      {shape.fill && <Shape {...rect} color={shape.fill} />}
      {shape.stroke && <Shape {...rect} color={shape.stroke} style="stroke" strokeWidth={(shape.strokeWidth ?? 0.03) * cell} />}
    </Group>
  )
}

function buildStatic(puzzle: Puzzle, cell: number, theme: Theme) {
  const under: Array<ReactElement> = []
  const over: Array<ReactElement> = []
  for (const [i, s] of puzzle.drawing.entries()) {
    const layer = s._tag !== "Cage" && s.layer === "under" ? under : over
    if (s._tag === "Line") {
      layer.push(
        <Path key={`l${i}`} path={linePath(s, cell)} style="stroke" strokeWidth={s.width * cell} strokeCap="round" strokeJoin="round" color={s.color} />,
      )
    } else if (s._tag === "Box") {
      layer.push(box(s, cell, `b${i}`))
    }
  }

  const W = cell * puzzle.cols
  const H = cell * puzzle.rows
  const thin = Skia.PathBuilder.Make()
  for (let c = 1; c < puzzle.cols; c++) thin.moveTo(c * cell, 0).lineTo(c * cell, H)
  for (let r = 1; r < puzzle.rows; r++) thin.moveTo(0, r * cell).lineTo(W, r * cell)
  // Region borders: thick where neighbouring cells are in different regions.
  const thick = Skia.PathBuilder.Make()
  thick.addRect({ x: 0, y: 0, width: W, height: H })
  const reg = puzzle.regions
  for (let r = 0; r < puzzle.rows; r++) {
    for (let c = 0; c < puzzle.cols; c++) {
      const i = r * puzzle.cols + c
      if (c + 1 < puzzle.cols && reg[i] !== reg[i + 1]) thick.moveTo((c + 1) * cell, r * cell).lineTo((c + 1) * cell, (r + 1) * cell)
      if (r + 1 < puzzle.rows && reg[i] !== reg[i + puzzle.cols]) thick.moveTo(c * cell, (r + 1) * cell).lineTo((c + 1) * cell, (r + 1) * cell)
    }
  }
  const grid = (
    <Group>
      <Path path={thin.detach()} style="stroke" strokeWidth={1} color={theme.gridThin} />
      <Path path={thick.detach()} style="stroke" strokeWidth={Math.max(2, cell * 0.06)} color={theme.gridThick} />
    </Group>
  )

  const cages = puzzle.drawing.flatMap((s, i) =>
    s._tag === "Cage"
      ? [
          <Path key={`k${i}`} path={cagePath(s.cells, puzzle.cols, cell)} style="stroke" strokeWidth={1.2} color={s.color ?? theme.ink}>
            <DashPathEffect intervals={[cell * 0.1, cell * 0.075]} />
          </Path>,
        ]
      : [],
  )
  return { under, over, grid, cages }
}

function cageLabels(puzzle: Puzzle, cell: number, theme: Theme, font: SkFont) {
  return puzzle.drawing.flatMap((s, i) => {
    if (s._tag !== "Cage" || s.label === undefined) return []
    const first = Math.min(...s.cells)
    const x = (first % puzzle.cols) * cell + cell * 0.06
    const y = Math.floor(first / puzzle.cols) * cell + cell * 0.06
    const b = font.measureText(s.label)
    return [
      <Group key={`kl${i}`}>
        <Rect x={x} y={y} width={b.width + 4} height={b.height + 3} color={theme.surface} />
        <Text text={s.label} font={font} color={theme.ink} x={x + 2 - b.x} y={y + 1.5 - b.y} />
      </Group>,
    ]
  })
}

function boxTexts(puzzle: Puzzle, cell: number, font: SkFont) {
  return puzzle.drawing.flatMap((s, i) => {
    if (s._tag !== "Box" || s.text === undefined) return []
    const c = pt(s.center, cell)
    return [<CenteredText key={`bt${i}`} text={s.text} x={c.x} y={c.y} font={font} color={s.textColor ?? "#000000"} />]
  })
}

/** Outer edges of a set of cells (selection outline). */
function edgesPath(cells: ReadonlyArray<CellIndex>, cols: number, cell: number): SkPath {
  const set = new Set(cells)
  const path = Skia.PathBuilder.Make()
  for (const i of set) {
    const r = Math.floor(i / cols)
    const c = i % cols
    const x = c * cell
    const y = r * cell
    if (r === 0 || !set.has(i - cols)) path.moveTo(x, y).lineTo(x + cell, y)
    if (!set.has(i + cols)) path.moveTo(x, y + cell).lineTo(x + cell, y + cell)
    if (c === 0 || !set.has(i - 1)) path.moveTo(x, y).lineTo(x, y + cell)
    if (c === cols - 1 || !set.has(i + 1)) path.moveTo(x + cell, y).lineTo(x + cell, y + cell)
  }
  return path.detach()
}

/** Cage outline inset from the cell edges (same approach as the mockups). */
function cagePath(cells: ReadonlyArray<CellIndex>, cols: number, cell: number): SkPath {
  const set = new Set(cells)
  const inset = cell * 0.1
  const has = (r: number, c: number) => c >= 0 && c < cols && set.has(r * cols + c)
  const path = Skia.PathBuilder.Make()
  for (const i of set) {
    const r = Math.floor(i / cols)
    const c = i % cols
    const x = c * cell
    const y = r * cell
    const L = has(r, c - 1)
    const R = has(r, c + 1)
    const U = has(r - 1, c)
    const D = has(r + 1, c)
    let a = L ? x : x + inset
    let b = R ? x + cell : x + cell - inset
    if (!U) path.moveTo(a, y + inset).lineTo(b, y + inset)
    if (!D) path.moveTo(a, y + cell - inset).lineTo(b, y + cell - inset)
    a = U ? y : y + inset
    b = D ? y + cell : y + cell - inset
    if (!L) path.moveTo(x + inset, a).lineTo(x + inset, b)
    if (!R) path.moveTo(x + cell - inset, a).lineTo(x + cell - inset, b)
  }
  return path.detach()
}
