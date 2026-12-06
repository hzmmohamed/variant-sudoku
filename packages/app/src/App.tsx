import type { Puzzle } from "@variant-sudoku/core"
import { StatusBar } from "expo-status-bar"
import { useCallback, useEffect, useState } from "react"
import { useColorScheme } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { LibraryScreen } from "./LibraryScreen"
import { thermalDrift } from "./puzzles/thermalDrift"
import { SolveScreen } from "./SolveScreen"
import { store } from "./storage/store"
import { puzzleId, type SavedPuzzle } from "./storage/types"
import { dark, light } from "./theme"

const fresh = (puzzle: Puzzle): SavedPuzzle => {
  const now = Date.now()
  return { id: puzzleId(puzzle), puzzle, events: [], createdAt: now, updatedAt: now, filled: puzzle.givens.length, solved: false }
}

export default function App() {
  const theme = useColorScheme() === "dark" ? dark : light
  const [puzzles, setPuzzles] = useState<Array<SavedPuzzle>>([])
  const [open, setOpen] = useState<SavedPuzzle | undefined>()

  const refresh = useCallback(() => {
    void store.list().then(setPuzzles)
  }, [])
  useEffect(refresh, [refresh])

  const openPuzzle = useCallback(async (puzzle: Puzzle) => {
    const id = puzzleId(puzzle)
    const existing = await store.get(id)
    const saved = existing ?? fresh(puzzle)
    if (!existing) await store.put(saved)
    setOpen(saved)
  }, [])

  const save = useCallback((saved: SavedPuzzle) => {
    void store.put(saved)
  }, [])

  const back = useCallback(() => {
    setOpen(undefined)
    refresh()
  }, [refresh])

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.bg }}>
      <StatusBar style={theme === dark ? "light" : "dark"} />
      {open ? (
        <SolveScreen key={open.id} saved={open} theme={theme} onSave={save} onBack={back} />
      ) : (
        <LibraryScreen
          theme={theme}
          puzzles={puzzles}
          onOpenSaved={setOpen}
          onOpenNew={(p) => void openPuzzle(p)}
          onOpenDemo={() => void openPuzzle(thermalDrift)}
        />
      )}
    </GestureHandlerRootView>
  )
}
