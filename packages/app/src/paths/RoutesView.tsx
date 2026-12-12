/**
 * The Routes tab of the solve story (design/solve-paths, 1A in 2A): a
 * headline, the opening tree of everyone's first three regions with yours in
 * your colour, your whole route as a strip, and adding yours if you haven't.
 */
import { foldBranches, OTHERS, type PathsMap, type PathsTree, type Puzzle, regionName, routeHeadline } from "@variant-sudoku/core"
import { Canvas, Path, RoundedRect, Skia } from "@shopify/react-native-skia"
import { useMemo } from "react"
import { ActivityIndicator, Pressable, Text, View } from "react-native"
import { font, radius, space, type Theme } from "../theme"
import { Button, labelText } from "../ui/kit"
import { GlyphShapes, RouteStrip } from "./RouteGlyph"
import type { MapState } from "./routes"

const ROWS = [10, 88, 166, 244] // y of the start, then each step's card centre
const CARD = 36
const GLYPH = 26
const TREE_H = 284

interface Node {
  readonly x: number
  readonly y: number
  readonly region: number
  readonly count: number
  readonly mine: boolean
  readonly seen: ReadonlyArray<number>
  readonly px: number
  readonly py: number
  readonly depth: number
}

/** Places the tree: each branch gets width in proportion to its leaves. */
const layout = (tree: PathsTree, width: number, route: ReadonlyArray<number>, shared: boolean): Array<Node> => {
  const leaves = (n: PathsTree): number => Math.max(1, n.children.reduce((a, c) => a + leaves(c), 0))
  const out: Array<Node> = []
  const place = (n: PathsTree, depth: number, x0: number, x1: number, px: number, py: number, seen: ReadonlyArray<number>, onMine: boolean) => {
    const x = (x0 + x1) / 2
    const y = ROWS[depth]!
    const mine = shared && onMine && route[depth - 1] === n.region
    out.push({ x, y, region: n.region, count: n.count, mine, seen, px, py, depth })
    let acc = x0
    const total = leaves(n)
    for (const c of n.children) {
      const w = ((x1 - x0) * leaves(c)) / total
      place(c, depth + 1, acc, acc + w, x, y, [...seen, n.region], mine)
      acc += w
    }
  }
  let acc = 4
  const total = tree.children.reduce((a, c) => a + leaves(c), 0)
  for (const c of tree.children) {
    const w = ((width - 8) * leaves(c)) / total
    place(c, 1, acc, acc + w, width / 2, ROWS[0]!, [], true)
    acc += w
  }
  return out
}

function RouteTree({ puzzle, map, route, shared, width, theme, onJump }: {
  puzzle: Puzzle; map: PathsMap; route: ReadonlyArray<number>; shared: boolean; width: number; theme: Theme; onJump: (region: number) => void
}) {
  const nodes = useMemo(() => layout(foldBranches(map.tree, 6, shared ? route : []), width, route, shared), [map, route, shared, width])
  const name = (r: number) => regionName(puzzle, r)
  const edges = useMemo(
    () =>
      nodes.map((n) => {
        const sy = n.depth === 1 ? n.py + 8 : n.py + CARD / 2 + 18
        const ey = n.y - CARD / 2 - 2
        const b = Skia.PathBuilder.Make()
        b.moveTo(n.px, sy).cubicTo(n.px, (sy + ey) / 2, n.x, (sy + ey) / 2, n.x, ey)
        return { path: b.detach(), w: 2 + (8 * n.count) / Math.max(1, map.count), mine: n.mine }
      }),
    [nodes, map.count],
  )
  return (
    <View style={{ width, height: TREE_H }}>
      <Canvas style={{ position: "absolute", width, height: TREE_H }}>
        {edges.filter((e) => !e.mine).map((e, i) => <Path key={`o${i}`} path={e.path} style="stroke" strokeWidth={e.w} strokeCap="round" color={theme.ink3} />)}
        {edges.filter((e) => e.mine).map((e, i) => <Path key={`m${i}`} path={e.path} style="stroke" strokeWidth={e.w} strokeCap="round" color={theme.me} />)}
        {nodes.map((n, i) => (
          <RoundedRect key={`c${i}`} x={n.x - CARD / 2} y={n.y - CARD / 2} width={CARD} height={CARD} r={radius.sm} color={theme.surface} />
        ))}
        {nodes.map((n, i) => (
          <RoundedRect key={`e${i}`} x={n.x - CARD / 2} y={n.y - CARD / 2} width={CARD} height={CARD} r={radius.sm} style="stroke" strokeWidth={n.mine ? 2.5 : 1} color={n.mine ? theme.me : theme.ink3} />
        ))}
        {nodes.filter((n) => n.region !== OTHERS).map((n, i) => (
          <GlyphShapes key={`g${i}`} puzzle={puzzle} region={n.region} seen={n.seen} mine={n.mine} size={GLYPH} theme={theme} x={n.x - GLYPH / 2} y={n.y - GLYPH / 2} />
        ))}
      </Canvas>
      {nodes.map((n, i) => {
        const label = n.region === OTHERS ? `${n.count} more` : `${n.count}${n.mine ? " · you" : ""}`
        const a11y = n.region === OTHERS ? `${n.count} solvers on other routes` : `${name(n.region)}, step ${n.depth}: ${n.count} ${n.count === 1 ? "solver" : "solvers"}${n.mine ? ", including you. Replay from here" : ""}`
        return (
          <Pressable
            key={i}
            disabled={!n.mine}
            onPress={() => onJump(n.region)}
            accessibilityRole={n.mine ? "button" : "text"}
            accessibilityLabel={a11y}
            style={{ position: "absolute", left: n.x - 30, top: n.y - CARD / 2, width: 60, alignItems: "center" }}
          >
            {({ pressed }) => (
              <>
                {/* the card is drawn in Skia: a press lays a faint ink wash over it */}
                <View style={[{ width: CARD, height: CARD, alignItems: "center", justifyContent: "center", borderRadius: radius.sm }, pressed && { backgroundColor: theme.ink, opacity: 0.12 }]}>
                  {n.region === OTHERS && <Text style={{ ...font.bodyL, fontWeight: "700", color: theme.ink2 }}>+</Text>}
                </View>
                <Text style={{ ...font.caption, marginTop: 3, color: n.mine ? theme.me : theme.ink2, fontWeight: n.mine ? "700" : "500" }} numberOfLines={1}>{label}</Text>
              </>
            )}
          </Pressable>
        )
      })}
    </View>
  )
}

export function RoutesView({ puzzle, theme, width, state, route, shared, together, adding, canAdd, onAdd, onJump, onRetry }: {
  puzzle: Puzzle
  theme: Theme
  width: number
  state: MapState
  route: ReadonlyArray<number>
  shared: boolean
  together: boolean
  adding: boolean
  /** The solve may add its route: the same no-clashes gate as the Solved panel. */
  canAdd: boolean
  onAdd: () => void
  onJump: (region: number) => void
  onRetry: () => void
}) {
  const name = (r: number) => regionName(puzzle, r)
  const note = (text: string) => <Text style={{ ...font.body, color: theme.ink2, marginTop: space.lg }}>{text}</Text>
  if (route.length === 0) return note("This puzzle has no regions, so there's no route to map.")
  if (state._tag === "NoServer") return note("Routes come from the room server. Set one in Settings to see how others played this puzzle.")
  if (state._tag === "Loading") return <ActivityIndicator style={{ marginTop: 32 }} color={theme.ink2} accessibilityLabel="Loading routes" />
  if (state._tag === "Offline") {
    return (
      <View>
        {note("Couldn't reach the room server for routes.")}
        <Button theme={theme} kind="secondary" label="Try again" onPress={onRetry} style={{ marginTop: 12 }} />
      </View>
    )
  }
  const { map } = state
  const head = routeHeadline(map, route, shared, name)
  // an unclean solve isn't asked to add itself
  const detail = shared || canAdd ? head.detail : head.detail.replace(/\s*Add yours[^.]*\./, "").trim()
  return (
    <View style={{ marginTop: space.lg }}>
      <Text style={{ ...font.title, color: theme.ink }} accessibilityRole="header">{head.title}</Text>
      {detail !== "" && <Text style={{ ...font.body, color: theme.ink2, marginTop: space.xs }}>{detail}</Text>}
      {!shared &&
        (canAdd ? (
          <Button theme={theme} label={adding ? "Adding…" : "Add your route"} onPress={onAdd} disabled={adding} style={{ marginTop: space.md }} />
        ) : (
          <Text style={{ ...font.footnote, color: theme.ink2, marginTop: space.md }}>Routes come from clean solves. This board has a clash, so it isn't added.</Text>
        ))}
      {map.count > 0 && (
        <View style={{ marginTop: 14 }}>
          <Text style={{ ...font.caption, color: theme.ink2, textAlign: "center" }}>Start · {map.count} {map.count === 1 ? "solve" : "solves"}</Text>
          <RouteTree puzzle={puzzle} map={map} route={route} shared={shared} width={width} theme={theme} onJump={onJump} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.lg, marginTop: space.xs }}>
            {shared && <Swatch theme={theme} color={theme.me} w={4} label={together ? "Your route, together" : "Your route"} />}
            <Swatch theme={theme} color={theme.ink3} w={2} label="Other solvers (thicker = more)" />
          </View>
        </View>
      )}
      <Text style={{ ...labelText(theme), marginTop: space.xl, marginBottom: space.sm }} accessibilityRole="header">Your whole route</Text>
      {/* 32 px boxes: the route reads as the page's object, not a row of specks */}
      <RouteStrip puzzle={puzzle} route={route} mine size={32} theme={theme} />
      {/* the two notes as one small group under its own label, not loose whispers down the page */}
      <Text style={{ ...labelText(theme), marginTop: space.xl, marginBottom: space.sm }} accessibilityRole="header">About routes</Text>
      <View style={{ gap: space.xs }}>
        <Text style={{ ...font.footnote, color: theme.ink2 }}>
          After a few steps every route meets the same solution.{shared ? " Tap one of your boxes to replay from there." : ""}
        </Text>
        <Text style={{ ...font.footnote, color: theme.ink2 }}>Routes are anonymous: box order only, no names, times or digits.</Text>
      </View>
    </View>
  )
}

function Swatch({ theme, color, w, label }: { theme: Theme; color: string; w: number; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 20, height: w, borderRadius: w, backgroundColor: color }} />
      <Text style={{ ...font.caption, color: theme.ink2 }}>{label}</Text>
    </View>
  )
}
