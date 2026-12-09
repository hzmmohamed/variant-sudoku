/**
 * `GET /puzzle/:id`: SudokuPad short ids for the web app (see core's
 * `sudokuPadProxy.ts` for why), with an in-memory cache and in-flight
 * de-duplication.
 */
import type { IncomingMessage, ServerResponse } from "node:http"
import { type FetchPuzzle, fetchSudokuPad, isSudokuPadId, PUZZLE_PROXY_CORS, type SudokuPadAnswer, sudokuPadMaxAge } from "@variant-sudoku/core"

const MAX_ENTRIES = 500

export const puzzleProxy = (fetchPuzzle: FetchPuzzle = fetch) => {
  const cache = new Map<string, { answer: SudokuPadAnswer; until: number }>()
  const inFlight = new Map<string, Promise<SudokuPadAnswer>>()

  const answer = (id: string): Promise<SudokuPadAnswer> => {
    const hit = cache.get(id)
    if (hit && hit.until > Date.now()) return Promise.resolve(hit.answer)
    const pending = inFlight.get(id)
    if (pending) return pending
    const p = fetchSudokuPad(id, fetchPuzzle)
      .then((a) => {
        cache.delete(id)
        if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string)
        cache.set(id, { answer: a, until: Date.now() + sudokuPadMaxAge(a) * 1000 })
        return a
      })
      .finally(() => inFlight.delete(id))
    inFlight.set(id, p)
    return p
  }

  /** Handle `/puzzle/<rest>`. */
  return (req: IncomingMessage, res: ServerResponse, rest: string): void => {
    if (req.method === "OPTIONS") return void res.writeHead(204, PUZZLE_PROXY_CORS).end()
    if (req.method !== "GET") return void res.writeHead(405, PUZZLE_PROXY_CORS).end("GET only\n")
    let id = ""
    try {
      id = decodeURIComponent(rest)
    } catch {
      // stays "", which isn't an id
    }
    if (!isSudokuPadId(id)) return void res.writeHead(400, { ...PUZZLE_PROXY_CORS, "content-type": "text/plain" }).end("not a SudokuPad id\n")
    answer(id).then(
      (a) =>
        res
          .writeHead(a.status, {
            ...PUZZLE_PROXY_CORS,
            "content-type": "text/plain; charset=utf-8",
            "cache-control": `public, max-age=${sudokuPadMaxAge(a)}`,
          })
          .end(a.body),
      (e: unknown) => {
        console.warn(`puzzle ${id}: ${String(e)}`)
        res.writeHead(502, { ...PUZZLE_PROXY_CORS, "content-type": "text/plain" }).end("couldn't reach SudokuPad\n")
      },
    )
  }
}
