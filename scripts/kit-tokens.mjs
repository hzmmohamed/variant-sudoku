// Regenerates the palette token blocks in design/_kit/kit.css from packages/app/src/theme.ts.
// Usage: node scripts/kit-tokens.mjs (from the repo root). contrast.test.ts checks they match.
import { readFileSync, writeFileSync } from "node:fs"
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "")
const { palettes } = await import(root + "/packages/app/src/theme.ts")
const lines = (t, ind) => [
  `/* surfaces */`,
  `--bg: ${t.bg}; --surface: ${t.surface}; --surface-2: ${t.surface2}; --raised: ${t.raised}; --line: ${t.line}; --line-strong: ${t.lineStrong};`,
  `/* ink, links, errors */`,
  `--ink: ${t.ink}; --ink-2: ${t.ink2}; --ink-3: ${t.ink3}; --accent: ${t.accent}; --danger: ${t.danger};`,
  `/* board */`,
  `--grid-thin: ${t.gridThin}; --grid-thick: ${t.gridThick}; --given: ${t.given}; --entered: ${t.entered};`,
  `--pencil: ${t.pencil}; --select: ${t.select}; --select-edge: ${t.selectEdge}; --conflict: ${t.conflict}; --same-digit: ${t.sameDigit}; --hint: ${t.hint};`,
  `/* players: me and partner */`,
  `--me: ${t.me}; --partner: ${t.partner};`,
].map((l) => ind + l).join("\n")
const block = (scheme, ind) => palettes.map((p) =>
  p.id === "paper" ? "" : `${ind}.app[data-palette="${p.id}"] {\n${lines(p[scheme], ind + "  ")}\n${ind}}\n`).join("")
const file = root + "/design/_kit/kit.css"
let css = readFileSync(file, "utf8")
const put = (name, text) => {
  const re = new RegExp(`(/\\* BEGIN ${name} \\(generated from theme.ts\\) \\*/)[\\s\\S]*?(\\n\\s*/\\* END ${name} \\*/)`)
  if (!re.test(css)) throw new Error("marker " + name)
  css = css.replace(re, (_, a, b) => a + "\n" + text + b)
}
const paper = palettes[0]
put("paper-light", lines(paper.light, "  "))
put("paper-dark", lines(paper.dark, "    "))
put("palettes-light", block("light", "").trimEnd())
put("palettes-dark", block("dark", "  ").trimEnd())
// Solver colours (shared by every palette) live in the plain .app blocks.
const colourLines = (t, ind) =>
  `${ind}--c1: ${t.colours[1]}; --c2: ${t.colours[2]}; --c3: ${t.colours[3]}; --c4: ${t.colours[4]}; --c5: ${t.colours[5]};\n` +
  `${ind}--c6: ${t.colours[6]}; --c7: ${t.colours[7]}; --c8: ${t.colours[8]}; --c9: ${t.colours[9]};`
const split = css.indexOf("@media (prefers-color-scheme: dark)")
const re = /^[ \t]*--c1:[^\n]*\n[ \t]*--c6:[^\n]*$/m
css = css.slice(0, split).replace(re, colourLines(paper.light, "  ")) + css.slice(split).replace(re, colourLines(paper.dark, "    "))
writeFileSync(file, css)
