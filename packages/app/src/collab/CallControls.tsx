/**
 * Call UI (decision 3A, design/ux-audit §3 Together).
 * - CallPill: compact (avatar + mic glyph) in the top bar. Tap: call sheet.
 *   Long-press: toggle mute.
 * - CallSheet: the call is opt-in. Out of it: "Start a call" / "Join the
 *   call". In it: three round toggles labelled with their current state
 *   (mic, audio output, camera), the output list when there are more than
 *   two outputs, and "Leave the call". Then the invite row and a two-step
 *   "Leave the room".
 * - VideoTile: draggable, springs to the nearest corner; tap swaps views.
 */
import type { AudioRoute, PeerView } from "@variant-sudoku/core"
import { useEffect, useState } from "react"
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import Animated, { cancelAnimation, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated"
import { VideoView } from "../call/rtc"
import type { Call } from "../call/useCall"
import type { RoomStatus } from "../room/useRoom"
import { font, mix, radius, type Theme } from "../theme"
import { Icon } from "../ui/Icon"
import { ICONS, type IconName } from "../ui/icons"
import { Sheet } from "../ui/Sheet"
import { Button, Row } from "../ui/kit"
import { ease } from "../ui/motion"

/** An empty seat: a dashed ring that breathes (1.6 s) while the room waits for someone; still under reduced motion. */
function WaitingSeat({ theme }: { theme: Theme }) {
  const reduced = useReducedMotion()
  const t = useSharedValue(0)
  useEffect(() => {
    if (reduced) return
    t.value = withRepeat(withSequence(withTiming(1, { duration: 800, easing: ease.inOut }), withTiming(0, { duration: 800, easing: ease.inOut })), -1)
    return () => cancelAnimation(t)
  }, [reduced, t])
  const faint = mix(theme.lineStrong, theme.surface, 0.5)
  const ring = useAnimatedStyle(() => ({ borderColor: interpolateColor(t.value, [0, 1], [theme.lineStrong, faint]) }))
  return (
    <Animated.View style={[styles.avatar, { borderWidth: 1.5, borderStyle: "dashed", borderColor: theme.lineStrong }, ring]}>
      <Icon name="personPlus" color={theme.ink2} size={16} />
    </Animated.View>
  )
}

export function CallPill({ theme, compact = false, peers, call, status, inCall, onPress, onToggleMute }: { theme: Theme; compact?: boolean; peers: ReadonlyArray<PeerView>; call: Call; status: RoomStatus; inCall: boolean; onPress: () => void; onToggleMute: () => void }) {
  const peer = peers[0]
  const connecting = status !== "connected"
  const who = peer?.name || "your partner"
  const label = connecting
    ? "Connecting to the room"
    : !peer
      ? "Waiting for your friend"
      : peer.status === "away"
        ? `${who} stepped away`
        : peer.status === "reconnecting"
          ? `${who} is reconnecting`
          : `Solving with ${who}${inCall ? (call.muted ? ", in the call, muted" : ", in the call") : call.peerInCall ? ", who is in a call" : ""}`
  const absent = peer !== undefined && peer.status !== "here"
  return (
    <Pressable
      onPress={onPress}
      onLongPress={inCall && peer ? onToggleMute : undefined}
      style={({ pressed }) => [styles.pill, compact && !peer && { paddingRight: 4 }, { borderColor: theme.lineStrong, backgroundColor: pressed ? theme.surface2 : theme.surface }]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens call controls. Hold to mute."
    >
      {peer ? (
        <View style={[styles.avatar, { backgroundColor: theme.partner, opacity: absent ? 0.45 : 1 }]}>
          <Text style={{ ...font.footnote, color: theme.surface, fontWeight: "700" }} maxFontSizeMultiplier={1.3}>
            {(peer.name || "?").slice(0, 1).toUpperCase()}
          </Text>
        </View>
      ) : (
        // Waiting (or connecting): an empty seat, not a spinner.
        <WaitingSeat theme={theme} />
      )}
      {/* small phones: the seat alone (the state stays in accessibilityLabel) */}
      {!peer && !compact && <Text style={{ ...font.footnote, fontWeight: "600", color: theme.ink2 }} maxFontSizeMultiplier={1.3}>{connecting ? "…" : "Waiting"}</Text>}
      {peer && inCall && <Icon name={call.muted ? "micOff" : "mic"} color={call.muted ? theme.danger : theme.ink} size={20} />}
      {peer && !inCall && call.peerInCall && <Icon name="phone" color={theme.ink2} size={20} />}
    </Pressable>
  )
}

interface SheetProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly theme: Theme
  readonly call: Call
  readonly inCall: boolean
  readonly peers: ReadonlyArray<PeerView>
  readonly onJoinCall: () => void
  readonly onLeaveCall: () => void
  readonly onInvite: () => void
  readonly onLeave: () => void
}

/** Emoji standing in for the camera and audio-route icons (not drawn yet): sized like a 24 px icon. */
const GLYPH = 22
const ROUTE_GLYPH: Record<AudioRoute["kind"], string> = { bluetooth: "🎧", headset: "🎧", speaker: "🔊", earpiece: "📱", other: "🔈" }

export function CallSheet({ open, onClose, theme, call, inCall, peers, onJoinCall, onLeaveCall, onInvite, onLeave }: SheetProps) {
  const peer = peers[0]
  const [routesOpen, setRoutesOpen] = useState(false)
  const name = peer?.name || "Your partner"
  const title = peer ? `With ${peer.name || "your partner"}` : "Solving together"
  const status = !peer
    ? "Nobody else is here yet."
    : peer.status === "away"
      ? "They stepped away from the app. If they don't come back in a couple of minutes, they'll show as left."
      : peer.status === "reconnecting"
        ? "Their connection dropped. Waiting for them to reconnect…"
        : !inCall
          ? call.peerInCall
            ? `${name} is in the call.`
            : "No call. Solving side by side? You don't need one."
          : call.status === "waiting"
            ? `Waiting for ${peer.name || "your partner"} to join the call.`
            : call.status === "connected"
              ? "In the call."
              : call.status === "failed"
                ? "The call couldn't connect. You can still solve together."
                : "Connecting the call…"
  const current = call.routes.find((r) => r.id === call.route) ?? call.routes[0]
  const pressRoute = () => {
    if (call.routes.length > 2) return setRoutesOpen(!routesOpen)
    const next = call.routes.find((r) => r.id !== current?.id)
    if (next) call.chooseRoute(next.id)
  }
  const toggle = (label: string, glyph: string | IconName, on: boolean, onPress: () => void, struck = false, a11y?: string) => (
    <Pressable
      onPress={onPress}
      style={{ alignItems: "center", gap: 6, flex: 1 }}
      {...(a11y ? { accessibilityRole: "button" as const, accessibilityLabel: a11y } : { accessibilityRole: "switch" as const, accessibilityState: { checked: on }, accessibilityLabel: label })}
    >
      {({ pressed }) => (
      <>
      <View style={[styles.round, on ? { backgroundColor: theme.ink, borderColor: theme.ink } : { borderColor: theme.ink3, backgroundColor: pressed ? theme.surface2 : theme.surface }, on && pressed && { opacity: 0.86 }]}>
        {glyph in ICONS ? (
          <Icon name={glyph as IconName} color={on ? theme.bg : theme.ink2} size={24} />
        ) : (
          <Text style={{ fontSize: GLYPH, color: on ? theme.bg : theme.ink2, textDecorationLine: struck ? "line-through" : "none" }}>{glyph}</Text>
        )}
      </View>
      <Text style={{ ...font.caption, fontWeight: "500", color: theme.ink2 }}>{label}</Text>
      </>
      )}
    </Pressable>
  )
  return (
    <Sheet open={open} onClose={onClose} theme={theme} title={title}>
      <Text style={{ ...font.body, color: theme.ink2, marginBottom: 16 }}>{status}</Text>
      {inCall ? (
        <View style={{ flexDirection: "row", marginBottom: 12 }}>
          {toggle(call.muted ? "Muted" : "Mic on", call.muted ? "micOff" : "mic", !call.muted, call.toggleMute)}
          {current && toggle(current.label, ROUTE_GLYPH[current.kind], call.routes.length > 1, pressRoute, false, `Sound through ${current.label}. ${call.routes.length > 1 ? "Change output" : "No other output"}`)}
          {toggle(call.videoOn ? "Camera on" : "Camera off", "📷", call.videoOn, () => void call.toggleVideo())}
        </View>
      ) : (
        peer && <Button theme={theme} label={call.peerInCall ? "Join the call" : "Start a call"} onPress={onJoinCall} style={{ marginBottom: 12 }} />
      )}
      {inCall && routesOpen && call.routes.length > 2 && (
        <View style={{ marginBottom: 12 }} accessibilityRole="radiogroup" accessibilityLabel="Sound through">
          {call.routes.map((r) => (
            <Row
              key={r.id}
              theme={theme}
              label={`${ROUTE_GLYPH[r.kind]}  ${r.label}`}
              onPress={() => (call.chooseRoute(r.id), setRoutesOpen(false))}
              right={r.id === current?.id ? <Icon name="check" color={theme.ink} size={20} /> : undefined}
            />
          ))}
        </View>
      )}
      {inCall && <Button theme={theme} kind="secondary" label="Leave the call" onPress={() => (setRoutesOpen(false), onLeaveCall())} style={{ marginBottom: 12 }} accessibilityLabel="Leave the call; you stay on the board" />}
      <Row theme={theme} label="Invite link" onPress={onInvite} right={<Icon name="chevronRight" color={theme.ink2} size={20} />} />
      {/* a section break before the destructive row */}
      <View style={{ marginTop: 32 }}>
        <Row theme={theme} label="Leave the room" danger confirm="Tap again to leave" onPress={onLeave} />
        <Text style={{ ...font.caption, color: theme.ink2, marginTop: 6 }}>The puzzle and everything on it stay in your library.</Text>
      </View>
    </Sheet>
  )
}

/** Partner's camera (or yours while waiting); drag it to any corner. */
export function VideoTile({ theme, call, hidden, top }: { theme: Theme; call: Call; hidden: boolean; top: number }) {
  const { width, height } = useWindowDimensions()
  const [self, setSelf] = useState(false)
  const W = 88
  const H = 117
  const corners: ReadonlyArray<readonly [number, number]> = [
    [12, top + 12],
    [width - W - 12, top + 12],
    [12, height - H - 24],
    [width - W - 12, height - H - 24],
  ]
  const x = useSharedValue(corners[2]![0])
  const y = useSharedValue(corners[2]![1])
  const sx = useSharedValue(0)
  const sy = useSharedValue(0)
  const pan = usePanGesture({
    onBegin: () => {
      "worklet"
      sx.value = x.value
      sy.value = y.value
    },
    onUpdate: (e) => {
      "worklet"
      x.value = sx.value + e.translationX
      y.value = sy.value + e.translationY
    },
    onDeactivate: (e) => {
      "worklet"
      const px = x.value + e.velocityX * 0.15
      const py = y.value + e.velocityY * 0.15
      let best = corners[0]!
      for (const c of corners) if ((c[0] - px) ** 2 + (c[1] - py) ** 2 < (best[0] - px) ** 2 + (best[1] - py) ** 2) best = c
      x.value = withSpring(best[0], { damping: 28, stiffness: 320 })
      y.value = withSpring(best[1], { damping: 28, stiffness: 320 })
    },
  })
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }))
  if (hidden || (!call.hasRemoteVideo && !call.videoOn)) return null
  const showSelf = self || !call.hasRemoteVideo
  const stream = showSelf ? call.local : call.remote
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.tile, { width: W, height: H, borderColor: theme.line, backgroundColor: theme.surface2 }, style]}>
        <Pressable style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.86 }]} onPress={() => setSelf(!self)} accessibilityRole="button" accessibilityLabel="Swap video">
          {stream && <VideoView stream={stream} mirror={showSelf} style={{ flex: 1 }} />}
        </Pressable>
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", gap: 4, height: 36, paddingLeft: 4, paddingRight: 8, borderRadius: radius.pill, borderWidth: 1, minWidth: 44 },
  avatar: { width: 28, height: 28, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  round: { width: 64, height: 64, borderRadius: radius.pill, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  tile: { position: "absolute", left: 0, top: 0, borderRadius: radius.md, overflow: "hidden", borderWidth: 1 },
})
