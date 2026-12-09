import { assert, describe, it } from "@effect/vitest"
import { servePuzzle } from "../src/puzzle"

// A fake SudokuPad: synthetic bodies only, and a count of upstream calls.
const upstream = (bodies: Record<string, string>) => {
  const calls: Array<string> = []
  const fetchPuzzle = async (url: string) => {
    calls.push(url)
    const body = bodies[url.slice(url.lastIndexOf("/") + 1)]
    return body === undefined ? new Response("", { status: 404 }) : new Response(body)
  }
  return { calls, fetchPuzzle }
}
const memoryCache = () => {
  const m = new Map<string, Response>()
  return {
    match: async (r: RequestInfo | URL) => m.get(String(r instanceof Request ? r.url : r))?.clone(),
    put: async (r: RequestInfo | URL, res: Response) => void m.set(String(r instanceof Request ? r.url : r), res),
  } as unknown as Cache
}
const get = (rest: string, deps: Parameters<typeof servePuzzle>[2], method = "GET") =>
  servePuzzle(new Request(`https://rooms.example/puzzle/${rest}`, { method }), rest, deps)

describe("/puzzle/<id>", () => {
  it("forwards to SudokuPad with CORS open, then answers from the cache", async () => {
    const up = upstream({ abc123xyz: "sclFAKEPAYLOAD" })
    const deps = { fetchPuzzle: up.fetchPuzzle, cache: memoryCache() }
    const res = await get("abc123xyz", deps)
    assert.strictEqual(res.status, 200)
    assert.strictEqual(res.headers.get("access-control-allow-origin"), "*")
    assert.strictEqual(await res.text(), "sclFAKEPAYLOAD")
    assert.strictEqual(await (await get("abc123xyz", deps)).text(), "sclFAKEPAYLOAD")
    assert.deepStrictEqual(up.calls, ["https://sudokupad.app/api/puzzle/abc123xyz"])
  })
  it("passes 404s through, refuses non-ids and other methods, 502s when SudokuPad fails", async () => {
    const up = upstream({})
    assert.strictEqual((await get("missing1", up)).status, 404)
    assert.strictEqual((await get("..%2Fadmin", up)).status, 400)
    assert.strictEqual((await get("abc123xyz", up, "POST")).status, 405)
    assert.strictEqual((await get("abc123xyz", { fetchPuzzle: () => Promise.reject(new Error("down")) })).status, 502)
    assert.deepStrictEqual(up.calls, ["https://sudokupad.app/api/puzzle/missing1"])
  })
})
