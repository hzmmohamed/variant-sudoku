/**
 * Find puzzles (design/ux-audit §3 Library): where to look, and how to bring
 * a puzzle back. Links out only: puzzles belong to their setters.
 */
import { Linking, Pressable, Text, View } from "react-native"
import { PUZZLE_SOURCES } from "../sources"
import { font, type Theme } from "../theme"
import { Icon } from "../ui/Icon"
import { Sheet } from "../ui/Sheet"
import { Button, SectionLabel } from "../ui/kit"

export function FindPuzzlesSheet({ open, onClose, theme }: { open: boolean; onClose: () => void; theme: Theme }) {
  return (
    <Sheet open={open} onClose={onClose} theme={theme} title="Find puzzles" snapPoints={[0.6, 0.92]} headerRight={<Button theme={theme} kind="text" label="Done" height={44} onPress={onClose} />}>
      <Text style={{ ...font.body, lineHeight: 21, color: theme.ink2 }}>
        This app opens puzzle links. The puzzles belong to the people who set them, so none are bundled here.
      </Text>
      <View style={{ marginTop: 8 }}>
        {PUZZLE_SOURCES.map((src) => (
          <Pressable
            key={src.url}
            onPress={() => void Linking.openURL(src.url)}
            style={({ pressed }) => [{ minHeight: 72, paddingVertical: 12, borderBottomWidth: 1, borderColor: theme.line, flexDirection: "row", alignItems: "center", gap: 12 }, pressed && { backgroundColor: theme.surface2 }]}
            accessibilityRole="link"
          >
            <View style={{ flex: 1 }}>
              <Text style={{ ...font.bodyL, fontWeight: "600", color: theme.ink }}>{src.name}</Text>
              <Text style={{ ...font.footnote, lineHeight: 18, color: theme.ink2, marginTop: 2 }}>{src.blurb}</Text>
            </View>
            <Icon name="external" color={theme.ink2} size={20} />
          </Pressable>
        ))}
      </View>
      <SectionLabel theme={theme}>How to bring one back</SectionLabel>
      {[
        "Open a puzzle on one of those sites.",
        "Copy its link (long-press the “SudokuPad” or “Solve online” link → Copy), or share it to Cellmates.",
        "Come back here and tap Paste.",
      ].map((step, i) => (
        <Text key={i} style={{ ...font.body, lineHeight: 21, color: theme.ink, marginTop: 6 }}>
          {i + 1}. {step}
        </Text>
      ))}
      <Text style={{ ...font.caption, color: theme.ink3, marginTop: 16 }}>Know a good source we should list? Tell us in Send feedback.</Text>
    </Sheet>
  )
}
