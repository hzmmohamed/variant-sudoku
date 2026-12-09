/**
 * The forwarding half of the room server's `GET /puzzle/:id`, shared by the
 * Node server and the Cloudflare Worker (each adds its own cache).
 *
 * Browsers can't read SudokuPad's API themselves: it answers
 * `Access-Control-Allow-Origin: http://localhost` whatever the origin. So the
 * web app asks the room server, which forwards to that one API and nothing
 * else: callers check the id with {@link isSudokuPadId}, answers over
 * {@link SUDOKUPAD_MAX_BYTES} are refused, and the upstream gets
 * {@link SUDOKUPAD_TIMEOUT_MS}. Native apps aren't bound by CORS and fetch
 * SudokuPad directly.
 */
import { SUDOKUPAD_API } from "./link"

export type FetchPuzzle = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>

export const SUDOKUPAD_MAX_BYTES = 256 * 1024
export const SUDOKUPAD_TIMEOUT_MS = 10_000

/** What `/puzzle/:id` answers: the puzzle text, or "SudokuPad has no such puzzle". */
export interface SudokuPadAnswer {
  readonly status: 200 | 404
  readonly body: string
}

/** CORS for `/puzzle/:id`: any origin may read it (it only ever holds public puzzles). */
export const PUZZLE_PROXY_CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" } as const

/** Read at most `max` bytes of a response; undefined when it is larger. */
const readCapped = async (res: Response, max: number): Promise<string | undefined> => {
  if (Number(res.headers.get("content-length") ?? 0) > max) return undefined
  if (!res.body) return ""
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ""
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > max) {
      await reader.cancel()
      return undefined
    }
    text += decoder.decode(value, { stream: true })
  }
}

/** Ask SudokuPad for one id (already checked with `isSudokuPadId`); rejects when it can't. */
export const fetchSudokuPad = async (id: string, fetchPuzzle: FetchPuzzle): Promise<SudokuPadAnswer> => {
  const res = await fetchPuzzle(SUDOKUPAD_API + id, { signal: AbortSignal.timeout(SUDOKUPAD_TIMEOUT_MS) })
  if (res.status === 404) return { status: 404, body: "puzzle not found\n" }
  if (!res.ok) throw new Error(`SudokuPad answered ${res.status}`)
  const body = await readCapped(res, SUDOKUPAD_MAX_BYTES)
  if (body === undefined) throw new Error("SudokuPad's answer is too large")
  return { status: 200, body }
}

/** Cache lifetime for an answer, in seconds (SudokuPad itself says max-age=600). */
export const sudokuPadMaxAge = (a: SudokuPadAnswer): number => (a.status === 200 ? 600 : 60)
