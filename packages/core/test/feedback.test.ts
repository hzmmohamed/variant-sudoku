import { assert, describe, it } from "@effect/vitest"
import { feedbackKey, parseFeedback } from "../src"

describe("feedback", () => {
  it("accepts a rating, a note, or both, and rejects junk", () => {
    assert.strictEqual(parseFeedback(JSON.stringify({ rating: 4, where: "library" })).rating, 4)
    assert.strictEqual(parseFeedback(JSON.stringify({ text: "pen is great", where: "solve" })).text, "pen is great")
    assert.throws(() => parseFeedback(JSON.stringify({ where: "solve" })))
    assert.throws(() => parseFeedback(JSON.stringify({ rating: 9, where: "solve" })))
    assert.throws(() => parseFeedback("x".repeat(9000)))
    assert.strictEqual(feedbackKey(Date.UTC(2026, 11, 6, 5), "ab"), `feedback/2026-12-06/${Date.UTC(2026, 11, 6, 5)}-ab.json`)
  })
})
