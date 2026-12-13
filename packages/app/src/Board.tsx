/**
 * The board: one Skia canvas drawing, bottom to top, the solver's colours,
 * the selection fill, the setter's "under" drawing (thermos, lines), the
 * grid, cages, the "over" drawing (circles, dots, labels), digits and marks,
 * pen strokes, hint marks (clipped to the grid), the cage totals on their
 * surface boxes (the puzzle's clues win over our annotations), then the
 * selection outlines (yours, your partner's, clipped to the grid) and pings.
 *
 * Contrast (design/board-contrast): digits and marks get a surface-coloured
 * halo, and lines drawn over cells (setter lines, cages, outlines, pens,
 * pings) a surface-coloured casing, so each meets the paper colour whatever
 * fill is under it. Setter colours go through core's `lineColours` /
 * `boxColours` / `cageColours`. core/test/contrast.test.ts checks the result.
 *
 * Touch: one pan gesture.
 * - Touching a cell selects it; dragging adds cells whose centre zone the
 *   finger passes through, so diagonal drags don't catch corner cells.
 * - With Add on (`adding`, design/multi-select 1A) a touch extends the
 *   selection the touch began with instead: a tap adds or removes its cell, a
 *   drag adds. On the web Ctrl/Cmd toggles and Shift only adds (4A), with or
 *   without Add (core `extendSelection`).
 * - Holding still on a cell for 450 ms smart-selects cells like it
 *   (design/long-press/decision.md); the rest of that touch is ignored.
 *   While extending, the matches join the selection (multi-select 2A).
 * - A two-finger tap on a cell pings it ("look here") when `onPing` is set
 *   (only while a partner is in the room); the selection stays as it was.
 * - Colour mode with Alternate on: a tap paints instead of selecting.
 * - Pen mode: dragging draws a stroke from cell centre to cell centre;
 *   tapping a stroke erases it.
 */
import type { BoxShape, CellIndex, CellView, InputMode, LineShape, MarkSubset, PenPoint, PenStroke, Point, Puzzle } from "@variant-sudoku/core"
import { type ExtendHow, extendPenStroke, extendSelection } from "@variant-sudoku/core"
import { boxColours, cageColours, FIXED_RENDER, lineColours, shadeAlphaOn } from "@variant-sudoku/core"
import {
  Canvas,
  Circle,
  DashPathEffect,
  Group,
  Oval,
  Path,
  Rect,
  RoundedRect,
  Skia,
  type SkFont,
  type SkPath,
  type SkTypeface,
  Text,
  useTypeface,
} from "@shopify/react-native-skia"
import { type ReactElement, useMemo, useRef, useState } from "react"
import { View } from "react-native"
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler"
import { type SharedValue, useDerivedValue } from "react-native-reanimated"
import { Pattern } from "./patterns"
import { useModifiers } from "./ui/keys"
import type { Theme } from "./theme"
import type { Chain } from "./useSolve"

const FONT_MEDIUM = require("@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf")
const FONT_REGULAR = require("@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf")
const FONT_BOLD = require("@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf")

export interface BoardProps {
  readonly puzzle: Puzzle
  readonly view: ReadonlyArray<CellView>
  readonly theme: Theme
  /** Board width and height in px. */
  readonly size: number
  readonly selection?: ReadonlyArray<CellIndex>
  readonly mode?: InputMode | "pen" | "letters"
  readonly chain?: Chain
  readonly pen?: ReadonlyArray<PenStroke>
  /** This device's actor id: other actors' pen strokes draw in the partner colour. */
  readonly me?: string
  readonly partnerSelection?: ReadonlyArray<CellIndex>
  /** Cells currently pinged (by anyone). */
  readonly pings?: ReadonlyArray<CellIndex>
  /** Cells whose digit was just written by the partner (shown in their colour, decision 4A). */
  readonly flash?: ReadonlySet<CellIndex>
  /** Pairs and triples to highlight in the centre marks (design/hints 1A capsules). */
  readonly subsets?: ReadonlyArray<MarkSubset>
  /** Touches extend the selection instead of replacing it (Add on, design/multi-select 1A). */
  readonly adding?: boolean
  /** The new selection; `touched` is the cell a touch just went down on (not set while dragging). */
  readonly onSelect?: (cells: Array<CellIndex>, touched?: CellIndex) => void
  readonly onPaint?: (cell: CellIndex) => void
  /** Held still on a cell: smart select. `base`: the selection to add the matches to (Add on, or a modifier held). */
  readonly onLongPress?: (cell: CellIndex, base?: ReadonlyArray<CellIndex>) => void
  /** Two-finger tap on a cell. Pass it only while a partner is in the room. */
  readonly onPing?: (cell: CellIndex) => void
  readonly onPen?: (points: ReadonlyArray<PenPoint>) => void
  readonly onErasePen?: (id: string) => void
  /** Solved: entered digits set into the paper (drawn in ink). */
  readonly settled?: boolean
  /** The solved moment's ink ring, from `cell`, driven by progress 0 → 1. */
  readonly ring?: { readonly cell: CellIndex; readonly progress: SharedValue<number> }
  /** Draw a pattern on each solver colour (Settings → Colour patterns). */
  readonly patterns?: boolean
  /** The hint ladder's marks (design/hints 9A): spots, the open one, the construct, struck marks. */
  readonly hint?: BoardHint
}

/**
 * What the hint ladder draws, all in `theme.hint`, cased by the surface like
 * the capsules. Spots are dashed and numbered; the open spot is solid and the
 * others fade. `focus` (a mistake's cell) replaces the open spot's outline.
 */
export interface BoardHint {
  readonly spots: ReadonlyArray<ReadonlyArray<CellIndex>>
  readonly open?: number
  readonly focus?: ReadonlyArray<CellIndex>
  /** The construct: capsules round its marks, rings round its other cells. */
  readonly construct?: ReadonlyArray<CellIndex>
  /** Marks struck out in grey ("Show me"): view only. */
  readonly struck?: ReadonlyArray<{ readonly cell: CellIndex; readonly digit: string }>
  /** Cells tinted faintly in the hint colour: the houses a step asks you to look at. */
  readonly shade?: ReadonlyArray<CellIndex>
  /** The next cell you can be sure of (design/sure-cell 2A): one ring inside the cell edge. */
  readonly sure?: CellIndex
}

const PAD = 2 // room for the outer thick line
/** Casing on each side of a line drawn over cells, px. */
const CASE = 1.5
const HOLD_MS = 450

export function Board(props: BoardProps) {
  const { puzzle, view, theme, size, selection = [], mode = "digit", chain, pen = [], me, partnerSelection = [], pings = [], flash } = props
  const readOnly = !props.onSelect
  const inner = size - PAD * 2
  const cell = inner / puzzle.cols

  const fonts = useBoardFonts(cell)

  // Gesture -------------------------------------------------------------
  const dragging = useRef<Array<CellIndex>>([])
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** The long-press fired: ignore the rest of this touch. */
  const held = useRef(false)
  /** The selection before this touch, restored when it turns out to be a ping. */
  const before = useRef<ReadonlyArray<CellIndex>>([])
  /** This touch extends `before` instead of replacing it, and how (design/multi-select). */
  const extending = useRef<ExtendHow | undefined>(undefined)
  const modifiers = useModifiers()
  const [stroke, setStroke] = useState<ReadonlyArray<PenPoint>>([])
  const strokeRef = useRef<ReadonlyArray<PenPoint>>([])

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
  /** The stroke after the finger moves to (x, y): cell centres only (core `extendPenStroke`). */
  const extend = (stroke: ReadonlyArray<PenPoint>, x: number, y: number) =>
    extendPenStroke(stroke, (y - PAD) / cell, (x - PAD) / cell, puzzle.rows, puzzle.cols)
  const strokeAt = (x: number, y: number): string | undefined => {
    const fx = (x - PAD) / cell
    const fy = (y - PAD) / cell
    let best: { id: string; d: number } | undefined
    for (const s of pen) {
      for (let i = 1; i < s.points.length; i++) {
        const d = segmentDistance([fy, fx], s.points[i - 1]!, s.points[i]!)
        if (d < 0.3 && (!best || d < best.d)) best = { id: s.id, d }
      }
    }
    return best?.id
  }
  const cancelHold = () => {
    if (hold.current) clearTimeout(hold.current)
    hold.current = undefined
  }

  const pan = usePanGesture({
    minDistance: 0,
    // A second finger makes it a ping (two-finger tap), not a drag.
    maxPointers: 1,
    runOnJS: true,
    onBegin: (e) => {
      if (readOnly) return
      if (mode === "pen") {
        strokeRef.current = extend([], e.x, e.y)
        setStroke(strokeRef.current)
        return
      }
      const target = hit(e.x, e.y, false)
      if (target === undefined) return
      held.current = false
      before.current = selection
      const keys = modifiers.current
      extending.current = keys.toggle ? "toggle" : keys.add ? "add" : props.adding ? "tap-toggle" : undefined
      const painting = mode === "colour" && chain?.on
      if (props.onLongPress && !painting) {
        cancelHold()
        hold.current = setTimeout(() => {
          hold.current = undefined
          if (dragging.current.length > 1) return
          held.current = true
          props.onLongPress?.(target, extending.current ? before.current : undefined)
        }, HOLD_MS)
      }
      if (painting) {
        props.onPaint?.(target)
        dragging.current = []
        return
      }
      dragging.current = [target]
      props.onSelect?.(extending.current ? extendSelection(before.current, [target], extending.current) : [target], target)
    },
    onUpdate: (e) => {
      if (mode === "pen") {
        if (strokeRef.current.length === 0) return
        const next = extend(strokeRef.current, e.x, e.y)
        if (next !== strokeRef.current) {
          strokeRef.current = next
          setStroke(next)
        }
        return
      }
      if (dragging.current.length === 0 || held.current) return
      const target = hit(e.x, e.y, true)
      if (target === undefined || dragging.current.includes(target)) return
      cancelHold()
      dragging.current = [...dragging.current, target]
      props.onSelect?.(extending.current ? extendSelection(before.current, dragging.current, extending.current) : dragging.current)
    },
    onFinalize: (e) => {
      cancelHold()
      dragging.current = []
      if (mode === "pen" && strokeRef.current.length > 0) {
        if (strokeRef.current.length >= 2) props.onPen?.(strokeRef.current)
        else {
          const id = strokeAt(e.x, e.y)
          if (id) props.onErasePen?.(id)
        }
        strokeRef.current = []
        setStroke([])
      }
    },
  })

  const ping = useTapGesture({
    minPointers: 2,
    runOnJS: true,
    enabled: !readOnly && props.onPing !== undefined,
    onActivate: (e) => {
      const target = hit(e.x, e.y, false)
      if (target === undefined) return
      cancelHold()
      held.current = true
      props.onSelect?.([...before.current])
      props.onPing?.(target)
    },
  })
  const gesture = useSimultaneousGestures(pan, ping)

  const canvas = (
    <View style={{ width: size, height: size }}>
      <Canvas style={{ width: size, height: size }}>
        <BoardLayers {...props} cell={cell} fonts={fonts} stroke={stroke} />
      </Canvas>
    </View>
  )
  return readOnly ? canvas : <GestureDetector gesture={gesture}>{canvas}</GestureDetector>
}

/** Distance from point p to segment ab, all [row, col]. */
function segmentDistance(p: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): number {
  const [py, px] = p
  const [ay, ax] = a
  const [by, bx] = b
  const dx = bx - ax
  const dy = by - ay
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}


// Typefaces load once per app run: a board that mounts later (a library
// thumbnail, the board flying into its card) draws its digits on the first
// frame instead of a frame or two later.
const typefaces = new Map<unknown, SkTypeface>()
function useTypefaceOnce(source: number) {
  const cached = typefaces.get(source)
  const loaded = useTypeface(cached ? null : source)
  if (loaded && !cached) typefaces.set(source, loaded)
  return cached ?? loaded
}

export type BoardFonts = NonNullable<ReturnType<typeof useBoardFonts>>

/** Skia fonts for a board with cells of `cell` px (null until loaded). */
export function useBoardFonts(cell: number) {
  const medium = useTypefaceOnce(FONT_MEDIUM)
  const regular = useTypefaceOnce(FONT_REGULAR)
  const bold = useTypefaceOnce(FONT_BOLD)
  return useMemo(() => {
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
}

export interface BoardLayersProps extends BoardProps {
  readonly cell: number
  readonly fonts: BoardFonts | null
  /** The pen stroke being drawn right now. */
  readonly stroke?: ReadonlyArray<readonly [number, number]>
}

/**
 * Everything the board draws, as Skia elements (no Canvas, no gestures), so
 * the same drawing also renders offscreen (the share card).
 */
export function BoardLayers(props: BoardLayersProps) {
  const { puzzle, view, theme, selection = [], mode = "digit", chain, pen = [], me, partnerSelection = [], pings = [], flash, cell, fonts, stroke = [], settled, ring, patterns } = props
  const halo = theme.surface
  const inner = cell * puzzle.cols
  const staticLayer = useMemo(() => buildStatic(puzzle, cell, theme), [puzzle, cell, theme])
  const at = (i: CellIndex) => ({ x: PAD + (i % puzzle.cols) * cell, y: PAD + Math.floor(i / puzzle.cols) * cell })
  const selectedSet = useMemo(() => new Set(selection), [selection])
  const selectionEdges = useMemo(() => edgesPath(selection, puzzle.cols, cell), [selection, puzzle.cols, cell])
  const partnerEdges = useMemo(() => edgesPath(partnerSelection, puzzle.cols, cell), [partnerSelection, puzzle.cols, cell])
  const gridRect = { x: 0, y: 0, width: puzzle.cols * cell, height: puzzle.rows * cell }
  /** The same rect in board coordinates: every annotation is clipped to the grid. */
  const gridClip = { x: PAD, y: PAD, width: puzzle.cols * cell, height: puzzle.rows * cell }
  const chainOrder = mode === "colour" && chain?.on ? chain.cells : []
  // Cells whose top-left corner holds a cage sum: corner marks skip that slot.
  const labelled = useMemo(() => new Set(puzzle.drawing.flatMap((s) => (s._tag === "Cage" && s.label !== undefined ? [Math.min(...s.cells)] : []))), [puzzle])
  const struck = useMemo(() => {
    const m = new Map<CellIndex, Set<string>>()
    for (const e of props.hint?.struck ?? []) m.set(e.cell, (m.get(e.cell) ?? new Set()).add(e.digit))
    return m
  }, [props.hint?.struck])
  const strokePath = (points: ReadonlyArray<readonly [number, number]>) => {
    const b = Skia.PathBuilder.Make()
    points.forEach(([r, c], i) => (i === 0 ? b.moveTo(PAD + c * cell, PAD + r * cell) : b.lineTo(PAD + c * cell, PAD + r * cell)))
    return b.detach()
  }

  return (
    <Group>
      <Rect x={PAD} y={PAD} width={inner} height={inner} color={theme.surface} />
      {view.map((c, i) => {
        if (c.colours.length === 0) return null
        const { x, y } = at(i)
        const w = cell / c.colours.length
        return c.colours.map((k, j) => (
          <Group key={`${i}-${k}`}>
            <Rect x={x + j * w} y={y} width={w} height={cell} color={theme.colours[k] ?? theme.ink3} />
            {patterns && <Pattern k={k} x={x + j * w} y={y} w={w} h={cell} theme={theme} stroke={Math.max(1, cell * 0.03)} />}
          </Group>
        ))
      })}
      {props.hint?.shade?.map((i) => {
        const { x, y } = at(i)
        return <Rect key={`sh${i}`} x={x} y={y} width={cell} height={cell} color={theme.hint} opacity={shadeAlphaOn(theme, FIXED_RENDER)} />
      })}
      {selection.map((i) => {
        const { x, y } = at(i)
        return <Rect key={`s${i}`} x={x} y={y} width={cell} height={cell} color={theme.select} opacity={FIXED_RENDER.selectAlpha} />
      })}
      <Group transform={[{ translateX: PAD }, { translateY: PAD }]}>
        {staticLayer.under}
        {staticLayer.grid}
        {staticLayer.cages}
        {staticLayer.over}
        {fonts && boxTexts(puzzle, cell, fonts.centre, theme)}
      </Group>
      {fonts && props.subsets && <Capsules subsets={props.subsets} view={view} cols={puzzle.cols} cell={cell} font={fonts.centre} theme={theme} />}
      {fonts && props.hint?.construct && (
        <Group clip={gridClip}>
          <Construct cells={props.hint.construct} view={view} cols={puzzle.cols} cell={cell} font={fonts.centre} theme={theme} />
        </Group>
      )}
      {fonts &&
        view.map((c, i) => {
          const { x, y } = at(i)
          const cx = x + cell / 2
          const cy = y + cell / 2
          if (c.value !== null) {
            const font = c.given ? fonts.given : fonts.entered
            const color = c.given ? theme.given : flash?.has(i) ? theme.partner : theme.entered
            return <CenteredText key={`v${i}`} text={c.value} x={cx} y={cy} font={font} color={color} halo={halo} />
          }
          const marks: Array<ReactElement> = []
          const all = [[0.22, 0.22], [0.78, 0.22], [0.22, 0.78], [0.78, 0.78], [0.5, 0.22], [0.5, 0.78], [0.22, 0.5], [0.78, 0.5]]
          const pos = labelled.has(i) ? all.slice(1) : all
          const gone = struck.get(i)
          c.corner.slice(0, pos.length).forEach((d, j) => {
            const [px, py] = pos[j]!
            marks.push(
              gone?.has(d) ? (
                <StruckText key={`c${i}-${d}`} digits={[d]} struck={gone} x={x + px! * cell} y={y + py! * cell} font={fonts.corner} theme={theme} />
              ) : (
                <CenteredText key={`c${i}-${d}`} text={d} x={x + px! * cell} y={y + py! * cell} font={fonts.corner} color={theme.pencil} halo={halo} />
              ),
            )
          })
          if (c.centre.length > 0) {
            marks.push(
              gone && c.centre.some((d) => gone.has(d)) ? (
                <StruckText key={`m${i}`} digits={c.centre} struck={gone} x={cx} y={cy} font={fonts.centre} theme={theme} />
              ) : (
                <CenteredText key={`m${i}`} text={c.centre.join("")} x={cx} y={cy} font={fonts.centre} color={theme.pencil} halo={halo} />
              ),
            )
          }
          return marks
        })}
      {[...pen.map((s) => ({ id: s.id, points: s.points, partner: me !== undefined && s.actor !== me })), { id: "live", points: stroke, partner: false }]
        .filter((s) => s.points.length >= 2)
        .map((s) => {
          const path = strokePath(s.points)
          const w = Math.max(2.5, cell * 0.07)
          return (
            <Group key={`p${s.id}`}>
              <Path path={path} style="stroke" strokeWidth={w + CASE * 2} strokeCap="round" strokeJoin="round" color={theme.surface} />
              <Path path={path} style="stroke" strokeWidth={w} strokeCap="round" strokeJoin="round" color={s.partner ? theme.partner : theme.me} opacity={FIXED_RENDER.penAlpha} />
            </Group>
          )
        })}
      {fonts &&
        chainOrder.map((i, n) => {
          const { x, y } = at(i)
          return <CenteredText key={`o${i}`} text={String(n + 1)} x={x + cell - cell * 0.18} y={y + cell * 0.18} font={fonts.order} color={theme.ink2} halo={halo} />
        })}
      {/* Our annotations sit under the puzzle's own clues: hints first, clipped to the grid, then the
          cage totals on their halos, so a ring or outline never overprints a total. */}
      {fonts && props.hint && (
        <Group clip={gridClip}>
          <HintSpots hint={props.hint} view={view} cols={puzzle.cols} cell={cell} font={fonts.order} theme={theme} labelled={labelled} />
        </Group>
      )}
      {fonts && <Group transform={[{ translateX: PAD }, { translateY: PAD }]}>{cageLabels(puzzle, view, selectedSet, cell, theme, fonts.cage)}</Group>}
      {partnerSelection.length > 0 && (
        <Group transform={[{ translateX: PAD }, { translateY: PAD }]} clip={gridRect}>
          <Path path={partnerEdges} style="stroke" strokeWidth={Math.max(2.5, cell * 0.07) + CASE * 2} strokeCap="round" color={theme.surface} />
          <Path path={partnerEdges} style="stroke" strokeWidth={Math.max(2.5, cell * 0.07)} strokeCap="round" color={theme.partner}>
            <DashPathEffect intervals={[cell * 0.15, cell * 0.1]} />
          </Path>
        </Group>
      )}
      {/* clipped to the grid: an outline on the board's edge never overhangs its border */}
      {selection.length > 0 && (
        <Group transform={[{ translateX: PAD }, { translateY: PAD }]} clip={gridRect}>
          <Path path={selectionEdges} style="stroke" strokeWidth={Math.max(3, cell * 0.09) + CASE * 2} strokeCap="round" color={theme.surface} />
          <Path path={selectionEdges} style="stroke" strokeWidth={Math.max(3, cell * 0.09)} strokeCap="round" color={theme.selectEdge} />
        </Group>
      )}
      {pings.map((i) => {
        const { x, y } = at(i)
        return [0.55, 0.85, 1.15].map((r, k) => (
          <Group key={`ping${i}-${k}`}>
            <Circle cx={x + cell / 2} cy={y + cell / 2} r={cell * r} style="stroke" strokeWidth={3 - k + CASE * 2} color={theme.surface} />
            <Circle cx={x + cell / 2} cy={y + cell / 2} r={cell * r} style="stroke" strokeWidth={3 - k} color={theme.partner} />
          </Group>
        ))
      })}
      {ring && <SolvedRing ring={ring} cols={puzzle.cols} cell={cell} color={theme.me} />}
    </Group>
  )
}

/**
 * A paper capsule with a hint-coloured edge around the centre marks of every
 * cell in a pair (solid) or triple (dashed). Cased by the surface, so it reads
 * on any fill; the marks drawn over it sit on paper.
 */
function Capsules({ subsets, view, cols, cell, font, theme }: { subsets: ReadonlyArray<MarkSubset>; view: ReadonlyArray<CellView>; cols: number; cell: number; font: SkFont; theme: Theme }) {
  const sw = Math.max(1.5, cell * 0.04)
  const h = cell * 0.38
  return subsets.flatMap((g) =>
    g.cells.map((i) => {
      const marks = view[i]?.centre.join("") ?? ""
      const w = Math.min(cell - 4, font.measureText(marks).width + cell * 0.24)
      const x = PAD + (i % cols) * cell + (cell - w) / 2
      const y = PAD + Math.floor(i / cols) * cell + (cell - h) / 2
      const r = h / 2
      return (
        <Group key={`cap${g.kind}${g.cells.join(",")}-${i}`}>
          <RoundedRect x={x} y={y} width={w} height={h} r={r} style="stroke" strokeWidth={sw + 3} color={theme.surface} />
          <RoundedRect x={x} y={y} width={w} height={h} r={r} color={theme.surface} />
          <RoundedRect x={x} y={y} width={w} height={h} r={r} style="stroke" strokeWidth={sw} color={theme.hint}>
            {g.kind === "triple" && <DashPathEffect intervals={[cell * 0.09, cell * 0.05]} />}
          </RoundedRect>
        </Group>
      )
    }),
  )
}

/** The construct of a hint step: a capsule round each cell's centre marks, a ring round cells without them. */
function Construct({ cells, view, cols, cell, font, theme }: { cells: ReadonlyArray<CellIndex>; view: ReadonlyArray<CellView>; cols: number; cell: number; font: SkFont; theme: Theme }) {
  const sw = Math.max(1.5, cell * 0.04)
  const dashed = cells.length > 2
  return cells.map((i) => {
    const marks = view[i]?.value === null ? (view[i]?.centre.join("") ?? "") : ""
    const x0 = PAD + (i % cols) * cell
    const y0 = PAD + Math.floor(i / cols) * cell
    if (marks) {
      const h = cell * 0.38
      const w = Math.min(cell - 4, font.measureText(marks).width + cell * 0.24)
      const x = x0 + (cell - w) / 2
      const y = y0 + (cell - h) / 2
      return (
        <Group key={`hc${i}`}>
          <RoundedRect x={x} y={y} width={w} height={h} r={h / 2} style="stroke" strokeWidth={sw + 3} color={theme.surface} />
          <RoundedRect x={x} y={y} width={w} height={h} r={h / 2} color={theme.surface} />
          <RoundedRect x={x} y={y} width={w} height={h} r={h / 2} style="stroke" strokeWidth={sw} color={theme.hint}>
            {dashed && <DashPathEffect intervals={[cell * 0.09, cell * 0.05]} />}
          </RoundedRect>
        </Group>
      )
    }
    const inset = cell * 0.12
    const r = cell * 0.2
    return (
      <Group key={`hc${i}`}>
        <RoundedRect x={x0 + inset} y={y0 + inset} width={cell - inset * 2} height={cell - inset * 2} r={r} style="stroke" strokeWidth={sw + 3 + 1} color={theme.surface} />
        <RoundedRect x={x0 + inset} y={y0 + inset} width={cell - inset * 2} height={cell - inset * 2} r={r} style="stroke" strokeWidth={sw + 1} color={theme.hint} />
      </Group>
    )
  })
}

/**
 * Hint spots (design/hints 9A): each place dashed and numbered, easiest
 * first. The open spot (or its `focus`) is drawn solid; the others fade to 60 %, which keeps them at 3:1 on the surface in both themes (WCAG 1.4.11).
 */
function HintSpots({ hint, view, cols, cell, font, theme, labelled }: { hint: BoardHint; view: ReadonlyArray<CellView>; cols: number; cell: number; font: SkFont; theme: Theme; labelled: ReadonlySet<CellIndex> }) {
  const open = hint.open
  const solid = Math.max(2.5, cell * 0.085)
  const dash = Math.max(2, cell * 0.06)
  const r = Math.max(6, cell * 0.13)
  // the badge sits inside the outline's inner edge, never on it
  const inset = r + Math.max(solid, dash) / 2 + 2
  const badge = (cells: ReadonlyArray<CellIndex>, n: number) => {
    const top = Math.min(...cells.map((i) => Math.floor(i / cols)))
    const row = cells.filter((i) => Math.floor(i / cols) === top).map((i) => i % cols)
    const left = Math.min(...row)
    const right = Math.max(...row)
    const corner = top * cols + left
    // a digit or a cage total in the top-left cell: the badge takes the top-right corner of the spot's top row
    const cx = labelled.has(corner) || view[corner]?.value != null ? PAD + (right + 1) * cell - inset : PAD + left * cell + inset
    const cy = PAD + top * cell + inset
    return (
      <Group>
        <Circle cx={cx} cy={cy} r={r + 1.5} color={theme.surface} />
        <Circle cx={cx} cy={cy} r={r} style="stroke" strokeWidth={2} color={theme.hint} />
        <CenteredText text={String(n)} x={cx} y={cy} font={font} color={theme.hint} />
      </Group>
    )
  }
  const outline = (cells: ReadonlyArray<CellIndex>, w: number, dashed: boolean) => {
    const path = edgesPath(cells, cols, cell)
    return (
      <Group transform={[{ translateX: PAD }, { translateY: PAD }]}>
        <Path path={path} style="stroke" strokeWidth={w + CASE * 2 + 1} strokeCap="round" color={theme.surface} />
        <Path path={path} style="stroke" strokeWidth={w} strokeCap="round" color={theme.hint}>
          {dashed && <DashPathEffect intervals={[cell * 0.16, cell * 0.1]} />}
        </Path>
      </Group>
    )
  }
  return (
    <Group>
      {hint.spots.map((cells, k) =>
        k === open ? null : (
          <Group key={`spot${k}`} opacity={open === undefined ? 1 : 0.6}>
            {outline(cells, dash, true)}
            {badge(cells, k + 1)}
          </Group>
        ),
      )}
      {open !== undefined && hint.spots[open] && (
        <Group>
          {outline(hint.focus ?? hint.spots[open], solid, false)}
          {!hint.focus && badge(hint.spots[open], open + 1)}
        </Group>
      )}
      {hint.sure !== undefined && <SureRing cell={hint.sure} cols={cols} size={cell} theme={theme} />}
    </Group>
  )
}

/**
 * The sure cell (design/sure-cell 2A): a rounded ring just inside the cell
 * edge, cased in the surface so it reads on any cell colour (9.1:1 light,
 * 9.4:1 dark). It leaves the marks untouched.
 */
function SureRing({ cell: i, cols, size, theme }: { cell: CellIndex; cols: number; size: number; theme: Theme }) {
  const sw = Math.max(2.5, size * 0.075)
  const inset = Math.max(3, size * 0.08) + sw / 2
  const x = PAD + (i % cols) * size + inset
  const y = PAD + Math.floor(i / cols) * size + inset
  const w = size - inset * 2
  const r = size * 0.2
  return (
    <Group>
      <RoundedRect x={x} y={y} width={w} height={w} r={r} style="stroke" strokeWidth={sw + CASE * 2 + 1} color={theme.surface} />
      <RoundedRect x={x} y={y} width={w} height={w} r={r} style="stroke" strokeWidth={sw} color={theme.hint} />
    </Group>
  )
}

/** Marks with some digits struck out in grey ("Show me"): each digit placed in turn, a line through the struck ones. */
function StruckText({ digits, struck, x, y, font, theme }: { digits: ReadonlyArray<string>; struck: ReadonlySet<string>; x: number; y: number; font: SkFont; theme: Theme }) {
  const widths = digits.map((d) => font.measureText(d).width)
  const total = widths.reduce((a, b) => a + b, 0)
  const h = font.measureText("8")
  let left = x - total / 2
  return (
    <Group>
      {digits.map((d, k) => {
        const w = widths[k]!
        const cx = left + w / 2
        left += w
        const gone = struck.has(d)
        return (
          <Group key={d}>
            <CenteredText text={d} x={cx} y={y} font={font} color={gone ? theme.ink3 : theme.pencil} halo={theme.surface} />
            {gone && <Path path={Skia.PathBuilder.Make().moveTo(cx - w / 2 - 0.5, y - h.height * 0.05).lineTo(cx + w / 2 + 0.5, y - h.height * 0.05).detach()} style="stroke" strokeWidth={Math.max(1.5, font.getSize() * 0.12)} color={theme.ink3} />}
          </Group>
        )
      })}
    </Group>
  )
}

/** One ink ring expanding from the last cell across the board (700 ms, driven by the parent). */
function SolvedRing({ ring, cols, cell, color }: { ring: NonNullable<BoardProps["ring"]>; cols: number; cell: number; color: string }) {
  const cx = PAD + ((ring.cell % cols) + 0.5) * cell
  const cy = PAD + (Math.floor(ring.cell / cols) + 0.5) * cell
  const maxR = cell * cols * 1.42
  const r = useDerivedValue(() => ring.progress.value * maxR)
  const opacity = useDerivedValue(() => (ring.progress.value < 0.6 ? 1 : Math.max(0, 1 - (ring.progress.value - 0.6) / 0.4)))
  const width = useDerivedValue(() => 3 - 1.5 * ring.progress.value)
  return (
    <Group clip={{ x: PAD, y: PAD, width: cell * cols, height: cell * cols }}>
      <Circle cx={cx} cy={cy} r={r} style="stroke" strokeWidth={width} color={color} opacity={opacity} />
    </Group>
  )
}

/** Text centred on (x, y); `halo` draws a surface-coloured edge under it first. */
function CenteredText({ text, x, y, font, color, halo }: { text: string; x: number; y: number; font: SkFont; color: string; halo?: string }) {
  const bounds = font.measureText(text)
  const tx = x - bounds.width / 2 - bounds.x
  const ty = y - bounds.height / 2 - bounds.y
  if (!halo) return <Text text={text} font={font} color={color} x={tx} y={ty} />
  return (
    <Group>
      <Text text={text} font={font} color={halo} x={tx} y={ty} style="stroke" strokeWidth={Math.max(2, font.getSize() * 0.18)} strokeJoin="round" />
      <Text text={text} font={font} color={color} x={tx} y={ty} />
    </Group>
  )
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

function box(shape: BoxShape, cell: number, key: string, theme: Theme) {
  const c = pt(shape.center, cell)
  const w = shape.width * cell
  const h = shape.height * cell
  const rect = { x: c.x - w / 2, y: c.y - h / 2, width: w, height: h }
  const cased = { x: rect.x - CASE, y: rect.y - CASE, width: w + CASE * 2, height: h + CASE * 2 }
  const Shape = shape.rounded ? Oval : Rect
  const { fill, stroke } = boxColours(shape, theme, FIXED_RENDER)
  const sw = (shape.strokeWidth ?? 0.03) * cell
  return (
    <Group key={key} transform={shape.angle ? [{ rotate: (shape.angle * Math.PI) / 180 }] : undefined} origin={{ x: c.x, y: c.y }}>
      {fill && !stroke && <Shape {...cased} color={theme.surface} />}
      {stroke && <Shape {...rect} color={theme.surface} style="stroke" strokeWidth={sw + CASE * 2} />}
      {fill && <Shape {...rect} color={fill} />}
      {stroke && <Shape {...rect} color={stroke} style="stroke" strokeWidth={sw} />}
    </Group>
  )
}

function buildStatic(puzzle: Puzzle, cell: number, theme: Theme) {
  const under: Array<ReactElement> = []
  const over: Array<ReactElement> = []
  for (const [i, s] of puzzle.drawing.entries()) {
    const layer = s._tag !== "Cage" && s.layer === "under" ? under : over
    if (s._tag === "Line") {
      const path = linePath(s, cell)
      layer.push(
        <Group key={`l${i}`}>
          <Path path={path} style="stroke" strokeWidth={s.width * cell + CASE * 2} strokeCap="round" strokeJoin="round" color={theme.surface} />
          <Path path={path} style="stroke" strokeWidth={s.width * cell} strokeCap="round" strokeJoin="round" color={lineColours(s, theme, FIXED_RENDER).color} />
        </Group>,
      )
    } else if (s._tag === "Box") {
      layer.push(box(s, cell, `b${i}`, theme))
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
          <Group key={`k${i}`}>
            <Path path={cagePath(s.cells, puzzle.cols, cell)} style="stroke" strokeWidth={1.2 + CASE * 2} color={theme.surface} />
            <Path path={cagePath(s.cells, puzzle.cols, cell)} style="stroke" strokeWidth={1.2} color={cageColours(s, theme, FIXED_RENDER).color}>
              <DashPathEffect intervals={[cell * 0.1, cell * 0.075]} />
            </Path>
          </Group>,
        ]
      : [],
  )
  return { under, over, grid, cages }
}

/**
 * Cage totals on a halo, not a box: the glyphs are first stroked in the cell's
 * own fill (paper, then its colour, then the selection tint, as the cell itself
 * is painted), so a total cuts the cage line and any ring under it without
 * notching the fill around it.
 */
function cageLabels(puzzle: Puzzle, view: ReadonlyArray<CellView>, selected: ReadonlySet<CellIndex>, cell: number, theme: Theme, font: SkFont) {
  const sw = Math.max(3, font.getSize() * 0.3)
  return puzzle.drawing.flatMap((s, i) => {
    if (s._tag !== "Cage" || s.label === undefined) return []
    const first = Math.min(...s.cells)
    const b = font.measureText(s.label)
    const tx = (first % puzzle.cols) * cell + cell * 0.06 + 2 - b.x
    const ty = Math.floor(first / puzzle.cols) * cell + cell * 0.06 + 1.5 - b.y
    const fill = view[first]?.colours[0]
    const halo = (color: string, opacity = 1) => <Text text={s.label!} font={font} color={color} opacity={opacity} x={tx} y={ty} style="stroke" strokeWidth={sw} strokeJoin="round" />
    return [
      <Group key={`kl${i}`}>
        {halo(theme.surface)}
        {fill !== undefined && halo(theme.colours[fill] ?? theme.ink3)}
        {selected.has(first) && halo(theme.select, FIXED_RENDER.selectAlpha)}
        <Text text={s.label} font={font} color={theme.ink} x={tx} y={ty} />
      </Group>,
    ]
  })
}

function boxTexts(puzzle: Puzzle, cell: number, font: SkFont, theme: Theme) {
  return puzzle.drawing.flatMap((s, i) => {
    if (s._tag !== "Box" || s.text === undefined) return []
    const c = pt(s.center, cell)
    const { textColor } = boxColours(s, theme, FIXED_RENDER)
    return [<CenteredText key={`bt${i}`} text={s.text} x={c.x} y={c.y} font={font} color={textColor ?? theme.ink} halo={theme.surface} />]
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
