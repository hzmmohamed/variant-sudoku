import { assert, describe, it } from "@effect/vitest"
import { readFileSync } from "node:fs"
import { palettes } from "../../app/src/theme"
import {
  boxColours,
  closestFills,
  contrast,
  contrastMatrix,
  failures,
  CHECKED_TOKENS,
  DECORATIVE_TOKENS,
  FIXED_RENDER,
  legibleOn,
  over,
  setterInk,
  shadeAlphaOn,
  distance,
  toHex,
  type Pair,
  uiContrastMatrix,
} from "../src"

const themes = Object.fromEntries(palettes.flatMap((p) => [[`${p.id} light`, p.light], [`${p.id} dark`, p.dark]] as const))
const show = (fs: ReadonlyArray<Pair>) => fs.slice(0, 12).map((f) => `${f.fg} on ${f.bg}: ${f.ratio.toFixed(2)} (${f.fgHex} on ${f.bgHex})`).join("\n")

describe("contrast", () => {
  it("computes WCAG ratios and composites", () => {
    assert.strictEqual(contrast("#000000", "#FFFFFF"), 21)
    assert.strictEqual(contrast("#777777", "#777777"), 1)
    assert.strictEqual(over("#000000", 0.5, "#FFFFFF"), "#808080")
    // Today's yellow selection outline on white: the bug this check exists for.
    assert.isBelow(contrast("#F3CF55", "#FFFFFF"), 3)
    assert.isAtLeast(contrast(legibleOn("#F3CF55", ["#FFFFFF"], 3, false), "#FFFFFF"), 3)
  })

  for (const [name, theme] of Object.entries(themes)) {
    it(`every layer combination on the ${name} board passes WCAG AA`, () => {
      const m = contrastMatrix(theme, FIXED_RENDER)
      assert.isAbove(m.length, 500)
      const f = failures(m)
      assert.strictEqual(f.length, 0, `${f.length} failing pairs:\n${show(f)}`)
    })

    it(`every UI text and control colour on the ${name} theme passes WCAG AA`, () => {
      const f = failures(uiContrastMatrix(theme))
      assert.strictEqual(f.length, 0, `${f.length} failing pairs:\n${show(f)}`)
    })

    it(`every ${name} theme token is checked or declared decorative`, () => {
      const unchecked = Object.keys(theme).filter((k) => !CHECKED_TOKENS.includes(k) && !(k in DECORATIVE_TOKENS))
      assert.deepStrictEqual(unchecked, [], "add these tokens to a contrast matrix in core/src/contrast.ts, or to DECORATIVE_TOKENS with a reason")
    })

    it(`the ${name} solver colours stay apart for colour-blind eyes`, () => {
      for (const c of closestFills(theme.colours, theme.surface))
        assert.isAtLeast(c.d, 6, `${c.vision}: colours ${c.a} and ${c.b} are ${c.d.toFixed(1)} apart`)
    })

    it(`the ${name} house tint is a visible step off the paper`, () => {
      // dark surfaces get the stronger tint (0.12 barely shows there); both stay a quiet wash
      const a = shadeAlphaOn(theme, FIXED_RENDER)
      assert.strictEqual(a, theme.scheme === "dark" ? FIXED_RENDER.shadeAlphaDark : FIXED_RENDER.shadeAlpha)
      const d = 100 * distance(over(theme.hint, a, theme.surface), theme.surface)
      assert.isAtLeast(d, 4, `tint is ${d.toFixed(1)} from the surface`)
    })

    // High contrast (for low vision): the selection's edge already tells them apart (AA), but the fills should
    // too, not two of one blue. The other palettes' same-digit fills share their selection's hue; the tint is
    // not drawn yet, so they are left for when it is.
    if (name.startsWith("contrast")) {
      it(`the ${name} selection and same-digit fills read as two things`, () => {
        const sel = over(theme.select, FIXED_RENDER.selectAlpha, theme.surface)
        const same = over(theme.sameDigit, FIXED_RENDER.sameDigitAlpha, theme.surface)
        const d = 100 * distance(sel, same)
        assert.isAtLeast(d, 8, `selection ${sel} and same digit ${same} are ${d.toFixed(1)} apart`)
      })
    }

    it(`any setter colour comes out legible on the ${name} board`, () => {
      const steps = [0, 51, 102, 153, 204, 255]
      for (const r of steps)
        for (const g of steps)
          for (const b of steps) {
            const hex = toHex([r, g, b])
            assert.isAtLeast(contrast(setterInk(hex, theme, FIXED_RENDER), theme.surface), 3 - 1e-9, `line ${hex}`)
            const clue = boxColours({ _tag: "Box", center: [0, 0], width: 0.3, height: 0.3, rounded: false, text: "X", textColor: hex, layer: "over" }, theme, FIXED_RENDER)
            assert.isAtLeast(contrast(clue.textColor!, theme.surface), 4.5 - 1e-9, `clue ${hex}`)
            const dot = boxColours({ _tag: "Box", center: [0, 0], width: 0.25, height: 0.25, rounded: true, fill: hex, stroke: hex, layer: "over" }, theme, FIXED_RENDER)
            assert.isAtLeast(contrast(dot.stroke!, theme.surface), 3 - 1e-9, `dot ${hex}`)
          }
      // Unreadable colour strings fall back to ink instead of throwing.
      assert.strictEqual(setterInk("rebeccapurple", theme, FIXED_RENDER), theme.ink)
    })
  }

  it("design/_kit/kit.css mirrors packages/app/src/theme.ts", () => {
    const kit = readFileSync(new URL("../../../design/_kit/kit.css", import.meta.url), "utf8")
    assert.isAbove(kit.length, 1000, `kit.css read as ${JSON.stringify(kit).slice(0, 80)}`)
    const blocks = { light: kit.slice(0, kit.indexOf("@media (prefers-color-scheme: dark)")), dark: kit.slice(kit.indexOf("@media (prefers-color-scheme: dark)")) }
    const names: Record<string, string> = {
      bg: "bg", surface: "surface", "surface-2": "surface2", raised: "raised", line: "line", "line-strong": "lineStrong", ink: "ink", "ink-2": "ink2", "ink-3": "ink3",
      accent: "accent", danger: "danger", "grid-thin": "gridThin", "grid-thick": "gridThick", given: "given", entered: "entered", pencil: "pencil",
      select: "select", "select-edge": "selectEdge", conflict: "conflict", "same-digit": "sameDigit", hint: "hint", me: "me", partner: "partner",
    }
    for (const palette of palettes)
      for (const scheme of ["light", "dark"] as const) {
        const theme = palette[scheme]
        const all = blocks[scheme]
        // Paper is the plain .app block; the others are .app[data-palette="id"].
        const from = all.indexOf(palette.id === "paper" ? ".app {" : `.app[data-palette="${palette.id}"] {`)
        assert.isAtLeast(from, 0, `kit.css has no ${scheme} block for ${palette.id}`)
        const text = all.slice(from, all.indexOf("}", from))
        const token = (n: string) => text.match(new RegExp(`--${n}:\\s*(#[0-9A-Fa-f]{6})`))?.[1]?.toUpperCase()
        for (const [css, key] of Object.entries(names))
          assert.strictEqual(token(css), (theme as unknown as Record<string, string>)[key]!.toUpperCase(), `${palette.id} ${scheme} --${css} (run node scripts/kit-tokens.mjs)`)
        if (palette.id === "paper") for (let k = 1; k <= 9; k++) assert.strictEqual(token(`c${k}`), theme.colours[k]!.toUpperCase(), `${scheme} --c${k}`)
      }
  })

  it("palette ids are unique and every palette has both schemes", () => {
    assert.strictEqual(new Set(palettes.map((p) => p.id)).size, palettes.length)
    for (const p of palettes) {
      assert.strictEqual(p.light.scheme, "light")
      assert.strictEqual(p.dark.scheme, "dark")
    }
  })
})
