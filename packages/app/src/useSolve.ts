/**
 * Solve session: wraps core's SolveState with selection, input mode,
 * undo/redo, the alternate-colour chain (decision 2A), pen strokes, and
 * remote edits from a shared room.
 *
 * Local changes go through `commit`, which stamps ops as SolveEvents and
 * hands the new events to `onEvents` (the room sends them to the partner).
 * Remote events come in through `applyRemote`; digits they write flash in
 * the partner colour for 2 s (decision 4A).
 */
import {
  addCells,
  type CellIndex,
  cellsWithDigit,
  type CellView,
  type InputMode,
  inverseOps,
  makeClock,
  opsForDelete,
  opsForKey,
  opsForResolveLetter,
  type PenStroke,
  type Puzzle,
  randomId,
  type SolveEvent,
  type SolveOp,
  SolveState,
  smartSelect,
} from "@variant-sudoku/core"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

/** The tool tabs. "letters" writes letter placeholders as values (design/letters, round 2). */
export type Mode = InputMode | "pen" | "letters"

interface UndoEntry {
  readonly before: Array<CellView>
  readonly penBefore: Array<PenStroke>
  readonly ops: Array<SolveOp>
}

export interface Chain {
  readonly on: boolean
  /** Colour indices for A and B. */
  readonly a: number
  readonly b: number
  /** Which of A/B the next tap paints. */
  readonly next: "a" | "b"
  /** Cells painted in this chain, in tap order (for the order labels and swap). */
  readonly cells: ReadonlyArray<CellIndex>
}

const NO_CHAIN: Chain = { on: false, a: 3, b: 5, next: "a", cells: [] }
const FLASH_MS = 2000

export interface SolveOptions {
  readonly actor: string
  /** Events already written on this puzzle (from the library). */
  readonly events?: ReadonlyArray<SolveEvent>
  /** Called after every change (local or remote) with the full history and the new view. */
  readonly onChange?: (history: Array<SolveEvent>, view: Array<CellView>) => void
  /** Called with each batch of new local events (to send to the room). */
  readonly onEvents?: (events: Array<SolveEvent>) => void
}

export const useSolve = (puzzle: Puzzle, { actor, events, onChange, onEvents }: SolveOptions) => {
  const clock = useMemo(() => makeClock(actor), [actor])
  const state = useMemo(() => {
    const s = new SolveState(puzzle)
    for (const e of events ?? []) {
      s.apply(e)
      clock.observe(e.stamp)
    }
    return s
    // Loaded once per puzzle; later changes flow through `commit` / `applyRemote`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle, clock])
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onEventsRef = useRef(onEvents)
  onEventsRef.current = onEvents
  const undo = useRef<Array<UndoEntry>>([])
  const redo = useRef<Array<UndoEntry>>([])
  const [version, setVersion] = useState(0)
  const [selection, setSelection] = useState<ReadonlyArray<CellIndex>>([])
  /** Add on (design/multi-select 1A): touches add to the selection instead of replacing it. */
  const [adding, setAdding] = useState(false)
  const [mode, setModeState] = useState<Mode>("digit")
  const [chain, setChain] = useState<Chain>(NO_CHAIN)
  /** The letter whose "A is …" pad is open, after a long-press on its key. */
  const [resolving, setResolving] = useState<string | null>(null)
  const [flash, setFlash] = useState<ReadonlySet<CellIndex>>(new Set())
  const flashTimers = useRef(new Map<CellIndex, ReturnType<typeof setTimeout>>())

  // `version` makes the view recompute after every change.
  const view = useMemo(() => state.view(), [state, version])
  const pen = useMemo(() => state.penStrokes(), [state, version])

  useEffect(() => () => flashTimers.current.forEach(clearTimeout), [])

  const changed = useCallback(() => {
    setVersion((v) => v + 1)
    onChangeRef.current?.(state.history(), state.view())
  }, [state])

  const apply = useCallback(
    (ops: ReadonlyArray<SolveOp>) => {
      const fresh = ops.map((op) => ({ stamp: clock.next(), op }))
      for (const e of fresh) state.apply(e)
      changed()
      onEventsRef.current?.(fresh)
    },
    [state, clock, changed],
  )

  const commit = useCallback(
    (ops: Array<SolveOp>) => {
      if (ops.length === 0) return
      undo.current.push({ before: state.view(), penBefore: state.penStrokes(), ops })
      redo.current = []
      apply(ops)
    },
    [state, apply],
  )

  /** Events from the room (the partner's edits, or history on join). */
  const applyRemote = useCallback(
    (remote: ReadonlyArray<SolveEvent>, { flashDigits = true } = {}) => {
      const flashed: Array<CellIndex> = []
      let any = false
      for (const e of remote) {
        clock.observe(e.stamp)
        if (!state.apply(e)) continue
        any = true
        if (flashDigits && e.stamp.actor !== actor && e.op._tag === "SetValue" && e.op.digit !== null) flashed.push(...e.op.cells)
      }
      if (!any) return
      changed()
      if (flashed.length === 0) return
      setFlash((f) => new Set([...f, ...flashed]))
      for (const cell of flashed) {
        const old = flashTimers.current.get(cell)
        if (old) clearTimeout(old)
        flashTimers.current.set(
          cell,
          setTimeout(() => {
            flashTimers.current.delete(cell)
            setFlash((f) => new Set([...f].filter((c) => c !== cell)))
          }, FLASH_MS),
        )
      }
    },
    [state, clock, actor, changed],
  )

  const inputMode: InputMode = mode === "pen" || mode === "letters" ? "digit" : mode
  const pressKey = useCallback(
    (key: string) => commit(opsForKey(state.view(), selection, inputMode, key)),
    [commit, state, selection, inputMode],
  )
  const pressDelete = useCallback(() => {
    if (mode === "pen") {
      // Delete in pen mode clears your own strokes.
      commit(state.penStrokes().filter((p) => p.actor === actor).map((p) => ({ _tag: "SetPen", cells: [], id: p.id, points: null })))
      return
    }
    commit(opsForDelete(state.view(), selection, inputMode))
  }, [commit, state, selection, inputMode, mode, actor])

  const pressUndo = useCallback(() => {
    const entry = undo.current.pop()
    if (!entry) return
    const after = { before: state.view(), penBefore: state.penStrokes(), ops: entry.ops }
    apply(inverseOps(entry.before, entry.ops, entry.penBefore))
    redo.current.push(after)
  }, [state, apply])

  const pressRedo = useCallback(() => {
    const entry = redo.current.pop()
    if (!entry) return
    undo.current.push({ before: state.view(), penBefore: state.penStrokes(), ops: entry.ops })
    apply(entry.ops)
  }, [state, apply])

  /** Alternate mode: a tap paints the next colour of the pair and flips it. */
  const paintChain = useCallback(
    (cell: CellIndex) => {
      if (view[cell]?.given) return
      const colour = chain.next === "a" ? chain.a : chain.b
      const other = chain.next === "a" ? chain.b : chain.a
      commit([
        { _tag: "SetColour", cells: [cell], colour: other, on: false },
        { _tag: "SetColour", cells: [cell], colour, on: true },
      ])
      setChain((c) => ({ ...c, next: c.next === "a" ? "b" : "a", cells: [...c.cells.filter((x) => x !== cell), cell] }))
    },
    [chain, commit, view],
  )

  /** Swap A and B on every cell of the current chain. */
  const swapChain = useCallback(() => {
    const ops: Array<SolveOp> = []
    for (const cell of chain.cells) {
      const has = view[cell]!.colours
      const from = has.includes(chain.a) ? chain.a : has.includes(chain.b) ? chain.b : undefined
      if (from === undefined) continue
      const to = from === chain.a ? chain.b : chain.a
      ops.push({ _tag: "SetColour", cells: [cell], colour: from, on: false }, { _tag: "SetColour", cells: [cell], colour: to, on: true })
    }
    commit(ops)
  }, [chain, commit, view])

  const setChainOn = useCallback((on: boolean) => setChain((c) => ({ ...c, on, cells: on ? c.cells : [] })), [])
  const setChainNext = useCallback((next: "a" | "b") => setChain((c) => ({ ...c, next })), [])

  const drawPen = useCallback(
    (points: ReadonlyArray<readonly [number, number]>) => commit([{ _tag: "SetPen", cells: [], id: randomId(10), points }]),
    [commit],
  )
  const erasePen = useCallback((id: string) => commit([{ _tag: "SetPen", cells: [], id, points: null }]), [commit])

  /** Long-press a digit key: select every cell that shows it. */
  const selectDigit = useCallback(
    (digit: string) => setSelection(cellsWithDigit(view, digit)),
    [view],
  )

  /**
   * Long-press a cell: select the cells like it, for the current tool (design/long-press).
   * With `base` (Add on, or a modifier held), the matches join it instead (design/multi-select 2A).
   */
  const smartSelectAt = useCallback(
    (cell: CellIndex, base?: ReadonlyArray<CellIndex>) => {
      const cells = smartSelect(view, cell, inputMode).cells
      setSelection(base ? addCells(base, cells) : cells)
    },
    [view, inputMode],
  )

  /** Back, Esc, or the iOS ‹ with a selection to clear (design/multi-select 3A): nothing selected, Add off. */
  const clearSelection = useCallback(() => {
    setSelection([])
    setAdding(false)
  }, [])

  const setMode = useCallback((m: Mode) => {
    setModeState(m)
    setResolving(null)
  }, [])

  /** Long-press a letter key: select every cell showing it and open "A is …". */
  const startResolve = useCallback(
    (letter: string) => {
      setSelection(cellsWithDigit(view, letter))
      setResolving(letter)
    },
    [view],
  )

  /** "A is 4": every A, value or mark, becomes 4, as one undoable step. */
  const resolveLetter = useCallback(
    (digit: string) => {
      if (resolving === null) return
      commit(opsForResolveLetter(state.view(), resolving, digit))
      setResolving(null)
      setSelection([])
    },
    [commit, state, resolving],
  )
  const cancelResolve = useCallback(() => setResolving(null), [])

  const history = useCallback(() => state.history(), [state])

  return {
    puzzle,
    actor,
    view,
    pen,
    flash,
    selection,
    setSelection,
    adding,
    setAdding,
    clearSelection,
    mode,
    setMode,
    chain,
    setChainOn,
    setChainNext,
    paintChain,
    swapChain,
    resolving,
    startResolve,
    resolveLetter,
    cancelResolve,
    pressKey,
    pressDelete,
    pressUndo,
    pressRedo,
    drawPen,
    erasePen,
    selectDigit,
    smartSelectAt,
    applyRemote,
    history,
    /** Commit ops as one undoable step (e.g. Start over). */
    applyOps: commit,
  }
}

export type Solve = ReturnType<typeof useSolve>
