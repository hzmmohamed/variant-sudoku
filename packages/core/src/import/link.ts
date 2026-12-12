/**
 * Puzzle links and payloads → {@link Puzzle}.
 *
 * Accepted inputs:
 * - `https://f-puzzles.com/?load=<lz-base64>` (also `?id=` after the TinyURL redirect is resolved)
 * - `https://sudokupad.app/<id>`, `/sudoku/<id>`, `?puzzleid=<id>`: short ids, fetched from SudokuPad's API
 * - `https://sudokupad.app/<payload>` where the payload starts with
 *   `scl`/`ctc` (lz-string SCL) or `fpuz`/`fpuzzles` (lz-string f-puzzles)
 * - a bare payload or id pasted on its own
 *
 * Fetching is left to the caller (`fetchText`) so the core stays platform-free.
 */
import { Effect } from "effect"
import LZString from "lz-string"
import type { Puzzle } from "../puzzle"
import { ImportError } from "./errors"
import { decodeFPuzzles } from "./fpuzzles"
import { unzipPuzzle } from "./puzzlezipper"
import { decodeScl } from "./scl"

export type PuzzleRef =
  | { readonly _tag: "Inline"; readonly format: "scl" | "fpuzzles"; readonly payload: string }
  | { readonly _tag: "SudokuPadId"; readonly id: string }

export const SUDOKUPAD_API = "https://sudokupad.app/api/puzzle/"

const SUDOKUPAD_ID = /^[A-Za-z0-9_-]{4,64}$/

/** A SudokuPad short id (what the room server's `/puzzle/:id` accepts). */
export const isSudokuPadId = (token: string): boolean => SUDOKUPAD_ID.test(token)

/**
 * Where to fetch `url` from. Browsers can't read SudokuPad's API directly
 * (it only allows the origin `http://localhost`), so on web the room server's
 * `GET /puzzle/:id` proxies it; pass that server as `proxy`. Native fetches
 * aren't subject to CORS and pass no proxy.
 */
export const sudokuPadFetchUrl = (url: string, proxy: string): string =>
  proxy && url.startsWith(SUDOKUPAD_API) ? `${proxy.replace(/\/+$/, "")}/puzzle/${url.slice(SUDOKUPAD_API.length)}` : url

const INLINE_PREFIXES: ReadonlyArray<readonly [prefix: string, format: "scl" | "fpuzzles"]> = [
  ["fpuzzles", "fpuzzles"],
  ["fpuz", "fpuzzles"],
  ["scl", "scl"],
  ["ctc", "scl"],
]

/** Classify a bare payload or id. */
const classify = (token: string): PuzzleRef | undefined => {
  for (const [prefix, format] of INLINE_PREFIXES) {
    if (token.startsWith(prefix) && token.length > prefix.length + 8) {
      return { _tag: "Inline", format, payload: token.slice(prefix.length) }
    }
  }
  if (isSudokuPadId(token)) return { _tag: "SudokuPadId", id: token }
  return undefined
}

/** Work out what a pasted link or payload refers to. */
export const parsePuzzleRef = (input: string): Effect.Effect<PuzzleRef, ImportError> =>
  Effect.suspend(() => {
    const text = input.trim()
    let url: URL | undefined
    try {
      url = new URL(text)
    } catch {
      url = undefined
    }
    if (url === undefined) {
      const ref = classify(text)
      return ref ? Effect.succeed(ref) : Effect.fail(new ImportError({ reason: "Not a puzzle link or payload" }))
    }
    const host = url.hostname.replace(/^www\./, "")
    if (host === "f-puzzles.com") {
      const load = url.searchParams.get("load")
      if (load) return Effect.succeed<PuzzleRef>({ _tag: "Inline", format: "fpuzzles", payload: load })
      return Effect.fail(new ImportError({ reason: "f-puzzles link without ?load= (open it once to resolve the short link)" }))
    }
    if (host === "sudokupad.app" || host.endsWith(".svencodes.com") || host === "app.crackingthecryptic.com") {
      const fromQuery = url.searchParams.get("puzzleid")
      const path = decodeURIComponent(url.pathname).replace(/^\/+/, "").replace(/^sudoku\//, "")
      const ref = classify(fromQuery ?? path)
      if (ref) return Effect.succeed(ref)
    }
    return Effect.fail(new ImportError({ reason: `Unsupported puzzle link: ${host}` }))
  })

/** Decode an lz-string payload into the JSON object it holds (handling SudokuPad's zipped form). */
export const decodePayload = (payload: string): Effect.Effect<unknown, ImportError> =>
  Effect.try({
    try: () => {
      // URLs may turn '+' into ' '; lz-string's base64 alphabet needs '+' back.
      const text = LZString.decompressFromBase64(payload.replace(/ /g, "+"))
      if (!text) throw new Error("lz-string decompression produced nothing")
      try {
        return JSON.parse(text) as unknown
      } catch {
        return JSON.parse(unzipPuzzle(text)) as unknown
      }
    },
    catch: (cause) => new ImportError({ reason: "Could not decode puzzle payload", cause }),
  })

/**
 * Load a puzzle from a pasted link or payload. `fetchText` is only called for
 * SudokuPad short ids, with the API URL.
 */
export const loadPuzzle = <E, R>(
  input: string,
  fetchText: (url: string) => Effect.Effect<string, E, R>,
): Effect.Effect<Puzzle, ImportError | E, R> =>
  Effect.gen(function* () {
    let ref = yield* parsePuzzleRef(input)
    if (ref._tag === "SudokuPadId") {
      const body = (yield* fetchText(SUDOKUPAD_API + encodeURIComponent(ref.id))).trim()
      const inner = classify(body)
      if (inner === undefined || inner._tag !== "Inline") {
        return yield* new ImportError({ reason: "SudokuPad returned an unsupported puzzle format" })
      }
      ref = inner
    }
    const json = yield* decodePayload(ref.payload)
    return ref.format === "fpuzzles" ? yield* decodeFPuzzles(json, input.trim()) : yield* decodeScl(json, input.trim())
  })
