/**
 * Library (decision 6A): a paste box on top, a preview of the pasted puzzle
 * before opening it, then puzzles in progress and solved ones.
 */
import { type Invite, loadPuzzle, parseInvite, type Puzzle } from "@variant-sudoku/core"
import { Effect } from "effect"
import { useState } from "react"
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native"
import type { SavedPuzzle } from "./storage/types"
import type { Theme } from "./theme"

const fetchText = (url: string) =>
  Effect.tryPromise({
    try: async () => {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return res.text()
    },
    catch: (cause) => new Error(`Couldn't reach ${new URL(url).host}: ${String(cause)}`),
  })

interface Props {
  readonly theme: Theme
  readonly puzzles: ReadonlyArray<SavedPuzzle>
  readonly onOpenSaved: (saved: SavedPuzzle) => void
  readonly onOpenNew: (puzzle: Puzzle) => void
  readonly onOpenDemo: () => void
  readonly onJoin: (invite: Invite) => void
  readonly onSettings: () => void
  readonly onStory: (saved: SavedPuzzle) => void
}

type Preview = { readonly _tag: "Idle" } | { readonly _tag: "Loading" } | { readonly _tag: "Ready"; readonly puzzle: Puzzle } | { readonly _tag: "Error"; readonly message: string }

export function LibraryScreen({ theme, puzzles, onOpenSaved, onOpenNew, onOpenDemo, onJoin, onSettings, onStory }: Props) {
  const s = styles(theme)
  const [link, setLink] = useState("")
  const [preview, setPreview] = useState<Preview>({ _tag: "Idle" })

  const submit = (text: string) => {
    if (text.trim() === "") return
    const invite = parseInvite(text)
    if (invite) {
      setLink("")
      setPreview({ _tag: "Idle" })
      onJoin(invite)
      return
    }
    setPreview({ _tag: "Loading" })
    Effect.runPromise(
      loadPuzzle(text, fetchText).pipe(
        Effect.map((puzzle): Preview => ({ _tag: "Ready", puzzle })),
        Effect.catch((e) => Effect.succeed<Preview>({ _tag: "Error", message: "reason" in e ? e.reason : e.message })),
      ),
    ).then(setPreview)
  }

  const inProgress = puzzles.filter((p) => !p.solved)
  const solved = puzzles.filter((p) => p.solved)
  const kinds = (p: Puzzle) => [...new Set(p.constraints.map((c) => c._tag).filter((t) => t !== "Unknown" && t !== "Global"))].join(", ").toLowerCase()

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16, paddingTop: 52, maxWidth: 640, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}>
        <Text style={[s.h1, { flex: 1, marginBottom: 0 }]}>Puzzles</Text>
        <Pressable onPress={onSettings} style={s.gear} accessibilityLabel="Settings">
          <Text style={{ fontSize: 20, color: theme.ink2 }}>⚙</Text>
        </Pressable>
      </View>
      <TextInput
        style={s.input}
        value={link}
        onChangeText={(t) => {
          setLink(t)
          if (t.length > 20) submit(t)
        }}
        onSubmitEditing={() => submit(link)}
        placeholder="🔗 Paste a puzzle or invite link"
        placeholderTextColor={theme.ink3}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="go"
        accessibilityLabel="Puzzle link"
      />
      {preview._tag === "Idle" && <Text style={s.hint}>Paste a link from SudokuPad, f-puzzles, Logic Masters or a video description.</Text>}
      {preview._tag === "Loading" && <Text style={s.hint}>Loading…</Text>}
      {preview._tag === "Error" && <Text style={[s.hint, { color: theme.partner }]}>{preview.message}</Text>}
      {preview._tag === "Ready" && (
        <View style={s.previewCard}>
          <View style={{ flex: 1 }}>
            <Text style={s.rowTitle} numberOfLines={1}>{preview.puzzle.meta.title ?? "Untitled puzzle"}</Text>
            <Text style={s.rowSub} numberOfLines={1}>
              {[preview.puzzle.meta.author, kinds(preview.puzzle)].filter(Boolean).join(" · ") || `${preview.puzzle.rows}×${preview.puzzle.cols}`}
            </Text>
          </View>
          <Pressable
            style={s.btnPrimary}
            onPress={() => {
              onOpenNew(preview.puzzle)
              setLink("")
              setPreview({ _tag: "Idle" })
            }}
          >
            <Text style={s.btnPrimaryText}>Open</Text>
          </Pressable>
        </View>
      )}

      {inProgress.length > 0 && <Text style={s.section}>In progress</Text>}
      {inProgress.map((p) => <Row key={p.id} saved={p} theme={theme} onPress={() => onOpenSaved(p)} onLongPress={() => onStory(p)} />)}
      {solved.length > 0 && <Text style={s.section}>Solved</Text>}
      {solved.map((p) => <Row key={p.id} saved={p} theme={theme} onPress={() => onOpenSaved(p)} onLongPress={() => onStory(p)} />)}
      {puzzles.length > 0 && <Text style={[s.hint, { marginTop: 12 }]}>Hold a puzzle to see the story of its solve.</Text>}

      {!puzzles.some((p) => p.puzzle.meta.origin === "built-in demo") && (
        <>
          <Text style={s.section}>Try it</Text>
          <Pressable style={s.row} onPress={onOpenDemo}>
            <Thumb theme={theme} />
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>Thermal Drift (demo)</Text>
              <Text style={s.rowSub}>A layout demo: thermo, whispers, killer</Text>
            </View>
          </Pressable>
        </>
      )}
    </ScrollView>
  )
}

function Row({ saved, theme, onPress, onLongPress }: { saved: SavedPuzzle; theme: Theme; onPress: () => void; onLongPress: () => void }) {
  const s = styles(theme)
  const { meta, rows, cols } = saved.puzzle
  return (
    <Pressable style={s.row} onPress={onPress} onLongPress={onLongPress} accessibilityRole="button">
      <Thumb theme={theme} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.rowTitle} numberOfLines={1}>{meta.title ?? "Untitled puzzle"}</Text>
        <Text style={s.rowSub} numberOfLines={1}>
          {[meta.author, saved.solved ? "solved" : `${saved.filled}/${rows * cols} filled`, saved.elapsedMs ? clock(saved.elapsedMs) : undefined].filter(Boolean).join(" · ")}
        </Text>
      </View>
      {saved.invite && <Text style={s.badgeTogether}>together</Text>}
      {saved.solved && <Text style={s.badgeDone}>solved</Text>}
    </Pressable>
  )
}

const clock = (ms: number) => {
  const m = Math.floor(ms / 60000)
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}

/** Small board icon (a 3×3 box grid). */
function Thumb({ theme }: { theme: Theme }) {
  const line = { position: "absolute" as const, backgroundColor: theme.gridThick }
  return (
    <View style={{ width: 44, height: 44, borderRadius: 8, borderWidth: 1.5, borderColor: theme.gridThick, backgroundColor: theme.surface, overflow: "hidden" }}>
      <View style={[line, { left: 13.5, top: 0, bottom: 0, width: 1.5 }]} />
      <View style={[line, { left: 28, top: 0, bottom: 0, width: 1.5 }]} />
      <View style={[line, { top: 13.5, left: 0, right: 0, height: 1.5 }]} />
      <View style={[line, { top: 28, left: 0, right: 0, height: 1.5 }]} />
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    h1: { fontSize: 24, fontWeight: "700", color: t.ink, marginBottom: 14 },
    input: { height: 48, borderRadius: 8, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, paddingHorizontal: 12, fontSize: 15, color: t.ink },
    hint: { fontSize: 12, color: t.ink3, marginTop: 6, marginHorizontal: 2 },
    previewCard: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface },
    btnPrimary: { height: 36, paddingHorizontal: 16, borderRadius: 8, backgroundColor: t.ink, justifyContent: "center" },
    btnPrimaryText: { color: t.bg, fontWeight: "600", fontSize: 15 },
    section: { fontSize: 12, fontWeight: "600", letterSpacing: 0.6, color: t.ink3, marginTop: 20, marginBottom: 2, textTransform: "uppercase" },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: t.line },
    rowTitle: { fontSize: 15, fontWeight: "700", color: t.ink },
    rowSub: { fontSize: 12, color: t.ink2 },
    gear: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    badgeTogether: { fontSize: 11, fontWeight: "600", color: t.partner, backgroundColor: t.surface2, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: "hidden" },
    badgeDone: { fontSize: 11, fontWeight: "600", color: t.me, backgroundColor: t.surface2, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: "hidden" },
  })
