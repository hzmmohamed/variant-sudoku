// The app stays on its scale (packages/app/src/theme.ts): corner radii come
// from `radius`, and text sizes are steps of the `font` ramp. The board
// (Board.tsx, Skia) sizes its marks from the cell instead and is exempt.
import { assert, describe, it } from "@effect/vitest"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { font, radius } from "../../app/src/theme"

const SRC = new URL("../../app/src/", import.meta.url).pathname
const EXEMPT = new Set(["theme.ts", "Board.tsx"])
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

  it("text sizes are steps of the type ramp", () => {
    const ramp = new Set(Object.values(font).map((f) => f.fontSize))
    const found = sources.flatMap(([f, s]) => [...s.matchAll(/\bfontSize: (\d+(?:\.\d+)?)/g)].filter((m) => !ramp.has(Number(m[1]) as never)).map((m) => `${f}: ${m[0]}`))
    assert.deepStrictEqual(found, [], `sizes on the ramp: ${[...ramp].join(", ")}`)
  })
})
