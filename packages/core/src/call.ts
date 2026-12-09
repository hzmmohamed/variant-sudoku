/**
 * Voice-call rules that don't need a phone: the call signals exchanged
 * through the room, how signals wait for a call that isn't set up yet, and
 * the audio output routes the call can play through.
 *
 * The call is opt-in: being in a room never starts it. Each side says
 * whether it's in the call with `join` / `hangup`; the media flows once both
 * are in.
 */

/** A WebRTC signal, or a call-membership announcement, sent through the room. */
export interface CallSignal {
  readonly description?: { readonly type: string; readonly sdp?: string }
  readonly candidate?: unknown
  /** "I'm in the call now" (sent on joining, and when a partner shows up). */
  readonly join?: true
  /** "I'm not in the call" (sent on leaving, and when a partner shows up). */
  readonly hangup?: true
}

export const parseCallSignal = (data: unknown): CallSignal | undefined => {
  if (typeof data !== "object" || data === null) return undefined
  const d = data as Record<string, unknown>
  const out: { -readonly [K in keyof CallSignal]: CallSignal[K] } = {}
  if (typeof d.description === "object" && d.description !== null && typeof (d.description as { type?: unknown }).type === "string") {
    out.description = d.description as NonNullable<CallSignal["description"]>
  }
  if (typeof d.candidate === "object" && d.candidate !== null) out.candidate = d.candidate
  if (d.join === true) out.join = true
  if (d.hangup === true) out.hangup = true
  return Object.keys(out).length > 0 ? out : undefined
}

export interface QueuedSignal {
  readonly from: string
  readonly data: CallSignal
}

/**
 * Keep a WebRTC signal that arrived before our side of the call exists, for
 * when we join. A hangup voids what that peer sent before it (those offers
 * belong to a call they've left); membership signals are never queued.
 */
export const queueSignal = (queue: ReadonlyArray<QueuedSignal>, from: string, data: CallSignal, limit = 50): ReadonlyArray<QueuedSignal> => {
  if (data.hangup) return queue.filter((q) => q.from !== from)
  if (!data.description && !data.candidate) return queue
  return [...queue, { from, data }].slice(-limit)
}

// --- audio output -------------------------------------------------------------

export type AudioRouteKind = "bluetooth" | "headset" | "speaker" | "earpiece" | "other"

export interface AudioRoute {
  /** What the platform calls it (InCallManager device name, or a browser deviceId). */
  readonly id: string
  readonly kind: AudioRouteKind
  readonly label: string
}

const ORDER: ReadonlyArray<AudioRouteKind> = ["bluetooth", "headset", "speaker", "earpiece", "other"]

const sortRoutes = (routes: ReadonlyArray<AudioRoute>): ReadonlyArray<AudioRoute> =>
  [...routes].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))

const NATIVE: Record<string, { kind: AudioRouteKind; label: string }> = {
  BLUETOOTH: { kind: "bluetooth", label: "Bluetooth" },
  WIRED_HEADSET: { kind: "headset", label: "Headphones" },
  SPEAKER_PHONE: { kind: "speaker", label: "Speaker" },
  EARPIECE: { kind: "earpiece", label: "Phone" },
}

/**
 * InCallManager's `onAudioDeviceChanged` payload (Android): a JSON list of
 * device names and the selected one. Unknown names are dropped.
 */
export const nativeRoutes = (availableJson: string): ReadonlyArray<AudioRoute> => {
  let names: unknown
  try {
    names = JSON.parse(availableJson)
  } catch {
    return []
  }
  if (!Array.isArray(names)) return []
  const seen = new Set<string>()
  const routes: Array<AudioRoute> = []
  for (const n of names) {
    const known = typeof n === "string" ? NATIVE[n] : undefined
    if (!known || seen.has(n)) continue
    seen.add(n)
    routes.push({ id: n, ...known })
  }
  return sortRoutes(routes)
}

/** Browser audio outputs (`enumerateDevices`, kind "audiooutput"). */
export const webRoutes = (devices: ReadonlyArray<{ readonly deviceId: string; readonly label: string }>): ReadonlyArray<AudioRoute> =>
  sortRoutes(
    devices
      .filter((d) => d.deviceId !== "communications")
      .map((d) => {
        const label = d.label.replace(/^Default - /, "") || (d.deviceId === "default" ? "Default output" : "Output")
        const kind: AudioRouteKind = /bluetooth|airpods|buds|hands-free/i.test(label)
          ? "bluetooth"
          : /head(phone|set)|earphone/i.test(label)
            ? "headset"
            : /speaker/i.test(label)
              ? "speaker"
              : "other"
        return { id: d.deviceId, kind, label }
      }),
  )
