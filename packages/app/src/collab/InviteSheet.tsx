/**
 * Invite sheet (decision 7A): share a link into any chat, copy it, or show a
 * QR code when you're side by side.
 */
import { type Invite, inviteUrl } from "@variant-sudoku/core"
import * as Clipboard from "expo-clipboard"
import { useState } from "react"
import { Pressable, Share, StyleSheet, Text, View } from "react-native"
import type { Theme } from "../theme"
import { Qr } from "./Qr"

interface Props {
  readonly theme: Theme
  readonly invite: Invite
  readonly title: string
  readonly status: string
  readonly onClose: () => void
}

export function InviteSheet({ theme, invite, title, status, onClose }: Props) {
  const s = styles(theme)
  const link = inviteUrl(invite)
  const [qr, setQr] = useState(false)
  const [copied, setCopied] = useState(false)
  return (
    <View style={s.scrim}>
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close invite" />
      <View style={s.sheet}>
        <View style={s.grabber} />
        <Text style={s.h3}>Solve together</Text>
        <Text style={s.body}>Send a link. When your friend opens it, you're both on this board with a voice call.</Text>
        {qr ? (
          <View style={{ alignItems: "center", gap: 8 }}>
            <Qr text={link} size={200} dark={theme.ink} light={theme.surface} />
            <Text style={s.hint}>Your friend scans this with their camera.</Text>
          </View>
        ) : (
          <>
            <Pressable
              style={s.btnPrimary}
              onPress={() => void Share.share({ message: `Solve “${title}” with me in Variant Sudoku: ${link}` })}
            >
              <Text style={s.btnPrimaryText}>Share invite link</Text>
            </Pressable>
            <Pressable
              style={s.btn}
              onPress={() => {
                void Clipboard.setStringAsync(link)
                setCopied(true)
              }}
            >
              <Text style={s.btnText}>{copied ? "Copied" : "Copy link"}</Text>
            </Pressable>
          </>
        )}
        <Pressable onPress={() => setQr(!qr)}>
          <Text style={[s.hint, { textDecorationLine: "underline", marginTop: 12 }]}>{qr ? "Share a link instead" : "Next to each other? Show a QR code"}</Text>
        </Pressable>
        <Text style={s.hint}>{status}</Text>
      </View>
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    scrim: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(28,26,23,0.28)", justifyContent: "flex-end" },
    sheet: { backgroundColor: t.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: 1, borderColor: t.line, padding: 16, paddingTop: 8, gap: 8 },
    grabber: { width: 36, height: 4, borderRadius: 99, backgroundColor: t.line, alignSelf: "center", marginBottom: 6 },
    h3: { fontSize: 16, fontWeight: "700", color: t.ink },
    body: { fontSize: 14, lineHeight: 20, color: t.ink2, marginBottom: 6 },
    hint: { fontSize: 12, color: t.ink3 },
    btnPrimary: { height: 48, borderRadius: 8, backgroundColor: t.ink, alignItems: "center", justifyContent: "center" },
    btnPrimaryText: { color: t.bg, fontWeight: "600", fontSize: 15 },
    btn: { height: 48, borderRadius: 8, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" },
    btnText: { color: t.ink, fontWeight: "600", fontSize: 15 },
  })
