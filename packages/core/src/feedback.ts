/**
 * Feedback from the app (design/ux-audit §3 Feedback): a one-tap rating that
 * is sent at once, then an optional note under the same id. Room servers
 * store one entry per id (Cloudflare: R2; Node: files); posting the same id
 * again replaces it, so the note updates the rating's entry.
 */
import { Schema } from "effect"

export const FeedbackRating = Schema.Literals(["good", "rough", "broken"])
export type FeedbackRating = typeof FeedbackRating.Type

export const Feedback = Schema.Struct({
  /** Client-made (randomId(16)); the note reuses the rating's id. */
  id: Schema.String,
  rating: FeedbackRating,
  text: Schema.optional(Schema.String),
  context: Schema.Struct({
    app: Schema.String,
    platform: Schema.String,
    os: Schema.optional(Schema.String),
    screen: Schema.String,
    theme: Schema.optional(Schema.String),
    window: Schema.optional(Schema.Tuple([Schema.Number, Schema.Number])),
    puzzle: Schema.optional(
      Schema.Struct({
        id: Schema.String,
        origin: Schema.optional(Schema.String),
        size: Schema.Tuple([Schema.Number, Schema.Number]),
        constraints: Schema.Array(Schema.String),
      }),
    ),
    solve: Schema.optional(
      Schema.Struct({ mode: Schema.String, filled: Schema.Number, toFill: Schema.Number, elapsedMs: Schema.Number, solved: Schema.Boolean }),
    ),
    room: Schema.optional(Schema.Struct({ status: Schema.String, peers: Schema.Number, call: Schema.String, video: Schema.Boolean })),
    lastError: Schema.optional(Schema.String),
  }),
  /** Only when the user ticks "Include the board as it is now". */
  board: Schema.optional(Schema.Unknown),
})
export type Feedback = typeof Feedback.Type

const decode = Schema.decodeUnknownSync(Feedback)
export const MAX_FEEDBACK_BYTES = 32 * 1024

/** Validate a feedback body; throws on anything malformed or too big. */
export const parseFeedback = (text: string): Feedback => {
  if (text.length > MAX_FEEDBACK_BYTES) throw new Error("feedback too large")
  const f = decode(JSON.parse(text))
  if (!/^[a-z0-9]{8,32}$/.test(f.id)) throw new Error("bad id")
  return f.text !== undefined ? { ...f, text: f.text.slice(0, 2000) } : f
}

/** Storage key, one per id: feedback/2026-12-06/<id>.json. */
export const feedbackKey = (now: number, id: string): string => `feedback/${new Date(now).toISOString().slice(0, 10)}/${id}.json`
