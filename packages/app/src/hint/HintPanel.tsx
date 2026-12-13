/**
 * The hint panel (design/hints 8B, 9A, 10A, 5): it takes the number pad's
 * place at exactly the pad's height, so nothing on the vertical axis moves.
 * Rungs: the spots, then what (the technique, named), then show (the marks it
 * strikes). A mistake comes first, unit then cell, and hides the spots.
 * From the spots, "Which cell is next?" (design/sure-cell 1A) takes a fourth
 * rung: the ringed cell, then what and show for the first step of its chain.
 *
 * On the kit: 44 px actions and close (IconButton), a caps "Hint" label at
 * the spots, the three-step bar from the first rung.
 */
import type { CellView } from "@variant-sudoku/core"
import { applyHintOps, clearMistakeOps, explainerFor } from "@variant-sudoku/core"
import { Pressable, ScrollView, Text, View } from "react-native"
import { font, radius, space, type Theme } from "../theme"
import { padHeight } from "../Tools"
import { Icon } from "../ui/Icon"
import { Button, IconButton, labelText } from "../ui/kit"
import {
  coverageLine,
  type Line,
  mistakeCellLine,
  mistakeWhereLine,
  noCellLine,
  nothingLine,
  plain,
  reachLine,
  showLine,
  solvedLine,
  spotsLine,
  sureCellLine,
  sureCoverageLine,
  whatLine,
} from "./copy"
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
  readonly kind?: "primary" | "secondary" | "text" | "link"
}

/** A line's runs, the bold ones bold. */
const runs = (line: Line) =>
  line.map((r, i) =>
    typeof r === "string" ? (
      r
    ) : (
      <Text key={i} style={{ fontWeight: "700" }}>
        {r.b}
      </Text>
    ),
  )

export function HintPanel({ theme, state, view, cols, height, me, room, onReadRules, onExplain }: Props) {
  const { hint, spot, sure, empty } = state
  let rung = 0
  /** How many rungs the bar shows: 3 by the spots, 4 by the cell. */
  let steps = 3
  let line: Line = []
  let actions: Array<Action> = []
  let foot: Action | undefined
  let showCoverage = false
  /** The count under the spots (3A). */
  let count: Line | undefined
  /** "1 of 3" on the cell rung (2A). */
  let tally: string | undefined
  let note: string | undefined

  if (!hint || empty) {
    if (empty?._tag === "Gone") {
      line = [empty.why]
      actions = [
        { label: "Look again", onPress: state.ask },
        { label: "Back to the pad", onPress: state.later, kind: "secondary" },
      ]
    } else if (empty?._tag === "Solved") {
      line = solvedLine
      actions = [{ label: "Back to the pad", onPress: state.later }]
    } else if (empty?._tag === "NoCell") {
      line = noCellLine
      showCoverage = true
      actions = [
        ...(hint && hint.spots.length > 0 ? [{ label: "All spots", onPress: state.allSpots }] : []),
        { label: "Read the rules", onPress: onReadRules, kind: "secondary" as const },
      ]
    } else {
      line = nothingLine
      showCoverage = true
      actions = [{ label: "Read the rules", onPress: onReadRules, kind: "secondary" }]
    }
  } else if (sure && hint.sure && hint.rung < 2) {
    steps = 4
    rung = 2
    const n = hint.sure.cells.length
    tally = `${hint.sure.at + 1} of ${n}`
    line = sureCellLine(sure, hint.sure.at === 0, cols)
    note = sureCoverageLine(state.coverage)
    actions = [{ label: sure.depth > 1 ? "Where do I start?" : "What should I look for?", onPress: state.climb }]
    if (n > 1) actions.push({ label: "Another cell", onPress: state.anotherCell, kind: "secondary" })
  } else if (!spot) {
    line = spotsLine(hint.spots.length)
    showCoverage = true
    count = hint.reach ? reachLine(hint.reach) : undefined
    actions = [
      ...(hint.spots.length > 0 ? [{ label: hint.spots.length === 1 ? "Show me where" : "Pick the easiest", onPress: () => state.openSpot(0) }] : []),
      ...(hint.reach ? [{ label: "Which cell is next?", onPress: state.whichCell, kind: "secondary" as const }] : []),
    ]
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
    if (sure) {
      steps = 4
      rung = hint.rung + 1
    }
    foot = { label: "All spots", onPress: state.allSpots, kind: "text" }
    if (hint.rung < 3) {
      line = whatLine(spot)
      actions = [{ label: "Show me", onPress: state.climb }]
      if (explainerFor(spot.technique)) actions.push({ label: "What’s that?", onPress: () => onExplain(spot.technique), kind: "link" })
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
  // A pad of 64 px keys or taller (most phones) has room to spare: the copy steps up to bodyL and sits
  // centred between the header and the actions, so the card reads composed rather than half-empty.
  const roomy = height >= padHeight(64)

  return (
    <View
      style={{ height, borderRadius: radius.md, borderWidth: 1.5, borderColor: theme.hint, backgroundColor: theme.surface, paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.sm }}
      accessibilityLabel="Hint"
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, height: 28 }}>
        {rung === 0 ? (
          <Text style={{ flex: 1, ...labelText(theme), color: theme.hint }} accessibilityRole="header">
            Hint
          </Text>
        ) : (
          <View style={{ flex: 1, flexDirection: "row", gap: space.xs }} accessible accessibilityLabel={`Hint, step ${rung} of ${steps}`}>
            {Array.from({ length: steps }, (_, i) => i + 1).map((k) => (
              <View key={k} style={{ flex: 1, height: 4, borderRadius: radius.pill, backgroundColor: k <= rung ? theme.hint : theme.surface2 }} />
            ))}
          </View>
        )}
        {/* "1 of 3" (2A) sits by the bar: the actions row has no room left at phone width. Said with the line. */}
        {tally && (
          <Text style={{ ...font.footnote, color: theme.ink2, fontWeight: "600" }} importantForAccessibility="no" accessibilityElementsHidden>
            {tally}
          </Text>
        )}
        {/* 44 × 44, overlapping the padding so the header row stays 28 */}
        <IconButton theme={theme} icon="close" label="Close the hint" color={theme.ink2} size={20} onPress={state.close} style={{ marginVertical: -8, marginRight: -10 }} />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", gap: space.xs, paddingBottom: space.xs }}>
        <Text style={{ ...(roomy ? font.bodyL : font.body), color: theme.ink }} accessibilityLiveRegion="polite" accessibilityLabel={tally ? `${plain(line)} ${tally}.` : plain(line)}>
          {runs(line)}
        </Text>
        {count && (
          <Text style={{ ...font.footnote, color: theme.ink2 }} accessibilityLabel={plain(count)}>
            {runs(count)}
          </Text>
        )}
        {note && <Text style={{ ...font.footnote, color: theme.ink2 }}>{note}</Text>}
        {spot && spot.technique !== "mistake" && hint && hint.rung === 2 && <VideoLink technique={spot.technique} theme={theme} />}
        {coverage && <Text style={{ ...font.footnote, color: theme.ink2 }}>{coverage}</Text>}
        {asker && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <View style={{ width: 8, height: 8, borderRadius: radius.pill, backgroundColor: askerColour }} />
            <Text style={{ ...font.caption, color: theme.ink2 }}>{asker}</Text>
          </View>
        )}
      </ScrollView>
      {(actions.length > 0 || foot) && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          {actions.map((a) => (
            <Button key={a.label} theme={theme} label={a.label} onPress={a.onPress} kind={a.kind ?? "primary"} height={44} style={{ paddingHorizontal: space.md }} />
          ))}
          {foot && (
            <Pressable
              onPress={foot.onPress}
              style={({ pressed }) => [{ marginLeft: "auto", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: space.sm, borderRadius: radius.md }, pressed && { backgroundColor: theme.surface2 }]}
              accessibilityRole="button"
              accessibilityLabel="Back to all spots"
            >
              <Icon name="chevronLeft" color={theme.ink2} size={16} />
              <Text style={{ ...font.footnote, color: theme.ink2, fontWeight: "600" }}>{foot.label}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  )
}
