/**
 * /puzzle/<id>: SudokuPad short ids for the web app, which can't read
 * SudokuPad's API itself (see core's `sudokuPadProxy.ts`). Answers are kept
 * in the colo's edge cache for as long as SudokuPad says (10 min; 1 min for
 * misses).
 */
import { type FetchPuzzle, fetchSudokuPad, isSudokuPadId, PUZZLE_PROXY_CORS, sudokuPadMaxAge } from "@variant-sudoku/core"

export interface PuzzleDeps {
  readonly fetchPuzzle: FetchPuzzle
  /** The edge cache (`caches.default`); tests leave it out. */
  readonly cache?: Pick<Cache, "match" | "put">
  readonly waitUntil?: (p: Promise<unknown>) => void
}

const text = (body: string, status: number, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { ...PUZZLE_PROXY_CORS, "content-type": "text/plain; charset=utf-8", ...extra } })

export const servePuzzle = async (request: Request, rest: string, deps: PuzzleDeps): Promise<Response> => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: PUZZLE_PROXY_CORS })
  if (request.method !== "GET") return text("GET only\n", 405)
  let id = ""
  try {
    id = decodeURIComponent(rest)
  } catch {
    // stays "", which isn't an id
  }
  if (!isSudokuPadId(id)) return text("not a SudokuPad id\n", 400)
  // One cache key per id, whatever the request's query or headers.
  const key = new Request(`https://cellmates-puzzle-cache.invalid/${id}`)
  const hit = await deps.cache?.match(key)
  if (hit) return hit
  let res: Response
  try {
    const a = await fetchSudokuPad(id, deps.fetchPuzzle)
    res = text(a.body, a.status, { "cache-control": `public, max-age=${sudokuPadMaxAge(a)}` })
  } catch (e) {
    console.warn(`puzzle ${id}: ${String(e)}`)
    return text("couldn't reach SudokuPad\n", 502)
  }
  if (deps.cache) {
    const put = deps.cache.put(key, res.clone())
    if (deps.waitUntil) deps.waitUntil(put)
    else await put
  }
  return res
}
