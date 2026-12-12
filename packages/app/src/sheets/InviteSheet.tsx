/**
 * Invite (decision 7A, design/ux-audit §3 Together): live status on top,
 * share or copy the link, or a QR code side by side. Closes itself 800 ms
 * after the friend arrives.
 */
import { type Invite, inviteUrl } from "@variant-sudoku/core"
import * as Clipboard from "expo-clipboard"
import { useEffect, useState } from "react"
import { Pressable, Share, Text, TextInput, View } from "react-native"
import { Qr } from "../collab/Qr"
import type { Theme } from "../theme"
import { Sheet } from "../ui/Sheet"
import { Button } from "../ui/kit"

interface Props {
  readonly open: boolean
  readonly onClose: () => void
  readonly theme: Theme
  readonly invite: Invite | undefined
  readonly title: string
  readonly peerName: string | undefined
  readonly connected: boolean
  /** Ask for a name first when the user hasn't set one. */
  readonly name: string
  readonly onName: (name: string) => void
  /** No room server: offer to open settings instead. */
  readonly onOpenSettings: () => void
}

export function InviteSheet({ open, onClose, theme, invite, title, peerName, connected, name, onName, onOpenSettings }: Props) {
  const [qr, setQr] = useState(false)
  const [copied, setCopied] = useState(false)
  const [draftName, setDraftName] = useState(name)

  useEffect(() => {
    if (open) {
      setQr(false)
      setCopied(false)
      setDraftName(name)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  // The friend arrived: say so, then get out of the way.
  useEffect(() => {
    if (!open || !peerName) return
    const t = setTimeout(onClose, 800)
    return () => clearTimeout(t)
  }, [open, peerName, onClose])

  const commitName = () => {
    if (draftName.trim() && draftName.trim() !== name) onName(draftName.trim())
  }

  if (!invite) {
    return (
      <Sheet open={open} onClose={onClose} theme={theme} title="Solve together">
        <Text style={{ fontSize: 15, color: theme.ink2, marginBottom: 12 }}>Solving together needs a room server.</Text>
        <Button theme={theme} label="Open settings" onPress={onOpenSettings} />
      </Sheet>
    )
  }
  const link = inviteUrl(invite)
  const status = peerName ? `${peerName} is here.` : connected ? "Waiting for your friend to open the link." : "Connecting to the room…"
  return (
    <Sheet open={open} onClose={() => (commitName(), onClose())} theme={theme} title="Solve together" keyboard="lift">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: peerName ? theme.me : theme.ink3 }} />
        <Text style={{ fontSize: 14, color: peerName ? theme.me : theme.ink2, fontWeight: peerName ? "600" : "400" }} accessibilityLiveRegion="polite">
          {status}
        </Text>
      </View>
      <Text style={{ fontSize: 14, lineHeight: 20, color: theme.ink2, marginBottom: 12 }}>
        Send a link. When your friend opens it, you're both on this board. A voice call is there if you want one.
      </Text>
      {!name && (
        <TextInput
          value={draftName}
          onChangeText={setDraftName}
          onBlur={commitName}
          placeholder="Your name (shown to your partner)"
          placeholderTextColor={theme.ink3}
          style={{ height: 48, borderRadius: 8, borderWidth: 1, borderColor: theme.lineStrong, paddingHorizontal: 12, fontSize: 15, color: theme.ink, marginBottom: 12 }}
          accessibilityLabel="Your name"
        />
      )}
      {qr ? (
        <View style={{ alignItems: "center", gap: 8 }}>
          <Qr text={link} size={200} dark={theme.ink} light={theme.surface} />
          <Text style={{ fontSize: 12, color: theme.ink3 }}>Your friend scans this with their camera.</Text>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <Button
            theme={theme}
            label="Share invite link"
            onPress={() => {
              commitName()
              void Share.share({ message: `Solve “${title}” with me in Cellmates: ${link}` })
            }}
          />
          <Button
            theme={theme}
            kind="secondary"
            label={copied ? "Copied" : "Copy link"}
            onPress={() => {
              void Clipboard.setStringAsync(link)
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            }}
          />
        </View>
      )}
      <Pressable onPress={() => setQr(!qr)} style={{ minHeight: 44, justifyContent: "center", marginTop: 4 }}>
        <Text style={{ fontSize: 14, color: theme.accent, fontWeight: "600", textAlign: "center" }}>{qr ? "Share a link instead" : "Side by side? Show a QR code"}</Text>
      </Pressable>
    </Sheet>
  )
}
