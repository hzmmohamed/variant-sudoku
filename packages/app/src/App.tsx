/**
 * App shell: library, solve, story and join screens; app-level sheets
 * (settings, feedback, find puzzles); incoming links.
 *
 * Links: invite links (`<server>/j/<room>?k=…` or `cellmates://join?…`)
 * open the join screen; SudokuPad and f-puzzles links open the puzzle, from
 * a tap (Android offers the app for those links) or the share sheet. Share
 * links (`<server>/s#…`, `/s/<id>`, `cellmates://open?d=…`) and share files
 * open the puzzle, with the sender's board as your own copy (design/share).
 * On web, `?invite=<link>`, `?puzzle=<link>` and `?share=<link>` do the same.
 *
 * design/progress-trust: leaving a puzzle flies its board into its library
 * card and opening a card flies it back out (2A); the app reopens on the
 * puzzle that was open when it closed (4).
 */
import {
  hasProgress,
  type Invite,
  loadPuzzle,
  makeClock,
  type Opened,
  parseInvite,
  type Progress,
  progressEvents,
  progressFromView,
  type Puzzle,
  randomId,
  type SolveEvent,
  SolveState,
} from "@variant-sudoku/core"
import { Effect } from "effect"
import * as Linking from "expo-linking"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import { useCallback, useEffect, useRef, useState } from "react"
import { Platform, useColorScheme, View } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated"
import { SafeAreaProvider } from "react-native-safe-area-context"
import { JoinScreen } from "./collab/JoinScreen"
import { baseContext, flushFeedback } from "./feedback"
import { type BoardRect, Flight, FLIGHT_MS } from "./library/Flight"
import { LibraryScreen } from "./LibraryScreen"
import { fetchPuzzleText } from "./puzzleFetch"
import { IntroScreen } from "./onboarding/IntroScreen"
import { thermalDrift } from "./puzzles/thermalDrift"
import { useSettings } from "./settings"
import { FeedbackSheet } from "./sheets/FeedbackSheet"
import { FindPuzzlesSheet } from "./sheets/FindPuzzlesSheet"
import { type Incoming, ReceiveSheet } from "./sheets/ReceiveSheet"
import { SettingsSheet } from "./sheets/SettingsSheet"
import { isShareLink, openShareFile, openShareLink } from "./share/links"
import { SolveScreen } from "./SolveScreen"
import { store } from "./storage/store"
import { puzzleId, type SavedPuzzle } from "./storage/types"
import { StoryScreen, type StoryTab } from "./StoryScreen"
import { paletteById } from "./theme"
import { fadeIn } from "./ui/motion"
import { SnackbarProvider, useSnackbar } from "./ui/Snackbar"
import { useIncomingLinks } from "./useIncomingLinks"

// The native splash (icon on paper) stays up until settings have loaded,
// so there is no blank frame between it and the first screen.
void SplashScreen.preventAutoHideAsync().catch(() => undefined)

type Route =
  | { readonly _tag: "Library" }
  | { readonly _tag: "Solve"; readonly saved: SavedPuzzle }
  | { readonly _tag: "Story"; readonly saved: SavedPuzzle; readonly back: Route; readonly tab?: StoryTab }
  | { readonly _tag: "Join"; readonly invite: Invite }

/** A board flying between the solve screen and its library thumbnail. */
interface FlightState {
  readonly saved: SavedPuzzle
  /** "out": board → card (leaving); "in": card → board (opening). */
  readonly dir: "out" | "in"
  readonly from: BoardRect
  readonly to?: BoardRect
}

const fresh = (puzzle: Puzzle): SavedPuzzle => {
  const now = Date.now()
  return { id: puzzleId(puzzle), puzzle, events: [], createdAt: now, updatedAt: now, filled: puzzle.givens.length, solved: false }
}

/** `base` with a shared board on it instead of its own, stamped by this device's clock. */
const withProgress = (base: SavedPuzzle, progress: Progress, actor: string): SavedPuzzle => {
  const events = progressEvents(progress, makeClock(actor))
  const state = new SolveState(base.puzzle)
  for (const e of events) state.apply(e)
  const { invite: _invite, ...rest } = base
  return {
    ...rest,
    events,
    filled: state.view().filter((c) => c.value !== null).length,
    solved: false,
    elapsedMs: progress.elapsedMs ?? 0,
    updatedAt: Date.now(),
  }
}

const reason = (e: unknown) => (e !== null && typeof e === "object" && "reason" in e && typeof e.reason === "string" ? e.reason : undefined)
/** Core's reasons are for logs unless written for people ("That link…", "The progress…"). */
const shareFailure = (e: unknown) => {
  const r = reason(e)
  if (r && /^(That|The) /.test(r)) return r
  return r ? "That link didn't open a board. Ask for a fresh one." : "That share couldn't be opened. Check your connection and try again."
}

export default function App() {
  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SnackbarProvider>
          <Shell />
        </SnackbarProvider>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  )
}

function Shell() {
  const { settings, update } = useSettings()
  const system = useColorScheme()
  const appearance = settings?.appearance ?? "system"
  const theme = paletteById(settings?.palette)[appearance === "system" ? (system === "dark" ? "dark" : "light") : appearance]
  const snack = useSnackbar()
  const [puzzles, setPuzzles] = useState<Array<SavedPuzzle>>([])
  const [route, setRoute] = useState<Route>({ _tag: "Library" })
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const reduced = useReducedMotion()
  const [flight, setFlight] = useState<FlightState | undefined>()
  // The solve screen stays hidden while a board flies onto it, then fades in.
  const solveShown = useSharedValue(1)
  const solveStyle = useAnimatedStyle(() => ({ opacity: solveShown.value }))
  // The latest save of the open puzzle (its events are what the flying board shows).
  const latest = useRef<SavedPuzzle | undefined>(undefined)
  const [incoming, setIncoming] = useState<Incoming | undefined>()

  const refresh = useCallback(() => {
    void store.list().then(setPuzzles)
  }, [])
  useEffect(refresh, [refresh])

  // Feedback that couldn't be sent earlier goes out on start.
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  useEffect(() => {
    if (!settings?.server || !settings.pendingFeedback?.length) return
    void flushFeedback(settings.server, settings.pendingFeedback).then((left) => update({ pendingFeedback: left }))
    // once per start / server change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.server])
  const queueFeedback = useCallback(
    (body: string) => update({ pendingFeedback: [...(settingsRef.current?.pendingFeedback ?? []), body].slice(-20) }),
    [update],
  )

  const openPuzzle = useCallback(async (puzzle: Puzzle) => {
    const id = puzzleId(puzzle)
    const existing = await store.get(id)
    const saved = existing ?? fresh(puzzle)
    if (!existing) await store.put(saved)
    setRoute({ _tag: "Solve", saved })
  }, [])

  const openSaved = useCallback(
    (saved: SavedPuzzle, from?: BoardRect) => {
      if (from && !reduced) {
        solveShown.value = 0
        setFlight({ saved, dir: "in", from })
      }
      setRoute({ _tag: "Solve", saved })
    },
    [reduced, solveShown],
  )

  const joinRoom = useCallback(async (invite: Invite, puzzle: Puzzle, events: ReadonlyArray<SolveEvent>) => {
    const existing = await store.get(puzzleId(puzzle))
    const base = existing ?? fresh(puzzle)
    const known = new Set(base.events.map((e) => `${e.stamp.t}|${e.stamp.actor}`))
    const merged = [...base.events, ...events.filter((e) => !known.has(`${e.stamp.t}|${e.stamp.actor}`))]
    const saved: SavedPuzzle = { ...base, invite, events: merged, updatedAt: Date.now() }
    await store.put(saved)
    // Arriving through an invite skips the cards; the tips still come on this board.
    update({ introSeen: true })
    setRoute({ _tag: "Solve", saved })
  }, [update])

  // A share opened from a link or file (design/share, decision 2A).
  const receive = useCallback(
    async (opened: Opened) => {
      const { puzzle, progress } = opened
      if (progress === undefined) return openPuzzle(puzzle)
      const actor = settingsRef.current?.actor ?? "me"
      const existing = await store.get(puzzleId(puzzle))
      const asNew = async (base: SavedPuzzle) => {
        const saved = withProgress({ ...base, id: `${base.id}-${randomId(4)}`, label: "from a link", createdAt: Date.now() }, progress, actor)
        await store.put(saved)
        setRoute({ _tag: "Solve", saved })
      }
      if (!existing) {
        const saved = withProgress(fresh(puzzle), progress, actor)
        await store.put(saved)
        return setRoute({ _tag: "Solve", saved })
      }
      // A board in a live room is never replaced.
      if (existing.invite) {
        snack.show({ text: "Opened as a new copy: yours is in a live room." })
        return asNew(existing)
      }
      const mine = new SolveState(existing.puzzle)
      for (const e of existing.events) mine.apply(e)
      // Nothing on your board yet: nothing to lose, so no question.
      if (!hasProgress(progressFromView(mine.view(), mine.penStrokes()))) {
        const saved = withProgress(existing, progress, actor)
        await store.put(saved)
        return setRoute({ _tag: "Solve", saved })
      }
      setIncoming({ mine: existing, progress })
    },
    [openPuzzle, snack],
  )
  const receiveNewCopy = useCallback(async () => {
    if (!incoming) return
    setIncoming(undefined)
    const saved = withProgress(
      { ...incoming.mine, id: `${incoming.mine.id}-${randomId(4)}`, label: "from a link", createdAt: Date.now() },
      incoming.progress,
      settingsRef.current?.actor ?? "me",
    )
    await store.put(saved)
    setRoute({ _tag: "Solve", saved })
  }, [incoming])
  const receiveReplace = useCallback(async () => {
    if (!incoming) return
    setIncoming(undefined)
    const saved = withProgress(incoming.mine, incoming.progress, settingsRef.current?.actor ?? "me")
    await store.put(saved)
    setRoute({ _tag: "Solve", saved })
  }, [incoming])
  const failedShare = useCallback(
    (e: unknown) => snack.show({ text: shareFailure(e) }),
    [snack],
  )

  const handleLink = useCallback(
    (url: string | null) => {
      if (!url) return
      let target = url
      if (Platform.OS === "web") {
        const params = new URL(url).searchParams
        target = params.get("invite") ?? params.get("puzzle") ?? params.get("share") ?? ""
        if (!target) return
      }
      const invite = parseInvite(target)
      if (invite) return setRoute({ _tag: "Join", invite })
      if (isShareLink(target)) {
        void openShareLink(target).then(receive, failedShare)
        return
      }
      if (/sudokupad\.app|f-puzzles\.com|svencodes\.com|crackingthecryptic\.com/.test(target)) {
        void Effect.runPromise(Effect.result(loadPuzzle(target, fetchPuzzleText))).then((r) => {
          if (r._tag === "Success") void openPuzzle(r.success)
          else {
            const e = r.failure
            snack.show({ text: "_tag" in e && e._tag === "ImportError" ? "That link doesn't hold a puzzle we can read." : e.message })
          }
        })
      }
    },
    [openPuzzle, snack, receive, failedShare],
  )
  const handleFile = useCallback((text: string) => void openShareFile(text).then(receive, failedShare), [receive, failedShare])
  // The launch link is handled once; later links arrive as "url" events.
  const handleLinkRef = useRef(handleLink)
  handleLinkRef.current = handleLink
  useEffect(() => {
    void Linking.getInitialURL().then((url) => handleLinkRef.current(url))
    const sub = Linking.addEventListener("url", ({ url }) => handleLinkRef.current(url))
    return () => sub.remove()
  }, [])
  useIncomingLinks(handleLink, handleFile)

  const save = useCallback((saved: SavedPuzzle) => {
    latest.current = saved
    void store.put(saved)
  }, [])
  const back = useCallback(
    (board?: BoardRect) => {
      const saved = latest.current
      if (saved) {
        // Show the puzzle as just left at once (it becomes the Continue card), then reload.
        setPuzzles((ps) => [saved, ...ps.filter((p) => p.id !== saved.id)].sort((a, b) => b.updatedAt - a.updatedAt))
        if (board && !reduced) setFlight({ saved, dir: "out", from: board })
      }
      setRoute({ _tag: "Library" })
      refresh()
    },
    [refresh, reduced],
  )
  // A flight whose target never reports (scrolled away, removed) just ends.
  useEffect(() => {
    if (!flight || flight.to) return
    const t = setTimeout(() => {
      solveShown.value = withTiming(1, { duration: 120 })
      setFlight(undefined)
    }, 600)
    return () => clearTimeout(t)
  }, [flight, solveShown])
  const landed = useCallback(() => {
    if (flight?.dir === "in") {
      solveShown.value = withTiming(1, { duration: 140 })
      setTimeout(() => setFlight(undefined), 140)
    } else setFlight(undefined)
  }, [flight, solveShown])
  const flyTo = useCallback((dir: FlightState["dir"], id: string) => (to: BoardRect) => setFlight((f) => (f && f.dir === dir && !f.to && f.saved.id === id ? { ...f, to } : f)), [])

  // Reopen on the puzzle that was open when the app closed (decision 4), once.
  const restored = useRef(false)
  useEffect(() => {
    if (!settings || restored.current) return
    restored.current = true
    const id = settings.openPuzzle
    if (!id || !settings.introSeen) return
    void store.get(id).then((saved) => {
      if (saved) setRoute((r) => (r._tag === "Library" ? { _tag: "Solve", saved } : r))
    })
  }, [settings])
  // Remember which puzzle is open; the library and join screens clear it.
  const openId = route._tag === "Solve" ? route.saved.id : route._tag === "Story" ? settings?.openPuzzle : undefined
  useEffect(() => {
    if (settings && restored.current && openId !== settings.openPuzzle) update({ openPuzzle: openId })
  }, [openId, settings, update])

  useEffect(() => {
    if (settings) void SplashScreen.hideAsync().catch(() => undefined)
  }, [settings])

  if (!settings) return <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.bg }} />

  return (
    <>
      <StatusBar style={theme.scheme === "dark" ? "light" : "dark"} />
      {route._tag === "Library" && !settings.introSeen ? (
        <IntroScreen theme={theme} demo={thermalDrift} onDone={() => update({ introSeen: true })} />
      ) : route._tag === "Solve" ? (
        // Paper behind the solve screen while a board flies onto it.
        <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Animated.View style={[{ flex: 1 }, solveStyle]}>
        <SolveScreen
          key={route.saved.id + (route.saved.invite?.room ?? "")}
          saved={route.saved}
          theme={theme}
          settings={settings}
          onSave={save}
          onBack={back}
          onStory={(saved, tab) => setRoute({ _tag: "Story", saved, back: { _tag: "Solve", saved }, ...(tab ? { tab } : {}) })}
          onShareRoutes={(shareRoutes) => update({ shareRoutes })}
          onOpenSettings={() => setSettingsOpen(true)}
          onName={(name) => update({ name })}
          queueFeedback={queueFeedback}
          onTipsSeen={() => update({ tipsSeen: true })}
          onBoardLayout={flight?.dir === "in" && !flight.to ? flyTo("in", route.saved.id) : undefined}
          onPairs={(pairs) => update({ pairs })}
          onShowClock={(showClock) => update({ showClock })}
        />
        </Animated.View>
        </View>
      ) : route._tag === "Story" ? (
        <StoryScreen
          saved={route.saved}
          theme={theme}
          me={settings.actor}
          server={settings.server}
          {...(route.tab ? { tab: route.tab } : {})}
          onSaved={(saved) => {
            save(saved)
            // going back to the solve screen should not offer the route again
            setRoute({ ...route, saved, back: route.back._tag === "Solve" ? { _tag: "Solve", saved } : route.back })
          }}
          onBack={() => setRoute(route.back)}
        />
      ) : route._tag === "Join" ? (
        <JoinScreen
          theme={theme}
          invite={route.invite}
          actor={settings.actor}
          name={settings.name}
          onName={(name) => update({ name })}
          onJoin={(puzzle, events) => void joinRoom(route.invite, puzzle, events)}
          onCancel={back}
        />
      ) : (
        <Animated.View style={{ flex: 1 }} {...(flight?.dir === "out" ? { entering: fadeIn(reduced, FLIGHT_MS) } : {})}>
        <LibraryScreen
          theme={theme}
          puzzles={puzzles}
          demo={thermalDrift}
          onOpenSaved={openSaved}
          onOpenNew={(p) => void openPuzzle(p)}
          onJoin={(invite) => setRoute({ _tag: "Join", invite })}
          onStory={(saved) => setRoute({ _tag: "Story", saved, back: { _tag: "Library" } })}
          onStartOver={(saved) => {
            const now = Date.now()
            void store.put({ ...saved, events: [], filled: saved.puzzle.givens.length, solved: false, elapsedMs: 0, updatedAt: now }).then(refresh)
          }}
          onRemove={(saved) => void store.remove(saved.id).then(refresh)}
          onFindPuzzles={() => setFindOpen(true)}
          onFeedback={() => setFeedbackOpen(true)}
          onSettings={() => setSettingsOpen(true)}
          flyingTo={flight?.dir === "out" ? flight.saved.id : undefined}
          {...(flight?.dir === "out" ? { onLanding: flyTo("out", flight.saved.id) } : {})}
        />
        </Animated.View>
      )}
      {flight && <Flight key={flight.dir + flight.saved.id} saved={flight.saved} theme={theme} from={flight.from} to={flight.to} onLanded={landed} />}
      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        settings={settings}
        onSave={update}
        onReplayGuide={() => {
          setSettingsOpen(false)
          update({ introSeen: false, tipsSeen: false })
          setRoute({ _tag: "Library" })
        }}
        onFeedback={() => {
          setSettingsOpen(false)
          setTimeout(() => setFeedbackOpen(true), 180)
        }}
      />
      <FeedbackSheet
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        theme={theme}
        server={settings.server}
        context={() => baseContext(route._tag === "Library" ? "library" : route._tag.toLowerCase())}
        queue={queueFeedback}
      />
      <FindPuzzlesSheet open={findOpen} onClose={() => setFindOpen(false)} theme={theme} />
      <ReceiveSheet
        incoming={incoming}
        theme={theme}
        onNewCopy={() => void receiveNewCopy()}
        onReplace={() => void receiveReplace()}
        onClose={() => setIncoming(undefined)}
      />
    </>
  )
}
