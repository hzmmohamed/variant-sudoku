/**
 * The hint panel (design/hints 8B, 9A, 10A, 5): it takes the number pad's
 * place at exactly the pad's height, so nothing on the vertical axis moves.
 * Rungs: the spots, then what (the technique, named), then show (the marks it
 * strikes). A mistake comes first, unit then cell, and hides the spots.
 */
import type { CellView } from "@variant-sudoku/core"
import { applyHintOps, clearMistakeOps, explainerFor } from "@variant-sudoku/core"
import { Pressable, ScrollView, Text, View } from "react-native"
import { font, radius, type Theme } from "../theme"
import { Icon } from "../ui/Icon"
import { Button } from "../ui/kit"
import { coverageLine, type Line, mistakeCellLine, mistakeWhereLine, nothingLine, plain, showLine, solvedLine, spotsLine, whatLine } from "./copy"
import type { HintState } from "./useHint"
import { VideoLink } from "./VideoLink"

interface Props {
  readonly theme: Theme
  readonly state: HintState
  readonly view: ReadonlyArray<CellView>
  readonly cols: number
  readonly height: number
  readonly me: string
  /** In a room: who asked, and who else sees it. */
  readonly room?: { readonly nameOf: (actor: string) => string; readonly partner: string } | undefined
  readonly onReadRules: () => void
  readonly onExplain: (technique: string) => void
}

interface Action {
  readonly label: string
  readonly onPress: () => void
  readonly kind?: "primary" | "secondary" | "text"
}

export function HintPanel({ theme, state, view, cols, height, me, room, onReadRules, onExplain }: Props) {
  const { hint, spot, empty } = state
  let rung = 0
  let line: Line = []
  let actions: Array<Action> = []
  let foot: Action | undefined
  let showCoverage = false

  if (!hint || empty) {
    if (empty?._tag === "Gone") {
      line = [empty.why]
      actions = [
        { label: "Look again", onPress: state.ask },
        { label: "Back to the pad", onPress: state.later, kind: "secondary" },
      ]
    } else if (empty?._tag === "Solved") {
      line = solvedLine
    } else {
      line = nothingLine
      showCoverage = true
      actions = [{ label: "Read the rules", onPress: onReadRules, kind: "secondary" }]
    }
  } else if (!spot) {
    line = spotsLine(hint.spots.length)
    showCoverage = true
    actions = [{ label: "Pick the easiest", onPress: () => state.openSpot(0) }]
  } else if (spot.technique === "mistake") {
    rung = hint.rung
    if (hint.rung < 2) {
      line = mistakeWhereLine(spot)
      actions = [
        { label: "Which cell?", onPress: state.climb },
        { label: "I’ll find it", onPress: state.later, kind: "secondary" },
      ]
    } else {
      line = mistakeCellLine(spot, view, cols)
      const fix = clearMistakeOps(spot, view).length > 0
      actions = fix
        ? [
            { label: "Clear it", onPress: state.apply },
            { label: "Leave it", onPress: state.later, kind: "secondary" },
          ]
        : [{ label: "I’ll fix it", onPress: state.later, kind: "secondary" }]
    }
  } else {
    rung = hint.rung
    foot = { label: "All spots", onPress: state.allSpots, kind: "text" }
    if (hint.rung < 3) {
      line = whatLine(spot)
      actions = [{ label: "Show me", onPress: state.climb }]
      if (explainerFor(spot.technique)) actions.push({ label: "What’s that?", onPress: () => onExplain(spot.technique), kind: "text" })
    } else {
      line = showLine(spot, view, cols)
      const places = spot.placements.length > 0
      actions = [
        ...(applyHintOps(spot, view).length > 0 ? [{ label: places ? "Write it in" : "Cross them out", onPress: state.apply }] : []),
        { label: "I’ll do it", onPress: state.later, kind: "secondary" as const },
      ]
    }
  }

  const coverage = showCoverage ? coverageLine(state.coverage) : undefined
  const asker = hint && room ? (hint.asker === me ? `You asked · ${room.partner} sees this too` : `${room.nameOf(hint.asker)} asked · you both see this`) : undefined
  const askerColour = hint?.asker === me ? theme.me : theme.partner

  return (
    <View
      style={{ height, borderRadius: radius.md, borderWidth: 1.5, borderColor: theme.hint, backgroundColor: theme.surface, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 }}
      accessibilityLabel="Hint"
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 28 }}>
        <View style={{ flex: 1, flexDirection: "row", gap: 4 }} accessible accessibilityLabel={rung === 0 ? "Hint spots" : `Hint, step ${rung} of 3`}>
          {[1, 2, 3].map((k) => (
            <View key={k} style={{ flex: 1, height: 4, borderRadius: radius.pill, backgroundColor: k <= rung ? theme.hint : theme.surface2 }} />
          ))}
        </View>
        <Pressable
          onPress={state.close}
          hitSlop={10}
          style={{ width: 32, height: 28, alignItems: "center", justifyContent: "center" }}
          accessibilityRole="button"
          accessibilityLabel="Close the hint"
        >
          <Icon name="close" color={theme.ink2} size={20} />
        </Pressable>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 4, paddingBottom: 4 }}>
        <Text style={{ ...font.body, color: theme.ink }} accessibilityLiveRegion="polite" accessibilityLabel={plain(line)}>
          {line.map((r, i) =>
            typeof r === "string" ? (
              r
            ) : (
              <Text key={i} style={{ fontWeight: "700" }}>
                {r.b}
              </Text>
            ),
          )}
        </Text>
        {spot && spot.technique !== "mistake" && hint && hint.rung === 2 && <VideoLink technique={spot.technique} theme={theme} />}
        {coverage && <Text style={{ ...font.footnote, color: theme.ink2 }}>{coverage}</Text>}
        {asker && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: radius.pill, backgroundColor: askerColour }} />
            <Text style={{ fontSize: 12, color: theme.ink2 }}>{asker}</Text>
          </View>
        )}
      </ScrollView>
      {(actions.length > 0 || foot) && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {actions.map((a) => (
            <Button key={a.label} theme={theme} label={a.label} onPress={a.onPress} kind={a.kind ?? "primary"} height={40} style={{ paddingHorizontal: 12 }} />
          ))}
          {foot && (
            <Pressable onPress={foot.onPress} style={{ marginLeft: "auto", height: 40, flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 4 }} accessibilityRole="button" accessibilityLabel="Back to all spots">
              <Icon name="chevronLeft" color={theme.ink2} size={16} />
              <Text style={{ fontSize: 13, color: theme.ink2, fontWeight: "600" }}>{foot.label}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  )
}
