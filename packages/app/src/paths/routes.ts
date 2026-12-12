/**
 * Solve paths on the device (design/solve-paths): this solve's route, the
 * puzzle's map from the room server, and adding the route to it (opt-in).
 */
import { parsePathsMap, pathSummary, type PathsMap, type PathSummary, puzzleKey, routeKey } from "@variant-sudoku/core"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { SavedPuzzle } from "../storage/types"

const base = (server: string) => server.replace(/\/+$/, "")

export interface Mine {
  readonly puzzle: string
  /** Which solve this is: the room for a room, else this device (core `routeKey`). */
  readonly key: string
  readonly summary: PathSummary
}

export const mineOf = (saved: SavedPuzzle, actor: string): Mine => {
  const puzzle = puzzleKey(saved.puzzle)
  return { puzzle, key: routeKey(saved.invite?.room ?? actor, puzzle), summary: pathSummary(saved.puzzle, saved.events) }
}

/** The server a solve's route goes to: the room's for a room solve. */
export const pathsServer = (saved: SavedPuzzle, server: string): string => saved.invite?.server ?? server

export const fetchMap = async (server: string, puzzle: string): Promise<PathsMap> => {
  const res = await fetch(`${base(server)}/paths/${puzzle}`)
  if (!res.ok) throw new Error(`paths: ${res.status}`)
  const map = parsePathsMap(await res.json())
  if (!map) throw new Error("paths: not a map")
  return map
}

export const postRoute = async (server: string, mine: Mine): Promise<PathsMap> => {
  const res = await fetch(`${base(server)}/paths/${mine.puzzle}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key: mine.key, summary: mine.summary }),
  })
  if (!res.ok) throw new Error(`paths: ${res.status}`)
  const map = parsePathsMap(await res.json())
  if (!map) throw new Error("paths: not a map")
  return map
}

export type MapState =
  | { readonly _tag: "NoServer" }
  | { readonly _tag: "Loading" }
  | { readonly _tag: "Offline" }
  | { readonly _tag: "Ready"; readonly map: PathsMap }

/** The map for a solved puzzle, loaded when `active`; `add` shares this solve's route. */
export const usePaths = (saved: SavedPuzzle, server: string, actor: string, active: boolean) => {
  const mine = useMemo(() => mineOf(saved, actor), [saved, actor])
  const target = pathsServer(saved, server)
  const [state, setState] = useState<MapState>(target ? { _tag: "Loading" } : { _tag: "NoServer" })
  const [adding, setAdding] = useState(false)
  const load = useCallback(() => {
    if (!target) return setState({ _tag: "NoServer" })
    setState({ _tag: "Loading" })
    fetchMap(target, mine.puzzle).then(
      (map) => setState({ _tag: "Ready", map }),
      () => setState({ _tag: "Offline" }),
    )
  }, [target, mine.puzzle])
  useEffect(() => {
    if (active) load()
  }, [active, load])
  const add = useCallback(async (): Promise<boolean> => {
    if (!target) return false
    setAdding(true)
    try {
      setState({ _tag: "Ready", map: await postRoute(target, mine) })
      return true
    } catch {
      return false
    } finally {
      setAdding(false)
    }
  }, [target, mine])
  return { mine, state, adding, add, reload: load }
}
