/**
 * Sharing a puzzle, fresh or with progress, as a link or a file.
 *
 * What is shared is a {@link Shared}: where the puzzle came from (its source
 * link or payload, kept for attribution and re-imported on open), the puzzle
 * itself when there is no source to re-import (and always in files, so they
 * open offline), and optionally a snapshot of the board.
 *
 * Progress is the folded board ({@link Progress}), not the event log: it is
 * much smaller, carries no actor ids or timestamps, and the person who opens
 * it gets an independent copy whose events are stamped by their own clock.
 *
 * Link payloads are versioned: `1<lz-string, URI-safe>` holding the JSON.
 * - `https://<server>/s#<payload>`: opens in the app, or the web app
 * - `cellmates://open?d=<payload>`: the app's own deep link
 * Files are plain JSON: `{ "format": "cellmates", "v": 1, … }`.
 *
 * Everything decoded here is untrusted: sizes are capped before
 * decompression and after, the JSON is schema-decoded, and progress is
 * checked against the puzzle it lands on.
 */
import { Effect, Schema } from "effect"
import LZString from "lz-string"
import type { CellView, Clock, PenStroke, SolveEvent, SolveOp, SolveState } from "./board"
import { ImportError } from "./import/errors"
import { loadPuzzle } from "./import/link"
import type { Puzzle } from "./puzzle"
import { randomId } from "./room"

// ---------------------------------------------------------------------------
// Puzzle schema: validates a puzzle carried in a link or file.

const Num = Schema.Number
const Str = Schema.String
const Point = Schema.Tuple([Num, Num])
const Cells = Schema.Array(Num)
const Layer = Schema.Literals(["under", "over"])

const LineShape = Schema.TaggedStruct("Line", {
  points: Schema.Array(Point),
  color: Str,
  width: Num,
  arrowHead: Schema.optionalKey(Num),
  layer: Layer,
})
const BoxShape = Schema.TaggedStruct("Box", {
  center: Point,
  width: Num,
  height: Num,
  rounded: Schema.Boolean,
  fill: Schema.optionalKey(Str),
  stroke: Schema.optionalKey(Str),
  strokeWidth: Schema.optionalKey(Num),
  text: Schema.optionalKey(Str),
  textColor: Schema.optionalKey(Str),
  fontSize: Schema.optionalKey(Num),
  angle: Schema.optionalKey(Num),
  layer: Layer,
})
const CageShape = Schema.TaggedStruct("Cage", {
  cells: Cells,
  label: Schema.optionalKey(Str),
  color: Schema.optionalKey(Str),
})

const Constraint = Schema.Union([
  Schema.TaggedStruct("Thermometer", { path: Cells }),
  Schema.TaggedStruct("Arrow", { bulb: Cells, path: Cells }),
  Schema.TaggedStruct("Killer", { cells: Cells, sum: Schema.optionalKey(Num) }),
  Schema.TaggedStruct("Whispers", { path: Cells, difference: Num }),
  Schema.TaggedStruct("Renban", { path: Cells }),
  Schema.TaggedStruct("Palindrome", { path: Cells }),
  Schema.TaggedStruct("Between", { path: Cells }),
  Schema.TaggedStruct("Kropki", { kind: Schema.Literals(["white", "black"]), cells: Point }),
  Schema.TaggedStruct("XV", { value: Schema.Literals(["X", "V"]), cells: Point }),
  Schema.TaggedStruct("Global", {
    rule: Schema.Literals(["antiknight", "antiking", "diagonal+", "diagonal-", "nonconsecutive", "disjointgroups"]),
  }),
  Schema.TaggedStruct("Unknown", { key: Str }),
])

export const PuzzleSchema = Schema.Struct({
  rows: Num,
  cols: Num,
  meta: Schema.Struct({
    title: Schema.optionalKey(Str),
    author: Schema.optionalKey(Str),
    rules: Schema.optionalKey(Str),
    solution: Schema.optionalKey(Str),
    source: Schema.Literals(["f-puzzles", "sudokupad"]),
    origin: Schema.optionalKey(Str),
  }),
  givens: Schema.Array(Schema.Struct({ cell: Num, digit: Str })),
  regions: Cells,
  constraints: Schema.Array(Constraint),
  drawing: Schema.Array(Schema.Union([LineShape, BoxShape, CageShape])),
})

// ---------------------------------------------------------------------------
// Progress and the shared envelope

/** One cell's marks: `[cell, digit or null, corner, centre, colours]`. Only cells with something on them. */
const CellEntry = Schema.Tuple([Num, Schema.NullOr(Str), Schema.Array(Str), Schema.Array(Str), Schema.Array(Num)])

export const Progress = Schema.Struct({
  cells: Schema.Array(CellEntry),
  /** Pen strokes, oldest first, each flattened to `[row, col, row, col, …]`. */
  pen: Schema.Array(Schema.Array(Num)),
  /** Solving time so far, shown to the receiver as where the sender was. */
  elapsedMs: Schema.optionalKey(Num),
})
export type Progress = typeof Progress.Type

export const SHARE_VERSION = 1

export const Shared = Schema.Struct({
  v: Schema.Literal(SHARE_VERSION),
  /** The link or payload the puzzle came from (its `meta.origin`): re-imported on open. */
  source: Schema.optionalKey(Str),
  /** The puzzle itself, when there is no source, and always in files. */
  puzzle: Schema.optionalKey(PuzzleSchema),
  /** Shown before the puzzle loads, and kept for attribution. */
  title: Schema.optionalKey(Str),
  author: Schema.optionalKey(Str),
  progress: Schema.optionalKey(Progress),
})
export type Shared = typeof Shared.Type

/** The puzzle and progress a share opens to. */
export interface Opened {
  readonly puzzle: Puzzle
  readonly progress?: Progress
  readonly title?: string
  readonly author?: string
}

// ---------------------------------------------------------------------------
// Limits for untrusted input

/** Link payloads longer than this are refused before decompression. */
export const MAX_PAYLOAD_CHARS = 256 * 1024
/** Decompressed JSON (and file text) longer than this is refused. */
export const MAX_JSON_CHARS = 2 * 1024 * 1024
const MAX_CELLS = 64 * 64
const MAX_STROKES = 2000
const MAX_POINTS = 20000
const MAX_DIGIT_CHARS = 4
const MAX_COLOUR = 63

/** Links longer than this get the short-link fallback: some chat apps cut long links. */
export const LONG_LINK_CHARS = 2000
/** The most a room server stores behind one short link. */
export const MAX_SHORT_PAYLOAD_CHARS = 64 * 1024
/** Short-link ids, as the room server makes them (randomId(10)). */
export const SHORT_ID = /^[a-z0-9]{6,32}$/

// ---------------------------------------------------------------------------
// Building a share

/** The board as it stands, without givens: what "with my progress" sends. */
export const snapshotProgress = (state: SolveState, elapsedMs?: number): Progress =>
  progressFromView(state.view(), state.penStrokes(), elapsedMs)

/** {@link snapshotProgress} from a board view and its pen strokes (what the app already holds). */
export const progressFromView = (
  view: ReadonlyArray<CellView>,
  pen: ReadonlyArray<PenStroke>,
  elapsedMs?: number,
): Progress => {
  const cells: Array<typeof CellEntry.Type> = []
  view.forEach((c, i) => {
    const value = c.given ? null : c.value
    if (value === null && c.corner.length === 0 && c.centre.length === 0 && c.colours.length === 0) return
    cells.push([i, value, c.corner, c.centre, c.colours])
  })
  return {
    cells,
    pen: pen.map((s) => s.points.flatMap(([r, c]) => [r, c])),
    ...(elapsedMs !== undefined && { elapsedMs: Math.round(elapsedMs) }),
  }
}

/** Has the board anything on it? (An empty one needs no "replace?" question.) */
export const hasProgress = (p: Progress): boolean => p.cells.length > 0 || p.pen.length > 0

/**
 * A share of `puzzle`. Links carry the source when there is one (short, and
 * it keeps the setter's link); `embed` carries the whole puzzle too, which
 * files always do so they open offline.
 */
export const makeShared = (puzzle: Puzzle, progress?: Progress, options: { readonly embed?: boolean } = {}): Shared => {
  const { title, author, origin } = puzzle.meta
  const embed = options.embed === true || origin === undefined
  return {
    v: SHARE_VERSION,
    ...(origin !== undefined && { source: origin }),
    ...(embed && { puzzle }),
    ...(title !== undefined && { title }),
    ...(author !== undefined && { author }),
    ...(progress !== undefined && { progress }),
  }
}

/** The compact, URI-safe payload of a link. */
export const encodeSharePayload = (shared: Shared): string =>
  `${SHARE_VERSION}${LZString.compressToEncodedURIComponent(JSON.stringify(Schema.encodeSync(Shared)(shared)))}`

export const shareUrl = (server: string, payload: string): string => `${server.replace(/\/+$/, "")}/s#${payload}`
export const shareAppUrl = (payload: string): string => `cellmates://open?d=${payload}`
/** A short link the room server resolves to a payload (POST /s returns the id). */
export const shortShareUrl = (server: string, id: string): string => `${server.replace(/\/+$/, "")}/s/${id}`
/** Where the app reads the payload behind a short link (plain text). */
export const shortShareRawUrl = (server: string, id: string): string => `${shortShareUrl(server, id)}?raw=1`

/** File contents for "Save as file": pretty JSON with the puzzle embedded. */
export const encodeShareFile = (shared: Shared): string =>
  JSON.stringify({ format: "cellmates", ...Schema.encodeSync(Shared)(shared) }, null, 1)

export const SHARE_FILE_EXTENSION = ".cellmates.json"
export const SHARE_FILE_MIME = "application/json"

// ---------------------------------------------------------------------------
// Reading a share

const decodeShared = Schema.decodeUnknownSync(Shared)

/** Where a share link keeps its payload, or a short-link id to resolve; undefined for anything else. */
export const parseShareLink = (
  text: string,
):
  | { readonly _tag: "Payload"; readonly payload: string }
  | { readonly _tag: "Short"; readonly server: string; readonly id: string }
  | undefined => {
  let url: URL
  try {
    url = new URL(text.trim())
  } catch {
    return undefined
  }
  if (url.protocol === "cellmates:") {
    // `cellmates://open?d=` parses with host "open" in browsers and Node.
    const payload = url.searchParams.get("d")
    return (url.host === "open" || url.pathname.replace(/^\/+/, "") === "open") && payload
      ? { _tag: "Payload", payload: payload.replace(/ /g, "+") }
      : undefined
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined
  if (/\/s$/.test(url.pathname) && url.hash.length > 1) return { _tag: "Payload", payload: url.hash.slice(1) }
  const short = /^(.*)\/s\/([a-z0-9]{6,32})$/.exec(url.origin + url.pathname)
  if (url.searchParams.has("share")) {
    // The web app: `/?share=<link>`.
    const inner = url.searchParams.get("share") ?? ""
    return inner.startsWith("http") || inner.startsWith("cellmates:") ? parseShareLink(inner) : undefined
  }
  return short ? { _tag: "Short", server: short[1]!, id: short[2]! } : undefined
}

const fail = (reason: string, cause?: unknown) => new ImportError({ reason, ...(cause !== undefined && { cause }) })

/** Decode a link payload into a validated {@link Shared}. */
export const decodeSharePayload = (payload: string): Effect.Effect<Shared, ImportError> =>
  Effect.suspend(() => {
    if (payload.length > MAX_PAYLOAD_CHARS) return Effect.fail(fail("That link is too long to open"))
    const version = payload.charAt(0)
    if (version !== String(SHARE_VERSION)) {
      return Effect.fail(fail("That link comes from a newer Cellmates; update the app to open it"))
    }
    const json = LZString.decompressFromEncodedURIComponent(payload.slice(1))
    if (!json) return Effect.fail(fail("That link is damaged (it may have been cut short)"))
    return decodeJson(json)
  })

/** Decode a share file's text. */
export const decodeShareFile = (text: string): Effect.Effect<Shared, ImportError> => decodeJson(text)

const decodeJson = (json: string): Effect.Effect<Shared, ImportError> =>
  Effect.try({
    try: () => {
      if (json.length > MAX_JSON_CHARS) throw new Error("too large")
      const raw = JSON.parse(json) as unknown
      if (raw !== null && typeof raw === "object" && "v" in raw && typeof raw.v === "number" && raw.v > SHARE_VERSION) {
        throw new Error("newer version")
      }
      const { format: _format, ...rest } = raw as Record<string, unknown>
      const shared = decodeShared(rest)
      if (shared.source === undefined && shared.puzzle === undefined) throw new Error("no puzzle")
      if (shared.puzzle !== undefined) checkPuzzle(shared.puzzle)
      return shared
    },
    catch: (cause) =>
      fail(
        cause instanceof Error && cause.message === "newer version"
          ? "That share comes from a newer Cellmates; update the app to open it"
          : "That doesn't hold a puzzle we can read",
        cause,
      ),
  })

const isIndex = (n: number, size: number) => Number.isInteger(n) && n >= 0 && n < size

const checkPuzzle = (p: Puzzle): void => {
  if (!Number.isInteger(p.rows) || !Number.isInteger(p.cols) || p.rows < 1 || p.cols < 1 || p.rows * p.cols > MAX_CELLS) {
    throw new Error("bad grid size")
  }
  const size = p.rows * p.cols
  if (p.regions.length !== size) throw new Error("bad regions")
  if (!p.givens.every((g) => isIndex(g.cell, size))) throw new Error("bad givens")
}

/** Checks a progress snapshot against the puzzle it lands on. */
export const checkProgress = (puzzle: Puzzle, progress: Progress): Effect.Effect<Progress, ImportError> =>
  Effect.suspend(() => {
    const size = puzzle.rows * puzzle.cols
    const digit = (d: string) => d.length > 0 && d.length <= MAX_DIGIT_CHARS
    const okCells = progress.cells.every(
      ([cell, value, corner, centre, colours]) =>
        isIndex(cell, size) &&
        (value === null || digit(value)) &&
        corner.length <= 16 &&
        centre.length <= 16 &&
        corner.every(digit) &&
        centre.every(digit) &&
        colours.length <= 16 &&
        colours.every((c) => isIndex(c, MAX_COLOUR + 1)),
    )
    const points = progress.pen.reduce((n, s) => n + s.length / 2, 0)
    const okPen =
      progress.pen.length <= MAX_STROKES &&
      points <= MAX_POINTS &&
      progress.pen.every(
        (s) =>
          s.length >= 4 &&
          s.length % 2 === 0 &&
          s.every((v, i) => Number.isFinite(v) && v >= 0 && v <= (i % 2 === 0 ? puzzle.rows : puzzle.cols)),
      )
    const okTime = progress.elapsedMs === undefined || (Number.isFinite(progress.elapsedMs) && progress.elapsedMs >= 0)
    return okCells && okPen && okTime && progress.cells.length <= size
      ? Effect.succeed(progress)
      : Effect.fail(fail("The progress in that share doesn't fit its puzzle"))
  })

/**
 * The puzzle and progress a share opens to. A share that embeds the puzzle
 * opens offline; otherwise its source is imported (`fetchText` is called for
 * SudokuPad short ids, as in {@link loadPuzzle}).
 */
export const openShared = <E, R>(
  shared: Shared,
  fetchText: (url: string) => Effect.Effect<string, E, R>,
): Effect.Effect<Opened, ImportError | E, R> =>
  Effect.gen(function* () {
    const puzzle: Puzzle =
      shared.puzzle !== undefined
        ? withOrigin(shared.puzzle, shared.source)
        : yield* loadPuzzle(shared.source ?? "", fetchText)
    const progress = shared.progress !== undefined ? yield* checkProgress(puzzle, shared.progress) : undefined
    return {
      puzzle,
      ...(progress !== undefined && { progress }),
      ...(shared.title !== undefined && { title: shared.title }),
      ...(shared.author !== undefined && { author: shared.author }),
    }
  })

// An embedded puzzle keeps its source link, so it is recognised as the same puzzle.
const withOrigin = (puzzle: Puzzle, source: string | undefined): Puzzle =>
  source === undefined || puzzle.meta.origin === source ? puzzle : { ...puzzle, meta: { ...puzzle.meta, origin: source } }

/**
 * Events that put a progress snapshot on a fresh board, stamped by the
 * receiver's own clock: the copy is theirs, not a replay of the sender's.
 * Cells sharing a digit or colour go in one event, so this stays small.
 */
export const progressEvents = (progress: Progress, clock: Clock): Array<SolveEvent> => {
  const groups = new Map<string, { op: SolveOp; cells: Array<number> }>()
  const add = (key: string, cell: number, make: (cells: Array<number>) => SolveOp) => {
    let g = groups.get(key)
    if (g === undefined) {
      const cells: Array<number> = []
      g = { op: make(cells), cells }
      groups.set(key, g)
    }
    g.cells.push(cell)
  }
  for (const [cell, value, corner, centre, colours] of progress.cells) {
    if (value !== null) add(`v|${value}`, cell, (cells) => ({ _tag: "SetValue", cells, digit: value }))
    for (const d of corner) add(`k|${d}`, cell, (cells) => ({ _tag: "SetMark", cells, mode: "corner", digit: d, on: true }))
    for (const d of centre) add(`m|${d}`, cell, (cells) => ({ _tag: "SetMark", cells, mode: "centre", digit: d, on: true }))
    for (const c of colours) add(`c|${c}`, cell, (cells) => ({ _tag: "SetColour", cells, colour: c, on: true }))
  }
  const events: Array<SolveEvent> = [...groups.values()].map(({ op }) => ({ stamp: clock.next(), op }))
  for (const flat of progress.pen) {
    const points: Array<readonly [number, number]> = []
    for (let i = 0; i + 1 < flat.length; i += 2) points.push([flat[i]!, flat[i + 1]!])
    events.push({ stamp: clock.next(), op: { _tag: "SetPen", cells: [], id: randomId(10), points } })
  }
  return events
}

// ---------------------------------------------------------------------------
// Short links (room server side)

/**
 * What a room server accepts behind a short link: a payload that decodes
 * to a valid share and is not too big. Returns the share, for the page title.
 */
export const acceptShortPayload = (payload: string): Effect.Effect<Shared, ImportError> =>
  payload.length > MAX_SHORT_PAYLOAD_CHARS ? Effect.fail(fail("too large")) : decodeSharePayload(payload.trim())
