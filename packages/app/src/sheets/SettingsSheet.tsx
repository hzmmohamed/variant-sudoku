/**
 * Settings (design/ux-audit §3 Settings): name, toggles, the room server
 * under "Advanced". No Save button: values commit when the sheet closes.
 */
import { useEffect, useRef, useState } from "react"
import { Pressable, Text, TextInput, View } from "react-native"
import { appVersion } from "../feedback"
import type { Settings } from "../storage/types"
import type { Theme } from "../theme"
import { Sheet } from "../ui/Sheet"
import { ToggleRow } from "../ui/kit"

interface Props {
  readonly open: boolean
  readonly onClose: () => void
  readonly theme: Theme
  readonly settings: Settings
  readonly onSave: (s: Partial<Settings>) => void
  readonly onFeedback?: () => void
  /** Show the first-run guide again. */
  readonly onReplayGuide?: () => void
}

export function SettingsSheet({ open, onClose, theme, settings, onSave, onFeedback, onReplayGuide }: Props) {
  const [name, setName] = useState(settings.name)
  const [server, setServer] = useState(settings.server)
  const [advanced, setAdvanced] = useState(false)
  const draft = useRef({ name, server })
  draft.current = { name, server }

  useEffect(() => {
    if (open) {
      setName(settings.name)
      setServer(settings.server)
    }
    // reset on open only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const close = () => {
    onSave({ name: draft.current.name.trim(), server: draft.current.server.trim().replace(/\/+$/, "") })
    onClose()
  }
  const input = { height: 48, borderRadius: 8, borderWidth: 1, borderColor: theme.line, paddingHorizontal: 12, fontSize: 15, color: theme.ink, backgroundColor: theme.surface } as const

  return (
    <Sheet open={open} onClose={close} theme={theme} title="Settings" keyboard="lift" snapPoints={["content"]}>
      <Text style={{ fontSize: 12, fontWeight: "600", color: theme.ink2, marginBottom: 6 }}>Your name</Text>
      <TextInput style={input} value={name} onChangeText={setName} placeholder="Shown to your partner" placeholderTextColor={theme.ink3} accessibilityLabel="Your name" />
      <View style={{ marginTop: 8 }}>
        <ToggleRow theme={theme} label="Show the clock" value={settings.showClock} onChange={(v) => onSave({ showClock: v })} />
        <ToggleRow theme={theme} label="Pause after 5 quiet minutes" value={settings.idlePause} onChange={(v) => onSave({ idlePause: v })} />
        <ToggleRow theme={theme} label="Offer a share card after a screenshot" value={settings.screenshotNudge} onChange={(v) => onSave({ screenshotNudge: v })} />
        <ToggleRow theme={theme} label="Vibrate on input" value={settings.haptics} onChange={(v) => onSave({ haptics: v })} />
        <ToggleRow theme={theme} label="Glow the hint bulb when I seem stuck" value={settings.stuckGlow ?? true} onChange={(v) => onSave({ stuckGlow: v })} />
        <ToggleRow theme={theme} label="Patterns on colours" value={settings.colourPatterns ?? false} onChange={(v) => onSave({ colourPatterns: v })} />
        <ToggleRow theme={theme} label="Add my routes to puzzle maps" value={settings.shareRoutes ?? false} onChange={(v) => onSave({ shareRoutes: v })} />
      </View>
      {onReplayGuide && (
        <Pressable onPress={onReplayGuide} style={{ minHeight: 52, flexDirection: "row", alignItems: "center" }} accessibilityRole="button">
          <Text style={{ flex: 1, fontSize: 16, fontWeight: "500", color: theme.ink }}>Show the guide again</Text>
          <Text style={{ color: theme.ink3 }}>›</Text>
        </Pressable>
      )}
      <Pressable onPress={() => setAdvanced(!advanced)} style={{ minHeight: 52, flexDirection: "row", alignItems: "center" }} accessibilityRole="button" accessibilityState={{ expanded: advanced }}>
        <Text style={{ flex: 1, fontSize: 16, fontWeight: "500", color: theme.ink }}>Advanced</Text>
        <Text style={{ color: theme.ink3 }}>{advanced ? "▾" : "▸"}</Text>
      </Pressable>
      {advanced && (
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: "600", color: theme.ink2 }}>Room server</Text>
          <TextInput style={input} value={server} onChangeText={setServer} placeholder="https://rooms.example.org" placeholderTextColor={theme.ink3} autoCapitalize="none" autoCorrect={false} keyboardType="url" accessibilityLabel="Room server" />
          <Text style={{ fontSize: 12, color: theme.ink3 }}>Both of you connect to this server to solve together. Leave it alone unless you run your own.</Text>
        </View>
      )}
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 16 }}>
        <Text style={{ fontSize: 12, color: theme.ink3 }}>Cellmates {appVersion()}</Text>
        {onFeedback && (
          <Pressable onPress={onFeedback} hitSlop={10}>
            <Text style={{ fontSize: 12, color: theme.me, fontWeight: "600" }}>Send feedback</Text>
          </Pressable>
        )}
      </View>
    </Sheet>
  )
}
