/**
 * Share links and files (design/share/decision.md).
 *
 * - "Just the puzzle": the setter's own link when it is a web link (decision 4),
 *   otherwise a Cellmates link without progress.
 * - "With my progress": always a Cellmates link (SudokuPad links can't carry a
 *   board). Over LONG_LINK_CHARS it is shortened through the room server when
 *   one is set (decision 3); if that fails, the full link goes out.
 * - Files embed the whole puzzle so they open offline.
 */
import {
  decodeShareFile,
  decodeSharePayload,
  encodeShareFile,
  encodeSharePayload,
  LONG_LINK_CHARS,
  makeShared,
  type Opened,
  openShared,
  parseShareLink,
  type Progress,
  type Puzzle,
  shareAppUrl,
  shareUrl,
  shortShareRawUrl,
  shortShareUrl,
} from "@variant-sudoku/core"
import { Effect } from "effect"
import { fetchPuzzleText } from "../puzzleFetch"

export interface ShareLink {
  readonly url: string
  /** It went through the room server's short links. */
  readonly short: boolean
}

const isWeb = (s: string | undefined): s is string => s?.startsWith("http") === true

/** The link to send. `progress` undefined = just the puzzle. */
export const makeShareLink = async (puzzle: Puzzle, progress: Progress | undefined, server: string): Promise<ShareLink> => {
  if (progress === undefined && isWeb(puzzle.meta.origin)) return { url: puzzle.meta.origin, short: false }
  const payload = encodeSharePayload(makeShared(puzzle, progress))
  const full = server ? shareUrl(server, payload) : shareAppUrl(payload)
  if (full.length <= LONG_LINK_CHARS || !server) return { url: full, short: false }
  try {
    const res = await fetch(`${server.replace(/\/+$/, "")}/s`, { method: "POST", body: payload, headers: { "content-type": "text/plain" } })
    if (!res.ok) throw new Error(String(res.status))
    const { id } = (await res.json()) as { id?: unknown }
    if (typeof id !== "string" || !/^[a-z0-9]{6,32}$/.test(id)) throw new Error("bad id")
    return { url: shortShareUrl(server, id), short: true }
  } catch {
    return { url: full, short: false }
  }
}

/** File name and contents for "File". */
export const makeShareFile = (puzzle: Puzzle, progress: Progress | undefined): { readonly name: string; readonly text: string } => {
  const base = (puzzle.meta.title ?? "puzzle").replace(/[^\p{L}\p{N} _-]+/gu, "").trim().slice(0, 60) || "puzzle"
  return { name: `${base}.cellmates.json`, text: encodeShareFile(makeShared(puzzle, progress, { embed: true })) }
}

const fetchText = (url: string) =>
  Effect.tryPromise({
    try: async () => {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return res.text()
    },
    catch: (cause) => new Error(String(cause)),
  })

/** Is this a Cellmates share link? (Cheap check before {@link openShareLink}.) */
export const isShareLink = (text: string): boolean => parseShareLink(text) !== undefined

/** Open a share link: resolve short links, decode, validate, load the puzzle. */
export const openShareLink = (text: string): Promise<Opened> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const link = parseShareLink(text)
      if (!link) return yield* Effect.fail(new Error("not a share link"))
      const payload = link._tag === "Payload" ? link.payload : (yield* fetchText(shortShareRawUrl(link.server, link.id))).trim()
      const shared = yield* decodeSharePayload(payload)
      // SudokuPad ids go through the CORS-safe fetch the importer uses.
      return yield* openShared(shared, fetchPuzzleText)
    }),
  )

/** Open a share file's text. */
export const openShareFile = (text: string): Promise<Opened> =>
  Effect.runPromise(Effect.flatMap(decodeShareFile(text), (shared) => openShared(shared, fetchPuzzleText)))
