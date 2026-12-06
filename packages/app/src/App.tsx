/**
 * App shell: library, solve, story and join screens, plus incoming links.
 *
 * Links: invite links (`<server>/j/<room>?k=…` or `variantsudoku://join?…`)
 * open the join screen; SudokuPad and f-puzzles links open the puzzle
 * (Android offers the app for those links). On web, `?invite=<link>` and
 * `?puzzle=<link>` do the same, for testing.
 */
import { type Invite, loadPuzzle, parseInvite, type Puzzle, type SolveEvent } from "@variant-sudoku/core"
import { Effect } from "effect"
import * as Linking from "expo-linking"
import { StatusBar } from "expo-status-bar"
import { useCallback, useEffect, useState } from "react"
import { Platform, useColorScheme } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { JoinScreen } from "./collab/JoinScreen"
import { LibraryScreen } from "./LibraryScreen"
import { thermalDrift } from "./puzzles/thermalDrift"
import { SettingsSheet } from "./SettingsSheet"
import { useSettings } from "./settings"
import { SolveScreen } from "./SolveScreen"
import { store } from "./storage/store"
import { puzzleId, type SavedPuzzle } from "./storage/types"
import { StoryScreen } from "./StoryScreen"
import { dark, light } from "./theme"

type Route =
  | { readonly _tag: "Library" }
  | { readonly _tag: "Solve"; readonly saved: SavedPuzzle; readonly joinWithMic?: boolean }
  | { readonly _tag: "Story"; readonly saved: SavedPuzzle; readonly back: Route }
  | { readonly _tag: "Join"; readonly invite: Invite }

const fresh = (puzzle: Puzzle): SavedPuzzle => {
  const now = Date.now()
  return { id: puzzleId(puzzle), puzzle, events: [], createdAt: now, updatedAt: now, filled: puzzle.givens.length, solved: false }
}

const fetchText = (url: string) =>
  Effect.tryPromise({
    try: async () => (await fetch(url)).text(),
    catch: (cause) => new Error(String(cause)),
  })

export default function App() {
  const theme = useColorScheme() === "dark" ? dark : light
  const { settings, update } = useSettings()
  const [puzzles, setPuzzles] = useState<Array<SavedPuzzle>>([])
  const [route, setRoute] = useState<Route>({ _tag: "Library" })
  const [settingsOpen, setSettingsOpen] = useState<{ reason?: string } | undefined>()

  const refresh = useCallback(() => {
    void store.list().then(setPuzzles)
  }, [])
  useEffect(refresh, [refresh])

  const openPuzzle = useCallback(async (puzzle: Puzzle) => {
    const id = puzzleId(puzzle)
    const existing = await store.get(id)
    const saved = existing ?? fresh(puzzle)
    if (!existing) await store.put(saved)
    setRoute({ _tag: "Solve", saved })
  }, [])

  const joinRoom = useCallback(async (invite: Invite, puzzle: Puzzle, events: ReadonlyArray<SolveEvent>, withMic: boolean) => {
    const existing = await store.get(puzzleId(puzzle))
    const base = existing ?? fresh(puzzle)
    const known = new Set(base.events.map((e) => `${e.stamp.t}|${e.stamp.actor}`))
    const merged = [...base.events, ...events.filter((e) => !known.has(`${e.stamp.t}|${e.stamp.actor}`))]
    const saved: SavedPuzzle = { ...base, invite, events: merged, updatedAt: Date.now() }
    await store.put(saved)
    setRoute({ _tag: "Solve", saved, joinWithMic: withMic })
  }, [])

  // Incoming links.
  const handleLink = useCallback(
    (url: string | null) => {
      if (!url) return
      let target = url
      if (Platform.OS === "web") {
        const params = new URL(url).searchParams
        target = params.get("invite") ?? params.get("puzzle") ?? ""
        if (!target) return
      }
      const invite = parseInvite(target)
      if (invite) return setRoute({ _tag: "Join", invite })
      if (/sudokupad\.app|f-puzzles\.com|svencodes\.com|crackingthecryptic\.com/.test(target)) {
        void Effect.runPromise(Effect.result(loadPuzzle(target, fetchText))).then((r) => {
          if (r._tag === "Success") void openPuzzle(r.success)
        })
      }
    },
    [openPuzzle],
  )
  useEffect(() => {
    void Linking.getInitialURL().then(handleLink)
    const sub = Linking.addEventListener("url", ({ url }) => handleLink(url))
    return () => sub.remove()
  }, [handleLink])

  const save = useCallback((saved: SavedPuzzle) => {
    void store.put(saved)
  }, [])
  const back = useCallback(() => {
    setRoute({ _tag: "Library" })
    refresh()
  }, [refresh])

  if (!settings) return <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.bg }} />

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.bg }}>
      <StatusBar style={theme === dark ? "light" : "dark"} />
      {route._tag === "Solve" ? (
        <SolveScreen
          key={route.saved.id + (route.saved.invite?.room ?? "")}
          saved={route.saved}
          theme={theme}
          settings={settings}
          {...(route.joinWithMic !== undefined ? { joinWithMic: route.joinWithMic } : {})}
          onSave={save}
          onBack={back}
          onStory={(saved) => setRoute({ _tag: "Story", saved, back: { _tag: "Solve", saved } })}
          onNeedServer={() => setSettingsOpen({ reason: "Set a room server to invite someone." })}
        />
      ) : route._tag === "Story" ? (
        <StoryScreen saved={route.saved} theme={theme} me={settings.actor} onBack={() => setRoute(route.back)} />
      ) : route._tag === "Join" ? (
        <JoinScreen
          theme={theme}
          invite={route.invite}
          actor={settings.actor}
          name={settings.name}
          onName={(name) => update({ name })}
          onJoin={(puzzle, events, withMic) => void joinRoom(route.invite, puzzle, events, withMic)}
          onCancel={back}
        />
      ) : (
        <LibraryScreen
          theme={theme}
          puzzles={puzzles}
          onOpenSaved={(saved) => setRoute({ _tag: "Solve", saved })}
          onOpenNew={(p) => void openPuzzle(p)}
          onOpenDemo={() => void openPuzzle(thermalDrift)}
          onJoin={(invite) => setRoute({ _tag: "Join", invite })}
          onSettings={() => setSettingsOpen({})}
          onStory={(saved) => setRoute({ _tag: "Story", saved, back: { _tag: "Library" } })}
        />
      )}
      {settingsOpen && (
        <SettingsSheet
          theme={theme}
          settings={settings}
          {...(settingsOpen.reason ? { reason: settingsOpen.reason } : {})}
          onSave={update}
          onClose={() => setSettingsOpen(undefined)}
        />
      )}
    </GestureHandlerRootView>
  )
}
