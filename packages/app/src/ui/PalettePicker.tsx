/**
 * Palette picker (design/palettes): one tile per palette, each a tiny board
 * drawn in that palette's colours for the scheme on screen now: paper,
 * thin and thick grid, a given digit, and a selected cell holding one of
 * your digits. The chosen tile has an ink ring and a check. Announced as a
 * radio group.
 */
import { Pressable, Text, View } from "react-native"
import { mix, palettes, radius, space, type Theme } from "../theme"
import { Icon } from "./Icon"

export function PalettePicker({ theme, value, onChange }: { theme: Theme; value: string; onChange: (id: string) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Colour palette" style={{ flexDirection: "row", gap: space.sm }}>
      {palettes.map((p) => {
        const on = p.id === value
        const t = p[theme.scheme]
        return (
          <Pressable
            key={p.id}
            onPress={() => onChange(p.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${p.name} palette`}
            style={{ flex: 1, alignItems: "center", gap: 6, minHeight: 44 }}
          >
            {({ pressed }) => (
              <>
                <View style={{ alignSelf: "stretch", padding: 2, borderRadius: radius.md + 3, borderWidth: 2, borderColor: on ? theme.ink : "transparent" }}>
                  <View
                    style={{
                      aspectRatio: 1,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      borderColor: on ? t.lineStrong : theme.lineStrong,
                      backgroundColor: t.bg,
                      padding: 7,
                      opacity: pressed ? 0.8 : 1,
                    }}
                  >
                    <MiniBoard t={t} />
                  </View>
                  {on && (
                    <View style={{ position: "absolute", right: -6, top: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: theme.ink, alignItems: "center", justifyContent: "center" }}>
                      <Icon name="check" color={theme.bg} size={14} />
                    </View>
                  )}
                </View>
                <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontSize: 12, lineHeight: 16, fontWeight: on ? "700" : "500", color: on ? theme.ink : theme.ink2 }}>
                  {p.short ?? p.name}
                </Text>
              </>
            )}
          </Pressable>
        )
      })}
    </View>
  )
}

/** 3×3 cells: a given 5 top-left, your 3 in the selected centre cell. */
function MiniBoard({ t }: { t: Theme }) {
  const tint = mix(t.surface, t.select, 0.45)
  return (
    <View style={{ flex: 1, borderWidth: 1.5, borderColor: t.gridThick, borderRadius: 2, backgroundColor: t.surface, overflow: "hidden" }}>
      {[0, 1, 2].map((r) => (
        <View key={r} style={{ flex: 1, flexDirection: "row", borderTopWidth: r ? 1 : 0, borderColor: t.gridThin }}>
          {[0, 1, 2].map((c) => (
            <View
              key={c}
              style={{ flex: 1, borderLeftWidth: c ? 1 : 0, borderColor: t.gridThin, alignItems: "center", justifyContent: "center", backgroundColor: r === 1 && c === 1 ? tint : undefined }}
            >
              {r === 0 && c === 0 && <Text style={{ fontSize: 10, lineHeight: 12, fontWeight: "600", color: t.given }} maxFontSizeMultiplier={1}>5</Text>}
              {r === 1 && c === 1 && <Text style={{ fontSize: 10, lineHeight: 12, fontWeight: "500", color: t.entered }} maxFontSizeMultiplier={1}>3</Text>}
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}
