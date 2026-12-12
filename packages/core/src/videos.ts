/**
 * "Watch one being found" (design/hints 6B): a moment in a video where a
 * technique is spotted, per technique. The app links out to it (opens
 * YouTube, credits the channel); it never embeds or copies the video.
 *
 * The table ships EMPTY on purpose. An entry must point at a real video and
 * at the moment the technique is actually found, and both have to be checked
 * by a person watching it; a guessed id or timestamp would send players to
 * the wrong place under the channel's name. A technique without an entry
 * shows no link.
 *
 * To add one: watch the video, note the second the solver starts on the
 * technique, and add
 *
 *   "x-wing": { videoId: "<the 11-character id after watch?v=>", startSeconds: 860, title: "<the video's title>" },
 *
 * then check the link in the app (it opens at `startSeconds`).
 */
import type { TechniqueId } from "./techniques"

export interface VideoMoment {
  /** YouTube video id (the `v=` part of the link). */
  readonly videoId: string
  /** Where the technique is found, in seconds from the start. */
  readonly startSeconds: number
  /** The video's title, for the link's accessible name. */
  readonly title: string
}

/** The channel every entry comes from, credited on the link. */
export const VIDEO_CHANNEL = "Cracking the Cryptic"

export const VIDEOS: Readonly<Partial<Record<TechniqueId, VideoMoment>>> = {}

/** The moment for a technique, if it has one. */
export const videoFor = (technique: string, table: Readonly<Partial<Record<string, VideoMoment>>> = VIDEOS): VideoMoment | undefined => table[technique]

/** The link that opens the video at the moment. */
export const videoUrl = (v: VideoMoment): string =>
  `https://www.youtube.com/watch?v=${encodeURIComponent(v.videoId)}&t=${Math.max(0, Math.floor(v.startSeconds))}s`

/** 860 → "14:20", 3725 → "1:02:05". */
export const clockTime = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, "0")
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`
}
