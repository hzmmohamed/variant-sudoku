// The app stays on its scale (packages/app/src/theme.ts): corner radii come
// from `radius`, text sizes are steps of the `font` ramp (spread, so the line
// height comes along), buttons are 44, 52 or 56 tall. The board (Board.tsx,
// Skia) sizes its marks from the cell instead and is exempt; the pad keys'
// glyph is one named formula in Tools.tsx.
import { assert, describe, it } from "@effect/vitest"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { font, radius } from "../../app/src/theme"

const SRC = new URL("../../app/src/", import.meta.url).pathname
const EXEMPT = new Set(["theme.ts", "Board.tsx"])
/** Computed text sizes allowed, by file: the count of `fontSize: Math.…` in each. */
const FORMULA_SIZES: Record<string, number> = { "Tools.tsx": 1 }
const files = (dir: string): Array<string> =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") && !EXEMPT.has(f) ? [p] : []
  })

describe("scale", () => {
  const sources = files(SRC).map((p) => [p.slice(SRC.length), readFileSync(p, "utf8")] as const)
  it("reads the app's components", () => assert.isAbove(sources.length, 20))

  it("corner radii come from the radius tokens", () => {
    const found = sources.flatMap(([f, s]) => [...s.matchAll(/\bborder(?:Top|Bottom)?(?:Left|Right)?Radius: \d/g)].map((m) => `${f}: ${m[0]}…`))
    assert.deepStrictEqual(found, [], `use radius.${Object.keys(radius).join(" / ")}`)
  })

  it("Skia rounded rects take their radius from the tokens", () => {
    const found = sources.flatMap(([f, s]) => [...s.matchAll(/<RoundedRect\b[^>]*?\sr=\{\d/g)].map((m) => `${f}: ${m[0].slice(0, 40)}…`))
    assert.deepStrictEqual(found, [], `use r={radius.${Object.keys(radius).join(" / ")}}`)
  })

  it("text sizes come from the type ramp, spread with their line height", () => {
    const steps = Object.keys(font).join(" / ")
    const literal = sources.flatMap(([f, s]) => [...s.matchAll(/\bfontSize: \d/g)].map((m) => `${f}: ${m[0]}…`))
    assert.deepStrictEqual(literal, [], `spread ...font.${steps} (or fontSize: font.x.fontSize on inputs)`)
  })

  it("computed text sizes stay where they're listed", () => {
    const found = Object.fromEntries(sources.flatMap(([f, s]) => {
      const n = [...s.matchAll(/\bfontSize: Math\./g)].length
      return n > 0 ? [[f.split("/").pop()!, n]] : []
    }))
    assert.deepStrictEqual(found, FORMULA_SIZES)
  })

  it("buttons are 44, 52 or 56 tall", () => {
    const found = sources.flatMap(([f, s]) =>
      [...s.matchAll(/<Button\b[^>]*?\sheight=\{(\d+)\}/g)].filter((m) => ![44, 52, 56].includes(Number(m[1]))).map((m) => `${f}: height={${m[1]}}`),
    )
    assert.deepStrictEqual(found, [], "Button heights: 44 (compact), 52 (default) or 56 (the one big action)")
  })
})
