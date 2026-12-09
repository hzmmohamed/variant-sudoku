/**
 * `GET /puzzle/:id`: SudokuPad short ids for the web app.
 *
 * Browsers can't read SudokuPad's API themselves: it answers
 * `Access-Control-Allow-Origin: http://localhost` whatever the origin. So the
 * web app asks us, and we forward to that one API and nothing else: the id
 * must look like a SudokuPad id, answers over {@link MAX_BYTES} are refused,
 * and answers are cached (SudokuPad itself says `max-age=600`). Native apps
 * aren't bound by CORS and fetch SudokuPad directly.
 */
import type { IncomingMessage, ServerResponse } from "node:http"
import { isSudokuPadId, SUDOKUPAD_API } from "@variant-sudoku/core"

export type FetchPuzzle = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>

const MAX_BYTES = 256 * 1024
const TIMEOUT_MS = 10_000
const MAX_ENTRIES = 500
const TTL_OK_MS = 10 * 60_000
const TTL_MISSING_MS = 60_000

interface Answer {
  readonly status: 200 | 404
  readonly body: string
}

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" }

/** Read at most `max` bytes of a response; undefined when it is larger. */
const readCapped = async (res: Response, max: number): Promise<string | undefined> => {
  const declared = Number(res.headers.get("content-length") ?? 0)
  if (declared > max) return undefined
  if (!res.body) return ""
  const reader = res.body.getReader()
  const chunks: Array<Uint8Array> = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel()
      return undefined
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString("utf8")
}

export const puzzleProxy = (fetchPuzzle: FetchPuzzle = fetch) => {
  const cache = new Map<string, { answer: Answer; until: number }>()
  const inFlight = new Map<string, Promise<Answer>>()

  const lookup = async (id: string): Promise<Answer> => {
    const res = await fetchPuzzle(SUDOKUPAD_API + id, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.status === 404) return { status: 404, body: "puzzle not found\n" }
    if (!res.ok) throw new Error(`SudokuPad answered ${res.status}`)
    const body = await readCapped(res, MAX_BYTES)
    if (body === undefined) throw new Error("SudokuPad's answer is too large")
    return { status: 200, body }
  }

  const answer = (id: string): Promise<Answer> => {
    const hit = cache.get(id)
    if (hit && hit.until > Date.now()) return Promise.resolve(hit.answer)
    const pending = inFlight.get(id)
    if (pending) return pending
    const p = lookup(id)
      .then((a) => {
        cache.delete(id)
        if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string)
        cache.set(id, { answer: a, until: Date.now() + (a.status === 200 ? TTL_OK_MS : TTL_MISSING_MS) })
        return a
      })
      .finally(() => inFlight.delete(id))
    inFlight.set(id, p)
    return p
  }

  /** Handle `/puzzle/<id>`; `rest` is the path after `/puzzle/`. */
  return (req: IncomingMessage, res: ServerResponse, rest: string): void => {
    if (req.method === "OPTIONS") return void res.writeHead(204, CORS).end()
    if (req.method !== "GET") return void res.writeHead(405, CORS).end("GET only\n")
    let id: string
    try {
      id = decodeURIComponent(rest)
    } catch {
      id = ""
    }
    if (!isSudokuPadId(id)) return void res.writeHead(400, { ...CORS, "content-type": "text/plain" }).end("not a SudokuPad id\n")
    answer(id).then(
      (a) =>
        res
          .writeHead(a.status, {
            ...CORS,
            "content-type": "text/plain; charset=utf-8",
            "cache-control": a.status === 200 ? "public, max-age=600" : "public, max-age=60",
          })
          .end(a.body),
      (e: unknown) => {
        console.warn(`puzzle ${id}: ${String(e)}`)
        res.writeHead(502, { ...CORS, "content-type": "text/plain" }).end("couldn't reach SudokuPad\n")
      },
    )
  }
}
