/**
 * The share card (design/ux-audit §4): 1080×1350, always the light theme so
 * it looks the same in every chat. Built from Skia elements so it can be
 * shown live in the share sheet (scaled) and rendered offscreen to a PNG.
 */
import type { CellView, PenStroke, Puzzle, SolveArc } from "@variant-sudoku/core"
import { Group, Path, Rect, Skia, type SkFont, type SkTypeface, Text } from "@shopify/react-native-skia"
import { BoardLayers } from "../Board"
import { light } from "../theme"

export const CARD_W = 1080
export const CARD_H = 1350

export interface ShareOptions {
  readonly marks: boolean
  readonly colours: boolean
  readonly solution: boolean
  readonly arc: boolean
  readonly time: boolean
}

export interface CardData {
  readonly puzzle: Puzzle
  readonly view: ReadonlyArray<CellView>
  readonly pen: ReadonlyArray<PenStroke>
  readonly solved: boolean
  readonly elapsedMs: number
  readonly placed: number
  readonly toFill: number
  readonly arc: SolveArc | undefined
  readonly partner?: string
}

export interface CardFonts {
  readonly regular: SkTypeface
  readonly medium: SkTypeface
  readonly bold: SkTypeface
}

const clock = (ms: number) => {
  const t = Math.floor(ms / 1000)
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}` : `${m}:${String(t % 60).padStart(2, "0")}`
}

const fit = (font: SkFont, text: string, max: number) => {
  if (font.measureText(text).width <= max) return text
  let t = text
  while (t.length > 1 && font.measureText(`${t}…`).width > max) t = t.slice(0, -1)
  return `${t}…`
}

/** What the card's board shows, per the options (never the solution by default). */
const cardView = (data: CardData, o: ShareOptions): Array<CellView> =>
  data.view.map((c) => {
    const hideDigit = data.solved && !o.solution && !c.given
    return {
      ...c,
      value: hideDigit ? null : c.value,
      corner: o.marks && !data.solved ? c.corner : [],
      centre: o.marks && !data.solved ? c.centre : [],
      colours: o.colours && (!data.solved || o.solution) ? c.colours : [],
    }
  })

export function ShareCard({ data, options, fonts, boardFonts }: { data: CardData; options: ShareOptions; fonts: CardFonts; boardFonts: Parameters<typeof BoardLayers>[0]["fonts"] }) {
  const t = light
  const f = (tf: SkTypeface, size: number) => Skia.Font(tf, size)
  const title = f(fonts.bold, 52)
  const setter = f(fonts.regular, 30)
  const label = f(fonts.medium, 20)
  const value = f(fonts.bold, 44)
  const small = f(fonts.medium, 22)
  const foot = f(fonts.regular, 22)
  const stamp = f(fonts.bold, 34)
  const host = (() => {
    try {
      return new URL(data.puzzle.meta.origin ?? "").host
    } catch {
      return ""
    }
  })()
  const showArc = data.solved && options.arc && data.arc && data.arc.points.length >= 5
  const statsTop = data.solved && !showArc ? 1142 : 1190
  const stats: Array<readonly [string, string]> = []
  if (options.time) stats.push(["TIME", clock(data.elapsedMs)])
  stats.push(["PLACED", data.solved ? `all ${data.toFill}` : `${data.placed} of ${data.toFill}`])
  if (data.partner) stats.push(["WITH", data.partner])
  else if (data.solved && data.arc) {
    const longest = data.arc.stuck.reduce((m, s) => Math.max(m, s.to - s.from), 0)
    if (longest > 0) stats.push(["STUCK", clock(longest)])
  }

  const boardCell = 840 / data.puzzle.cols
  const arcPath = (() => {
    if (!showArc || !data.arc) return undefined
    const a = data.arc
    const total = Math.max(a.totalMs, 1)
    const b = Skia.PathBuilder.Make()
    const x = (tt: number) => 120 + (tt / total) * 840
    const y = (n: number) => 1062 + 96 - (n / Math.max(a.toFill, 1)) * 90
    b.moveTo(x(0), y(0))
    for (const p of a.points) b.lineTo(x(p.t), y(p.filled))
    return { path: b.detach(), x, a }
  })()

  return (
    <Group>
      <Rect x={0} y={0} width={CARD_W} height={CARD_H} color={t.bg} />
      <Text x={120} y={104} text={fit(title, data.puzzle.meta.title ?? "A variant sudoku", 840)} font={title} color={t.ink} />
      {data.puzzle.meta.author && <Text x={120} y={152} text={fit(setter, `by ${data.puzzle.meta.author}`, 840)} font={setter} color={t.ink2} />}
      <Group transform={[{ translateX: 120 - 2 }, { translateY: 190 - 2 }]}>
        <BoardLayers
          puzzle={data.puzzle}
          view={cardView(data, options)}
          theme={t}
          size={844}
          cell={boardCell}
          fonts={boardFonts}
          pen={options.colours && (!data.solved || options.solution) ? data.pen : []}
          settled={data.solved}
        />
      </Group>
      {data.solved && !options.solution && (
        <Group transform={[{ rotate: (-6 * Math.PI) / 180 }]} origin={{ x: 815, y: 972 }}>
          <Rect x={690} y={934} width={250} height={76} style="stroke" strokeWidth={3} color={t.me} />
          <Text x={815 - stamp.measureText("SOLVED").width / 2} y={984} text="SOLVED" font={stamp} color={t.me} />
        </Group>
      )}
      {!data.solved && (
        <Group>
          <Text x={120} y={1080} text="in progress" font={small} color={t.ink2} />
          <Rect x={120} y={1092} width={840} height={16} color={t.line} />
          <Rect x={120} y={1092} width={(840 * data.placed) / Math.max(1, data.toFill)} height={16} color={t.ink} />
        </Group>
      )}
      {arcPath && (
        <Group>
          {arcPath.a.stuck.map((sp, i) => (
            <Rect key={`s${i}`} x={arcPath.x(sp.from)} y={1062} width={Math.max(3, arcPath.x(sp.to) - arcPath.x(sp.from))} height={96} color={t.partner} opacity={0.14} />
          ))}
          {arcPath.a.breakthroughs.map((sp, i) => (
            <Rect key={`b${i}`} x={arcPath.x(sp.from)} y={1062} width={Math.max(3, arcPath.x(sp.to) - arcPath.x(sp.from))} height={96} color={t.me} opacity={0.16} />
          ))}
          <Path path={arcPath.path} style="stroke" strokeWidth={3} color={t.ink} strokeJoin="round" />
        </Group>
      )}
      {stats.map(([k, v], i) => (
        <Group key={k}>
          <Text x={120 + i * 300} y={statsTop + 20} text={k} font={label} color={t.ink3} />
          <Text x={120 + i * 300} y={statsTop + 72} text={fit(value, v, 280)} font={value} color={t.ink} />
        </Group>
      ))}
      <Rect x={120} y={1290} width={840} height={1} color={t.line} />
      <Text x={120} y={1324} text="Cellmates · variant sudoku together" font={foot} color={t.ink3} />
      {host && <Text x={960 - foot.measureText(host).width} y={1324} text={host} font={foot} color={t.ink3} />}
    </Group>
  )
}

/** Text that travels with the image (and, without the link, with a share link). */
export const shareMessage = (data: CardData, withLink = true): string => {
  const title = data.puzzle.meta.title ?? "a variant sudoku"
  const by = data.puzzle.meta.author ? ` by ${data.puzzle.meta.author}` : ""
  const head = data.solved ? `Solved “${title}”${by} in ${clock(data.elapsedMs)}.` : `“${title}”${by}: ${data.placed} of ${data.toFill} in ${clock(data.elapsedMs)}.`
  const withPartner = data.partner ? ` With ${data.partner}.` : ""
  return `${head}${withPartner}${withLink && data.puzzle.meta.origin?.startsWith("http") ? ` ${data.puzzle.meta.origin}` : ""}`
}
