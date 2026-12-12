/**
 * Writes design/board-contrast/matrix.json: the board's contrast matrix for
 * today's rendering and for each option on the review page. The review page
 * and report (design/board-contrast/build.py) are drawn from it.
 *
 *     node packages/core/scripts/contrast-report.ts
 */
import { writeFileSync } from "node:fs"
import { light as lightNow, dark as darkNow } from "../../app/src/theme.ts"
import { boxColours, closestFills, contrastMatrix, failures, FIXED_RENDER, setterInk, type BoardPalette, type BoardRender, SETTER_DEFAULTS as S } from "../src/contrast.ts"

// The board before design/board-contrast (theme.ts at main@c33e802), kept so the
// report keeps showing what failed. The app's current theme is checked by the test.
const before = {
  light: { ...lightNow, partner: "#C4572F", gridThin: "#BDB6A8", pencil: "#2E5C8A", selectEdge: "#F3CF55", colours: ["", "#D3CEC5", "#F0AE98", "#F5CF7F", "#BFDD98", "#9FCBE3", "#C3B0E6", "#F0ABCB", "#A9DCCB", "#E3D3A6"] },
  dark: { ...darkNow, gridThin: "#4A463F", pencil: "#8DB7E2", selectEdge: "#8A7420", colours: ["", "#4A4640", "#7A4A3B", "#7A6430", "#4E6A33", "#345F78", "#56467A", "#7A4460", "#2F6A58", "#6B5F3A"] },
}
const light = before.light
const dark = before.dark
const NOW: BoardRender = { selectAlpha: 0.45, sameDigitAlpha: 0.45, shadeAlpha: 0.12, penAlpha: 0.85, halo: false, casing: false, setterCasing: false, adaptSetter: false }
const FILLS = {
  now: { light: light.colours, dark: dark.colours },
  staggered: { light: ["", "#E8E8E8", "#C59080", "#F0CD6F", "#B9FAAE", "#6CD5FF", "#A598B1", "#EB9ED1", "#B7D6CD", "#C9B78F"], dark: ["", "#6F6D67", "#4F3E35", "#805F00", "#7E8467", "#087BA6", "#654590", "#6F2B62", "#366049", "#9B7C1E"] },
  pale: { light: ["", "#F3EEE7", "#FDBAAF", "#FFE3AB", "#DCF1CE", "#A0E0F5", "#CFC9D7", "#FDC6EE", "#CCE7E1", "#E6D7BC"], dark: ["", "#56524D", "#452B24", "#645014", "#414D35", "#245B69", "#382E41", "#613455", "#2D433A", "#4D3B1B"] },
}
const fixedTokens = {
  light: { gridThin: "#9A9489", selectEdge: "#A87A00", conflict: "#B3261E", sameDigit: "#A9C8E8" },
  dark: { gridThin: "#6C6963", selectEdge: "#C9A93A", conflict: "#F08A7E", sameDigit: "#3A5F86" },
}
type Scheme = "light" | "dark"
const theme = { light, dark }
const palette = (s: Scheme, fills: keyof typeof FILLS, fixed: boolean): BoardPalette => {
  const { conflict: _c, sameDigit: _s, ...base } = theme[s]
  return { ...base, pencil: theme[s].entered, selectEdge: theme[s].select, ...(fixed ? fixedTokens[s] : {}), colours: FILLS[fills][s] }
}
const setter = (p: BoardPalette, r: BoardRender) => {
  const box = (fill: string | undefined, stroke: string | undefined, w: number) => boxColours({ _tag: "Box", center: [0, 0], width: w, height: w, rounded: true, ...(fill && { fill }), ...(stroke && { stroke }), layer: "over" }, p, r)
  const clue = boxColours({ _tag: "Box", center: [0, 0], width: 0.3, height: 0.3, rounded: false, text: "X", textColor: "#000000", layer: "over" }, p, r)
  return {
    thermo: box(S.thermo, undefined, 0.85).fill, arrow: setterInk(S.arrow, p, r), arrowPaper: box(S.white, S.arrow, 0.8).fill,
    whisper: setterInk(S.whispers, p, r), renban: setterInk(S.renban, p, r), palindrome: setterInk(S.palindrome, p, r), between: setterInk(S.between, p, r),
    dotStroke: box(S.black, S.black, 0.25).stroke, clue: clue.textColor,
  }
}
const scenario = (label: string, fills: keyof typeof FILLS, r: BoardRender, fixed: boolean) =>
  Object.fromEntries((["light", "dark"] as const).map((s) => {
    const p = palette(s, fills, fixed)
    const m = contrastMatrix(p, r)
    const worst = new Map<string, (typeof m)[number]>()
    for (const x of m) if (!worst.has(x.fg) || x.ratio < worst.get(x.fg)!.ratio) worst.set(x.fg, x)
    return [s, { palette: p, setter: setter(p, r), render: r, pairs: m.length, failures: failures(m), worst: [...worst.values()], cvd: closestFills(p.colours, p.surface) }]
  })) as Record<Scheme, unknown>
const out = {
  generated: "packages/core/scripts/contrast-report.ts",
  scenarios: {
    Now: scenario("Now", "now", NOW, false),
    "1A": scenario("1A", "staggered", FIXED_RENDER, true),
    "1B": scenario("1B", "pale", FIXED_RENDER, true),
    "1C": scenario("1C", "now", FIXED_RENDER, true),
    "2A": scenario("2A", "staggered", FIXED_RENDER, true),
    "2B": scenario("2B", "staggered", { ...FIXED_RENDER, setterCasing: false }, true),
  },
}
const path = new URL("../../../design/board-contrast/matrix.json", import.meta.url)
writeFileSync(path, JSON.stringify(out, null, 1) + "\n")
for (const [k, v] of Object.entries(out.scenarios) as Array<[string, Record<Scheme, { pairs: number; failures: Array<unknown> }>]>)
  console.log(k, "light", v.light.failures.length, "/", v.light.pairs, " dark", v.dark.failures.length, "/", v.dark.pairs)
