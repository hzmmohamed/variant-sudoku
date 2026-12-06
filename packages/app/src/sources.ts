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
  { name: "Cracking the Cryptic", url: "https://www.youtube.com/@CrackingTheCryptic/videos", blurb: "A new puzzle every day; the SudokuPad link is in each video description." },
  { name: "Logic Masters Germany", url: "https://logic-masters.de/Raetselportal/Suche/erweitert.php", blurb: "Thousands of setter-submitted puzzles, rated by difficulty." },
  { name: "SudokuPad", url: "https://sudokupad.app", blurb: "The home of most variant puzzles; any puzzle link opens here." },
  { name: "r/sudoku", url: "https://www.reddit.com/r/sudoku/", blurb: "Community puzzles and recommendations." },
]

/** Puzzle links the app can open (for clipboard detection). */
export const looksLikePuzzleLink = (text: string): boolean =>
  /https?:\/\/(www\.)?(sudokupad\.app|f-puzzles\.com|[a-z0-9-]+\.svencodes\.com|app\.crackingthecryptic\.com)\//.test(text.trim())
