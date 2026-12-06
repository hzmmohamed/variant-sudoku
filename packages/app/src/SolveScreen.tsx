/**
 * The solving screen.
 *
 * Top bar: back, title, timer, then either Invite (alone) or the call pill
 * (in a room, decision 3A), and Rules. Below: the board, the tools, and the
 * rules sheet over the tools (5A). In a room, edits sync through the room
 * server, your partner's selection shows as a dashed outline, holding a cell
 * pings it for both of you, their new digits flash in their colour (4A), and
 * a P2P voice call runs alongside (video optional).
 */
import { type CellIndex, type Invite, isSolved, newInvite } from "@variant-sudoku/core"
import { useCallback, useEffect, useRef, useState } from "react"
import { AppState, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { Board } from "./Board"
import { useCall } from "./call/useCall"
import { CallPill, CallSheet, VideoTile } from "./collab/CallControls"
import { InviteSheet } from "./collab/InviteSheet"
import { useRoom } from "./room/useRoom"
import type { SavedPuzzle, Settings } from "./storage/types"
import type { Theme } from "./theme"
import { Tools } from "./Tools"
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
  readonly onNeedServer: () => void
}

const PING_MS = 2000

const formatTime = (ms: number) => {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = total % 60
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`
}

export function SolveScreen({ saved: initial, theme, settings, joinWithMic, onSave, onBack, onStory, onNeedServer }: Props) {
  const { width, height } = useWindowDimensions()
  const tablet = width >= 700
  const s = styles(theme)
  const savedRef = useRef(initial)
  const [invite, setInvite] = useState<Invite | undefined>(initial.invite)

  // Timer: active time while this screen is open and the app is in front.
  const [elapsed, setElapsed] = useState(initial.elapsedMs ?? 0)
  const elapsedRef = useRef(elapsed)
  const solvedRef = useRef(initial.solved)
  useEffect(() => {
    let last = Date.now()
    let active = AppState.currentState === "active" || Platform.OS === "web"
    const tick = setInterval(() => {
      const now = Date.now()
      if (active && !solvedRef.current) {
        elapsedRef.current += now - last
        setElapsed(elapsedRef.current)
      }
      last = now
    }, 1000)
    const sub = AppState.addEventListener("change", (st) => {
      active = st === "active"
      last = Date.now()
    })
    return () => {
      clearInterval(tick)
      sub.remove()
    }
  }, [])

  const persist = useCallback(
    (patch: Partial<SavedPuzzle>) => {
      savedRef.current = { ...savedRef.current, ...patch, elapsedMs: elapsedRef.current, updatedAt: Date.now() }
      onSave(savedRef.current)
    },
    [onSave],
  )
  // Save the time when leaving.
  useEffect(() => () => persist({}), [persist])

  const roomRef = useRef<ReturnType<typeof useRoom> | undefined>(undefined)
  const solve = useSolve(initial.puzzle, {
    actor: settings.actor,
    events: initial.events,
    onChange: (events, view) => {
      const solved = isSolved(view, initial.puzzle.meta.solution)
      solvedRef.current = solved
      persist({ events, filled: view.filter((c) => c.value !== null).length, solved })
    },
    onEvents: (events) => roomRef.current?.sendEvents(events),
  })

  // Partner presence.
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

  // Send my selection (and pings) to the room.
  useEffect(() => {
    room.sendPresence(solve.selection, null)
  }, [solve.selection, room.sendPresence, room.status])
  useEffect(() => {
    if (room.peers.length === 0) setPartnerSelection([])
  }, [room.peers.length])
  const ping = useCallback(
    (cell: CellIndex) => {
      showPing(cell)
      room.sendPresence(solve.selection, cell)
    },
    [room, solve.selection, showPing],
  )

  // Call: in by default once someone else is in the room.
  const [inCall, setInCall] = useState(true)
  const call = useCall({
    actor: settings.actor,
    peer: room.peers[0]?.actor,
    enabled: inCall && room.status === "connected",
    sendSignal: room.sendSignal,
    ...(invite ? { server: invite.server } : {}),
  })
  callSignal.current = (from, data) => void call.handleSignal(from, data as never)
  useEffect(() => {
    if (joinWithMic === false) call.setMuted(true)
    // only on first mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sheets.
  const [rulesOpen, setRulesOpen] = useState(initial.events.length === 0 && !tablet && !initial.invite)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [callOpen, setCallOpen] = useState(false)

  const startInvite = () => {
    if (invite) return setInviteOpen(true)
    if (!settings.server) return onNeedServer()
    const fresh = newInvite(settings.server)
    setInvite(fresh)
    persist({ invite: fresh })
    setInviteOpen(true)
  }
  const leaveRoom = () => {
    setInvite(undefined)
    persist({ invite: undefined })
    setCallOpen(false)
  }

  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (inviteOpen) setInviteOpen(false)
      else if (callOpen) setCallOpen(false)
      else if (rulesOpen) setRulesOpen(false)
      else onBack()
      return true
    })
    return () => sub.remove()
  }, [rulesOpen, inviteOpen, callOpen, onBack])

  const { meta } = initial.puzzle
  const boardSize = Math.floor(tablet ? Math.min(height - 120, width * 0.58) : Math.min(width - 16, 520))
  const rules = <Text style={s.rules}>{meta.rules?.trim() || "No rules text came with this puzzle. Normal sudoku rules probably apply."}</Text>
  const roomStatusText =
    room.status === "connected"
      ? room.peers.length > 0
        ? `${room.peers.map((p) => p.name || "Someone").join(", ")} is here.`
        : "Waiting for your friend to open the link."
      : room.status === "error"
        ? `Room error: ${room.error}`
        : "Connecting to the room…"

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, paddingTop: 36, paddingHorizontal: 8, maxWidth: tablet ? undefined : 560, width: "100%", alignSelf: "center" }}>
        <View style={s.topbar}>
          <Pressable onPress={onBack} style={s.iconBtn} accessibilityLabel="Back to puzzles">
            <Text style={{ fontSize: 22, color: theme.ink }}>‹</Text>
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.title} numberOfLines={1}>{meta.title ?? "Untitled puzzle"}</Text>
            <Text style={s.sub} numberOfLines={1}>{meta.author ? `by ${meta.author}` : meta.origin}</Text>
          </View>
          {invite ? (
            <CallPill theme={theme} peers={room.peers} call={call} status={room.status} onPress={() => setCallOpen(true)} />
          ) : (
            <Pressable onPress={startInvite} style={s.chip} accessibilityLabel="Invite a friend">
              <Text style={s.chipText}>Invite</Text>
            </Pressable>
          )}
          <Pressable onPress={() => onStory({ ...savedRef.current, events: solve.history() })} accessibilityLabel="Solve story">
            <Text style={[s.timer, solvedRef.current && { color: theme.me, fontWeight: "700" }]}>{formatTime(elapsed)}</Text>
          </Pressable>
          {!tablet && (
            <Pressable onPress={() => setRulesOpen(!rulesOpen)} style={[s.chip, rulesOpen && s.chipOn]} accessibilityState={{ selected: rulesOpen }}>
              <Text style={[s.chipText, rulesOpen && s.chipTextOn]}>Rules</Text>
            </Pressable>
          )}
        </View>
        <View style={{ flexDirection: tablet ? "row" : "column", gap: 16, alignItems: tablet ? "flex-start" : "center", flex: 1 }}>
          <Board
            puzzle={initial.puzzle}
            view={solve.view}
            theme={theme}
            size={boardSize}
            selection={solve.selection}
            mode={solve.mode}
            chain={solve.chain}
            pen={solve.pen}
            me={settings.actor}
            partnerSelection={partnerSelection}
            pings={pings}
            flash={solve.flash}
            onSelect={solve.setSelection}
            onPaint={solve.paintChain}
            onPing={ping}
            onPen={solve.drawPen}
            onErasePen={solve.erasePen}
          />
          <View style={{ flex: 1, alignSelf: "stretch", paddingHorizontal: 4 }}>
            {tablet && <ScrollView style={{ maxHeight: 220, marginBottom: 12 }}>{rules}</ScrollView>}
            {solvedRef.current && (
              <Pressable style={s.solvedBanner} onPress={() => onStory({ ...savedRef.current, events: solve.history() })}>
                <Text style={s.solvedText}>Solved in {formatTime(elapsed)} · see how it went ›</Text>
              </Pressable>
            )}
            <Tools solve={solve} theme={theme} />
            {rulesOpen && (
              <View style={s.sheet}>
                <View style={s.grabber} />
                <Text style={s.sheetTitle}>Rules</Text>
                <ScrollView>{rules}</ScrollView>
              </View>
            )}
            <VideoTile theme={theme} call={call} />
          </View>
        </View>
      </View>
      {inviteOpen && invite && <InviteSheet theme={theme} invite={invite} title={meta.title ?? "a puzzle"} status={roomStatusText} onClose={() => setInviteOpen(false)} />}
      {callOpen && (
        <CallSheet
          theme={theme}
          call={call}
          inCall={inCall}
          peers={room.peers}
          onJoinCall={() => setInCall(true)}
          onInvite={() => {
            setCallOpen(false)
            setInviteOpen(true)
          }}
          onLeave={leaveRoom}
          onClose={() => setCallOpen(false)}
        />
      )}
    </View>
  )
}


const styles = (t: Theme) =>
  StyleSheet.create({
    topbar: { height: 52, flexDirection: "row", alignItems: "center", gap: 6 },
    iconBtn: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
    title: { fontSize: 16, fontWeight: "700", color: t.ink },
    sub: { fontSize: 12, color: t.ink2 },
    timer: { fontSize: 15, color: t.ink2, paddingHorizontal: 4, fontVariant: ["tabular-nums"] },
    chip: { height: 32, paddingHorizontal: 12, borderRadius: 99, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, justifyContent: "center" },
    chipOn: { backgroundColor: t.ink, borderColor: t.ink },
    chipText: { fontSize: 13, fontWeight: "500", color: t.ink2 },
    chipTextOn: { color: t.bg },
    sheet: { position: "absolute", left: -12, right: -12, top: -8, bottom: 0, backgroundColor: t.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: 1, borderColor: t.line, paddingHorizontal: 16, paddingTop: 8 },
    grabber: { width: 36, height: 4, borderRadius: 99, backgroundColor: t.line, alignSelf: "center", marginBottom: 10 },
    sheetTitle: { fontSize: 16, fontWeight: "700", color: t.ink, marginBottom: 6 },
    rules: { fontSize: 14, lineHeight: 20, color: t.ink },
    solvedBanner: { padding: 10, borderRadius: 10, backgroundColor: t.surface2, marginBottom: 8 },
    solvedText: { color: t.me, fontWeight: "600", fontSize: 14, textAlign: "center" },
  })
