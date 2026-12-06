/**
 * Join screen (decision 7A): shown when an invite link opens the app. It
 * connects to the room to learn the puzzle and who's there, then asks
 * whether to join with the microphone on or muted.
 */
import type { Invite, Peer, Puzzle, SolveEvent } from "@variant-sudoku/core"
import { useState } from "react"
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native"
import { useRoom } from "../room/useRoom"
import type { Theme } from "../theme"

interface Props {
  readonly theme: Theme
  readonly invite: Invite
  readonly actor: string
  readonly name: string
  readonly onName: (name: string) => void
  readonly onJoin: (puzzle: Puzzle, events: ReadonlyArray<SolveEvent>, withMic: boolean) => void
  readonly onCancel: () => void
}

export function JoinScreen({ theme, invite, actor, name, onName, onJoin, onCancel }: Props) {
  const s = styles(theme)
  const [found, setFound] = useState<{ puzzle: Puzzle; events: ReadonlyArray<SolveEvent>; peers: ReadonlyArray<Peer> } | undefined>()
  const [draftName, setDraftName] = useState(name)
  // Peek into the room; the solve screen opens its own connection after joining.
  const room = useRoom({
    invite: found ? undefined : invite,
    actor,
    name: name || "Someone",
    peek: true,
    onWelcome: (puzzle, events, peers) => setFound({ puzzle, events, peers: peers.filter((p) => p.actor !== actor) }),
  })
  const host = found?.peers[0]?.name
  const join = (withMic: boolean) => {
    if (!found) return
    if (draftName.trim() && draftName.trim() !== name) onName(draftName.trim())
    onJoin(found.puzzle, found.events, withMic)
  }

  return (
    <View style={s.wrap}>
      {!found ? (
        <View style={{ alignItems: "center", gap: 12 }}>
          {room.status === "error" ? (
            <>
              <Text style={s.title}>Couldn't join</Text>
              <Text style={s.sub}>{room.error}</Text>
            </>
          ) : (
            <>
              <ActivityIndicator color={theme.ink2} />
              <Text style={s.sub}>{room.status === "reconnecting" ? "Can't reach the room yet. Retrying…" : "Opening the invite…"}</Text>
            </>
          )}
          <Pressable style={s.btn} onPress={onCancel}>
            <Text style={s.btnText}>Back</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <View style={[s.avatar, { backgroundColor: theme.partner }]}>
            <Text style={s.avatarText}>{(host ?? "?").slice(0, 1).toUpperCase()}</Text>
          </View>
          <Text style={s.title}>{host ? `${host} invites you to solve` : "You're invited to solve"}</Text>
          <Text style={s.sub}>
            {found.puzzle.meta.title ?? "a puzzle"}
            {found.puzzle.meta.author ? ` · ${found.puzzle.meta.author}` : ""}
          </Text>
          <TextInput
            style={s.input}
            value={draftName}
            onChangeText={setDraftName}
            placeholder="Your name (shown to your partner)"
            placeholderTextColor={theme.ink3}
            accessibilityLabel="Your name"
          />
          <Pressable style={s.btnPrimary} onPress={() => join(true)}>
            <Text style={s.btnPrimaryText}>Join with microphone</Text>
          </Pressable>
          <Pressable style={s.btn} onPress={() => join(false)}>
            <Text style={s.btnText}>Join muted</Text>
          </Pressable>
          <Pressable onPress={onCancel}>
            <Text style={[s.sub, { fontSize: 13, marginTop: 6 }]}>Not now</Text>
          </Pressable>
        </View>
      )}
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    wrap: { flex: 1, backgroundColor: t.bg, justifyContent: "center", padding: 24, maxWidth: 480, width: "100%", alignSelf: "center" },
    avatar: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", alignSelf: "center" },
    avatarText: { color: t.surface, fontWeight: "700", fontSize: 20 },
    title: { fontSize: 18, fontWeight: "700", color: t.ink, textAlign: "center" },
    sub: { fontSize: 15, color: t.ink2, textAlign: "center" },
    input: { height: 48, borderRadius: 8, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, paddingHorizontal: 12, fontSize: 15, color: t.ink, marginVertical: 8 },
    btnPrimary: { height: 48, borderRadius: 8, backgroundColor: t.ink, alignItems: "center", justifyContent: "center" },
    btnPrimaryText: { color: t.bg, fontWeight: "600", fontSize: 15 },
    btn: { height: 48, paddingHorizontal: 20, borderRadius: 8, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" },
    btnText: { color: t.ink, fontWeight: "600", fontSize: 15 },
  })
