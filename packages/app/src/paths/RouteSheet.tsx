/**
 * Asking to share a route, at the solved moment (design/solve-paths 3A):
 * shows exactly what would be shared, with "always" for next time.
 */
import type { Puzzle } from "@variant-sudoku/core"
import { useState } from "react"
import { Text, View } from "react-native"
import type { Theme } from "../theme"
import { Sheet } from "../ui/Sheet"
import { Button, ToggleRow } from "../ui/kit"
import { RouteStrip } from "./RouteGlyph"

export function RouteSheet({ open, theme, puzzle, route, together, adding, onAdd, onClose }: {
  open: boolean
  theme: Theme
  puzzle: Puzzle
  route: ReadonlyArray<number>
  together: boolean
  adding: boolean
  /** `always`: add routes from now on without asking. */
  onAdd: (always: boolean) => void
  onClose: () => void
}) {
  const [always, setAlways] = useState(false)
  return (
    <Sheet open={open} onClose={onClose} theme={theme} title="Add your route to the map?" snapPoints={["content"]}>
      <Text style={{ fontSize: 14, lineHeight: 20, color: theme.ink2 }}>
        Only the order you finished the boxes in is shared{together ? ", once for the whole room" : ""}. No names, times or digits.
      </Text>
      <View style={{ alignItems: "center", marginVertical: 14 }}>
        <RouteStrip puzzle={puzzle} route={route} mine size={22} theme={theme} />
      </View>
      <ToggleRow theme={theme} label="Always add my routes" value={always} onChange={setAlways} />
      <Text style={{ fontSize: 12, color: theme.ink2, marginTop: 4 }}>You can change this in Settings.</Text>
      <View style={{ gap: 8, marginTop: 14 }}>
        <Button theme={theme} label={adding ? "Adding…" : "Add route and see the map"} disabled={adding} onPress={() => onAdd(always)} />
        <Button theme={theme} kind="text" label="Not now" onPress={onClose} height={44} />
      </View>
    </Sheet>
  )
}
