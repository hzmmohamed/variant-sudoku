/**
 * Palette picker (design/palettes): one tile per palette, drawn in that
 * palette's colours for the scheme on screen now. The top of the tile is a
 * 2×2 corner of its board (surface, grid, a given 5, your 3 in a selected
 * cell); the bottom is its page colour with three dots (your colour, your
 * partner's, the selection). The chosen tile has an ink ring and a check.
 * Announced as a radio group.
 */
import { Pressable, Text, View } from "react-native"
import { font, mix, palettes, radius, space, type Theme } from "../theme"
import { Icon } from "./Icon"

const TILE_H = 80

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
                      height: TILE_H,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      borderColor: on ? t.lineStrong : theme.lineStrong,
                      overflow: "hidden",
                      opacity: pressed ? 0.86 : 1,
                    }}
                  >
                    <MiniBoard t={t} />
                    <View style={{ flex: 2, backgroundColor: t.bg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 }}>
                      {[t.accent, t.partner, t.selectEdge].map((c, i) => (
                        <View key={i} style={{ width: 10, height: 10, borderRadius: radius.pill, backgroundColor: c }} />
                      ))}
                    </View>
                  </View>
                  {on && (
                    <View style={{ position: "absolute", right: -6, top: -6, width: 20, height: 20, borderRadius: radius.pill, backgroundColor: theme.ink, alignItems: "center", justifyContent: "center" }}>
                      <Icon name="check" color={theme.bg} size={16} />
                    </View>
                  )}
                </View>
                <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ ...font.footnote, fontWeight: "600", color: on ? theme.ink : theme.ink2 }}>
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

/** A 2×2 corner of the board: a given 5, your 3 in the selected cell, its outline in the selection edge. */
function MiniBoard({ t }: { t: Theme }) {
  const tint = mix(t.surface, t.select, 0.45)
  return (
    <View style={{ flex: 3, backgroundColor: t.surface, borderBottomWidth: 1.5, borderColor: t.gridThick }}>
      {[0, 1].map((r) => (
        <View key={r} style={{ flex: 1, flexDirection: "row", borderTopWidth: r ? 1 : 0, borderColor: t.gridThin }}>
          {[0, 1].map((c) => {
            const selected = r === 0 && c === 1
            return (
              <View
                key={c}
                style={[
                  { flex: 1, borderLeftWidth: c ? 1 : 0, borderColor: t.gridThin, alignItems: "center", justifyContent: "center" },
                  selected && { backgroundColor: tint, borderWidth: 1.5, borderColor: t.selectEdge },
                ]}
              >
                {r === 0 && c === 0 && <Text style={{ ...font.footnote, lineHeight: 16, fontWeight: "600", color: t.given }} maxFontSizeMultiplier={1}>5</Text>}
                {selected && <Text style={{ ...font.footnote, lineHeight: 16, fontWeight: "500", color: t.entered }} maxFontSizeMultiplier={1}>3</Text>}
              </View>
            )
          })}
        </View>
      ))}
    </View>
  )
}
