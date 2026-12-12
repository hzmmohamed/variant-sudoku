/**
 * Fetching for puzzle links (`loadPuzzle`'s `fetchText`).
 *
 * On web, SudokuPad short ids go through the room server's `/puzzle/:id`:
 * SudokuPad's API only allows the browser origin `http://localhost`, so a
 * direct fetch is blocked by CORS. Native apps fetch SudokuPad directly.
 * Failures carry a message meant for the person who pasted the link.
 */
import { sudokuPadFetchUrl } from "@variant-sudoku/core"
import { Effect } from "effect"
import { Platform } from "react-native"
import { DEFAULT_SERVER } from "./settings"

const proxy = Platform.OS === "web" ? DEFAULT_SERVER : ""

export const fetchPuzzleText = (url: string): Effect.Effect<string, Error> =>
  Effect.tryPromise({
    try: async () => {
      if (Platform.OS === "web" && !proxy) {
        throw new Error("This web build can't open SudokuPad short links (no room server set). Paste the long sudokupad.app link, or use the app.")
      }
      const target = sudokuPadFetchUrl(url, proxy)
      let res: Response
      try {
        res = await fetch(target)
      } catch {
        throw new Error(`Couldn't reach ${new URL(target).host}. Check your connection and try again.`)
      }
      if (res.status === 404) throw new Error("SudokuPad has no puzzle with that id. Check the link.")
      if (!res.ok) throw new Error(`Couldn't load the puzzle from SudokuPad (error ${res.status}). Try again in a moment.`)
      return res.text()
    },
    catch: (e) => (e instanceof Error ? e : new Error(String(e))),
  })
