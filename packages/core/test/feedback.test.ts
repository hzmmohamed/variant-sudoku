import { assert, describe, it } from "@effect/vitest"
import { feedbackKey, parseFeedback } from "../src"

const base = { id: "abcd1234efgh5678", rating: "good", context: { app: "0.1.0", platform: "android", screen: "library" } }

describe("feedback", () => {
  it("accepts a rating with context, a note, and rejects junk", () => {
    assert.strictEqual(parseFeedback(JSON.stringify(base)).rating, "good")
    assert.strictEqual(parseFeedback(JSON.stringify({ ...base, text: "pen is great" })).text, "pen is great")
    assert.throws(() => parseFeedback(JSON.stringify({ ...base, rating: "meh" })))
    assert.throws(() => parseFeedback(JSON.stringify({ ...base, id: "../../x" })))
    assert.throws(() => parseFeedback(JSON.stringify({ rating: "good" })))
    assert.throws(() => parseFeedback("x".repeat(40000)))
    assert.strictEqual(feedbackKey(Date.UTC(2026, 11, 6, 5), "abcd1234"), "feedback/2026-12-06/abcd1234.json")
  })
})
