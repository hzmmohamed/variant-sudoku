/**
 * The solving screen: top bar (back, title, Rules), board, tools, and the
 * rules sheet over the tools (decision 5A). On tablets the rules sit in the
 * right column above the tools instead.
 */
import { isSolved } from "@variant-sudoku/core"
import { useEffect, useState } from "react"
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { Board } from "./Board"
import type { SavedPuzzle } from "./storage/types"
import type { Theme } from "./theme"
import { Tools } from "./Tools"
import { useSolve } from "./useSolve"

interface Props {
  readonly saved: SavedPuzzle
  readonly theme: Theme
  readonly onSave: (saved: SavedPuzzle) => void
  readonly onBack: () => void
}

export function SolveScreen({ saved, theme, onSave, onBack }: Props) {
  const { width, height } = useWindowDimensions()
  const tablet = width >= 700
  const solve = useSolve(saved.puzzle, {
    events: saved.events,
    onChange: (events, view) =>
      onSave({
        ...saved,
        events,
        updatedAt: Date.now(),
        filled: view.filter((c) => c.value !== null).length,
        solved: isSolved(view, saved.puzzle.meta.solution),
      }),
  })
  // Rules open by themselves the first time a puzzle is opened.
  const [rulesOpen, setRulesOpen] = useState(saved.events.length === 0 && !tablet)
  const s = styles(theme)
  const { meta } = saved.puzzle

  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (rulesOpen) setRulesOpen(false)
      else onBack()
      return true
    })
    return () => sub.remove()
  }, [rulesOpen, onBack])

  const boardSize = Math.floor(tablet ? Math.min(height - 120, width * 0.58) : Math.min(width - 16, 520))
  const rules = <Text style={s.rules}>{meta.rules?.trim() || "No rules text came with this puzzle. Normal sudoku rules probably apply."}</Text>

  return (
    <View style={{ flex: 1, paddingTop: 36, paddingHorizontal: 8, maxWidth: tablet ? undefined : 560, width: "100%", alignSelf: "center" }}>
      <View style={s.topbar}>
        <Pressable onPress={onBack} style={s.iconBtn} accessibilityLabel="Back to puzzles">
          <Text style={{ fontSize: 22, color: theme.ink }}>‹</Text>
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title} numberOfLines={1}>{meta.title ?? "Untitled puzzle"}</Text>
          <Text style={s.sub} numberOfLines={1}>{meta.author ? `by ${meta.author}` : meta.origin}</Text>
        </View>
        {!tablet && (
          <Pressable onPress={() => setRulesOpen(!rulesOpen)} style={[s.chip, rulesOpen && s.chipOn]} accessibilityState={{ selected: rulesOpen }}>
            <Text style={[s.chipText, rulesOpen && s.chipTextOn]}>Rules</Text>
          </Pressable>
        )}
      </View>
      <View style={{ flexDirection: tablet ? "row" : "column", gap: 16, alignItems: tablet ? "flex-start" : "center", flex: 1 }}>
        <Board solve={solve} theme={theme} size={boardSize} />
        <View style={{ flex: 1, alignSelf: "stretch", paddingHorizontal: 4 }}>
          {tablet && <ScrollView style={{ maxHeight: 220, marginBottom: 12 }}>{rules}</ScrollView>}
          <Tools solve={solve} theme={theme} />
          {rulesOpen && (
            <View style={s.sheet}>
              <View style={s.grabber} />
              <Text style={s.sheetTitle}>Rules</Text>
              <ScrollView>{rules}</ScrollView>
            </View>
          )}
        </View>
      </View>
    </View>
  )
}

const styles = (t: Theme) =>
  StyleSheet.create({
    topbar: { height: 52, flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    title: { fontSize: 16, fontWeight: "700", color: t.ink },
    sub: { fontSize: 12, color: t.ink2 },
    chip: { height: 32, paddingHorizontal: 12, borderRadius: 99, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, justifyContent: "center" },
    chipOn: { backgroundColor: t.ink, borderColor: t.ink },
    chipText: { fontSize: 13, fontWeight: "500", color: t.ink2 },
    chipTextOn: { color: t.bg },
    sheet: { position: "absolute", left: -12, right: -12, top: -8, bottom: 0, backgroundColor: t.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: 1, borderColor: t.line, paddingHorizontal: 16, paddingTop: 8 },
    grabber: { width: 36, height: 4, borderRadius: 99, backgroundColor: t.line, alignSelf: "center", marginBottom: 10 },
    sheetTitle: { fontSize: 16, fontWeight: "700", color: t.ink, marginBottom: 6 },
    rules: { fontSize: 14, lineHeight: 20, color: t.ink },
  })
