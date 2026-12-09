// Searches solver-colour fills: hues near `hues`, lightness in [lo, hi], maximising the
// closest pair under normal, protan, deutan and tritan vision. Deterministic.
import { fromOklab, oklab, closestFills } from "../src/contrast.ts"
const [lo, hi, spread, cmax] = process.argv.slice(2, 6).map(Number)
const SURF = process.argv[6] ?? "#FFFFFF"
const today = ["#D3CEC5", "#F0AE98", "#F5CF7F", "#BFDD98", "#9FCBE3", "#C3B0E6", "#F0ABCB", "#A9DCCB", "#E3D3A6"]
const hues = today.map((h) => { const [, a, b] = oklab(h); return Math.atan2(b, a) })
let seed = 7
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
type G = Array<[number, number, number]> // L, C, h
const make = (g: G) => g.map(([L, C, h]) => fromOklab([L, C * Math.cos(h), C * Math.sin(h)]))
const inGamut = (g: G) => g.every(([L, C, h]) => { const hex = fromOklab([L, C * Math.cos(h), C * Math.sin(h)]); const [l2, a2, b2] = oklab(hex); return Math.abs(l2 - L) < 0.01 && Math.hypot(a2 - C * Math.cos(h), b2 - C * Math.sin(h)) < 0.01 })
const score = (g: G) => { const c = closestFills(["", ...make(g)], SURF); return Math.min(...c.map((x) => x.d)) + 0.05 * c.reduce((s, x) => s + x.d, 0) }
let best: G = hues.map((h, i) => [(lo + hi) / 2, i === 0 ? 0 : 0.05, h])
let bs = -1
for (let it = 0; it < 40000; it++) {
  const g: G = (it < 2000 ? hues.map((h, i) => [lo + rnd() * (hi - lo), i === 0 ? rnd() * 0.01 : rnd() * cmax, h + (rnd() - 0.5) * 2 * spread]) : best.map(([L, C, h], i) => [Math.min(hi, Math.max(lo, L + (rnd() - 0.5) * 0.04)), i === 0 ? Math.min(0.01, Math.max(0, C + (rnd() - 0.5) * 0.01)) : Math.min(cmax, Math.max(0.02, C + (rnd() - 0.5) * 0.02)), i === 0 ? h : Math.min(hues[i]! + spread, Math.max(hues[i]! - spread, h + (rnd() - 0.5) * 0.1))])) as G
  if (!inGamut(g)) continue
  const s = score(g)
  if (s > bs) { bs = s; best = g }
}
const hex = make(best)
console.log(JSON.stringify(hex))
console.log(closestFills(["", ...hex], SURF).map((c) => `${c.vision} c${c.a}/c${c.b} ${c.d.toFixed(1)}`).join(" | "))
