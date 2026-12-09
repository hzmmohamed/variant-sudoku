/**
 * Call UI (decision 3A, design/ux-audit §3 Together).
 * - CallPill: compact (avatar + mic glyph) in the top bar. Tap: call sheet.
 *   Long-press: toggle mute.
 * - CallSheet: three round toggles labelled with their current state, a
 *   "Join the call" button when not in it, the invite row, and a two-step
 *   "Leave the room".
 * - VideoTile: draggable, springs to the nearest corner; tap swaps views.
 */
import type { PeerView } from "@variant-sudoku/core"
import { useState } from "react"
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated"
import { VideoView } from "../call/rtc"
import type { Call } from "../call/useCall"
import type { RoomStatus } from "../room/useRoom"
import type { Theme } from "../theme"
import { Sheet } from "../ui/Sheet"
import { Button, Row } from "../ui/kit"

export function CallPill({ theme, peers, call, status, inCall, onPress, onToggleMute }: { theme: Theme; peers: ReadonlyArray<PeerView>; call: Call; status: RoomStatus; inCall: boolean; onPress: () => void; onToggleMute: () => void }) {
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
          : `Solving with ${who}${call.muted ? ", muted" : ""}`
  const absent = peer !== undefined && peer.status !== "here"
  return (
    <Pressable
      onPress={onPress}
      onLongPress={inCall && peer ? onToggleMute : undefined}
      style={[styles.pill, { borderColor: theme.line, backgroundColor: theme.surface }]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens call controls. Hold to mute."
    >
      <View style={[styles.avatar, { backgroundColor: peer ? theme.partner : theme.ink3, opacity: absent ? 0.45 : 1 }]}>
        <Text style={{ color: theme.surface, fontWeight: "700", fontSize: 12 }}>{peer ? (peer.name || "?").slice(0, 1).toUpperCase() : "…"}</Text>
      </View>
      {peer && inCall && <Text style={{ fontSize: 14, color: call.muted ? theme.partner : theme.ink, textDecorationLine: call.muted ? "line-through" : "none" }}>🎙</Text>}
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
  readonly onInvite: () => void
  readonly onLeave: () => void
}

export function CallSheet({ open, onClose, theme, call, inCall, peers, onJoinCall, onInvite, onLeave }: SheetProps) {
  const peer = peers[0]
  const title = peer ? `With ${peer.name || "your partner"}` : "Solving together"
  const status = !peer
    ? "Nobody else is here yet."
    : peer.status === "away"
      ? "They stepped away from the app. If they don't come back in a couple of minutes, they'll show as left."
      : peer.status === "reconnecting"
        ? "Their connection dropped. Waiting for them to reconnect…"
        : !inCall
          ? "You're not in the call."
          : call.status === "connected"
            ? "In a call."
            : call.status === "failed"
              ? "The call couldn't connect. You can still solve together."
              : "Connecting the call…"
  const toggle = (label: string, glyph: string, on: boolean, onPress: () => void, struck = false) => (
    <Pressable onPress={onPress} style={{ alignItems: "center", gap: 6, flex: 1 }} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={label}>
      <View style={[styles.round, on ? { backgroundColor: theme.ink, borderColor: theme.ink } : { borderColor: theme.line, backgroundColor: theme.surface }]}>
        <Text style={{ fontSize: 22, color: on ? theme.bg : theme.ink2, textDecorationLine: struck ? "line-through" : "none" }}>{glyph}</Text>
      </View>
      <Text style={{ fontSize: 12, fontWeight: "500", color: theme.ink2 }}>{label}</Text>
    </Pressable>
  )
  return (
    <Sheet open={open} onClose={onClose} theme={theme} title={title}>
      <Text style={{ fontSize: 14, color: theme.ink2, marginBottom: 16 }}>{status}</Text>
      {inCall ? (
        <View style={{ flexDirection: "row", marginBottom: 12 }}>
          {toggle(call.muted ? "Muted" : "Mic on", "🎙", !call.muted, call.toggleMute, call.muted)}
          {toggle(call.speaker ? "Speaker" : "Earpiece", "🔊", call.speaker, call.toggleSpeaker)}
          {toggle(call.videoOn ? "Camera on" : "Camera off", "📷", call.videoOn, () => void call.toggleVideo())}
        </View>
      ) : (
        peer && <Button theme={theme} label="Join the call" onPress={onJoinCall} style={{ marginBottom: 12 }} />
      )}
      <Row theme={theme} label="Invite link" onPress={onInvite} right={<Text style={{ color: theme.ink3 }}>›</Text>} />
      <View style={{ marginTop: 16 }}>
        <Row theme={theme} label="Leave the room" danger confirm="Tap again to leave" onPress={onLeave} />
        <Text style={{ fontSize: 12, color: theme.ink3, marginTop: 6 }}>The puzzle and everything on it stay in your library.</Text>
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
        <Pressable style={{ flex: 1 }} onPress={() => setSelf(!self)} accessibilityLabel="Swap video">
          {stream && <VideoView stream={stream} mirror={showSelf} style={{ flex: 1 }} />}
        </Pressable>
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", gap: 4, height: 36, paddingLeft: 4, paddingRight: 8, borderRadius: 99, borderWidth: 1, minWidth: 44 },
  avatar: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  round: { width: 64, height: 64, borderRadius: 32, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  tile: { position: "absolute", left: 0, top: 0, borderRadius: 12, overflow: "hidden", borderWidth: 1 },
})
