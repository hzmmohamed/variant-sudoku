/**
 * Join screen (decision 7A): shown when an invite link opens the app. It
 * connects to the room to learn the puzzle and who's there, then joins the
 * board. Joining never starts the voice call: that's opt-in, from the call
 * sheet, so people side by side (QR code) never meet a microphone prompt.
 */
import type { Invite, Peer, Puzzle, SolveEvent } from "@variant-sudoku/core"
import { SolveState } from "@variant-sudoku/core"
import { useMemo, useState } from "react"
import { Board } from "../Board"
import { Button, TextField } from "../ui/kit"
import { ActivityIndicator, StyleSheet, Text, View } from "react-native"
import { useRoom } from "../room/useRoom"
import { font, radius, type Theme } from "../theme"

interface Props {
  readonly theme: Theme
  readonly invite: Invite
  readonly actor: string
  readonly name: string
  readonly onName: (name: string) => void
  readonly onJoin: (puzzle: Puzzle, events: ReadonlyArray<SolveEvent>) => void
  readonly onCancel: () => void
}

export function JoinScreen({ theme, invite, actor, name, onName, onJoin, onCancel }: Props) {
  const s = styles(theme)
  const [found, setFound] = useState<{ puzzle: Puzzle; events: ReadonlyArray<SolveEvent>; peers: ReadonlyArray<Peer> } | undefined>()
  const [draftName, setDraftName] = useState(name)
  const [attempt, setAttempt] = useState(0)
  // Peek into the room; the solve screen opens its own connection after joining.
  const room = useRoom({
    invite: found ? undefined : invite,
    retryKey: attempt,
    actor,
    name: name || "Someone",
    peek: true,
    onWelcome: (puzzle, events, peers) => setFound({ puzzle, events, peers: peers.filter((p) => p.actor !== actor) }),
  })
  const host = found?.peers[0]?.name
  const preview = useMemo(() => {
    if (!found) return undefined
    const st = new SolveState(found.puzzle)
    for (const e of found.events) st.apply(e)
    const view = st.view()
    return { view, placed: view.filter((c) => !c.given && c.value !== null).length, toFill: view.filter((c) => !c.given).length }
  }, [found])
  const join = () => {
    if (!found) return
    if (draftName.trim() && draftName.trim() !== name) onName(draftName.trim())
    onJoin(found.puzzle, found.events)
  }

  return (
    <View style={s.wrap}>
      {!found ? (
        <View style={{ alignItems: "center", gap: 12 }}>
          {room.status === "error" ? (
            <>
              <Text style={s.title}>Couldn't join</Text>
              <Text style={s.sub}>{room.error}</Text>
              <Button theme={theme} label="Try again" onPress={() => setAttempt((a) => a + 1)} style={{ alignSelf: "stretch" }} />
            </>
          ) : (
            <>
              <ActivityIndicator color={theme.ink2} />
              <Text style={s.sub}>{room.status === "reconnecting" ? "Can't reach the room yet. Trying again…" : "Opening the invite…"}</Text>
            </>
          )}
          <Button theme={theme} kind="text" label="Back" height={44} onPress={onCancel} />
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <View style={[s.avatar, { backgroundColor: theme.partner }]}>
            <Text style={s.avatarText}>{(host ?? "?").slice(0, 1).toUpperCase()}</Text>
          </View>
          <Text style={s.title}>{host ? `${host} invites you to solve` : "You're invited to solve"}</Text>
          {preview && (
            <View style={{ alignItems: "center", marginVertical: 6 }}>
              <Board puzzle={found.puzzle} view={preview.view} theme={theme} size={160} />
            </View>
          )}
          <Text style={s.sub}>
            {found.puzzle.meta.title ?? "a puzzle"}
            {found.puzzle.meta.author ? ` · ${found.puzzle.meta.author}` : ""}
            {preview ? ` · ${preview.placed} of ${preview.toFill} placed` : ""}
          </Text>
          <TextField
            theme={theme}
            style={{ marginVertical: 8 }}
            value={draftName}
            onChangeText={setDraftName}
            placeholder="Your name (shown to your partner)"
            accessibilityLabel="Your name"
          />
          <Button theme={theme} label="Join" onPress={join} />
          <Text style={[s.sub, { ...font.caption, color: theme.ink2 }]}>Apart? Start a voice call from the room whenever you like. It goes directly between your two phones.</Text>
          <Button theme={theme} kind="text" label="Not now" height={44} onPress={onCancel} />
        </View>
      )}
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    wrap: { flex: 1, backgroundColor: t.bg, justifyContent: "center", padding: 24, maxWidth: 480, width: "100%", alignSelf: "center" },
    avatar: { width: 56, height: 56, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", alignSelf: "center" },
    avatarText: { ...font.title, color: t.surface },
    title: { ...font.title, color: t.ink, textAlign: "center" },
    sub: { ...font.body, color: t.ink2, textAlign: "center" },
  })
