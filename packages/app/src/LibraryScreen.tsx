/**
 * Library (decision 6A, design/ux-audit §3 Library): a link field with a
 * Paste button, a preview before opening, a Continue card for the puzzle you
 * left, in-progress and solved lists with real thumbnails, Find puzzles.
 *
 * design/progress-trust (1D, 3): every thumbnail shows what you wrote on the
 * board, and the Continue card is a large board, marks and the cells you
 * left selected included, so you can see your work was kept. On first run
 * the warm-up sits in the Continue spot. A board flying back from the solve
 * screen lands in its thumbnail (`flyingTo`, 2A).
 *
 * The clipboard is read only when you tap Paste (Android shows a toast on
 * every read, and silent reads feel like snooping).
 */
import { type CellView, type Invite, loadPuzzle, parseInvite, type Puzzle } from "@variant-sudoku/core"
import { Effect } from "effect"
import * as Clipboard from "expo-clipboard"
import { useCallback, useEffect, useRef, useState } from "react"
import { AppState, type HostInstance, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { fetchPuzzleText } from "./puzzleFetch"
import { BoardThumb } from "./library/BoardThumb"
import type { BoardRect } from "./library/Flight"
import { MenuSheet } from "./sheets/MenuSheet"
import { formatClock } from "./solve/PauseCover"
import { puzzleId, type SavedPuzzle } from "./storage/types"
import type { Theme } from "./theme"
import { SnackbarSlot, useSnackbar } from "./ui/Snackbar"
import { Icon } from "./ui/Icon"
import { Button, IconButton, SectionLabel } from "./ui/kit"

interface Props {
  readonly theme: Theme
  readonly puzzles: ReadonlyArray<SavedPuzzle>
  readonly demo: Puzzle
  /** `from`: where its thumbnail is, for the flight onto the board. */
  readonly onOpenSaved: (saved: SavedPuzzle, from?: BoardRect) => void
  readonly onOpenNew: (puzzle: Puzzle) => void
  readonly onJoin: (invite: Invite) => void
  readonly onStory: (saved: SavedPuzzle) => void
  readonly onStartOver: (saved: SavedPuzzle) => void
  readonly onRemove: (saved: SavedPuzzle) => void
  readonly onFindPuzzles: () => void
  readonly onFeedback: () => void
  readonly onSettings: () => void
  /** A board is flying back into this puzzle's thumbnail: hide it, and report where it is. */
  readonly flyingTo?: string | undefined
  readonly onLanding?: (to: BoardRect) => void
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
  const { theme, puzzles, demo, onOpenSaved, onOpenNew, onJoin, onStory, onStartOver, onRemove, onFindPuzzles, onFeedback, onSettings, flyingTo, onLanding } = props
  const { width } = useWindowDimensions()
  const bigThumb = Math.round(Math.min(240, Math.min(width, 640) - 32 - 26))
  const s = styles(theme)
  const insets = useSafeAreaInsets()
  const snack = useSnackbar()
  const [link, setLink] = useState("")
  const [linkFocused, setLinkFocused] = useState(false)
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
      void Effect.runPromise(Effect.result(loadPuzzle(text, fetchPuzzleText))).then((r) => {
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
          <IconButton theme={theme} icon="more" label="More" onPress={() => setMenu(true)} />
        </View>

        <View style={[s.inputWrap, linkFocused && { borderWidth: 2, borderColor: theme.ink, paddingHorizontal: 11 }]}>
          <Icon name="link" color={theme.ink2} size={20} />
          <TextInput
            style={s.input}
            onFocus={() => setLinkFocused(true)}
            onBlur={() => setLinkFocused(false)}
            value={link}
            onChangeText={onChange}
            onSubmitEditing={() => submit(link)}
            placeholder="Paste a puzzle or invite link"
            placeholderTextColor={theme.ink2}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            accessibilityLabel="Puzzle link"
          />
          {canPaste && !link && (
            <Pressable onPress={() => void paste()} hitSlop={8} accessibilityRole="button">
              <Text style={{ color: theme.accent, fontWeight: "600", fontSize: 15 }}>Paste</Text>
            </Pressable>
          )}
        </View>
        {preview._tag === "Idle" && <Text style={s.hint}>From SudokuPad, f-puzzles, Logic Masters or a video description.</Text>}
        {preview._tag === "Loading" && <Text style={s.hint}>Opening the link…</Text>}
        {preview._tag === "Error" && <Text style={[s.hint, { color: theme.danger }]}>{preview.message}</Text>}
        {preview._tag === "Ready" && (
          <View style={s.card}>
            <BoardThumb puzzle={preview.puzzle} events={preview.existing?.events ?? []} theme={theme} size={52} />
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

        {cont && (
          <>
            <SectionLabel theme={theme}>Continue</SectionLabel>
            <ContinueCard saved={cont} theme={theme} size={bigThumb} flyingTo={flyingTo} onLanding={onLanding} onPress={(from) => onOpenSaved(cont, from)} onLongPress={() => setRowActions(cont)} />
          </>
        )}
        {empty && (
          <>
            <SectionLabel theme={theme}>Continue</SectionLabel>
            <ContinueCard demo={demo} theme={theme} size={bigThumb} onPress={() => onOpenNew(demo)} />
          </>
        )}

        {inProgress.length > 0 && <SectionLabel theme={theme}>In progress</SectionLabel>}
        {inProgress.map((p) => (
          <Row key={p.id} saved={p} theme={theme} flyingTo={flyingTo} onLanding={onLanding} onPress={(from) => onOpenSaved(p, from)} onLongPress={() => setRowActions(p)} />
        ))}
        {solved.length > 0 && <SectionLabel theme={theme}>Solved</SectionLabel>}
        {solved.map((p) => (
          <Row key={p.id} saved={p} theme={theme} flyingTo={flyingTo} onLanding={onLanding} onPress={(from) => onOpenSaved(p, from)} onLongPress={() => setRowActions(p)} onStory={() => onStory(p)} />
        ))}

        <SectionLabel theme={theme}>Find puzzles</SectionLabel>
        <Pressable style={({ pressed }) => [s.row, { minHeight: 56 }, pressed && { backgroundColor: theme.surface2 }]} onPress={onFindPuzzles} accessibilityRole="button">
          <View style={{ flex: 1 }}>
            <Text style={s.rowTitle}>Find puzzles</Text>
            <Text style={s.rowSub}>Where to look, and how to bring one back</Text>
          </View>
          <Text style={{ color: theme.ink2, fontSize: 18 }}>›</Text>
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

function Together({ theme }: { theme: Theme }) {
  const s = styles(theme)
  return (
    <View style={[s.badgeTogether, { flexDirection: "row", alignItems: "center", gap: 4 }]}>
      <View style={s.badgeDot} />
      <Text style={{ fontSize: 11, fontWeight: "600", color: theme.ink2 }}>together</Text>
    </View>
  )
}

interface Landing {
  readonly flyingTo?: string | undefined
  readonly onLanding?: ((to: BoardRect) => void) | undefined
}

/**
 * A thumbnail's place on screen: measured when pressed (the board grows out
 * of it) and, while a board is flying back to it, on layout (where it lands).
 */
function useThumbSpot(id: string | undefined, { flyingTo, onLanding }: Landing) {
  const ref = useRef<HostInstance>(null)
  const measure = (then: (r: BoardRect | undefined) => void) => {
    const el = ref.current
    if (!el) return then(undefined)
    el.measureInWindow((x, y, w) => then(w > 0 ? { x, y, size: w } : undefined))
  }
  const landing = id !== undefined && id === flyingTo
  const onLayout = landing ? () => measure((r) => r && onLanding?.(r)) : undefined
  return { ref, measure, hidden: landing, onLayout }
}

/** The puzzle you left, as a large board with your work on it; or, on first run, the warm-up. */
function ContinueCard(
  props: Landing & { theme: Theme; size: number; onPress: (from?: BoardRect) => void; onLongPress?: () => void } & ({ saved: SavedPuzzle; demo?: undefined } | { saved?: undefined; demo: Puzzle }),
) {
  const { saved, demo, theme, size, onPress, onLongPress } = props
  const s = styles(theme)
  const spot = useThumbSpot(saved?.id, props)
  const puzzle = saved?.puzzle ?? demo!
  const fill = saved ? toFill(saved) : puzzle.rows * puzzle.cols - puzzle.givens.length
  const done = saved ? placed(saved) : 0
  const sub = saved
    ? `${done} of ${fill}${saved.elapsedMs ? ` · ${formatClock(saved.elapsedMs)}` : ""} · ${ago(saved.updatedAt)}`
    : [`0 of ${fill}`, kinds(puzzle)].filter(Boolean).join(" · ")
  return (
    <Pressable
      onPress={() => spot.measure(onPress)}
      {...(onLongPress ? { onLongPress } : {})}
      style={({ pressed }) => [s.card, { flexDirection: "column", alignItems: "stretch", gap: 0, padding: 12 }, pressed && { backgroundColor: theme.surface2 }]}
      accessibilityRole="button"
      accessibilityLabel={`Continue ${puzzle.meta.title ?? "puzzle"}, ${done} of ${fill}`}
    >
      <View style={{ alignItems: "center" }}>
        <BoardThumb ref={spot.ref} onLayout={spot.onLayout} hidden={spot.hidden} puzzle={puzzle} events={saved?.events ?? []} theme={theme} size={size} selection={saved?.lastSelection ?? []} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 }}>
        <Text style={[s.rowTitle, { fontSize: 17, flex: 1 }]} numberOfLines={1}>{puzzle.meta.title ?? "Untitled puzzle"}{saved?.label ? ` · ${saved.label}` : ""}</Text>
        {saved?.invite && <Together theme={theme} />}
      </View>
      {puzzle.meta.author && <Text style={[s.rowSub, { marginTop: 2 }]}>{puzzle.meta.author}</Text>}
      <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.line, marginTop: 8, marginBottom: 4 }}>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.ink, width: `${(100 * done) / Math.max(1, fill)}%` }} />
      </View>
      <Text style={s.rowSub}>{sub}</Text>
    </Pressable>
  )
}

function Row(props: Landing & { saved: SavedPuzzle; theme: Theme; onPress: (from?: BoardRect) => void; onLongPress: () => void; onStory?: () => void }) {
  const { saved, theme, onPress, onLongPress, onStory } = props
  const s = styles(theme)
  const spot = useThumbSpot(saved.id, props)
  const { meta } = saved.puzzle
  const together = saved.partnerNames ? Object.values(saved.partnerNames)[0] : undefined
  const sub = saved.solved
    ? [meta.author, `solved in ${formatClock(saved.elapsedMs ?? 0)}`, together ? `with ${together}` : undefined]
    : [meta.author, `${placed(saved)}/${toFill(saved)}`, saved.elapsedMs ? formatClock(saved.elapsedMs) : undefined]
  return (
    <Pressable style={({ pressed }) => [s.row, pressed && { backgroundColor: theme.surface2 }]} onPress={() => spot.measure(onPress)} onLongPress={onLongPress} accessibilityRole="button">
      <BoardThumb ref={spot.ref} onLayout={spot.onLayout} hidden={spot.hidden} puzzle={saved.puzzle} events={saved.events} theme={theme} size={44} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.rowTitle} numberOfLines={1}>{meta.title ?? "Untitled puzzle"}{saved.label ? ` · ${saved.label}` : ""}</Text>
        <Text style={s.rowSub} numberOfLines={1}>{sub.filter(Boolean).join(" · ")}</Text>
      </View>
      {saved.invite && !saved.solved && <Together theme={theme} />}
      {onStory && (
        <Pressable onPress={onStory} hitSlop={10} style={{ height: 44, justifyContent: "center" }} accessibilityRole="button" accessibilityLabel={`Story of ${meta.title ?? "this solve"}`}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: theme.accent }}>Story</Text>
        </Pressable>
      )}
    </Pressable>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    h1: { fontSize: 24, fontWeight: "700", color: t.ink },
    iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    inputWrap: { height: 48, borderRadius: 8, borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.surface, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
    // The ring is drawn on the wrapper, so the field itself has no outline (web).
    input: { flex: 1, fontSize: 15, color: t.ink, height: 44, outlineWidth: 0 },
    hint: { fontSize: 12, color: t.ink2, marginTop: 6, marginHorizontal: 2 },
    card: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface },
    row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 10, borderBottomWidth: 1, borderColor: t.line },
    rowTitle: { fontSize: 15, fontWeight: "700", color: t.ink },
    rowSub: { fontSize: 12, color: t.ink2 },
    // ink2 text (5.9:1 on surface2) with a partner-coloured dot: partner text on surface2 is only 3.7:1 in light.
    badgeTogether: { backgroundColor: t.surface2, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: "hidden" },
    badgeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: t.partner },
  })
