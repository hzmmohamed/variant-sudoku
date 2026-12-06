/**
 * Call UI (decision 3A): a pill in the top bar showing the partner and the
 * mic state; tapping it opens controls (mute, speaker, video, leave). Video
 * is off by default and shows as a small floating tile when on.
 */
import type { Peer } from "@variant-sudoku/core"
import { Pressable, StyleSheet, Text, View } from "react-native"
import type { RoomStatus } from "../room/useRoom"
import type { Theme } from "../theme"
import { VideoView } from "../call/rtc"
import type { Call } from "../call/useCall"

export function CallPill({ theme, peers, call, status, onPress }: { theme: Theme; peers: ReadonlyArray<Peer>; call: Call; status: RoomStatus; onPress: () => void }) {
  const s = styles(theme)
  const peer = peers[0]
  const label = status !== "connected" ? (status === "error" ? "Room error" : "Connecting…") : peer ? peer.name || "Partner" : "Waiting…"
  const mic = call.status === "idle" ? "" : call.muted ? " · 🔇" : " · 🎙"
  return (
    <Pressable onPress={onPress} style={s.pill} accessibilityRole="button" accessibilityLabel="Call controls">
      <View style={[s.avatar, { backgroundColor: peer ? theme.partner : theme.ink3 }]}>
        <Text style={s.avatarText}>{(peer?.name || "·").slice(0, 1).toUpperCase()}</Text>
      </View>
      <Text style={s.pillText} numberOfLines={1}>
        {label}
        {mic}
      </Text>
    </Pressable>
  )
}

interface SheetProps {
  readonly theme: Theme
  readonly call: Call
  readonly inCall: boolean
  readonly peers: ReadonlyArray<Peer>
  readonly onJoinCall: () => void
  readonly onInvite: () => void
  readonly onLeave: () => void
  readonly onClose: () => void
}

export function CallSheet({ theme, call, inCall, peers, onJoinCall, onInvite, onLeave, onClose }: SheetProps) {
  const s = styles(theme)
  const statusText =
    peers.length === 0 ? "Nobody else is here yet." : !inCall ? "Not in the call." : call.status === "connected" ? `In a call with ${peers[0]!.name || "your partner"}.` : call.status === "failed" ? "The call couldn't connect (network blocks a direct link)." : "Connecting the call…"
  const button = (label: string, onPress: () => void, on = false) => (
    <Pressable onPress={onPress} style={[s.btn, on && s.btnOn]}>
      <Text style={[s.btnText, on && s.btnTextOn]}>{label}</Text>
    </Pressable>
  )
  return (
    <View style={s.scrim}>
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close call controls" />
      <View style={s.sheet}>
        <View style={s.grabber} />
        <Text style={s.h3}>Solving together</Text>
        <Text style={s.hint}>{statusText}</Text>
        {inCall ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {button(call.muted ? "Unmute" : "Mute", call.toggleMute, call.muted)}
            {button(call.speaker ? "Speaker on" : "Speaker off", call.toggleSpeaker, call.speaker)}
            {button(call.videoOn ? "Video on" : "Video off", () => void call.toggleVideo(), call.videoOn)}
          </View>
        ) : (
          peers.length > 0 && button("Join the call", onJoinCall)
        )}
        {button("Invite someone", onInvite)}
        <Pressable onPress={onLeave} style={[s.btn, { borderColor: theme.partner }]}>
          <Text style={[s.btnText, { color: theme.partner }]}>Leave the room</Text>
        </Pressable>
        <Text style={s.hint}>Leaving keeps the puzzle and everything on it in your library.</Text>
      </View>
    </View>
  )
}

/** Floating video tile: your partner's camera (or yours, small, while waiting). */
export function VideoTile({ theme, call }: { theme: Theme; call: Call }) {
  const s = styles(theme)
  if (!call.hasRemoteVideo && !call.videoOn) return null
  return (
    <View style={s.tile} pointerEvents="none">
      {call.hasRemoteVideo && call.remote ? (
        <VideoView stream={call.remote} style={{ flex: 1 }} />
      ) : call.local ? (
        <VideoView stream={call.local} mirror style={{ flex: 1 }} />
      ) : null}
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    pill: { flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingLeft: 4, paddingRight: 10, borderRadius: 99, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, maxWidth: 160 },
    avatar: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
    avatarText: { color: t.surface, fontWeight: "700", fontSize: 12 },
    pillText: { fontSize: 13, fontWeight: "600", color: t.ink, flexShrink: 1 },
    scrim: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(28,26,23,0.28)", justifyContent: "flex-end" },
    sheet: { backgroundColor: t.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: 1, borderColor: t.line, padding: 16, paddingTop: 8, gap: 10 },
    grabber: { width: 36, height: 4, borderRadius: 99, backgroundColor: t.line, alignSelf: "center", marginBottom: 6 },
    h3: { fontSize: 16, fontWeight: "700", color: t.ink },
    hint: { fontSize: 12, color: t.ink3 },
    btn: { height: 44, paddingHorizontal: 16, borderRadius: 8, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" },
    btnOn: { backgroundColor: t.ink, borderColor: t.ink },
    btnText: { fontSize: 15, fontWeight: "600", color: t.ink },
    btnTextOn: { color: t.bg },
    tile: { position: "absolute", right: 12, bottom: 12, width: 96, height: 128, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: t.line, backgroundColor: t.surface2 },
  })
