import { assert, describe, it } from "@effect/vitest"
import { clockTime, techniques, VIDEOS, videoFor, videoUrl } from "../src"

describe("video moments (6B)", () => {
  it("a technique without an entry has no link", () => {
    assert.isUndefined(videoFor("x-wing", {}))
    assert.isUndefined(videoFor("not-a-technique"))
  })

  it("builds a link that opens at the moment, and a clock time for the label", () => {
    const v = { videoId: "abc_DEF-123", startSeconds: 860, title: "A synthetic entry" }
    assert.strictEqual(videoFor("x-wing", { "x-wing": v }), v)
    assert.strictEqual(videoUrl(v), "https://www.youtube.com/watch?v=abc_DEF-123&t=860s")
    assert.strictEqual(clockTime(860), "14:20")
    assert.strictEqual(clockTime(5), "0:05")
    assert.strictEqual(clockTime(3725), "1:02:05")
  })

  it("every shipped entry is a technique with a plausible id and time", () => {
    const ids = new Set(techniques.map((t) => t.id))
    for (const [k, v] of Object.entries(VIDEOS)) {
      assert.isTrue(ids.has(k as never), k)
      assert.match(v!.videoId, /^[A-Za-z0-9_-]{11}$/, k)
      assert.isAtLeast(v!.startSeconds, 0, k)
      assert.isNotEmpty(v!.title, k)
    }
  })
})
