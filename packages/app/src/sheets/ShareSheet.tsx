/**
 * Share (design/share/decision.md, 1C "what they get, then how"): first
 * choose "Just the puzzle" or "With my progress"; that choice drives the card
 * preview, the link, the picture, the file and the QR code. "Send link" is
 * the primary action; Picture, File and QR sit under it. The picture's
 * switches live behind "Picture options". The solved card hides the
 * solution by default.
 */
import { Canvas, Group, useTypeface } from "@shopify/react-native-skia"
import { progressFromView } from "@variant-sudoku/core"
import { useEffect, useMemo, useRef, useState } from "react"
import { Pressable, Text, useWindowDimensions, View } from "react-native"
import { useBoardFonts } from "../Board"
import { Qr } from "../collab/Qr"
import { CARD_H, CARD_W, type CardData, ShareCard, type ShareOptions, shareMessage } from "../share/ShareCard"
import { shareImage } from "../share/exportImage"
import { makeShareFile, makeShareLink, type ShareLink } from "../share/links"
import { sendFile, sendLink } from "../share/send"
import { font, light, type Theme } from "../theme"
import { Icon } from "../ui/Icon"
import { Sheet } from "../ui/Sheet"
import { Button, Segmented, ToggleRow } from "../ui/kit"

const FONT_MEDIUM = require("@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf")
const FONT_REGULAR = require("@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf")
const FONT_BOLD = require("@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf")

type What = "puzzle" | "progress"
type Busy = "link" | "picture" | "file" | "qr"

/** The card for "Just the puzzle": givens only, no time. */
const freshData = (data: CardData): CardData => ({
  ...data,
  view: data.view.map((c) => (c.given ? { ...c, corner: [], centre: [], colours: [] } : { ...c, value: null, corner: [], centre: [], colours: [] })),
  pen: [],
  placed: 0,
  elapsedMs: 0,
  solved: false,
  arc: undefined,
})

const aborted = (e: unknown) => e instanceof Error && (e.name === "AbortError" || /cancel/i.test(e.message))

export function ShareSheet({
  open,
  onClose,
  theme,
  data,
  server = "",
}: {
  open: boolean
  onClose: () => void
  theme: Theme
  data: CardData | undefined
  /** Room server, for share pages and short links; empty = app links only. */
  server?: string
}) {
  const { width } = useWindowDimensions()
  const [what, setWhat] = useState<What>("progress")
  const [options, setOptions] = useState<ShareOptions>({ marks: true, colours: true, solution: false, arc: true, time: true })
  const [pictureOpen, setPictureOpen] = useState(false)
  const [qr, setQr] = useState<ShareLink | undefined>()
  const [busy, setBusy] = useState<Busy | undefined>()
  const [note, setNote] = useState<{ text: string; error?: boolean } | undefined>()
  const links = useRef(new Map<What, ShareLink>())
  const regular = useTypeface(FONT_REGULAR)
  const medium = useTypeface(FONT_MEDIUM)
  const bold = useTypeface(FONT_BOLD)
  const boardFonts = useBoardFonts(840 / (data?.puzzle.cols ?? 9))

  useEffect(() => {
    if (!open) return
    // Solved: start on the fresh puzzle, so the answer isn't given away.
    setWhat(data?.solved ? "puzzle" : "progress")
    setNote(undefined)
    setQr(undefined)
    setPictureOpen(false)
    links.current.clear()
    // only when the sheet opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const shown = useMemo(() => (data && what === "puzzle" ? freshData(data) : data), [data, what])
  const shownOptions: ShareOptions = what === "puzzle" ? { ...options, time: false } : options
  const progress = useMemo(() => (data ? progressFromView(data.view, data.pen, data.elapsedMs) : undefined), [data])

  const previewW = Math.min(Math.min(width, 480) - 32, 260)
  const k = previewW / CARD_W
  const ready = shown && regular && medium && bold && boardFonts
  const card = ready ? <ShareCard data={shown} options={shownOptions} fonts={{ regular, medium, bold }} boardFonts={boardFonts} /> : null
  const set = (key: keyof ShareOptions) => (v: boolean) => setOptions((o) => ({ ...o, [key]: v }))
  const title = data?.puzzle.meta.title ?? "Cellmates"
  const by = data?.puzzle.meta.author ? ` by ${data.puzzle.meta.author}` : ""

  const run = async (kind: Busy, job: () => Promise<void>) => {
    setBusy(kind)
    setNote(undefined)
    try {
      await job()
    } catch (e) {
      if (!aborted(e)) setNote({ text: e instanceof Error ? e.message : String(e), error: true })
    } finally {
      setBusy(undefined)
    }
  }

  const link = async (): Promise<ShareLink> => {
    const cached = links.current.get(what)
    if (cached) return cached
    if (!data) throw new Error("Nothing to share yet.")
    const made = await makeShareLink(data.puzzle, what === "progress" ? progress : undefined, server)
    links.current.set(what, made)
    return made
  }

  const message = () => (data ? (what === "puzzle" ? `“${title}”${by}.` : shareMessage(data, false)) : "")

  const sendTheLink = () =>
    run("link", async () => {
      const l = await link()
      const how = await sendLink(l.url, message(), title)
      if (how === "copied") setNote({ text: "Link copied." })
      else if (l.short) setNote({ text: "Sent a short link: the board was long for some chat apps." })
    })

  const sharePicture = () =>
    run("picture", async () => {
      if (!card || !shown) return
      await shareImage(card, CARD_W, CARD_H, title, shareMessage(shown))
    })

  const shareFile = () =>
    run("file", async () => {
      if (!data) return
      const f = makeShareFile(data.puzzle, what === "progress" ? progress : undefined)
      await sendFile(f.name, f.text, title)
    })

  const showQr = () => run("qr", async () => setQr(await link()))

  const explain =
    what === "progress"
      ? "They get their own copy: your digits, marks, colours and pen lines. Not live; to solve together, invite them."
      : data?.puzzle.meta.origin?.startsWith("http")
        ? `Sends the setter’s own link (${data.puzzle.meta.origin.replace(/^https?:\/\//, "")}). It opens in Cellmates, or in the setter’s app for anyone without it.`
        : "Sends the puzzle on its own, fresh, as a Cellmates link."

  const pictureSummary = data?.solved
    ? `Solution ${options.solution ? "on" : "off"} · arc ${options.arc ? "on" : "off"} · time ${options.time ? "on" : "off"}`
    : what === "puzzle"
      ? "Givens only"
      : `Marks ${options.marks ? "on" : "off"} · colours ${options.colours ? "on" : "off"} · time ${options.time ? "on" : "off"}`

  return (
    <Sheet
      open={open}
      onClose={onClose}
      theme={theme}
      title="Share"
      snapPoints={[0.92]}
      headerRight={<Button theme={theme} kind="text" label="Done" onPress={onClose} height={44} />}
      footer={
        <View style={{ gap: 8 }}>
          <Button theme={theme} label={busy === "link" ? (what === "progress" ? "Making the link…" : "Opening…") : "Send link"} onPress={sendTheLink} disabled={!data || !!busy} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button theme={theme} kind="secondary" label={busy === "picture" ? "Drawing…" : "Picture"} accessibilityLabel="Share a picture" onPress={sharePicture} disabled={!card || !!busy} style={{ flex: 1 }} />
            <Button theme={theme} kind="secondary" label="File" accessibilityLabel="Share as a file" onPress={shareFile} disabled={!data || !!busy} style={{ flex: 1 }} />
            <Button theme={theme} kind="secondary" label="QR code" accessibilityLabel="Show a QR code" onPress={showQr} disabled={!data || !!busy} style={{ flex: 1 }} />
          </View>
        </View>
      }
    >
      <Segmented
        theme={theme}
        label="What they get"
        options={[
          ["puzzle", "Just the puzzle"],
          ["progress", "With my progress"],
        ]}
        value={what}
        onChange={(v) => {
          setWhat(v)
          setQr(undefined)
          setNote(undefined)
        }}
      />
      <View style={{ alignItems: "center", marginTop: 12 }}>
        {qr ? (
          <View style={{ alignItems: "center", gap: 8 }}>
            <View accessible accessibilityRole="image" accessibilityLabel={`QR code for the ${what === "progress" ? "link with your progress" : "puzzle link"}`}>
              {/* Always dark on light, so every camera reads it. */}
              <Qr text={qr.url} size={previewW} dark={light.ink} light={light.surface} />
            </View>
            <Button theme={theme} kind="text" height={44} label="Back to the card" onPress={() => setQr(undefined)} />
          </View>
        ) : (
          <View style={{ width: previewW, height: previewW * (CARD_H / CARD_W), borderWidth: 1, borderColor: theme.line }}>
            {card && (
              <Canvas style={{ width: previewW, height: previewW * (CARD_H / CARD_W) }}>
                <Group transform={[{ scale: k }]}>{card}</Group>
              </Canvas>
            )}
          </View>
        )}
      </View>
      <Text style={{ ...font.footnote, color: theme.ink2, lineHeight: 18, marginTop: 10 }}>{explain}</Text>
      {note && (
        <Text accessibilityLiveRegion="polite" style={{ ...font.footnote, color: note.error ? theme.danger : theme.ink2, marginTop: 6 }}>
          {note.text}
        </Text>
      )}
      <Pressable
        onPress={() => setPictureOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: pictureOpen }}
        style={({ pressed }) => [{ minHeight: 52, flexDirection: "row", alignItems: "center", marginTop: 8, borderBottomWidth: 1, borderColor: theme.line }, pressed && { backgroundColor: theme.surface2 }]}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ ...font.bodyL, fontWeight: "500", color: theme.ink }}>Picture options</Text>
          <Text style={{ ...font.footnote, color: theme.ink2, marginTop: 2 }}>{pictureSummary}</Text>
        </View>
        <Icon name={pictureOpen ? "chevronUp" : "chevronDown"} color={theme.ink2} size={20} />
      </Pressable>
      {pictureOpen && data && !data.solved && what === "progress" && (
        <>
          <ToggleRow theme={theme} label="Show my pencil marks" value={options.marks} onChange={set("marks")} />
          <ToggleRow theme={theme} label="Show colours and pen lines" value={options.colours} onChange={set("colours")} />
        </>
      )}
      {pictureOpen && data?.solved && what === "progress" && (
        <>
          <ToggleRow theme={theme} label="Show the solution" value={options.solution} onChange={set("solution")} />
          <ToggleRow theme={theme} label="Show the arc" value={options.arc} onChange={set("arc")} />
        </>
      )}
      {pictureOpen && what === "progress" && <ToggleRow theme={theme} label="Show the time" value={options.time} onChange={set("time")} />}
      {pictureOpen && what === "puzzle" && <Text style={{ ...font.footnote, color: theme.ink2, paddingVertical: 12 }}>The picture shows the puzzle as the setter made it.</Text>}
    </Sheet>
  )
}
