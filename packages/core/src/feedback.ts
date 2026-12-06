/**
 * Feedback from the app: a quick rating, an optional note, and context the
 * app attaches by itself. Room servers store it (Cloudflare: R2; Node: files).
 */
import { Schema } from "effect"

export const Feedback = Schema.Struct({
  /** 1 (bad) … 5 (great); optional so a note alone is fine. */
  rating: Schema.optional(Schema.Number),
  text: Schema.optional(Schema.String),
  /** Where it was sent from: "library", "solve", "solved". */
  where: Schema.String,
  context: Schema.optional(
    Schema.Struct({
      puzzle: Schema.optional(Schema.String),
      platform: Schema.optional(Schema.String),
      appVersion: Schema.optional(Schema.String),
      together: Schema.optional(Schema.Boolean),
      filled: Schema.optional(Schema.Number),
      elapsedMs: Schema.optional(Schema.Number),
    }),
  ),
})
export type Feedback = typeof Feedback.Type

const decode = Schema.decodeUnknownSync(Feedback)
export const MAX_FEEDBACK_BYTES = 8 * 1024

/** Validate a feedback body; throws on anything malformed, empty or too big. */
export const parseFeedback = (text: string): Feedback => {
  if (text.length > MAX_FEEDBACK_BYTES) throw new Error("feedback too large")
  const f = decode(JSON.parse(text))
  if (f.rating === undefined && !f.text?.trim()) throw new Error("empty feedback")
  if (f.rating !== undefined && (!Number.isInteger(f.rating) || f.rating < 1 || f.rating > 5)) throw new Error("bad rating")
  return { ...f, ...(f.text !== undefined ? { text: f.text.slice(0, 4000) } : {}) }
}

/** Storage key: feedback/2026-12-06/<ms>-<rand>.json, sortable by time. */
export const feedbackKey = (now: number, rand: string): string =>
  `feedback/${new Date(now).toISOString().slice(0, 10)}/${now}-${rand}.json`
