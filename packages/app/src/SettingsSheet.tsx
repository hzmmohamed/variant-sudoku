/** Settings: your name (shown to your partner) and the room server. */
import { useState } from "react"
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native"
import type { Settings } from "./storage/types"
import type { Theme } from "./theme"

export function SettingsSheet({ theme, settings, reason, onSave, onClose }: { theme: Theme; settings: Settings; reason?: string; onSave: (s: Partial<Settings>) => void; onClose: () => void }) {
  const s = styles(theme)
  const [name, setName] = useState(settings.name)
  const [server, setServer] = useState(settings.server)
  return (
    <View style={s.scrim}>
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close settings" />
      <View style={s.sheet}>
        <View style={s.grabber} />
        <Text style={s.h3}>Settings</Text>
        {reason && <Text style={[s.hint, { color: theme.partner }]}>{reason}</Text>}
        <Text style={s.label}>Your name</Text>
        <TextInput style={s.input} value={name} onChangeText={setName} placeholder="Shown to your partner" placeholderTextColor={theme.ink3} accessibilityLabel="Your name" />
        <Text style={s.label}>Room server</Text>
        <TextInput
          style={s.input}
          value={server}
          onChangeText={setServer}
          placeholder="https://rooms.example.org"
          placeholderTextColor={theme.ink3}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel="Room server"
        />
        <Text style={s.hint}>Needed to solve together: both of you connect to it. Run your own with packages/server (see the README).</Text>
        <Pressable
          style={s.btnPrimary}
          onPress={() => {
            onSave({ name: name.trim(), server: server.trim().replace(/\/+$/, "") })
            onClose()
          }}
        >
          <Text style={s.btnPrimaryText}>Save</Text>
        </Pressable>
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
    label: { fontSize: 12, fontWeight: "600", color: t.ink2, marginTop: 6 },
    input: { height: 48, borderRadius: 8, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, paddingHorizontal: 12, fontSize: 15, color: t.ink },
    hint: { fontSize: 12, color: t.ink3 },
    btnPrimary: { height: 48, borderRadius: 8, backgroundColor: t.ink, alignItems: "center", justifyContent: "center", marginTop: 6 },
    btnPrimaryText: { color: t.bg, fontWeight: "600", fontSize: 15 },
  })
