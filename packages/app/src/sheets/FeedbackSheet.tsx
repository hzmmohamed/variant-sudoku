/**
 * Feedback (design/ux-audit §3 Feedback): one tap on Good / Rough / Broken
 * sends it right away with context attached; the sheet then offers an
 * optional note, sent under the same id (an update, not a second entry).
 */
import { type Feedback, type FeedbackRating, randomId } from "@variant-sudoku/core"
import { useEffect, useState } from "react"
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native"
import { sendFeedback } from "../feedback"
import type { Theme } from "../theme"
import { Sheet } from "../ui/Sheet"
import { Button } from "../ui/kit"

interface Props {
  readonly open: boolean
  readonly onClose: () => void
  readonly theme: Theme
  readonly server: string
  /** Builds the context at send time (screen, puzzle, solve, room). */
  readonly context: () => Feedback["context"]
  /** Present on the solve screen: the board as it is now (never the solution). */
  readonly board?: () => unknown
  readonly queue: (body: string) => void
}

const RATINGS: ReadonlyArray<readonly [FeedbackRating, string, string]> = [
  ["good", "Good", "What do you like? (optional)"],
  ["rough", "Rough", "What got in your way? (optional)"],
  ["broken", "Broken", "What happened, and what did you expect? (optional)"],
]

export function FeedbackSheet({ open, onClose, theme, server, context, board, queue }: Props) {
  const s = styles(theme)
  const [id, setId] = useState(() => randomId(16))
  const [rating, setRating] = useState<FeedbackRating | undefined>()
  const [status, setStatus] = useState<"idle" | "sent" | "queued">("idle")
  const [text, setText] = useState("")
  const [withBoard, setWithBoard] = useState(false)
  const [noteSent, setNoteSent] = useState(false)

  // A fresh form every time it opens.
  useEffect(() => {
    if (open) {
      setId(randomId(16))
      setRating(undefined)
      setStatus("idle")
      setText("")
      setWithBoard(false)
      setNoteSent(false)
    }
  }, [open])

  const build = (r: FeedbackRating, note?: string): Feedback => ({
    id,
    rating: r,
    ...(note ? { text: note } : {}),
    context: context(),
    ...(withBoard && board ? { board: board() } : {}),
  })

  const rate = async (r: FeedbackRating) => {
    setRating(r)
    setStatus(await sendFeedback(server, build(r), queue))
  }
  const sendNote = async () => {
    if (!rating || !text.trim()) return
    setStatus(await sendFeedback(server, build(rating, text.trim()), queue))
    setNoteSent(true)
    setTimeout(onClose, 900)
  }

  const placeholder = RATINGS.find(([r]) => r === rating)?.[2] ?? ""
  return (
    <Sheet open={open} onClose={onClose} theme={theme} title="How is it going?" keyboard="lift">
      <View style={{ flexDirection: "row", gap: 8 }}>
        {RATINGS.map(([r, label]) => {
          const on = rating === r
          return (
            <Pressable
              key={r}
              onPress={() => void rate(r)}
              disabled={rating !== undefined}
              style={[s.choice, on && s.choiceOn, rating !== undefined && !on && { opacity: 0.4 }]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[s.choiceText, on && { color: theme.bg }]}>{label}</Text>
            </Pressable>
          )
        })}
      </View>
      {rating === undefined ? (
        <Text style={s.hint}>One tap sends it. Attached: app version, device, this screen and the puzzle's link. No names, no audio, nothing you typed elsewhere.</Text>
      ) : (
        <View style={{ gap: 10, marginTop: 12 }}>
          <Text style={{ color: status === "queued" ? theme.ink2 : theme.me, fontWeight: "600" }}>
            {status === "queued" ? "Saved. It will send when you're back online." : "Sent. Thank you."}
          </Text>
          {!noteSent && (
            <>
              <TextInput
                style={s.input}
                value={text}
                onChangeText={setText}
                placeholder={placeholder}
                placeholderTextColor={theme.ink3}
                multiline
                maxLength={2000}
                accessibilityLabel="Your note"
              />
              {board && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Switch value={withBoard} onValueChange={setWithBoard} trackColor={{ true: theme.ink, false: theme.line }} thumbColor={theme.surface} />
                  <Text style={{ color: theme.ink2, fontSize: 14 }}>Include the board as it is now</Text>
                </View>
              )}
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Button theme={theme} label="Send note" onPress={() => void sendNote()} disabled={!text.trim()} style={{ flex: 1 }} />
                <Button theme={theme} label="Done" kind="text" onPress={onClose} />
              </View>
            </>
          )}
        </View>
      )}
    </Sheet>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    choice: { flex: 1, height: 64, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" },
    choiceOn: { backgroundColor: t.ink, borderColor: t.ink },
    choiceText: { fontSize: 15, fontWeight: "600", color: t.ink },
    hint: { fontSize: 12, color: t.ink3, marginTop: 10, lineHeight: 17 },
    input: { minHeight: 96, borderRadius: 10, borderWidth: 1, borderColor: t.line, padding: 12, fontSize: 15, color: t.ink, textAlignVertical: "top" },
  })
