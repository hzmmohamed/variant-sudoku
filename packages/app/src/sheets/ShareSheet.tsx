/**
 * Share (design/ux-audit §3 Share): the card, live and scaled, with options,
 * and a pinned "Share image". The solved card hides the solution by default.
 */
import { Canvas, Group, useTypeface } from "@shopify/react-native-skia"
import * as Clipboard from "expo-clipboard"
import { useEffect, useState } from "react"
import { Text, useWindowDimensions, View } from "react-native"
import { useBoardFonts } from "../Board"
import { CARD_H, CARD_W, type CardData, ShareCard, type ShareOptions, shareMessage } from "../share/ShareCard"
import { shareImage } from "../share/exportImage"
import type { Theme } from "../theme"
import { Sheet } from "../ui/Sheet"
import { Button, ToggleRow } from "../ui/kit"

const FONT_MEDIUM = require("@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf")
const FONT_REGULAR = require("@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf")
const FONT_BOLD = require("@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf")

export function ShareSheet({ open, onClose, theme, data }: { open: boolean; onClose: () => void; theme: Theme; data: CardData | undefined }) {
  const { width } = useWindowDimensions()
  const [options, setOptions] = useState<ShareOptions>({ marks: true, colours: true, solution: false, arc: true, time: true })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const [copied, setCopied] = useState(false)
  const regular = useTypeface(FONT_REGULAR)
  const medium = useTypeface(FONT_MEDIUM)
  const bold = useTypeface(FONT_BOLD)
  const boardFonts = useBoardFonts(840 / (data?.puzzle.cols ?? 9))
  useEffect(() => {
    if (open) {
      setError(undefined)
      setCopied(false)
    }
  }, [open])

  const previewW = Math.min(Math.min(width, 480) - 32, 328)
  const k = previewW / CARD_W
  const ready = data && regular && medium && bold && boardFonts
  const card = ready ? <ShareCard data={data} options={options} fonts={{ regular, medium, bold }} boardFonts={boardFonts} /> : null
  const set = (key: keyof ShareOptions) => (v: boolean) => setOptions((o) => ({ ...o, [key]: v }))

  const share = async () => {
    if (!card || !data) return
    setBusy(true)
    setError(undefined)
    try {
      await shareImage(card, CARD_W, CARD_H, data.puzzle.meta.title ?? "Variant Sudoku", shareMessage(data))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      theme={theme}
      title="Share"
      snapPoints={[0.92]}
      headerRight={<Button theme={theme} kind="text" label="Done" onPress={onClose} height={36} />}
      footer={
        <View style={{ gap: 4 }}>
          <Button theme={theme} label={busy ? "Preparing…" : "Share image"} onPress={() => void share()} disabled={!card || busy} />
          {data?.puzzle.meta.origin?.startsWith("http") && (
            <Button
              theme={theme}
              kind="text"
              height={40}
              label={copied ? "Copied" : "Copy puzzle link"}
              onPress={() => {
                void Clipboard.setStringAsync(data.puzzle.meta.origin ?? "")
                setCopied(true)
                setTimeout(() => setCopied(false), 2000)
              }}
            />
          )}
        </View>
      }
    >
      <View style={{ alignItems: "center", marginBottom: 8 }}>
        <View style={{ width: previewW, height: previewW * (CARD_H / CARD_W), borderWidth: 1, borderColor: theme.line }}>
          {card && (
            <Canvas style={{ width: previewW, height: previewW * (CARD_H / CARD_W) }}>
              <Group transform={[{ scale: k }]}>{card}</Group>
            </Canvas>
          )}
        </View>
      </View>
      {error && <Text style={{ color: theme.partner, marginBottom: 6 }}>{error}</Text>}
      {data && !data.solved && (
        <>
          <ToggleRow theme={theme} label="Show my pencil marks" value={options.marks} onChange={set("marks")} />
          <ToggleRow theme={theme} label="Show colours and pen lines" value={options.colours} onChange={set("colours")} />
        </>
      )}
      {data?.solved && (
        <>
          <ToggleRow theme={theme} label="Show the solution" value={options.solution} onChange={set("solution")} />
          <ToggleRow theme={theme} label="Show the arc" value={options.arc} onChange={set("arc")} />
        </>
      )}
      <ToggleRow theme={theme} label="Show the time" value={options.time} onChange={set("time")} />
    </Sheet>
  )
}
