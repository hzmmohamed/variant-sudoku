/**
 * Settings (design/ux-audit §3 Settings): name, appearance (light/dark and
 * the colour palette, design/palettes), toggles, the room server under
 * "Advanced". No Save button: text values commit when the sheet closes;
 * appearance and toggles apply at once.
 */
import { useEffect, useRef, useState } from "react"
import { Text, View } from "react-native"
import { appVersion } from "../feedback"
import type { Settings } from "../storage/types"
import { DEFAULT_PALETTE, font, space, type Theme } from "../theme"
import { Button, FieldLabel, LinkRow, Segmented, TextField, ToggleRow } from "../ui/kit"
import { PalettePicker } from "../ui/PalettePicker"
import { Sheet } from "../ui/Sheet"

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

const APPEARANCE = [
  ["system", "System"],
  ["light", "Light"],
  ["dark", "Dark"],
] as const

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

  return (
    <Sheet open={open} onClose={close} theme={theme} title="Settings" keyboard="lift" snapPoints={["content"]} headerRight={<Button theme={theme} kind="text" label="Done" height={44} onPress={close} />}>
      <FieldLabel theme={theme}>Your name</FieldLabel>
      <TextField
        theme={theme}
        value={name}
        onChangeText={setName}
        placeholder="Shown to your partner"
        accessibilityLabel="Your name"
      />

      <View style={{ marginTop: space.xl, gap: space.md }}>
        <FieldLabel theme={theme}>Appearance</FieldLabel>
        <Segmented theme={theme} label="Appearance" options={APPEARANCE} value={settings.appearance ?? "system"} onChange={(v) => onSave({ appearance: v })} />
        <PalettePicker theme={theme} value={settings.palette ?? DEFAULT_PALETTE} onChange={(id) => onSave({ palette: id })} />
      </View>

      <View style={{ marginTop: space.xl }}>
        <FieldLabel theme={theme}>Solving</FieldLabel>
        <ToggleRow theme={theme} label="Show the clock" value={settings.showClock} onChange={(v) => onSave({ showClock: v })} />
        <ToggleRow theme={theme} label="Pause after 5 quiet minutes" value={settings.idlePause} onChange={(v) => onSave({ idlePause: v })} />
        <ToggleRow theme={theme} label="Vibrate on input" value={settings.haptics} onChange={(v) => onSave({ haptics: v })} />
        <ToggleRow theme={theme} label="Glow the hint bulb when I seem stuck" value={settings.stuckGlow ?? true} onChange={(v) => onSave({ stuckGlow: v })} />
        <ToggleRow theme={theme} label="Patterns on colours" value={settings.colourPatterns ?? false} onChange={(v) => onSave({ colourPatterns: v })} />
      </View>

      <View style={{ marginTop: space.xl }}>
        <FieldLabel theme={theme}>Sharing</FieldLabel>
        <ToggleRow theme={theme} label="Offer a share card after a screenshot" value={settings.screenshotNudge} onChange={(v) => onSave({ screenshotNudge: v })} />
        <ToggleRow theme={theme} label="Add my routes to puzzle maps" value={settings.shareRoutes ?? false} onChange={(v) => onSave({ shareRoutes: v })} />
      </View>

      <View style={{ marginTop: space.xl }}>
        {onReplayGuide && <LinkRow theme={theme} label="Show the guide again" onPress={onReplayGuide} />}
        <LinkRow theme={theme} label="Advanced" onPress={() => setAdvanced(!advanced)} expanded={advanced} />
      </View>
      {advanced && (
        <View style={{ gap: 6, marginTop: space.md }}>
          <FieldLabel theme={theme}>Room server</FieldLabel>
          <TextField
            theme={theme}
            value={server}
            onChangeText={setServer}
            placeholder="https://rooms.example.org"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="Room server"
          />
          <Text style={{ ...font.caption, color: theme.ink2 }}>Both of you connect to this server to solve together. Leave it alone unless you run your own.</Text>
        </View>
      )}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: space.md }}>
        <Text style={{ ...font.caption, color: theme.ink2 }}>Cellmates {appVersion()}</Text>
        {onFeedback && (
          <Button theme={theme} kind="link" label="Send feedback" height={44} onPress={onFeedback} style={{ paddingHorizontal: space.sm }} />
        )}
      </View>
    </Sheet>
  )
}
