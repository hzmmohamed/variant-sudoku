/**
 * Variant propagators (design/hints/plan.md, "Variant constraints plug in"):
 * one per constraint type, each narrowing candidates from its constraint
 * alone and saying why. The technique catalogue wraps them as techniques of
 * their own ("thermo bounds", "cage sum") so the ladder can teach them.
 *
 * There is deliberately no propagator for `Unknown`: we never claim an
 * elimination we can't justify.
 */
import { possible, type CandidateGrid } from "./candidates"
import type { CellIndex, Constraint } from "./puzzle"

export interface Narrowing {
  readonly cell: CellIndex
  readonly digit: string
  readonly reason: string
}

export interface Propagator<C extends Constraint> {
  readonly tag: C["_tag"]
  narrow(c: C, grid: CandidateGrid): Array<Narrowing>
}

type Of<T extends Constraint["_tag"]> = Extract<Constraint, { _tag: T }>

const numeric = (grid: CandidateGrid) => grid.digits.every((d) => /^\d+$/.test(d))

/** Thermometer: digits strictly increase from the bulb, so cell k is at least k+1 above the bulb's lowest, and so on. */
export const thermometer: Propagator<Of<"Thermometer">> = {
  tag: "Thermometer",
  narrow: (c, grid) => {
    if (!numeric(grid) || c.path.length < 2) return []
    const sets = c.path.map((cell) => [...possible(grid, cell)].map(Number))
    if (sets.some((s) => s.length === 0)) return []
    const lo: Array<number> = []
    const hi: Array<number> = []
    sets.forEach((s, k) => (lo[k] = Math.max(Math.min(...s), k > 0 ? lo[k - 1]! + 1 : -Infinity)))
    for (let k = sets.length - 1; k >= 0; k--) hi[k] = Math.min(Math.max(...sets[k]!), k < sets.length - 1 ? hi[k + 1]! - 1 : Infinity)
    const out: Array<Narrowing> = []
    c.path.forEach((cell, k) => {
      if (grid.values[cell] != null) return
      for (const d of grid.candidates[cell]!) {
        const n = Number(d)
        if (n < lo[k]!) out.push({ cell, digit: d, reason: `thermometer: at least ${lo[k]} here` })
        else if (n > hi[k]!) out.push({ cell, digit: d, reason: `thermometer: at most ${hi[k]} here` })
      }
    })
    return out
  },
}

/** Whether cells can take distinct digits from `pool`, each from its own set (bipartite matching). */
const matches = (sets: ReadonlyArray<ReadonlyArray<number>>, pool: ReadonlySet<number>): boolean => {
  const owner = new Map<number, number>()
  const tryCell = (i: number, seen: Set<number>): boolean => {
    for (const d of sets[i]!) {
      if (!pool.has(d) || seen.has(d)) continue
      seen.add(d)
      const o = owner.get(d)
      if (o === undefined || tryCell(o, seen)) {
        owner.set(d, i)
        return true
      }
    }
    return false
  }
  return sets.every((_, i) => tryCell(i, new Set()))
}

/**
 * Killer cage with a sum: the digit sets of the cage's size that add up to its
 * sum, and of those only the ones the cells can actually hold, distinct.
 */
export const killerSum: Propagator<Of<"Killer">> = {
  tag: "Killer",
  narrow: (c, grid) => {
    if (c.sum === undefined || !numeric(grid) || c.cells.length === 0 || c.cells.length > grid.digits.length) return []
    const all = grid.digits.map(Number)
    const sets = c.cells.map((cell) => [...possible(grid, cell)].map(Number))
    const ok = c.cells.map(() => new Set<number>())
    const n = c.cells.length
    const pick = (start: number, chosen: Array<number>, sum: number) => {
      if (chosen.length === n) {
        if (sum !== c.sum) return
        const pool = new Set(chosen)
        if (!matches(sets, pool)) return
        sets.forEach((s, i) => {
          for (const d of s) {
            if (!pool.has(d) || ok[i]!.has(d)) continue
            const rest = new Set(pool)
            rest.delete(d)
            if (matches(sets.filter((_, j) => j !== i), rest)) ok[i]!.add(d)
          }
        })
        return
      }
      for (let k = start; k < all.length; k++) {
        if (sum + all[k]! > c.sum!) break
        pick(k + 1, [...chosen, all[k]!], sum + all[k]!)
      }
    }
    pick(0, [], 0)
    const out: Array<Narrowing> = []
    c.cells.forEach((cell, i) => {
      if (grid.values[cell] != null) return
      for (const d of grid.candidates[cell]!) {
        if (!ok[i]!.has(Number(d))) out.push({ cell, digit: d, reason: `cage of ${n} adding to ${c.sum}` })
      }
    })
    return out
  },
}

/** Every propagator, by constraint type. */
export const propagators: ReadonlyArray<Propagator<Of<"Thermometer">> | Propagator<Of<"Killer">>> = [thermometer, killerSum]
