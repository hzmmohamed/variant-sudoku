/**
 * Tools under the board (decision 1A): a mode bar, then the digit pad with
 * undo / redo / delete, or in Colour mode the colour pad with the Alternate
 * chain controls (decision 2A).
 */
import { Pressable, StyleSheet, Text, View } from "react-native"
import type { Theme } from "./theme"
import type { Mode, Solve } from "./useSolve"

const MODES: ReadonlyArray<readonly [Mode, string]> = [
  ["digit", "Digit"],
  ["corner", "Corner"],
  ["centre", "Centre"],
  ["colour", "Colour"],
  ["pen", "Pen"],
]

export function Tools({ solve, theme }: { solve: Solve; theme: Theme }) {
  const s = styles(theme)
  return (
    <View style={{ gap: 10 }}>
      <View style={s.modebar} accessibilityRole="tablist">
        {MODES.map(([mode, label]) => {
          const on = solve.mode === mode
          return (
            <Pressable key={mode} onPress={() => solve.setMode(mode)} style={[s.mode, on && s.modeOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[s.modeText, on && s.modeTextOn]}>{label}</Text>
            </Pressable>
          )
        })}
      </View>
      {solve.mode === "colour" ? (
        <ColourPad solve={solve} theme={theme} />
      ) : solve.mode === "pen" ? (
        <PenPad solve={solve} theme={theme} />
      ) : (
        <DigitPad solve={solve} theme={theme} />
      )}
    </View>
  )
}

function DigitPad({ solve, theme }: { solve: Solve; theme: Theme }) {
  const s = styles(theme)
  const fn: ReadonlyArray<readonly [string, () => void, string]> = [
    ["↶", solve.pressUndo, "Undo"],
    ["↷", solve.pressRedo, "Redo"],
    ["⌫", solve.pressDelete, "Delete"],
  ]
  // Digits the puzzle uses: 1..size for grids up to 9 (a 6×6 shows 1–6).
  const size = Math.min(9, Math.max(solve.puzzle.rows, solve.puzzle.cols))
  const rows = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"]].map((r) => r.map((d) => (Number(d) <= size ? d : "")))
  return (
    <View style={{ gap: 6 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: 6 }}>
          {row.map((d, i) =>
            d === "" ? (
              <View key={`blank${i}`} style={[s.key, { opacity: 0 }]} />
            ) : (
            <Pressable
              key={d}
              onPress={() => solve.pressKey(d)}
              onLongPress={() => solve.selectDigit(d)}
              style={({ pressed }) => [s.key, pressed && s.keyPressed]}
              accessibilityLabel={`Digit ${d}`}
            >
              <Text style={s.keyText}>{d}</Text>
            </Pressable>
            ),
          )}
          <Pressable onPress={fn[r]![1]} style={({ pressed }) => [s.key, s.keyFn, pressed && s.keyPressed]} accessibilityLabel={fn[r]![2]}>
            <Text style={s.keyFnText}>{fn[r]![0]}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  )
}

function PenPad({ solve, theme }: { solve: Solve; theme: Theme }) {
  const s = styles(theme)
  const mine = solve.pen.filter((p) => p.actor === solve.actor).length
  const buttons: ReadonlyArray<readonly [string, () => void, string]> = [
    ["↶ Undo", solve.pressUndo, "Undo"],
    ["↷ Redo", solve.pressRedo, "Redo"],
    [`⌫ Clear my lines${mine ? ` (${mine})` : ""}`, solve.pressDelete, "Clear my pen lines"],
  ]
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.hint}>Drag on the board to draw a line through cell centres and corners. Tap a line to erase it.</Text>
      {buttons.map(([label, onPress, a11y]) => (
        <Pressable key={a11y} onPress={onPress} style={({ pressed }) => [s.penBtn, pressed && s.keyPressed]} accessibilityLabel={a11y}>
          <Text style={s.keyFnText}>{label}</Text>
        </Pressable>
      ))}
    </View>
  )
}

function ColourPad({ solve, theme }: { solve: Solve; theme: Theme }) {
  const s = styles(theme)
  const { chain } = solve
  const swatches = [1, 2, 3, 4, 5, 6, 7, 8, 9]
  const chip = (label: string, on: boolean, onPress: () => void, colour?: string) => (
    <Pressable onPress={onPress} style={[s.chip, on && s.chipOn]}>
      {colour && <View style={[s.chipSwatch, { backgroundColor: colour }]} />}
      <Text style={[s.chipText, on && s.chipTextOn]}>{label}</Text>
    </Pressable>
  )
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        {chip("⇄ Alternate", chain.on, () => solve.setChainOn(!chain.on))}
        {chain.on && chip("A", chain.next === "a", () => solve.setChainNext("a"), theme.colours[chain.a])}
        {chain.on && chip("B", chain.next === "b", () => solve.setChainNext("b"), theme.colours[chain.b])}
        {chain.on && chain.cells.length > 1 && chip("Swap", false, solve.swapChain)}
      </View>
      <Text style={s.hint}>{chain.on ? "Tap cells along the chain; colours alternate." : "Select cells, then tap a colour."}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {swatches.map((k) => (
          <Pressable key={k} onPress={() => solve.pressKey(String(k))} style={({ pressed }) => [s.swatchKey, pressed && s.keyPressed]} accessibilityLabel={`Colour ${k}`}>
            <View style={[s.swatch, { backgroundColor: theme.colours[k] }]} />
          </Pressable>
        ))}
        <Pressable onPress={solve.pressDelete} style={[s.swatchKey, s.keyFn]} accessibilityLabel="Clear colours">
          <Text style={s.keyFnText}>⌫</Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    modebar: { flexDirection: "row", gap: 4, padding: 4, backgroundColor: t.surface2, borderRadius: 12 },
    mode: { flex: 1, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 8 },
    modeOn: { backgroundColor: t.surface, borderWidth: 1, borderColor: t.line },
    modeText: { fontSize: 13, fontWeight: "600", color: t.ink2 },
    modeTextOn: { color: t.ink },
    key: { flex: 1, height: 62, alignItems: "center", justifyContent: "center", backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, borderRadius: 12 },
    keyPressed: { backgroundColor: t.surface2, borderColor: t.ink3 },
    keyText: { fontSize: 26, fontWeight: "500", color: t.ink },
    keyFn: { backgroundColor: t.surface2 },
    penBtn: { height: 52, alignItems: "center", justifyContent: "center", backgroundColor: t.surface2, borderWidth: 1, borderColor: t.line, borderRadius: 12 },
    keyFnText: { fontSize: 18, color: t.ink2 },
    chip: { height: 32, paddingHorizontal: 12, borderRadius: 99, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, flexDirection: "row", alignItems: "center", gap: 6 },
    chipOn: { backgroundColor: t.ink, borderColor: t.ink },
    chipText: { fontSize: 13, fontWeight: "500", color: t.ink2 },
    chipTextOn: { color: t.bg },
    chipSwatch: { width: 16, height: 16, borderRadius: 4 },
    hint: { fontSize: 12, color: t.ink3 },
    swatchKey: { width: "18.5%", height: 52, padding: 4, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" },
    swatch: { flex: 1, alignSelf: "stretch", borderRadius: 8 },
  })
