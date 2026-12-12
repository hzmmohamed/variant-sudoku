// The app stays on its scale (packages/app/src/theme.ts): corner radii come
// from `radius`, text sizes are steps of the `font` ramp (spread, so the line
// height comes along), buttons are 44, 52 or 56 tall. The board (Board.tsx,
// Skia) sizes its marks from the cell instead and is exempt; the pad keys'
// glyph is one named formula in Tools.tsx. Icons come in three sizes, and
// every pressable has a role and a pressed state.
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

/** Each `<Name` opening tag in a source, up to its closing `>` (braces balanced), with its line. */
const openTags = (s: string, name: string) => {
  const out: Array<{ line: number; tag: string; after: string }> = []
  for (const m of s.matchAll(new RegExp(`<${name}\\b`, "g"))) {
    let i = m.index + name.length + 1
    for (let depth = 0; i < s.length; i++) {
      const c = s[i]
      if (c === "{") depth++
      else if (c === "}") depth--
      else if (c === ">" && depth === 0 && s[i - 1] !== "=") break
    }
    out.push({ line: s.slice(0, m.index).split("\n").length, tag: s.slice(m.index, i + 1), after: s.slice(i + 1, i + 60) })
  }
  return out
}

/** Pressables that answer a press some other way, with the reason. */
const NO_PRESSED: Record<string, string> = {
  "ui/Sheet.tsx": "the scrim and the handle: the sheet itself moves",
  "hint/ExplainerSheet.tsx": "practice cells: the tap selects the cell on the board",
}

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

  it("icons are 16, 20 or 24", () => {
    const found = sources.flatMap(([f, s]) => [...s.matchAll(/<Icon\b[^>]*?\ssize=\{(\d+)\}/g)].filter((m) => ![16, 20, 24].includes(Number(m[1]))).map((m) => `${f}: size={${m[1]}}`))
    assert.deepStrictEqual(found, [], "Icon sizes: 16 (inline with text), 20 (rows, chips, pills) or 24 (keys and buttons)")
  })

  it("every pressable says what it is and answers the press", () => {
    const tags = sources.flatMap(([f, s]) => openTags(s, "Pressable").map((t) => ({ f, ...t })))
    assert.isAbove(tags.length, 20)
    // `{...rest}` forwards the caller's role and pressed style (Tools' Key); `accessible={false}` is a scrim or a row whose switch speaks
    const own = tags.filter((t) => !/\{\.\.\.rest\}/.test(t.tag) && !/accessible=\{false\}/.test(t.tag))
    const noRole = own.filter((t) => !/accessibilityRole/.test(t.tag)).map((t) => `${t.f}:${t.line}`)
    assert.deepStrictEqual(noRole, [], "give it an accessibilityRole")
    const noPressed = own.filter((t) => !(t.f in NO_PRESSED) && !/pressed/.test(t.tag) && !/^\s*\{\s*\(\{ pressed \}\)/.test(t.after)).map((t) => `${t.f}:${t.line}`)
    assert.deepStrictEqual(noPressed, [], "one pressed rule: surfaces go to surface2, ink-filled controls to 86 % opacity")
  })

  it("buttons are 44, 52 or 56 tall", () => {
    const found = sources.flatMap(([f, s]) =>
      [...s.matchAll(/<Button\b[^>]*?\sheight=\{(\d+)\}/g)].filter((m) => ![44, 52, 56].includes(Number(m[1]))).map((m) => `${f}: height={${m[1]}}`),
    )
    assert.deepStrictEqual(found, [], "Button heights: 44 (compact), 52 (default) or 56 (the one big action)")
  })
})
