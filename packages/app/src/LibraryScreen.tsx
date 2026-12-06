/**
 * Library (decision 6A, design/ux-audit §3 Library): a link field with a
 * Paste button, a preview before opening, a Continue card for the puzzle you
 * left, in-progress and solved lists with real thumbnails, Find puzzles.
 *
 * The clipboard is read only when you tap Paste (Android shows a toast on
 * every read, and silent reads feel like snooping).
 */
import { type CellView, type Invite, loadPuzzle, parseInvite, type Puzzle } from "@variant-sudoku/core"
import { Canvas } from "@shopify/react-native-skia"
import { Effect } from "effect"
import * as Clipboard from "expo-clipboard"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AppState, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { BoardLayers, useBoardFonts } from "./Board"
import { MenuSheet } from "./sheets/MenuSheet"
import { formatClock } from "./solve/PauseCover"
import { puzzleId, type SavedPuzzle } from "./storage/types"
import type { Theme } from "./theme"
import { SnackbarSlot, useSnackbar } from "./ui/Snackbar"
import { Button, SectionLabel } from "./ui/kit"

const fetchText = (url: string) =>
  Effect.tryPromise({
    try: async () => {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return res.text()
    },
    catch: () => new Error(`Couldn't reach ${new URL(url).host}. Check your connection and try again.`),
  })

interface Props {
  readonly theme: Theme
  readonly puzzles: ReadonlyArray<SavedPuzzle>
  readonly demo: Puzzle
  readonly onOpenSaved: (saved: SavedPuzzle) => void
  readonly onOpenNew: (puzzle: Puzzle) => void
  readonly onJoin: (invite: Invite) => void
  readonly onStory: (saved: SavedPuzzle) => void
  readonly onStartOver: (saved: SavedPuzzle) => void
  readonly onRemove: (saved: SavedPuzzle) => void
  readonly onFindPuzzles: () => void
  readonly onFeedback: () => void
  readonly onSettings: () => void
}

type Preview =
  | { readonly _tag: "Idle" }
  | { readonly _tag: "Loading" }
  | { readonly _tag: "Ready"; readonly puzzle: Puzzle; readonly existing?: SavedPuzzle }
  | { readonly _tag: "Error"; readonly message: string }

const ago = (t: number) => {
  const d = Date.now() - t
  if (d < 60 * 60_000) return "just now"
  if (d < 24 * 3600_000) return "today"
  if (d < 48 * 3600_000) return "yesterday"
  return `${Math.floor(d / (24 * 3600_000))} days ago`
}
const kinds = (p: Puzzle) =>
  [...new Set(p.constraints.map((c) => c._tag).filter((t) => t !== "Unknown" && t !== "Global"))]
    .map((t) => ({ Thermometer: "thermo", Killer: "killer", Kropki: "kropki", Whispers: "whispers", XV: "XV" })[t as string] ?? t.toLowerCase())
    .join(", ")
const toFill = (s: SavedPuzzle) => s.puzzle.rows * s.puzzle.cols - s.puzzle.givens.length
const placed = (s: SavedPuzzle) => Math.max(0, s.filled - s.puzzle.givens.length)

export function LibraryScreen(props: Props) {
  const { theme, puzzles, demo, onOpenSaved, onOpenNew, onJoin, onStory, onStartOver, onRemove, onFindPuzzles, onFeedback, onSettings } = props
  const s = styles(theme)
  const insets = useSafeAreaInsets()
  const snack = useSnackbar()
  const [link, setLink] = useState("")
  const [preview, setPreview] = useState<Preview>({ _tag: "Idle" })
  const [canPaste, setCanPaste] = useState(false)
  const [menu, setMenu] = useState(false)
  const [rowActions, setRowActions] = useState<SavedPuzzle | undefined>()
  const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const checkClipboard = useCallback(() => {
    void Clipboard.hasStringAsync()
      .then(setCanPaste)
      .catch(() => setCanPaste(false))
  }, [])
  useEffect(() => {
    checkClipboard()
    const sub = AppState.addEventListener("change", (st) => st === "active" && checkClipboard())
    return () => sub.remove()
  }, [checkClipboard])

  const submit = useCallback(
    (text: string) => {
      if (text.trim() === "") return
      const invite = parseInvite(text)
      if (invite) {
        setLink("")
        setPreview({ _tag: "Idle" })
        onJoin(invite)
        return
      }
      setPreview({ _tag: "Loading" })
      void Effect.runPromise(Effect.result(loadPuzzle(text, fetchText))).then((r) => {
        if (r._tag === "Success") {
          const existing = puzzles.find((p) => p.id === puzzleId(r.success))
          setPreview({ _tag: "Ready", puzzle: r.success, ...(existing ? { existing } : {}) })
        } else {
          const e = r.failure
          const msg = "_tag" in e && e._tag === "ImportError" ? "That link doesn't hold a puzzle we can read." : e.message
          setPreview({ _tag: "Error", message: msg })
        }
      })
    },
    [onJoin, puzzles],
  )
  const onChange = (t: string) => {
    const added = t.length - link.length
    setLink(t)
    if (typing.current) clearTimeout(typing.current)
    if (added >= 10) submit(t) // a paste
    else if (/^https?:\/\//.test(t.trim())) typing.current = setTimeout(() => submit(t), 500)
  }
  const paste = async () => {
    const text = await Clipboard.getStringAsync()
    if (text) {
      setLink(text)
      submit(text)
    }
  }

  const unfinished = puzzles.filter((p) => !p.solved)
  const cont = unfinished[0]
  const inProgress = unfinished.slice(1)
  const solved = puzzles.filter((p) => p.solved)
  const empty = puzzles.length === 0

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, overflow: "hidden" }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 80, maxWidth: 640, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}>
          <Text style={[s.h1, { flex: 1 }]}>Puzzles</Text>
          <Pressable onPress={() => setMenu(true)} style={s.iconBtn} accessibilityLabel="More">
            <Text style={{ fontSize: 22, color: theme.ink, marginTop: -6 }}>⋯</Text>
          </Pressable>
        </View>

        <View style={s.inputWrap}>
          <Text style={{ color: theme.ink3, fontSize: 16 }}>⌁</Text>
          <TextInput
            style={s.input}
            value={link}
            onChangeText={onChange}
            onSubmitEditing={() => submit(link)}
            placeholder="Paste a puzzle or invite link"
            placeholderTextColor={theme.ink3}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            accessibilityLabel="Puzzle link"
          />
          {canPaste && !link && (
            <Pressable onPress={() => void paste()} hitSlop={8} accessibilityRole="button">
              <Text style={{ color: theme.me, fontWeight: "600", fontSize: 15 }}>Paste</Text>
            </Pressable>
          )}
        </View>
        {preview._tag === "Idle" && <Text style={s.hint}>From SudokuPad, f-puzzles, Logic Masters or a video description.</Text>}
        {preview._tag === "Loading" && <Text style={s.hint}>Opening the link…</Text>}
        {preview._tag === "Error" && <Text style={[s.hint, { color: theme.partner }]}>{preview.message}</Text>}
        {preview._tag === "Ready" && (
          <View style={s.card}>
            <Thumb puzzle={preview.puzzle} theme={theme} size={52} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.rowTitle} numberOfLines={1}>{preview.puzzle.meta.title ?? "Untitled puzzle"}</Text>
              <Text style={s.rowSub} numberOfLines={2}>
                {preview.existing
                  ? `Already in your library · ${placed(preview.existing)}/${toFill(preview.existing)}`
                  : [preview.puzzle.meta.author, kinds(preview.puzzle)].filter(Boolean).join(" · ") || `${preview.puzzle.rows}×${preview.puzzle.cols}`}
              </Text>
            </View>
            <Button
              theme={theme}
              height={40}
              label={preview.existing ? "Continue" : "Open"}
              onPress={() => {
                if (preview.existing) onOpenSaved(preview.existing)
                else onOpenNew(preview.puzzle)
                setLink("")
                setPreview({ _tag: "Idle" })
              }}
            />
          </View>
        )}

        {empty && (
          <Text style={{ fontSize: 14, lineHeight: 20, color: theme.ink2, marginTop: 20 }}>
            Puzzles here come from their setters.{"\n"}Find one you like, copy its link, and paste it above.{"\n"}Or try the board with the demo below.
          </Text>
        )}

        {cont && (
          <>
            <SectionLabel theme={theme}>Continue</SectionLabel>
            <Pressable onPress={() => onOpenSaved(cont)} onLongPress={() => setRowActions(cont)} style={({ pressed }) => [s.card, { padding: 12 }, pressed && { backgroundColor: theme.surface2 }]} accessibilityRole="button">
              <Thumb puzzle={cont.puzzle} theme={theme} size={72} />
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text style={[s.rowTitle, { fontSize: 17 }]} numberOfLines={1}>{cont.puzzle.meta.title ?? "Untitled puzzle"}</Text>
                {cont.puzzle.meta.author && <Text style={s.rowSub}>{cont.puzzle.meta.author}</Text>}
                <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.line }}>
                  <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.ink, width: `${(100 * placed(cont)) / Math.max(1, toFill(cont))}%` }} />
                </View>
                <Text style={s.rowSub}>
                  {placed(cont)} of {toFill(cont)}
                  {cont.elapsedMs ? ` · ${formatClock(cont.elapsedMs)}` : ""} · {ago(cont.updatedAt)}
                </Text>
              </View>
              {cont.invite && <Text style={s.badgeTogether}>together</Text>}
            </Pressable>
          </>
        )}

        {inProgress.length > 0 && <SectionLabel theme={theme}>In progress</SectionLabel>}
        {inProgress.map((p) => (
          <Row key={p.id} saved={p} theme={theme} onPress={() => onOpenSaved(p)} onLongPress={() => setRowActions(p)} />
        ))}
        {solved.length > 0 && <SectionLabel theme={theme}>Solved</SectionLabel>}
        {solved.map((p) => (
          <Row key={p.id} saved={p} theme={theme} onPress={() => onOpenSaved(p)} onLongPress={() => setRowActions(p)} onStory={() => onStory(p)} />
        ))}

        {empty && (
          <>
            <SectionLabel theme={theme}>Start here</SectionLabel>
            <Pressable style={({ pressed }) => [s.row, pressed && { backgroundColor: theme.surface2 }]} onPress={() => onOpenNew(demo)} accessibilityRole="button">
              <Thumb puzzle={demo} theme={theme} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={s.rowTitle}>Thermal Drift</Text>
                <Text style={s.rowSub}>Try the board: thermo, whispers, killer</Text>
              </View>
            </Pressable>
          </>
        )}

        <SectionLabel theme={theme}>Find puzzles</SectionLabel>
        <Pressable style={({ pressed }) => [s.row, { minHeight: 56 }, pressed && { backgroundColor: theme.surface2 }]} onPress={onFindPuzzles} accessibilityRole="button">
          <View style={{ flex: 1 }}>
            <Text style={s.rowTitle}>Find puzzles</Text>
            <Text style={s.rowSub}>Where to look, and how to bring one back</Text>
          </View>
          <Text style={{ color: theme.ink3, fontSize: 18 }}>›</Text>
        </Pressable>
      </ScrollView>

      <View style={{ position: "absolute", left: 16, right: 16, bottom: insets.bottom + 16 }} pointerEvents="box-none">
        <SnackbarSlot theme={theme} />
      </View>

      <MenuSheet
        open={menu}
        onClose={() => setMenu(false)}
        theme={theme}
        items={[
          { label: "Find puzzles", onPress: onFindPuzzles },
          { label: "Send feedback", onPress: onFeedback },
          { label: "Settings", onPress: onSettings },
        ]}
      />
      <MenuSheet
        open={rowActions !== undefined}
        onClose={() => setRowActions(undefined)}
        theme={theme}
        {...(rowActions?.puzzle.meta.title ? { title: rowActions.puzzle.meta.title } : {})}
        items={[
          {
            label: "Copy puzzle link",
            hidden: !rowActions?.puzzle.meta.origin?.startsWith("http"),
            onPress: () => {
              void Clipboard.setStringAsync(rowActions?.puzzle.meta.origin ?? "")
              snack.show({ text: "Copied." })
            },
          },
          { label: "Start over…", confirm: "Tap again to clear your work", onPress: () => rowActions && onStartOver(rowActions) },
          { label: "Remove from library…", confirm: "Tap again to remove", onPress: () => rowActions && onRemove(rowActions) },
        ]}
      />
    </View>
  )
}

function Row({ saved, theme, onPress, onLongPress, onStory }: { saved: SavedPuzzle; theme: Theme; onPress: () => void; onLongPress: () => void; onStory?: () => void }) {
  const s = styles(theme)
  const { meta } = saved.puzzle
  const together = saved.partnerNames ? Object.values(saved.partnerNames)[0] : undefined
  const sub = saved.solved
    ? [meta.author, `solved in ${formatClock(saved.elapsedMs ?? 0)}`, together ? `with ${together}` : undefined]
    : [meta.author, `${placed(saved)}/${toFill(saved)}`, saved.elapsedMs ? formatClock(saved.elapsedMs) : undefined]
  return (
    <Pressable style={({ pressed }) => [s.row, pressed && { backgroundColor: theme.surface2 }]} onPress={onPress} onLongPress={onLongPress} accessibilityRole="button">
      <Thumb puzzle={saved.puzzle} theme={theme} size={44} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.rowTitle} numberOfLines={1}>{meta.title ?? "Untitled puzzle"}</Text>
        <Text style={s.rowSub} numberOfLines={1}>{sub.filter(Boolean).join(" · ")}</Text>
      </View>
      {saved.invite && !saved.solved && <Text style={s.badgeTogether}>together</Text>}
      {onStory && (
        <Pressable onPress={onStory} hitSlop={10} style={{ height: 44, justifyContent: "center" }} accessibilityRole="button" accessibilityLabel={`Story of ${meta.title ?? "this solve"}`}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: theme.me }}>Story</Text>
        </Pressable>
      )}
    </Pressable>
  )
}

/** A real mini board: the puzzle's clues and givens (no solver marks). */
function Thumb({ puzzle, theme, size }: { puzzle: Puzzle; theme: Theme; size: number }) {
  const cell = (size - 4) / puzzle.cols
  const fonts = useBoardFonts(cell)
  const view = useMemo<Array<CellView>>(() => {
    const given = new Map(puzzle.givens.map((g) => [g.cell, g.digit]))
    return Array.from({ length: puzzle.rows * puzzle.cols }, (_, i) => ({ value: given.get(i) ?? null, given: given.has(i), corner: [], centre: [], colours: [] }))
  }, [puzzle])
  return (
    <View style={{ width: size, height: size, borderRadius: 6, overflow: "hidden", backgroundColor: theme.surface }}>
      <Canvas style={{ width: size, height: size }}>
        <BoardLayers puzzle={puzzle} view={view} theme={theme} size={size} cell={cell} fonts={fonts} />
      </Canvas>
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    h1: { fontSize: 24, fontWeight: "700", color: t.ink },
    iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    inputWrap: { height: 48, borderRadius: 8, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    input: { flex: 1, fontSize: 15, color: t.ink, height: 46 },
    hint: { fontSize: 12, color: t.ink3, marginTop: 6, marginHorizontal: 2 },
    card: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface },
    row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 10, borderBottomWidth: 1, borderColor: t.line },
    rowTitle: { fontSize: 15, fontWeight: "700", color: t.ink },
    rowSub: { fontSize: 12, color: t.ink2 },
    badgeTogether: { fontSize: 11, fontWeight: "600", color: t.partner, backgroundColor: t.surface2, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: "hidden" },
  })
