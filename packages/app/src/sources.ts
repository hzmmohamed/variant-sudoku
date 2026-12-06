/**
 * Where to find puzzles. Links only: puzzles belong to their setters, so the
 * app never bundles or scrapes collections. Users browse, copy a link, and
 * the library picks it up from the clipboard.
 */
export interface PuzzleSource {
  readonly name: string
  readonly url: string
  readonly blurb: string
}

export const PUZZLE_SOURCES: ReadonlyArray<PuzzleSource> = [
  { name: "SudokuPad", url: "https://sudokupad.app", blurb: "Sven's solving app. Most puzzle links you'll meet point here." },
  { name: "Cracking the Cryptic", url: "https://www.youtube.com/@CrackingTheCryptic", blurb: "A new puzzle video every day. The link is in each video's description." },
  { name: "Logic Masters Germany", url: "https://logic-masters.de/Raetselportal/", blurb: "The setters' portal: thousands of puzzles with ratings and difficulty. Look for the SudokuPad link on each page." },
]

/** Puzzle links the app can open (for clipboard detection). */
export const looksLikePuzzleLink = (text: string): boolean =>
  /https?:\/\/(www\.)?(sudokupad\.app|f-puzzles\.com|[a-z0-9-]+\.svencodes\.com|app\.crackingthecryptic\.com)\//.test(text.trim())
