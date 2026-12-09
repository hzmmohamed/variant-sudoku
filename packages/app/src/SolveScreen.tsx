/**
 * The solving screen (design/ux-audit items 2–5, 7–9).
 *
 * Layout: top bar (‹ · title · Invite | call pill · timer chip · ⋯), the
 * board, then the tools bottom-anchored in the thumb zone: snackbar slot,
 * mode bar + fixed-height pad (or Resume, or the Solved panel), and the rules
 * peek bar. Nothing ever moves or resizes the board; only pause replaces it.
 *
 * - Timer chip = pause. Paused, the board is replaced by a blank cover.
 *   Auto-pause when the app leaves the foreground (resumes by itself if back
 *   within 5 s) and after 5 quiet minutes (setting).
 * - First open: the rules open over the tools with "Start solving"; the
 *   clock starts when they close or the board is first touched.
 * - Solved: input locks, an ink ring crosses the board, the pad gives way to
 *   the Solved panel. The story is reachable only after solving.
 * - Together: edits sync through the room server, the partner's selection is
 *   a dashed outline, holding a cell pings it, their digits flash (4A), and a
 *   P2P call runs alongside.
 */
import { type CellIndex, type Feedback, houses, type Invite, isSolved, markSubsets, newInvite, type SolveOp, solveArc, unitLabel } from "@variant-sudoku/core"
import * as Haptics from "expo-haptics"
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AppState, BackHandler, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import type { HostInstance } from "react-native"
import Animated, { Easing, FadeIn, FadeOut, useSharedValue, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Board } from "./Board"
import { useCall } from "./call/useCall"
import { CallPill, CallSheet, VideoTile } from "./collab/CallControls"
import { baseContext } from "./feedback"
import { useRoom } from "./room/useRoom"
import type { CardData } from "./share/ShareCard"
import { FeedbackSheet } from "./sheets/FeedbackSheet"
import { InviteSheet } from "./sheets/InviteSheet"
import { type Rect, Tips } from "./onboarding/Tips"
import { MenuSheet } from "./sheets/MenuSheet"
import { ShareSheet } from "./sheets/ShareSheet"
import { formatClock, PauseCover } from "./solve/PauseCover"
import { SolvedPanel } from "./solve/SolvedPanel"
import type { SavedPuzzle, Settings } from "./storage/types"
import type { Theme } from "./theme"
import { padHeight, Tools } from "./Tools"
import { Sheet } from "./ui/Sheet"
import { SnackbarSlot, useSnackbar } from "./ui/Snackbar"
import { Button } from "./ui/kit"
import { useScreenshot } from "./useScreenshot"
import { useSolve } from "./useSolve"

interface Props {
  readonly saved: SavedPuzzle
  readonly theme: Theme
  readonly settings: Settings
  /** Joined through an invite: start the call with the mic on or muted. */
  readonly joinWithMic?: boolean
  readonly onSave: (saved: SavedPuzzle) => void
  readonly onBack: () => void
  readonly onStory: (saved: SavedPuzzle) => void
  readonly onOpenSettings: () => void
  readonly onName: (name: string) => void
  readonly queueFeedback: (body: string) => void
  /** The first-puzzle tips were shown (or skipped). */
  readonly onTipsSeen: () => void
  /** Turn the pairs-and-triples lens on or off (a device setting). */
  readonly onPairs: (on: boolean) => void
}

const PING_MS = 2000
const IDLE_MS = 5 * 60_000
const TOP_BAR = 48
const PEEK = 40

type SheetName = "invite" | "call" | "menu" | "feedback" | "share" | undefined

export function SolveScreen(props: Props) {
  const { saved: initial, theme, settings, joinWithMic, onSave, onBack, onStory, onOpenSettings, onName, queueFeedback, onTipsSeen, onPairs } = props
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const tablet = width >= 700
  const s = styles(theme)
  const snack = useSnackbar()
  const savedRef = useRef(initial)
  const [invite, setInvite] = useState<Invite | undefined>(initial.invite)
  const [sheet, setSheet] = useState<SheetName>()

  // --- clock and pause ------------------------------------------------------
  const [elapsed, setElapsed] = useState(initial.elapsedMs ?? 0)
  const elapsedRef = useRef(elapsed)
  const [started, setStarted] = useState((initial.elapsedMs ?? 0) > 0 || !!initial.rulesSeen || initial.events.length > 0)
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(false)
  pausedRef.current = paused
  const [solved, setSolved] = useState(initial.solved)
  const solvedRef = useRef(initial.solved)
  solvedRef.current = solved
  const lastTouch = useRef(Date.now())

  useEffect(() => {
    let last = Date.now()
    let active = AppState.currentState === "active" || Platform.OS === "web"
    let leftAt = 0
    const tick = setInterval(() => {
      const now = Date.now()
      if (active && started && !pausedRef.current && !solvedRef.current) {
        elapsedRef.current += now - last
        setElapsed(elapsedRef.current)
        if (settings.idlePause && now - lastTouch.current > IDLE_MS) {
          setPaused(true)
          snack.show({ text: "Paused after 5 quiet minutes." })
        }
      }
      last = now
    }, 1000)
    const sub = AppState.addEventListener("change", (st) => {
      const wasActive = active
      active = st === "active"
      last = Date.now()
      if (wasActive && !active) {
        leftAt = Date.now()
        if (!pausedRef.current && !solvedRef.current) setPaused(true)
        persist({})
      } else if (active && leftAt && Date.now() - leftAt < 5000) {
        setPaused(false)
      }
    })
    return () => {
      clearInterval(tick)
      sub.remove()
    }
    // persist and snack are stable enough for the interval's purposes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, settings.idlePause])

  const persist = useCallback(
    (patch: Partial<SavedPuzzle>) => {
      savedRef.current = { ...savedRef.current, ...patch, elapsedMs: elapsedRef.current, updatedAt: Date.now() }
      onSave(savedRef.current)
    },
    [onSave],
  )
  useEffect(() => () => persist({}), [persist])

  // --- solve state, room, call ------------------------------------------------
  const roomRef = useRef<ReturnType<typeof useRoom> | undefined>(undefined)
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

  const callSignal = useRef<(from: string, data: unknown) => void>(() => undefined)
  const room = useRoom({
    invite,
    actor: settings.actor,
    name: settings.name || "Someone",
    puzzle: initial.puzzle,
    history: solve.history,
    onWelcome: (_puzzle, events) => solve.applyRemote(events, { flashDigits: false }),
    onEvents: (events) => solve.applyRemote(events),
    onPresence: (_actor, selection, ping) => {
      setPartnerSelection(selection)
      if (ping !== null) showPing(ping)
    },
    onSignal: (from, data) => callSignal.current(from, data),
  })
  roomRef.current = room
  const peer = room.peers[0]

  // Partner joined / left.
  const prevPeers = useRef<ReadonlyArray<string>>([])
  useEffect(() => {
    const now = room.peers.map((p) => p.actor)
    for (const p of room.peers) if (!prevPeers.current.includes(p.actor)) snack.show({ text: `${p.name || "Your partner"} joined.` })
    for (const a of prevPeers.current) if (!now.includes(a)) snack.show({ text: `${savedRef.current.partnerNames?.[a] ?? "Your partner"} left.` })
    prevPeers.current = now
    if (room.peers.length > 0) {
      const names = { ...(savedRef.current.partnerNames ?? {}) }
      for (const p of room.peers) names[p.actor] = p.name || "your partner"
      persist({ partnerNames: names })
    } else setPartnerSelection([])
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

  const [inCall, setInCall] = useState(true)
  const call = useCall({
    actor: settings.actor,
    peer: peer?.actor,
    enabled: inCall && room.status === "connected",
    sendSignal: room.sendSignal,
    ...(invite ? { server: invite.server } : {}),
  })
  callSignal.current = (from, data) => void call.handleSignal(from, data as never)
  useEffect(() => {
    if (joinWithMic === false) call.setMuted(true)
    // first mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // --- the solved moment ---------------------------------------------------
  const ring = useSharedValue(0)
  const [settled, setSettled] = useState(initial.solved)
  const [panelShown, setPanelShown] = useState(initial.solved)
  useEffect(() => {
    if (!justSolved) return
    setSheet(undefined)
    setPaused(false)
    solve.setSelection([])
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

  // --- pairs and triples lens (design/hints 1A/2A): local to this device -------------------
  const units = useMemo(() => houses(initial.puzzle), [initial.puzzle])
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
  const [rulesSnap, setRulesSnap] = useState(0)
  const [rulesFirst, setRulesFirst] = useState(firstOpen || (!initial.rulesSeen && !!initial.invite))
  useEffect(() => {
    if (!rulesFirst || tablet) return
    const t = setTimeout(() => setRulesOpen(true), 250)
    return () => clearTimeout(t)
  }, [rulesFirst, tablet])
  const closeRules = () => {
    setRulesOpen(false)
    if (rulesFirst) {
      setRulesFirst(false)
      setStarted(true)
      persist({ rulesSeen: true })
    }
  }

  // --- first-puzzle tips (design/onboarding, 1C) ------------------------------------
  const boardRef = useRef<HostInstance>(null)
  const toolsRef = useRef<HostInstance>(null)
  const inviteRef = useRef<HostInstance>(null)
  const [tipRects, setTipRects] = useState<{ tools?: Rect; board?: Rect; invite?: Rect } | undefined>()
  const tipsWanted = !settings.tipsSeen && (!rulesFirst || tablet) && !rulesOpen && !paused && !solved && sheet === undefined
  useEffect(() => {
    if (!tipsWanted || tipRects) return
    const measure = (ref: RefObject<HostInstance | null>) =>
      new Promise<Rect | undefined>((res) => (ref.current ? ref.current.measureInWindow((x, y, w, h) => res(w > 0 ? { x, y, w, h } : undefined)) : res(undefined)))
    const t = setTimeout(() => {
      void Promise.all([measure(toolsRef), measure(boardRef), measure(inviteRef)]).then(([tools, board, invite]) =>
        setTipRects({ ...(tools ? { tools } : {}), ...(board ? { board } : {}), ...(invite ? { invite } : {}) }),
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
  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (sheet) setSheet(undefined)
      else if (rulesOpen) closeRules()
      else onBack()
      return true
    })
    return () => sub.remove()
    // closeRules reads current state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, rulesOpen, onBack])

  // --- actions --------------------------------------------------------------------------
  const touch = () => {
    lastTouch.current = Date.now()
    if (!started && !solvedRef.current) {
      setStarted(true)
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
  const leaveRoom = () => {
    setInvite(undefined)
    persist({ invite: undefined })
    setSheet(undefined)
  }
  const startOver = () => {
    const ops: Array<SolveOp> = []
    const open = solve.view.flatMap((c, i) => (c.given ? [] : [i]))
    ops.push({ _tag: "SetValue", cells: open, digit: null }, { _tag: "ClearMarks", cells: open, mode: "corner" }, { _tag: "ClearMarks", cells: open, mode: "centre" }, { _tag: "ClearColours", cells: open })
    for (const p of solve.pen) ops.push({ _tag: "SetPen", cells: [], id: p.id, points: null })
    solve.applyOps(ops)
    elapsedRef.current = 0
    setElapsed(0)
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
    solve: { mode: solve.mode, filled: placed, toFill, elapsedMs: elapsedRef.current, solved },
    ...(invite ? { room: { status: room.status, peers: room.peers.length, call: call.status, video: call.videoOn } } : {}),
  })
  const shareData = (): CardData => ({
    puzzle: initial.puzzle,
    view: solve.view,
    pen: solve.pen,
    solved,
    elapsedMs: elapsedRef.current,
    placed,
    toFill,
    arc,
    ...(partnerName && invite ? { partner: partnerName } : {}),
  })
  const openStory = () => onStory({ ...savedRef.current, events: solve.history() })

  // --- layout ------------------------------------------------------------------------------
  const avail = height - insets.top - insets.bottom - TOP_BAR - PEEK - 24
  const keyH = tablet ? 60 : Math.max(48, Math.min(64, Math.floor((avail - (width - 16) - 44 - 10 - 12 - 16) / 3)))
  const toolsH = 44 + 10 + padHeight(keyH)
  const boardSize = Math.floor(tablet ? Math.min(height - insets.top - insets.bottom - TOP_BAR - 24, width * 0.58) : Math.min(width - 16, avail - toolsH - 16, 560))
  const { meta } = initial.puzzle
  const rulesText = meta.rules?.trim() || "No rules came with this puzzle. Normal sudoku rules probably apply."
  const firstRule = rulesText.split(/\n+/)[0] ?? ""
  const rulesBody = (
    <View style={{ gap: 8 }}>
      {meta.author && <Text style={{ fontSize: 13, color: theme.ink2 }}>by {meta.author}</Text>}
      {rulesText.split(/\n\s*\n|\n/).map((p, i) => (
        <Text key={i} style={{ fontSize: 15, lineHeight: 22, color: theme.ink }}>
          {p}
        </Text>
      ))}
      {meta.origin?.startsWith("http") && (
        <Pressable onPress={() => void Linking.openURL(meta.origin!)} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={{ color: theme.me, fontWeight: "600" }}>Open the original puzzle ↗</Text>
        </Pressable>
      )}
    </View>
  )
  const clockLabel = !started ? "0:00" : solved ? `✓ ${formatClock(elapsed)}` : `${paused ? "▶" : "⏸"} ${settings.showClock || paused ? formatClock(elapsed) : ""}`

  const board = paused ? (
    <PauseCover size={boardSize} theme={theme} regions={initial.puzzle.regions} rows={initial.puzzle.rows} cols={initial.puzzle.cols} elapsedMs={elapsed} placed={placed} toFill={toFill} {...(partnerName ? { partnerName } : {})} />
  ) : (
    <Animated.View entering={FadeIn.duration(180)}>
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
        settled={settled}
        {...(justSolved ? { ring: { cell: lastPlaced.current, progress: ring } } : {})}
        {...(solved
          ? {}
          : {
              onSelect: solve.setSelection,
              onPaint: solve.paintChain,
              onPing: ping,
              onPen: solve.drawPen,
              onErasePen: solve.erasePen,
            })}
      />
    </Animated.View>
  )

  const tools = paused ? (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)} style={{ height: toolsH, justifyContent: "flex-end" }}>
      <Button theme={theme} label="Resume" height={56} onPress={() => (setPaused(false), (lastTouch.current = Date.now()))} />
    </Animated.View>
  ) : panelShown && solved && arc ? (
    <SolvedPanel
      theme={theme}
      arc={arc}
      elapsedMs={elapsed}
      width={(tablet ? width - boardSize - 48 : width) - 24}
      animate={justSolved}
      together={!!invite && Object.keys(arc.placedBy).length > 1}
      me={settings.actor}
      names={savedRef.current.partnerNames ?? {}}
      compact={keyH <= 48}
      onStory={openStory}
      onShare={() => setSheet("share")}
      onBack={onBack}
    />
  ) : (
    <Animated.View exiting={FadeOut.duration(160)} style={solved ? { opacity: 0.4 } : undefined} pointerEvents={solved ? "none" : "auto"}>
      <Tools solve={solve} theme={theme} keyH={keyH} haptics={settings.haptics} lens={{ on: lensOn, onToggle: () => onPairs(!settings.pairs) }} />
    </Animated.View>
  )

  const menuItems = [
    { label: "Rules", onPress: () => setRulesOpen(true), hidden: tablet },
    ...(solved
      ? [
          { label: "See the story", onPress: openStory },
          { label: "Share", onPress: () => setSheet("share") },
        ]
      : [{ label: "Share where you are", onPress: () => setSheet("share"), disabled: paused }]),
    { label: "Open the original puzzle ↗", onPress: () => void Linking.openURL(meta.origin ?? ""), hidden: !meta.origin?.startsWith("http") },
    { label: "Start over…", confirm: "Tap again to clear your work", onPress: startOver },
    { label: "Send feedback", onPress: () => setSheet("feedback") },
    { label: "Settings", onPress: onOpenSettings },
  ]

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, overflow: "hidden" }} onTouchStart={touch}>
      <View style={{ flex: 1, paddingTop: insets.top, paddingHorizontal: 8, maxWidth: tablet ? undefined : 600, width: "100%", alignSelf: "center" }}>
        <View style={s.topbar}>
          <Pressable onPress={onBack} style={s.iconBtn} accessibilityLabel="Back to puzzles">
            <Text style={{ fontSize: 24, color: theme.ink }}>‹</Text>
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.title} numberOfLines={1}>{meta.title ?? "Untitled puzzle"}</Text>
            {meta.author && <Text style={s.sub} numberOfLines={1}>{meta.author}</Text>}
          </View>
          <View ref={inviteRef} collapsable={false}>
          {invite ? (
            <CallPill theme={theme} peers={room.peers} call={call} status={room.status} inCall={inCall} onPress={() => setSheet("call")} onToggleMute={() => (call.toggleMute(), snack.show({ text: call.muted ? "Microphone on." : "Muted." }))} />
          ) : (
            <Pressable onPress={startInvite} style={s.chip} accessibilityLabel="Invite a friend">
              <Text style={s.chipText}>Invite</Text>
            </Pressable>
          )}
          </View>
          <Pressable
            onPress={() => (solved || !started ? undefined : setPaused(!paused))}
            disabled={solved || !started}
            style={[s.timer, paused && { backgroundColor: theme.ink, borderColor: theme.ink }]}
            accessibilityRole="button"
            accessibilityLabel={solved ? `Solved in ${formatClock(elapsed)}` : paused ? `Resume, ${formatClock(elapsed)}` : `Pause, ${formatClock(elapsed)}`}
          >
            <Text style={[s.timerText, !started && { color: theme.ink3 }, paused && { color: theme.bg }, solved && { color: theme.me, fontWeight: "700" }]}>{clockLabel}</Text>
          </Pressable>
          <Pressable onPress={() => setSheet("menu")} style={s.iconBtn} accessibilityLabel="More">
            <Text style={{ fontSize: 22, color: theme.ink, marginTop: -6 }}>⋯</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: tablet ? "row" : "column", gap: 16, alignItems: tablet ? "flex-start" : "center", flex: 1 }}>
          <View ref={boardRef} collapsable={false}>{board}</View>
          <View style={{ flex: 1, alignSelf: "stretch", justifyContent: "flex-end", paddingHorizontal: 4, paddingBottom: tablet ? 16 : PEEK + insets.bottom + 8 }}>
            {tablet && (
              <ScrollView style={{ maxHeight: 260, marginBottom: 12 }} contentContainerStyle={{ paddingBottom: 8 }}>
                <Text style={{ fontSize: 17, fontWeight: "700", color: theme.ink, marginBottom: 6 }}>Rules</Text>
                {rulesBody}
              </ScrollView>
            )}
            <View style={{ marginBottom: 8, minHeight: 48, justifyContent: "flex-end" }}>
              {lensOn && !paused && (
                <Text style={{ position: "absolute", left: 0, right: 0, bottom: 4, textAlign: "center", fontSize: 13, color: theme.ink2 }} accessibilityLiveRegion="polite">
                  {lensCount}
                </Text>
              )}
              <SnackbarSlot theme={theme} />
            </View>
            <View ref={toolsRef} collapsable={false}>{tools}</View>
          </View>
        </View>
      </View>

      {!tablet && (
        <Sheet
          open={rulesOpen}
          onClose={closeRules}
          theme={theme}
          title="Rules"
          modal={false}
          peek={PEEK + insets.bottom}
          peekContent={
            <Pressable onPress={() => (setRulesSnap(0), setRulesOpen(true))} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10, height: 40 }} accessibilityRole="button" accessibilityLabel="Show the rules">
              <Text style={{ fontSize: 15, fontWeight: "700", color: theme.ink }}>Rules</Text>
              <Text style={{ flex: 1, fontSize: 13, color: theme.ink3 }} numberOfLines={1}>
                {firstRule}
              </Text>
            </Pressable>
          }
          snapPoints={[toolsH + PEEK + 56, 0.88]}
          initialSnap={rulesSnap}
          onSnap={(i) => (setRulesSnap(i), setRulesOpen(true))}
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
            { title: "What a tap writes", body: "Pick a mode: digit, corner or centre marks, colour, or pen. It stays until you change it. Undo and redo sit by the digits.", target: tipRects.tools },
            { title: "Drag to select", body: "Drag across cells to select several, then tap a digit. Hold a digit key to select every cell with that digit. Hold a cell to point it out to your partner.", target: tipRects.board, radius: 4 },
            ...(tablet ? [] : [{ title: "The rules live here", body: "Pull this up for the setter's rules at any time. It never covers the board unless you ask.", target: { x: 8, y: height - PEEK - insets.bottom - 4, w: width - 16, h: PEEK + 4 } }]),
            { title: "Solve together", body: invite ? "Your call and your partner live here: mute, video, and who's on the board." : "Invite sends a link. Your friend joins this board and a voice call.", target: tipRects.invite, radius: 16 },
          ]}
        />
      )}

      <VideoTile theme={theme} call={call} hidden={paused || sheet !== undefined} top={insets.top + TOP_BAR} />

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
      <ShareSheet open={sheet === "share"} onClose={() => setSheet(undefined)} theme={theme} data={sheet === "share" ? shareData() : undefined} />
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    topbar: { height: TOP_BAR, flexDirection: "row", alignItems: "center", gap: 6 },
    iconBtn: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
    title: { fontSize: 16, fontWeight: "700", color: t.ink },
    sub: { fontSize: 12, color: t.ink2 },
    chip: { height: 32, paddingHorizontal: 12, borderRadius: 99, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, justifyContent: "center" },
    chipText: { fontSize: 13, fontWeight: "600", color: t.ink },
    timer: { height: 32, paddingHorizontal: 10, borderRadius: 99, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, justifyContent: "center" },
    timerText: { fontSize: 14, color: t.ink, fontVariant: ["tabular-nums"], fontWeight: "500" },
  })
