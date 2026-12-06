import { Data } from "effect"

/** A puzzle link or payload could not be turned into a {@link Puzzle}. */
export class ImportError extends Data.TaggedError("ImportError")<{
  readonly reason: string
  readonly cause?: unknown
}> {}
