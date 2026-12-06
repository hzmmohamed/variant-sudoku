/**
 * Local solve session: wraps core's SolveState with selection, input mode,
 * undo/redo and the alternate-colour chain (decision 2A).
 *
 * Everything that changes the board goes through `commit`, which stamps ops
 * as SolveEvents. When sync lands, `commit` is also where events go out to
 * the partner, and incoming events are applied with `state.apply`.
 */
import {
  type CellIndex,
  type CellView,
  type InputMode,
  inverseOps,
  makeClock,
  opsForDelete,
  opsForKey,
  type Puzzle,
  type SolveEvent,
  type SolveOp,
  SolveState,
} from "@variant-sudoku/core"
import { useCallback, useMemo, useRef, useState } from "react"

interface UndoEntry {
  readonly before: Array<CellView>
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

export interface SolveOptions {
  readonly actor?: string
  /** Events already written on this puzzle (from the library). */
  readonly events?: ReadonlyArray<SolveEvent>
  /** Called after every change with the full history and the new view. */
  readonly onChange?: (history: Array<SolveEvent>, view: Array<CellView>) => void
}

export const useSolve = (puzzle: Puzzle, { actor = "me", events, onChange }: SolveOptions = {}) => {
  const clock = useMemo(() => makeClock(actor), [actor])
  const state = useMemo(() => {
    const s = new SolveState(puzzle)
    for (const e of events ?? []) {
      s.apply(e)
      clock.observe(e.stamp)
    }
    return s
    // Loaded once per puzzle; later changes flow through `apply`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle, clock])
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const undo = useRef<Array<UndoEntry>>([])
  const redo = useRef<Array<UndoEntry>>([])
  const [version, setVersion] = useState(0)
  const [selection, setSelection] = useState<ReadonlyArray<CellIndex>>([])
  const [mode, setMode] = useState<InputMode>("digit")
  const [chain, setChain] = useState<Chain>(NO_CHAIN)

  // `version` makes the view recompute after every commit.
  const view = useMemo(() => state.view(), [state, version])

  const apply = useCallback(
    (ops: ReadonlyArray<SolveOp>) => {
      for (const op of ops) state.apply({ stamp: clock.next(), op })
      setVersion((v) => v + 1)
      onChangeRef.current?.(state.history(), state.view())
    },
    [state, clock],
  )

  const commit = useCallback(
    (ops: Array<SolveOp>) => {
      if (ops.length === 0) return
      undo.current.push({ before: state.view(), ops })
      redo.current = []
      apply(ops)
    },
    [state, apply],
  )

  const pressKey = useCallback(
    (key: string) => commit(opsForKey(state.view(), selection, mode, key)),
    [commit, state, selection, mode],
  )
  const pressDelete = useCallback(
    () => commit(opsForDelete(state.view(), selection, mode)),
    [commit, state, selection, mode],
  )

  const pressUndo = useCallback(() => {
    const entry = undo.current.pop()
    if (!entry) return
    const after = state.view()
    apply(inverseOps(entry.before, entry.ops))
    redo.current.push({ before: after, ops: entry.ops })
  }, [state, apply])

  const pressRedo = useCallback(() => {
    const entry = redo.current.pop()
    if (!entry) return
    undo.current.push({ before: state.view(), ops: entry.ops })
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

  /** Long-press a digit key: select every cell that shows it. */
  const selectDigit = useCallback(
    (digit: string) => setSelection(view.flatMap((c, i) => (c.value === digit ? [i] : []))),
    [view],
  )

  return {
    puzzle,
    view,
    selection,
    setSelection,
    mode,
    setMode,
    chain,
    setChainOn,
    setChainNext,
    paintChain,
    swapChain,
    pressKey,
    pressDelete,
    pressUndo,
    pressRedo,
    selectDigit,
  }
}

export type Solve = ReturnType<typeof useSolve>
