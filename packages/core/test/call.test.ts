import { assert, describe, it } from "@effect/vitest"
import { nativeRoutes, parseCallSignal, queueSignal, webRoutes } from "../src"

describe("call signals", () => {
  it("parses known fields and rejects junk", () => {
    assert.deepStrictEqual(parseCallSignal({ join: true }), { join: true })
    assert.deepStrictEqual(parseCallSignal({ hangup: true, extra: 1 }), { hangup: true })
    assert.deepStrictEqual(parseCallSignal({ description: { type: "offer", sdp: "v=0" } }), { description: { type: "offer", sdp: "v=0" } })
    assert.isUndefined(parseCallSignal({ description: { sdp: "v=0" } }))
    assert.isUndefined(parseCallSignal("hello"))
    assert.isUndefined(parseCallSignal(null))
  })

  it("queues offers until we join; a hangup voids that peer's queue", () => {
    let q = queueSignal([], "a", { description: { type: "offer", sdp: "1" } })
    q = queueSignal(q, "a", { candidate: { candidate: "c" } })
    q = queueSignal(q, "b", { candidate: { candidate: "d" } })
    q = queueSignal(q, "a", { join: true })
    assert.strictEqual(q.length, 3)
    q = queueSignal(q, "a", { hangup: true })
    assert.deepStrictEqual(q.map((s) => s.from), ["b"])
  })

  it("keeps only the newest signals", () => {
    let q = queueSignal([], "a", { candidate: { n: 0 } })
    for (let i = 1; i < 5; i++) q = queueSignal(q, "a", { candidate: { n: i } }, 3)
    assert.deepStrictEqual(q.map((s) => (s.data.candidate as { n: number }).n), [2, 3, 4])
  })
})

describe("audio routes", () => {
  it("lists InCallManager devices, Bluetooth and headphones first", () => {
    const r = nativeRoutes('["EARPIECE","SPEAKER_PHONE","BLUETOOTH","WIRED_HEADSET","NONE"]')
    assert.deepStrictEqual(r.map((x) => x.kind), ["bluetooth", "headset", "speaker", "earpiece"])
    assert.strictEqual(r[0]!.id, "BLUETOOTH")
    assert.deepStrictEqual(nativeRoutes("not json"), [])
    assert.deepStrictEqual(nativeRoutes("{}"), [])
  })

  it("names browser outputs and guesses their kind", () => {
    const r = webRoutes([
      { deviceId: "default", label: "Default - Built-in Speaker" },
      { deviceId: "communications", label: "Communications - Built-in Speaker" },
      { deviceId: "x1", label: "Pixel Buds (Bluetooth)" },
      { deviceId: "x2", label: "" },
    ])
    assert.deepStrictEqual(r.map((x) => [x.id, x.kind, x.label]), [
      ["x1", "bluetooth", "Pixel Buds (Bluetooth)"],
      ["default", "speaker", "Built-in Speaker"],
      ["x2", "other", "Output"],
    ])
  })
})
