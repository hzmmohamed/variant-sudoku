/**
 * A shared board for a puzzle you already have (design/share/decision.md, 2A):
 * both boards side by side, "Open as a new copy" first, and "Replace mine"
 * with the app's tap-again pattern instead of a dialog.
 */
import { makeClock, type Progress, progressEvents, SolveState } from "@variant-sudoku/core"
import { useEffect, useMemo, useRef, useState } from "react"
import { Text, useWindowDimensions, View } from "react-native"
import { Board } from "../Board"
import type { SavedPuzzle } from "../storage/types"
import { font, type Theme } from "../theme"
import { Sheet } from "../ui/Sheet"
import { Button } from "../ui/kit"

export interface Incoming {
  readonly mine: SavedPuzzle
  readonly progress: Progress
}

const clock = (ms: number) => {
  const t = Math.floor(ms / 1000)
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`
}

export function ReceiveSheet({
  incoming,
  theme,
  onNewCopy,
  onReplace,
  onClose,
}: {
  incoming: Incoming | undefined
  theme: Theme
  onNewCopy: () => void
  onReplace: () => void
  onClose: () => void
}) {
  const { width } = useWindowDimensions()
  const [armed, setArmed] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => timer.current && clearTimeout(timer.current), [])
  useEffect(() => setArmed(false), [incoming])

  const boards = useMemo(() => {
    if (!incoming) return undefined
    const { puzzle } = incoming.mine
    const mine = new SolveState(puzzle)
    for (const e of incoming.mine.events) mine.apply(e)
    const theirs = new SolveState(puzzle)
    for (const e of progressEvents(incoming.progress, makeClock("preview"))) theirs.apply(e)
    const toFill = puzzle.rows * puzzle.cols - puzzle.givens.length
    const placed = (s: SolveState) => s.view().filter((c) => !c.given && c.value !== null).length
    return {
      mine: { view: mine.view(), pen: mine.penStrokes(), sub: `${placed(mine)} of ${toFill}${incoming.mine.elapsedMs ? ` · ${clock(incoming.mine.elapsedMs)}` : ""}` },
      theirs: { view: theirs.view(), pen: theirs.penStrokes(), sub: `${placed(theirs)} of ${toFill}${incoming.progress.elapsedMs ? ` · ${clock(incoming.progress.elapsedMs)}` : ""}` },
    }
  }, [incoming])

  const size = Math.floor((Math.min(width, 480) - 32 - 12) / 2)
  const title = incoming?.mine.puzzle.meta.title ?? "this puzzle"

  const replace = () => {
    if (!armed) {
      setArmed(true)
      timer.current = setTimeout(() => setArmed(false), 3000)
      return
    }
    setArmed(false)
    onReplace()
  }

  return (
    <Sheet
      open={incoming !== undefined}
      onClose={onClose}
      theme={theme}
      title={`You already have ${title}`}
      footer={
        <View style={{ gap: 8 }}>
          <Button theme={theme} label="Open as a new copy" onPress={onNewCopy} />
          <Button
            theme={theme}
            kind={armed ? "danger" : "secondary"}
            label={armed ? "Tap again: your board is replaced" : "Replace mine"}
            onPress={replace}
            style={armed ? { borderWidth: 1, borderColor: theme.danger } : undefined}
          />
        </View>
      }
    >
      {incoming && boards && (
        <View style={{ flexDirection: "row", gap: 12 }}>
          {(
            [
              ["Yours", boards.mine],
              ["From the link", boards.theirs],
            ] as const
          ).map(([who, b]) => (
            <View key={who} style={{ width: size }} accessible accessibilityLabel={`${who}: ${b.sub}`}>
              <Board puzzle={incoming.mine.puzzle} view={b.view} pen={b.pen} theme={theme} size={size} />
              <Text style={{ ...font.body, fontWeight: "600", color: theme.ink, marginTop: 6 }}>{who}</Text>
              <Text style={{ ...font.footnote, color: theme.ink2 }}>{b.sub}</Text>
            </View>
          ))}
        </View>
      )}
    </Sheet>
  )
}
