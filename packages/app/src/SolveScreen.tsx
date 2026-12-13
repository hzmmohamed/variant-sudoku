/**
 * The solving screen (design/ux-audit items 2–5, 7–9).
 *
 * Layout (design/solve-layout): top bar (‹ · title · Invite | call pill ·
 * timer chip · ⋯), the board, then the tools bottom-anchored in the thumb
 * zone: mode bar + fixed-height pad (or Resume, or the Solved panel), with
 * the snackbar floating just above them. The board is sized first, from the
 * smallest tools; the keys grow into what's left. Nothing ever moves or
 * resizes the board; only pause replaces it.
 *
 * - Rules (1A): on a phone the title block is the button ("Rules › · by
 *   setter"); they open in a sheet over the tools, never the board. Side by
 *   side (landscape, >= 700 wide) they stay beside the board (4: yes);
 *   portrait tablets and foldables stack like phones (design/tablet-tools).
 *
 * - Clock (solve/ClockChip, design/quiet-clock): quiet minutes, or an icon
 *   that peeks when hidden; tap pauses. Paused, the board is replaced by a blank cover.
 *   Auto-pause when the app leaves the foreground (resumes by itself if back
 *   within 5 s) and after 5 quiet minutes (setting). In a room the clock is
 *   the room's (solve/useTimer.ts): a pause pauses everyone and says who, and
 *   the auto-pauses happen only when nobody is active
 *   (design/shared-timer/decision.md).
 * - First open: the rules open over the tools with "Start solving"; the
 *   clock starts when they close or the board is first touched.
 * - Solved: input locks, an ink ring crosses the board, the pad gives way to
 *   the Solved panel. The story is reachable only after solving.
 * - Together: edits sync through the room server, the partner's selection is
 *   a dashed outline, a two-finger tap pings a cell, their digits flash (4A), and a
 *   P2P call runs alongside.
 * - Scattered selection (design/multi-select): the Add aid beside the bulb
 *   makes touches extend the selection; Back (Android), the top bar's ‹ (iOS)
 *   and Esc (web) clear a selection of two or more cells, or Add, before
 *   they leave. Ctrl/Cmd and Shift extend on the web (Board).
 */
import { backClearsSelection, type CellIndex, checkMistakes, type Feedback, houses, type Invite, isSolved, type SharedHint, markSubsets, newInvite, ROOM_ACTOR, type SolveOp, solveArc, type TimerEvent, unitLabel } from "@variant-sudoku/core"
import * as Haptics from "expo-haptics"
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AppState, BackHandler, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import type { HostInstance } from "react-native"
import Animated, { Easing, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Board } from "./Board"
import { useCall } from "./call/useCall"
import { CallPill, CallSheet, VideoTile } from "./collab/CallControls"
import { baseContext } from "./feedback"
import { useRoom } from "./room/useRoom"
import type { CardData } from "./share/ShareCard"
import { ExplainerSheet } from "./hint/ExplainerSheet"
import { HintPanel } from "./hint/HintPanel"
import { useHint } from "./hint/useHint"
import { useStuckGlow } from "./hint/useStuckGlow"
import { FeedbackSheet } from "./sheets/FeedbackSheet"
import { InviteSheet } from "./sheets/InviteSheet"
import { type Rect, Tips } from "./onboarding/Tips"
import type { BoardRect } from "./library/Flight"
import { MenuSheet } from "./sheets/MenuSheet"
import { mineOf, pathsServer, postRoute } from "./paths/routes"
import { RouteSheet } from "./paths/RouteSheet"
import { ShareSheet } from "./sheets/ShareSheet"
import { ClockChip } from "./solve/ClockChip"
import { PauseCover } from "./solve/PauseCover"
import { SolvedPanel } from "./solve/SolvedPanel"
import type { SavedPuzzle, Settings } from "./storage/types"
import { font, radius, space, type Theme } from "./theme"
import { CAPTION_ROOM, padHeight, Tools } from "./Tools"
import { Sheet, SheetFloor } from "./ui/Sheet"
import { SnackbarSlot, useSnackbar } from "./ui/Snackbar"
import { COL_GAP, solveLayout, TOP_BAR } from "./ui/solveLayout"
import { Icon } from "./ui/Icon"
import { useEscape } from "./ui/keys"
import { fadeIn, fadeOut } from "./ui/motion"
import { Button, IconButton } from "./ui/kit"
import { useScreenshot } from "./useScreenshot"
import { useTimer } from "./solve/useTimer"
import { useSolve } from "./useSolve"

interface Props {
  readonly saved: SavedPuzzle
  readonly theme: Theme
  readonly settings: Settings
  readonly onSave: (saved: SavedPuzzle) => void
  /** Leave for the library; `board` is where the board was, in window coordinates, for the flight into its card. */
  readonly onBack: (board?: BoardRect) => void
  /** Where the board sits, in window coordinates, once laid out (a board flying in from the library lands there). */
  readonly onBoardLayout?: ((board: BoardRect) => void) | undefined
  readonly onStory: (saved: SavedPuzzle, tab?: "solve" | "routes") => void
  /** "Always add my routes" from the solved moment's sheet. */
  readonly onShareRoutes: (on: boolean) => void
  readonly onOpenSettings: () => void
  readonly onName: (name: string) => void
  readonly queueFeedback: (body: string) => void
  /** The first-puzzle tips were shown (or skipped). */
  readonly onTipsSeen: () => void
  /** Turn the pairs-and-triples lens on or off (a device setting). */
  readonly onPairs: (on: boolean) => void
  /** Show or hide the running clock (a device setting; pausing and the solved time still show it). */
  readonly onShowClock: (on: boolean) => void
}

const PING_MS = 2000
const IDLE_MS = 5 * 60_000
/** The docked rules sheet's top sits this far above the tools' 8 px bottom padding, i.e. 12 over the tools. */
const RULES_OVER = 20

type SheetName = "invite" | "call" | "menu" | "feedback" | "share" | "route" | undefined

export function SolveScreen(props: Props) {
  const { saved: initial, theme, settings, onSave, onBack: leaveTo, onBoardLayout, onStory, onShareRoutes, onOpenSettings, onName, queueFeedback, onTipsSeen, onPairs, onShowClock } = props
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  // Board and tools side by side only on landscape-ish screens >= 700 wide (design/tablet-tools 2A);
  // portrait tablets and foldables take the phone's column, rules sheet and title button.
  const layout = solveLayout({ width, height, insetTop: insets.top, insetBottom: insets.bottom })
  const { side, boardSize, keyH, modeH, toolsH, boardTop, gapUnderBoard } = layout
  // Small phones: the header sheds labels so the puzzle's name keeps >= 120 pt.
  const compact = !side && width < 380
  const s = styles(theme)
  const snack = useSnackbar()
  const reduced = useReducedMotion()
  const savedRef = useRef(initial)
  const [invite, setInvite] = useState<Invite | undefined>(initial.invite)
  const [sheet, setSheet] = useState<SheetName>()

  // --- clock and pause ------------------------------------------------------
  const roomRef = useRef<ReturnType<typeof useRoom> | undefined>(undefined)
  const [solved, setSolved] = useState(initial.solved)
  const solvedRef = useRef(initial.solved)
  solvedRef.current = solved
  const lastTouch = useRef(Date.now())
  const timerNotice = useRef<(e: TimerEvent) => void>(() => undefined)
  const timer = useTimer({
    actor: settings.actor,
    initialElapsed: initial.elapsedMs ?? 0,
    started: (initial.elapsedMs ?? 0) > 0 || !!initial.rulesSeen || initial.events.length > 0,
    solved: initial.solved,
    send: (id, op) => roomRef.current?.sendTimer(id, op) ?? false,
    sendActive: (active, reason) => void roomRef.current?.sendActive(active, reason),
    onRemote: (e) => timerNotice.current(e),
  })
  const started = timer.state.started
  const paused = started && !timer.state.running && !solved
  const elapsed = timer.elapsed

  useEffect(() => {
    const tick = setInterval(() => {
      if (settings.idlePause && timer.isActive() && Date.now() - lastTouch.current > IDLE_MS) timer.setActive(false, "idle")
    }, 1000)
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") {
        lastTouch.current = Date.now()
        timer.setActive(true)
      } else {
        timer.setActive(false, "away")
        persist({})
      }
    })
    return () => {
      clearInterval(tick)
      sub.remove()
    }
    // persist and timer's callbacks are stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.idlePause])

  // Solved stops the clock (for everyone, in a room).
  useEffect(() => {
    if (solved && timer.state.running) timer.request({ _tag: "Pause", reason: "solved" })
  }, [solved, timer.state.running, timer.request])

  const persist = useCallback(
    (patch: Partial<SavedPuzzle>) => {
      savedRef.current = { ...savedRef.current, ...patch, elapsedMs: timer.elapsedNow(), updatedAt: Date.now() }
      onSave(savedRef.current)
    },
    [onSave, timer.elapsedNow],
  )
  useEffect(() => () => persist({}), [persist])

  // --- solve state, room, call ------------------------------------------------
  const [justSolved, setJustSolved] = useState(false)
  const lastPlaced = useRef<CellIndex>(0)
  const solve = useSolve(initial.puzzle, {
    actor: settings.actor,
    events: initial.events,
    onChange: (events, view) => {
      const now = isSolved(view, initial.puzzle.meta.solution)
      persist({ events, filled: view.filter((c) => c.value !== null).length, ...(now ? { solved: true } : {}) })
      const last = [...events].reverse().find((e) => e.op._tag === "SetValue" && e.op.digit !== null)
      if (last) lastPlaced.current = last.op.cells[0] ?? 0
      if (now && !solvedRef.current) {
        solvedRef.current = true
        setSolved(true)
        setJustSolved(true)
      } else if (!now && view.every((c) => c.value !== null) && !solvedRef.current) {
        if (initial.puzzle.meta.solution) snack.show({ text: "Something isn't right yet." })
        else
          snack.show({
            text: "Board full. This puzzle has no answer to check against.",
            sticky: true,
            action: {
              label: "Mark as solved",
              onPress: () => {
                persist({ solved: true })
                setSolved(true)
                setJustSolved(true)
              },
            },
          })
      }
    },
    onEvents: (events) => roomRef.current?.sendEvents(events),
  })

  const [partnerSelection, setPartnerSelection] = useState<ReadonlyArray<CellIndex>>([])
  const [pings, setPings] = useState<ReadonlyArray<CellIndex>>([])
  const showPing = useCallback((cell: CellIndex) => {
    setPings((p) => [...p.filter((c) => c !== cell), cell])
    setTimeout(() => setPings((p) => p.filter((c) => c !== cell)), PING_MS)
  }, [])

  const arrivedTo = useRef<Set<string>>(new Set())
  const callSignal = useRef<(from: string, data: unknown) => void>(() => undefined)
  const hintRemote = useRef<(actor: string, hint: SharedHint | null) => void>(() => undefined)
  const callLive = useRef(false)
  const room = useRoom({
    invite,
    actor: settings.actor,
    name: settings.name || "Someone",
    puzzle: initial.puzzle,
    history: solve.history,
    timer: timer.seed,
    active: timer.isActive,
    onWelcome: (_puzzle, events, peers, clock, now) => {
      // Whoever was already here when we arrived: we joined them, not the other way round.
      arrivedTo.current = new Set(peers.filter((p) => !prevPeers.current.has(p.actor)).map((p) => p.actor))
      solve.applyRemote(events, { flashDigits: false })
      timer.welcome(clock, now)
    },
    onTimer: timer.remote,
    onEvents: (events) => solve.applyRemote(events),
    onPresence: (_actor, selection, ping) => {
      setPartnerSelection(selection)
      if (ping !== null) showPing(ping)
    },
    onSignal: (from, data) => callSignal.current(from, data),
    onHint: (actor, h) => hintRemote.current(actor, h),
    // Backgrounding mid-call keeps the room (the call needs its signalling).
    stayInBackground: () => callLive.current,
  })
  roomRef.current = room
  const peer = room.peers[0]
  const nameOf = (actor: string) => room.peers.find((p) => p.actor === actor)?.name || savedRef.current.partnerNames?.[actor] || "Your partner"
  // --- hints (design/hints 8B 9A 10A): shared with the room; the panel is this device's ----------
  const [explain, setExplain] = useState<string | undefined>()
  const hint = useHint({
    puzzle: initial.puzzle,
    view: solve.view,
    me: settings.actor,
    send: (h) => void room.sendHint(h),
    applyOps: solve.applyOps,
    nameOf,
    onPartnerAsked: (name, cell) => snack.show({ text: `${name} asked ${cell ? "which cell is next" : "for a hint"} · tap the bulb to follow` }),
    onApplied: (text) => snack.show({ text, action: { label: "Undo", onPress: solve.pressUndo } }),
  })
  hintRemote.current = hint.remote
  const stuck = useStuckGlow({
    puzzle: initial.puzzle,
    view: solve.view,
    history: solve.history,
    active: (settings.stuckGlow ?? true) && started && !paused && !solved,
  })
  const selectCells = useCallback(
    (cells: Array<CellIndex>, touched?: CellIndex) => {
      // a touch on a hint spot opens it while the panel is up, whatever the selection mode
      if (touched !== undefined && hint.tapCell(touched)) return
      solve.setSelection(cells)
    },
    [hint.tapCell, solve.setSelection],
  )
  // Someone else resumed the room's clock (their pause shows on the cover).
  timerNotice.current = (e) => {
    if (e.actor !== ROOM_ACTOR && e.op._tag === "Run") snack.show({ text: `${nameOf(e.actor)} resumed.` })
  }
  const pausedBy = timer.state.pausedBy
  const pauseNotice = !paused || !pausedBy
    ? undefined
    : pausedBy.actor === ROOM_ACTOR
      ? pausedBy.reason === "idle"
        ? "Paused after 5 quiet minutes."
        : timer.shared
          ? "Paused while everyone was away."
          : undefined
      : timer.shared && pausedBy.actor !== settings.actor
        ? `${nameOf(pausedBy.actor)} paused.`
        : undefined

  // Partner joined / stepped away / came back / left. (A brief "reconnecting" only dims their avatar.)
  const prevPeers = useRef<ReadonlyMap<string, string>>(new Map())
  useEffect(() => {
    const now = new Map(room.peers.map((p) => [p.actor, p.status]))
    // Someone new sees the room's hint too.
    if (hint.hint && room.peers.some((p) => !prevPeers.current.has(p.actor))) room.sendHint(hint.hint)
    for (const p of room.peers) {
      const was = prevPeers.current.get(p.actor)
      const who = p.name || "Your partner"
      if (was === undefined) {
        const joinedThem = arrivedTo.current.delete(p.actor)
        snack.show({ text: p.status === "away" ? `${who} is in the room, but stepped away.` : joinedThem ? `You're in ${who}'s room.` : `${who} joined.`, avatar: who })
      }
      else if (p.status === "away" && was !== "away") snack.show({ text: `${who} stepped away.` })
      else if (p.status === "here" && was === "away") snack.show({ text: `${who} is back.` })
    }
    // Leaving ourselves empties the list too; leaveRoom says so instead.
    if (invite)
      for (const a of prevPeers.current.keys())
        if (!now.has(a)) {
          const who = savedRef.current.partnerNames?.[a] ?? "Your partner"
          snack.show({ text: room.peers.length === 0 ? `${who} left — you're solving on your own now.` : `${who} left.` })
        }
    prevPeers.current = now
    if (room.peers.length > 0) {
      const names = { ...(savedRef.current.partnerNames ?? {}) }
      for (const p of room.peers) names[p.actor] = p.name || "your partner"
      persist({ partnerNames: names })
    }
    // Someone who isn't here isn't pointing at anything.
    if (!room.peers.some((p) => p.status === "here")) setPartnerSelection([])
    // snack/persist are stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.peers])

  useEffect(() => {
    room.sendPresence(paused ? [] : solve.selection, null)
  }, [solve.selection, room.sendPresence, room.status, paused])
  const ping = useCallback(
    (cell: CellIndex) => {
      showPing(cell)
      room.sendPresence(solve.selection, cell)
    },
    [room, solve.selection, showPing],
  )

  const longPress = useCallback(
    (cell: CellIndex, base?: ReadonlyArray<CellIndex>) => {
      solve.smartSelectAt(cell, base)
      if (settings.haptics && Platform.OS !== "web") void Haptics.selectionAsync()
    },
    [solve.smartSelectAt, settings.haptics],
  )

  // The call is opt-in: the room never touches the mic until "Join the call".
  const [inCall, setInCall] = useState(false)
  const call = useCall({
    actor: settings.actor,
    peer: peer?.actor,
    connected: room.status === "connected",
    inCall: inCall && !!invite,
    sendSignal: room.sendSignal,
    ...(invite ? { server: invite.server } : {}),
  })
  callSignal.current = (from, data) => void call.handleSignal(from, data)
  callLive.current = inCall && call.status === "connected"
  // The partner started the call: offer it once, never join for you.
  const partnerWasInCall = useRef(false)
  useEffect(() => {
    if (call.peerInCall && !partnerWasInCall.current && !inCall) {
      snack.show({ text: `${peer?.name || "Your partner"} started a call.`, action: { label: "Join", onPress: () => setInCall(true) } })
    }
    partnerWasInCall.current = call.peerInCall
    // snack is stable; peer name is read at the moment
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call.peerInCall])

  // --- the solved moment ---------------------------------------------------
  const ring = useSharedValue(0)
  const [settled, setSettled] = useState(initial.solved)
  const [panelShown, setPanelShown] = useState(initial.solved)
  useEffect(() => {
    if (!justSolved) return
    setSheet(undefined)
    solve.clearSelection()
    if (settings.haptics && Platform.OS !== "web") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    ring.value = 0
    ring.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) })
    const t1 = setTimeout(() => setSettled(true), 350)
    const t2 = setTimeout(() => setPanelShown(true), 740)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
    // runs once per solve
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justSolved])
  const arc = useMemo(() => (solved ? solveArc(initial.puzzle, solve.history()) : undefined), [solved, initial.puzzle, solve])
  const units = useMemo(() => houses(initial.puzzle), [initial.puzzle])

  // --- pairs and triples lens (design/hints 1A/2A): local to this device -------------------
  const lensOn = !!settings.pairs && !solved
  const subsets = useMemo(() => (lensOn ? markSubsets(initial.puzzle, solve.view, units) : []), [lensOn, initial.puzzle, solve.view, units])
  const subsetsRef = useRef(subsets)
  subsetsRef.current = subsets
  // Tapping a cell in a group names it.
  const tapped = solve.selection.length === 1 ? solve.selection[0] : undefined
  useEffect(() => {
    if (tapped === undefined) return
    const group = subsetsRef.current.find((g) => g.cells.includes(tapped))
    if (group) snack.show({ text: `${group.kind === "pair" ? "Pair" : "Triple"} ${group.digits.join(" ")} · ${group.units.map(unitLabel).join(", ")}` })
    // only when the tapped cell changes; snack is stable
  }, [tapped])
  const lensCount = (() => {
    const pairs = subsets.filter((g) => g.kind === "pair").length
    const triples = subsets.length - pairs
    const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`
    if (subsets.length === 0) return "No pairs or triples in your centre marks yet"
    return `${[pairs && n(pairs, "pair"), triples && n(triples, "triple")].filter(Boolean).join(" and ")} in your centre marks`
  })()

  // --- rules ---------------------------------------------------------------------
  const firstOpen = !initial.rulesSeen && initial.events.length === 0
  const [rulesOpen, setRulesOpen] = useState(false)
  const [rulesFirst, setRulesFirst] = useState(firstOpen || (!initial.rulesSeen && !!initial.invite))
  useEffect(() => {
    if (!rulesFirst || side) return
    const t = setTimeout(() => setRulesOpen(true), 250)
    return () => clearTimeout(t)
  }, [rulesFirst, side])
  const closeRules = () => {
    setRulesOpen(false)
    if (rulesFirst) {
      setRulesFirst(false)
      if (!timer.state.started) timer.request({ _tag: "Run" })
      persist({ rulesSeen: true })
    }
  }

  // --- first-puzzle tips (design/onboarding, 1C) ------------------------------------
  const boardRef = useRef<HostInstance>(null)
  // Leaving saves where you were (the library lights it), then hands over where the board sits.
  const onBack = () => {
    persist({ lastSelection: solve.selection })
    const el = boardRef.current
    if (!el || paused) return leaveTo()
    el.measureInWindow((x, y, w) => leaveTo(w > 0 ? { x, y, size: w } : undefined))
  }
  const toolsRef = useRef<HostInstance>(null)
  const inviteRef = useRef<HostInstance>(null)
  const titleRef = useRef<HostInstance>(null)
  const [tipRects, setTipRects] = useState<{ tools?: Rect; board?: Rect; invite?: Rect; title?: Rect } | undefined>()
  const tipsWanted = !settings.tipsSeen && (!rulesFirst || side) && !rulesOpen && !paused && !solved && sheet === undefined
  useEffect(() => {
    if (!tipsWanted || tipRects) return
    const measure = (ref: RefObject<HostInstance | null>) =>
      new Promise<Rect | undefined>((res) => (ref.current ? ref.current.measureInWindow((x, y, w, h) => res(w > 0 ? { x, y, w, h } : undefined)) : res(undefined)))
    const t = setTimeout(() => {
      void Promise.all([measure(toolsRef), measure(boardRef), measure(inviteRef), measure(titleRef)]).then(([tools, board, invite, title]) =>
        setTipRects({ ...(tools ? { tools } : {}), ...(board ? { board } : {}), ...(invite ? { invite } : {}), ...(title ? { title } : {}) }),
      )
    }, 500)
    return () => clearTimeout(t)
  }, [tipsWanted, tipRects])
  const endTips = useCallback(() => {
    setTipRects(undefined)
    onTipsSeen()
  }, [onTipsSeen])

  // --- screenshot nudge --------------------------------------------------------------
  const nudged = useRef(false)
  useScreenshot(settings.screenshotNudge && !paused, () => {
    if (nudged.current) return
    nudged.current = true
    snack.show({
      text: solvedRef.current ? "Screenshot saved. Share a card that doesn't give the answer away?" : "Screenshot saved. Share a cleaner card instead?",
      action: { label: "Share card", onPress: () => setSheet("share") },
    })
  })

  // --- back -----------------------------------------------------------------------------
  // Back clears two or more cells, or Add, before it leaves (design/multi-select 3A).
  const clearsFirst = !solved && backClearsSelection(solve.selection, solve.adding)
  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (sheet) setSheet(undefined)
      else if (explain) setExplain(undefined)
      else if (rulesOpen) closeRules()
      else if (hint.panel) hint.later()
      else if (clearsFirst) solve.clearSelection()
      else onBack()
      return true
    })
    return () => sub.remove()
    // closeRules reads current state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, rulesOpen, onBack, explain, hint.panel, clearsFirst])
  // iPhones have no system Back: the top bar's ‹ clears first (3A). Web: Esc clears whatever is selected.
  const topBackClears = Platform.OS === "ios" && clearsFirst
  useEscape(!solved && !paused && sheet === undefined && explain === undefined && !rulesOpen, () => {
    if (solve.selection.length > 0 || solve.adding) solve.clearSelection()
  })

  // --- actions --------------------------------------------------------------------------
  const touch = () => {
    lastTouch.current = Date.now()
    timer.setActive(true)
    if (!started && !solvedRef.current) {
      timer.request({ _tag: "Run" })
      if (rulesFirst) {
        setRulesFirst(false)
        persist({ rulesSeen: true })
      }
    }
  }
  const startInvite = () => {
    if (!invite && settings.server) {
      const fresh = newInvite(settings.server)
      setInvite(fresh)
      persist({ invite: fresh })
    }
    setSheet("invite")
  }
  /** Anyone can leave, the same for both: the board and everything on it stay here; the others carry on. */
  const leaveRoom = () => {
    setInCall(false)
    const others = room.peers.map((p) => p.name || "your partner")
    setInvite(undefined)
    timer.leaveRoom()
    persist({ invite: undefined })
    setSheet(undefined)
    snack.show({ text: `You left the room. Your progress stays on this board${others.length === 1 ? `, and ${others[0]} can keep solving` : ""}.` })
  }
  const startOver = () => {
    const ops: Array<SolveOp> = []
    const open = solve.view.flatMap((c, i) => (c.given ? [] : [i]))
    ops.push({ _tag: "SetValue", cells: open, digit: null }, { _tag: "ClearMarks", cells: open, mode: "corner" }, { _tag: "ClearMarks", cells: open, mode: "centre" }, { _tag: "ClearColours", cells: open })
    for (const p of solve.pen) ops.push({ _tag: "SetPen", cells: [], id: p.id, points: null })
    solve.applyOps(ops)
    timer.request({ _tag: "Set", elapsedMs: 0, running: true })
    setSolved(false)
    solvedRef.current = false
    setSettled(false)
    setPanelShown(false)
    setJustSolved(false)
    persist({ solved: false, elapsedMs: 0 })
  }
  const toFill = solve.view.filter((c) => !c.given).length
  const placed = solve.view.filter((c) => !c.given && c.value !== null).length
  const partnerName = peer?.name || (peer ? "Your partner" : undefined)
  const feedbackContext = (): Feedback["context"] => ({
    ...baseContext(solved ? "solved" : paused ? "paused" : "solve"),
    puzzle: {
      id: initial.id,
      ...(initial.puzzle.meta.origin?.startsWith("http") ? { origin: initial.puzzle.meta.origin } : {}),
      size: [initial.puzzle.rows, initial.puzzle.cols],
      constraints: [...new Set(initial.puzzle.constraints.map((c) => c._tag))],
    },
    solve: { mode: solve.mode, filled: placed, toFill, elapsedMs: timer.elapsedNow(), solved },
    ...(invite ? { room: { status: room.status, peers: room.peers.length, call: call.status, video: call.videoOn } } : {}),
  })
  const shareData = (): CardData => ({
    puzzle: initial.puzzle,
    view: solve.view,
    pen: solve.pen,
    solved,
    elapsedMs: timer.elapsedNow(),
    placed,
    toFill,
    arc,
    ...(partnerName && invite ? { partner: partnerName } : {}),
  })
  const openStory = () => onStory({ ...savedRef.current, events: solve.history() })

  // --- the route (design/solve-paths 3A): the solved moment lands first; the panel then offers
  // "Add your route", which opens the sheet. Never for a board with conflicts. ---
  const routeTarget = pathsServer({ ...savedRef.current, ...(invite ? { invite } : {}) }, settings.server)
  const mine = useMemo(
    () => (solved ? mineOf({ ...savedRef.current, ...(invite ? { invite } : {}), events: solve.history() }, settings.actor) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [solved, invite, settings.actor],
  )
  const [addingRoute, setAddingRoute] = useState(false)
  const [routeShared, setRouteShared] = useState(!!initial.routeShared)
  const clean = useMemo(() => (solved ? checkMistakes(initial.puzzle, solve.view, units).length === 0 : false), [solved, initial.puzzle, solve.view, units])
  const routeOffer = !!mine && !!routeTarget && !routeShared && clean && mine.summary.route.length > 0
  const addRoute = useCallback(async (): Promise<boolean> => {
    if (!mine || !routeTarget) return false
    try {
      await postRoute(routeTarget, mine)
      persist({ routeShared: true })
      setRouteShared(true)
      return true
    } catch {
      return false
    }
  }, [mine, routeTarget, persist])
  // "Always add my routes": added quietly once the panel is up; nothing opens over it.
  useEffect(() => {
    if (justSolved && panelShown && routeOffer && settings.shareRoutes) void addRoute()
    // once, when the Solved panel appears after the solved moment
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justSolved, panelShown])

  // --- layout (ui/solveLayout) -----------------------------------------------------------
  const slotPad = rulesOpen && !side ? RULES_OVER - 4 : 8
  const toastRoom = gapUnderBoard - slotPad - space.sm // never closer than space.sm to the board's frame
  const toastFit: "full" | "compact" | "over" = toastRoom >= 44 ? "full" : toastRoom >= 36 ? "compact" : "over"
  // A new mode's name: above the bar only when the gap under the board holds it (and the lens line
  // isn't there); otherwise inside the active tab. Never while a sheet covers the tools.
  const caption = rulesOpen || sheet !== undefined || explain !== undefined ? "none" : gapUnderBoard >= CAPTION_ROOM && !lensOn ? "above" : "inside"
  const { meta } = initial.puzzle
  const rulesText = meta.rules?.trim() || "No rules came with this puzzle. Normal sudoku rules probably apply."
  const rulesBody = (
    <View style={{ gap: 8 }}>
      {meta.author && <Text style={{ ...font.footnote, color: theme.ink2 }}>by {meta.author}</Text>}
      {rulesText.split(/\n\s*\n|\n/).map((p, i) => (
        <Text key={i} style={{ ...font.body, lineHeight: 22, color: theme.ink }}>
          {p}
        </Text>
      ))}
      {meta.origin?.startsWith("http") && (
        <Button theme={theme} kind="link" label="Open the original puzzle" height={44} onPress={() => void Linking.openURL(meta.origin!)} style={{ alignSelf: "flex-start", paddingHorizontal: 0 }} />
      )}
    </View>
  )

  const board = paused ? (
    <PauseCover size={boardSize} theme={theme} regions={initial.puzzle.regions} rows={initial.puzzle.rows} cols={initial.puzzle.cols} elapsedMs={elapsed} placed={placed} toFill={toFill} {...(pauseNotice ? { notice: pauseNotice } : {})} />
  ) : (
    <Animated.View entering={fadeIn(reduced)}>
      <Board
        puzzle={initial.puzzle}
        view={solve.view}
        theme={theme}
        size={boardSize}
        selection={solved ? [] : solve.selection}
        mode={solve.mode}
        chain={solve.chain}
        pen={solve.pen}
        me={settings.actor}
        partnerSelection={solved ? [] : partnerSelection}
        pings={pings}
        flash={solve.flash}
        subsets={subsets}
        {...(solved || !hint.board ? {} : { hint: hint.board })}
        settled={settled}
        patterns={settings.colourPatterns ?? false}
        {...(justSolved ? { ring: { cell: lastPlaced.current, progress: ring } } : {})}
        {...(solved
          ? {}
          : {
              adding: solve.adding,
              onSelect: selectCells,
              onPaint: solve.paintChain,
              onLongPress: longPress,
              ...(peer ? { onPing: ping } : {}),
              onPen: solve.drawPen,
              onErasePen: solve.erasePen,
            })}
      />
    </Animated.View>
  )

  const tools = paused ? (
    <Animated.View entering={fadeIn(reduced)} exiting={fadeOut(reduced)} style={{ height: toolsH, justifyContent: "flex-end" }}>
      <Button theme={theme} label="Resume" height={56} onPress={() => (timer.request({ _tag: "Run" }), (lastTouch.current = Date.now()))} />
    </Animated.View>
  ) : panelShown && solved && arc ? (
    <SolvedPanel
      theme={theme}
      arc={arc}
      elapsedMs={elapsed}
      width={side ? width - boardSize - 72 : layout.toolsWidth !== undefined ? layout.toolsWidth - 8 : width - 24}
      animate={justSolved}
      together={!!invite && Object.keys(arc.placedBy).length > 1}
      me={settings.actor}
      names={savedRef.current.partnerNames ?? {}}
      compact={keyH <= 48}
      room={side ? undefined : toolsH + gapUnderBoard - space.lg}
      onStory={openStory}
      onShare={() => setSheet("share")}
      onBack={onBack}
      {...(routeOffer && !settings.shareRoutes ? { onRoute: () => setSheet("route") } : {})}
    />
  ) : (
    <Animated.View exiting={fadeOut(reduced)} style={solved ? { opacity: 0.4 } : undefined} pointerEvents={solved ? "none" : "auto"}>
      <Tools
        solve={solve}
        theme={theme}
        keyH={keyH}
        modeH={modeH}
        haptics={settings.haptics}
        patterns={settings.colourPatterns ?? false}
        {...(layout.lensInRow ? { lens: { on: lensOn, onToggle: () => onPairs(!settings.pairs) } } : {})}
        add={{
          on: solve.adding,
          // the note shows above the bar only where a mode name would; a snackbar on a small phone floats over
          // the tools and would cover the toggle itself, so there the filled segment says it alone
          onToggle: () => solve.setAdding(!solve.adding),
        }}
        bulb={{
          on: hint.panel && !solved,
          // a partner's unseen ask (partner dot), or a hint parked by a mode change or "I'll do it": its outline
          // stays on the board, so the bulb keeps a hint-coloured dot as the way back to it
          dot: hint.unseen ? "partner" : !hint.panel && !solved && hint.hint ? "hint" : undefined,
          glow: stuck.glow,
          label:
            hint.unseen && hint.hint
              ? `Hint. ${nameOf(hint.hint.asker)} asked for a hint`
              : hint.panel
                ? "Hint, showing. Tap for the number pad"
                : hint.hint && !solved
                  ? "Hint. One is open: tap to see it"
                  : stuck.glow
                  ? "Hint. Stuck? One is ready whenever you want it"
                  : "Hint",
          onPress: () => {
            stuck.dismiss()
            hint.toggle()
          },
        }}
        onMode={hint.later}
        caption={caption}
        panel={
          hint.panel && !solved ? (
            <HintPanel
              theme={theme}
              state={hint}
              view={solve.view}
              cols={initial.puzzle.cols}
              height={padHeight(keyH)}
              me={settings.actor}
              room={invite && peer ? { nameOf, partner: partnerName ?? "your partner" } : undefined}
              onReadRules={() => setRulesOpen(true)}
              onExplain={setExplain}
            />
          ) : undefined
        }
      />
    </Animated.View>
  )

  const menuItems = [
    { label: "Rules", onPress: () => setRulesOpen(true), hidden: side },
    ...(solved
      ? [
          { label: "See the story", onPress: openStory },
          { label: "Share", onPress: () => setSheet("share") },
        ]
      : [
          { label: "Share where you are", onPress: () => setSheet("share"), disabled: paused },
          // phones and the narrowest tools columns: the lens leaves the tool row so six mode tabs keep
          // their touch size beside the hint and Add (design/multi-select 6A), and lives here
          { label: "Highlight pairs and triples", toggle: lensOn, onPress: () => onPairs(!settings.pairs), hidden: layout.lensInRow },
          { label: "Show the clock", toggle: settings.showClock, onPress: () => onShowClock(!settings.showClock) },
        ]),
    { label: "Open the original puzzle", onPress: () => void Linking.openURL(meta.origin ?? ""), hidden: !meta.origin?.startsWith("http") },
    { label: "Leave the room", confirm: "Tap again to leave", onPress: leaveRoom, hidden: !invite },
    { label: "Start over…", confirm: "Tap again to clear your work", onPress: startOver },
    { label: "Send feedback", onPress: () => setSheet("feedback") },
    { label: "Settings", onPress: onOpenSettings },
  ]

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, overflow: "hidden" }} onTouchStart={touch}>
      <View style={{ flex: 1, paddingTop: insets.top, paddingHorizontal: 8, maxWidth: layout.maxWidth, width: "100%", alignSelf: "center" }}>
        <View style={s.topbar}>
          <IconButton theme={theme} icon="chevronLeft" label={topBackClears ? "Clear selection" : "Back to puzzles"} onPress={topBackClears ? solve.clearSelection : onBack} />
          {side ? (
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.title} numberOfLines={1}>{meta.title ?? "Untitled puzzle"}</Text>
              {meta.author && <Text style={s.sub} numberOfLines={1}>{meta.author}</Text>}
            </View>
          ) : (
            <Pressable
              ref={titleRef}
              onPress={() => (rulesOpen ? closeRules() : setRulesOpen(true))}
              style={({ pressed }) => [
                // padded into its own margin, so a press can fill it without moving the title
                { flex: 1, minWidth: 120, minHeight: 44, justifyContent: "center", marginHorizontal: -space.xs, paddingHorizontal: space.xs, borderRadius: radius.md },
                pressed && { backgroundColor: theme.surface2 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`${meta.title ?? "Untitled puzzle"}. Rules`}
              accessibilityState={{ expanded: rulesOpen }}
            >
              <Text style={s.title} numberOfLines={1}>{meta.title ?? "Untitled puzzle"}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", minWidth: 0 }}>
                <Text style={[s.sub, { color: theme.accent, fontWeight: "600" }]}>Rules</Text>
                <Icon name="chevronRight" size={16} color={theme.accent} />
                {meta.author && !compact && (
                  <Text style={[s.sub, { flexShrink: 1, marginLeft: space.xs }]} numberOfLines={1}>
                    by {meta.author}
                  </Text>
                )}
              </View>
            </Pressable>
          )}
          <View ref={inviteRef} collapsable={false}>
          {/* a finished puzzle offers no invite (a room already open stays reachable) */}
          {invite ? (
            <CallPill theme={theme} compact={compact} peers={room.peers} call={call} status={room.status} inCall={inCall} onPress={() => setSheet("call")} onToggleMute={() => (call.toggleMute(), snack.show({ text: call.muted ? "Microphone on." : "Muted." }))} />
          ) : solved ? null : (
            <Pressable
              onPress={startInvite}
              hitSlop={{ top: 4, bottom: 4 }}
              style={({ pressed }) => [s.chip, pressed && { backgroundColor: theme.surface2 }]}
              accessibilityRole="button"
              accessibilityLabel="Invite a friend"
            >
              <Text style={s.chipText} maxFontSizeMultiplier={1.3}>Invite</Text>
            </Pressable>
          )}
          </View>
          <ClockChip
            theme={theme}
            elapsedMs={elapsed}
            started={started}
            paused={paused}
            solved={solved}
            timeShown={panelShown}
            showClock={settings.showClock}
            compact={compact}
            onPause={() => timer.request({ _tag: "Pause", reason: "user" })}
            onResume={() => timer.request({ _tag: "Run" })}
          />
          <IconButton theme={theme} icon="more" label="More" onPress={() => setSheet("menu")} />
        </View>

        <View style={{ flexDirection: side ? "row" : "column", gap: COL_GAP, alignItems: side ? "flex-start" : "center", flex: 1 }}>
          <View
            ref={boardRef}
            collapsable={false}
            style={{ marginTop: boardTop }}
            onLayout={onBoardLayout ? () => boardRef.current?.measureInWindow((x, y, w) => w > 0 && onBoardLayout({ x, y, size: w })) : undefined}
          >
            {board}
          </View>
          <View style={{ flex: 1, ...(layout.toolsWidth !== undefined ? { alignSelf: "center", width: layout.toolsWidth } : { alignSelf: "stretch" }), justifyContent: "flex-end", paddingHorizontal: 4, paddingBottom: side ? 16 : insets.bottom + 8 }}>
            {side && (
              <ScrollView style={{ maxHeight: 260, marginBottom: 12 }} contentContainerStyle={{ paddingBottom: 8 }}>
                <Text style={{ ...font.bodyL, fontWeight: "700", color: theme.ink, marginBottom: 6 }}>Rules</Text>
                {rulesBody}
              </ScrollView>
            )}
            <View>
              {/* floats just above the tools; keeps no empty strip of its own */}
              {/* with the rules docked over the tools it rises clear of the sheet's top edge (4 above it) */}
              <View style={{ position: "absolute", left: 0, right: 0, bottom: "100%", paddingBottom: slotPad }} pointerEvents="box-none">
                {lensOn && !paused && (
                  <Text style={{ ...font.footnote, textAlign: "center", color: theme.ink2, marginBottom: 4 }} accessibilityLiveRegion="polite">
                    {lensCount}
                  </Text>
                )}
                {toastFit !== "over" && <SnackbarSlot theme={theme} compact={toastFit === "compact"} />}
              </View>
              <View ref={toolsRef} collapsable={false}>{tools}</View>
              {toastFit === "over" && (
                <View style={{ position: "absolute", left: 0, right: 0, top: (modeH - 36) / 2 }} pointerEvents="box-none">
                  <SnackbarSlot theme={theme} compact passThrough />
                </View>
              )}
            </View>
          </View>
        </View>
      </View>

      {!side && (
        <Sheet
          open={rulesOpen}
          onClose={closeRules}
          theme={theme}
          title="Rules"
          modal={false}
          snapPoints={[toolsH + insets.bottom + RULES_OVER, 0.88]}
        >
          {rulesFirst && <Button theme={theme} label="Start solving" onPress={closeRules} style={{ marginBottom: 12 }} />}
          {rulesBody}
        </Sheet>
      )}

      {tipsWanted && tipRects && (
        <Tips
          theme={theme}
          onDone={endTips}
          tips={[
            { title: "What a tap writes", body: "Pick a mode: digit, letter, corner or centre marks, colour, or pen. It stays until you change it. Undo and redo sit by the digits.", target: tipRects.tools },
            { title: "Drag to select", body: "Drag across cells to select several, then tap a digit. Hold a digit key to select every cell with that digit. Hold a cell to point it out to your partner.", target: tipRects.board, radius: 4 },
            ...(side || !tipRects.title ? [] : [{ title: "The rules live here", body: "Tap the title for the setter's rules at any time. They open over the tools, never the board.", target: tipRects.title, radius: 8 }]),
            { title: "Solve together", body: invite ? "Your partner lives here, and the voice call when you want one: join, mute, leave." : "Invite sends a link. Your friend joins this board; a voice call is there if you want it.", target: tipRects.invite, radius: 16 },
          ]}
        />
      )}

      <VideoTile theme={theme} call={call} hidden={paused || sheet !== undefined} top={insets.top + TOP_BAR} />

      {/* sheets over the solve screen cover the tools whole: no half-cut mode bar */}
      <SheetFloor.Provider value={side ? 0 : toolsH + insets.bottom + 16}>
      <MenuSheet open={sheet === "menu"} onClose={() => setSheet(undefined)} theme={theme} items={menuItems} />
      <InviteSheet
        open={sheet === "invite"}
        onClose={() => setSheet(undefined)}
        theme={theme}
        invite={invite}
        title={meta.title ?? "a puzzle"}
        peerName={peer ? peer.name || "Your partner" : undefined}
        connected={room.status === "connected"}
        name={settings.name}
        onName={onName}
        onOpenSettings={() => (setSheet(undefined), onOpenSettings())}
      />
      <CallSheet
        open={sheet === "call"}
        onClose={() => setSheet(undefined)}
        theme={theme}
        call={call}
        inCall={inCall}
        peers={room.peers}
        onJoinCall={() => setInCall(true)}
        onLeaveCall={() => setInCall(false)}
        onInvite={() => {
          setSheet(undefined)
          setTimeout(() => setSheet("invite"), 160)
        }}
        onLeave={leaveRoom}
      />
      <FeedbackSheet
        open={sheet === "feedback"}
        onClose={() => setSheet(undefined)}
        theme={theme}
        server={settings.server}
        context={feedbackContext}
        board={() => ({ view: solve.view.map((c) => ({ v: c.value, g: c.given, k: c.corner, m: c.centre })) })}
        queue={queueFeedback}
      />
      <ExplainerSheet technique={explain} onClose={() => setExplain(undefined)} theme={theme} />
      {mine && (
        <RouteSheet
          open={sheet === "route"}
          theme={theme}
          puzzle={initial.puzzle}
          route={mine.summary.route}
          together={!!invite}
          adding={addingRoute}
          onClose={() => setSheet(undefined)}
          onAdd={(always) => {
            setAddingRoute(true)
            void addRoute().then((ok) => {
              setAddingRoute(false)
              setSheet(undefined)
              if (always) onShareRoutes(true)
              if (ok) onStory({ ...savedRef.current, events: solve.history() }, "routes")
              else snack.show({ text: "Couldn't add your route. Try again from the story's Routes tab." })
            })
          }}
        />
      )}
      <ShareSheet open={sheet === "share"} onClose={() => setSheet(undefined)} theme={theme} server={settings.server} data={sheet === "share" ? shareData() : undefined} />
      </SheetFloor.Provider>
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    topbar: { height: TOP_BAR, flexDirection: "row", alignItems: "center", gap: space.xs },
    title: { ...font.bodyL, lineHeight: 22, fontWeight: "700", color: t.ink },
    sub: { ...font.caption, color: t.ink2 },
    // Header chips: 36 visual, 44 with their hit slop.
    chip: { height: 36, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.surface, justifyContent: "center", alignItems: "center" },
    chipText: { ...font.body, fontWeight: "600", color: t.ink },
    timer: { flexDirection: "row", gap: 6, paddingHorizontal: 10, minWidth: 44 },
    timerText: { ...font.body, color: t.ink, fontVariant: ["tabular-nums"], fontWeight: "500" },
  })
