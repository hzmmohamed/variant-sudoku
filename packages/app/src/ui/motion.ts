/**
 * One motion vocabulary for the app: durations, easings, and the layout
 * animations built from them. Every entering/exiting animation goes through
 * here so reduced motion is honoured everywhere: with it on, things fade
 * quickly instead of moving.
 */
import { Easing, FadeIn, FadeOut, Keyframe, ReduceMotion } from "react-native-reanimated"

export const dur = { fast: 120, base: 200, sheet: 280, close: 220 } as const

export const ease = {
  out: Easing.out(Easing.cubic),
  in: Easing.in(Easing.quad),
  inOut: Easing.inOut(Easing.quad),
  sheet: Easing.bezier(0.2, 0.8, 0.2, 1),
} as const

/** A plain fade in (cross-fades, panels that replace each other). */
export const fadeIn = (reduced: boolean, ms: number = dur.base) => FadeIn.duration(reduced ? dur.fast : ms).easing(ease.out).reduceMotion(ReduceMotion.Never)
export const fadeOut = (reduced: boolean, ms: number = dur.fast) => FadeOut.duration(reduced ? 100 : ms).easing(ease.in).reduceMotion(ReduceMotion.Never)

/**
 * A short rise into place: fades in while moving up `by` px from just below
 * its own slot (never from the screen edge), ease-out, no overshoot.
 */
export const riseIn = (reduced: boolean, by = 8) =>
  reduced
    ? fadeIn(true)
    : new Keyframe({
        0: { opacity: 0, transform: [{ translateY: by }] },
        100: { opacity: 1, transform: [{ translateY: 0 }], easing: ease.out },
      }).duration(dur.base)

/** The way out of a `riseIn`: a quick fade with a small drop. */
export const sinkOut = (reduced: boolean, by = 4) =>
  reduced
    ? fadeOut(true)
    : new Keyframe({
        0: { opacity: 1, transform: [{ translateY: 0 }] },
        100: { opacity: 0, transform: [{ translateY: by }], easing: ease.in },
      }).duration(140)
