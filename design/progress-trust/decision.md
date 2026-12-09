# Progress you can trust: decisions (round 2, 2026-12-09)

Page: `design/progress-trust/progress-trust.html` (built by `build.py` from `page.html`).

Problem: players coming from SudokuPad fear that backing out of a puzzle or
closing the app loses their work. Saving was already instant, but nothing
showed it: library thumbnails drew only the setter's givens (a half-solved
puzzle looked untouched), leaving a puzzle was a hard cut, and first run was
three lines of grey text.

| # | Decision | Pick | Rejected |
|---|---|---|---|
| 1 | How home shows the puzzles you're on | **1D Inked rows + gallery card**: today's layout (Continue, In progress, Solved, Find puzzles). Every thumbnail draws your digits and colours. The Continue card becomes 1B's gallery tile: a large board (up to 240 px) with your digits, pencil marks and your last selected cell lit, then title, setter, progress bar and "38 of 73 · 23:10 · yesterday". The owner: the word "Continue" is what tells you the puzzle is still in progress | 1A Desk: the screen was too different. 1B Gallery: equal tiles, no "Continue". 1C as drawn: a 112 px thumbnail is too small to show your work |
| 2 | What leaving a puzzle looks like | **2A Shrink into the card**: on back, the board flies into its library thumbnail (320 ms, ease-out) while the library fades in. Opening a card plays it in reverse. Reduced motion: a short fade | 2B Ink draws in: the board-to-card link is inferred, not seen |
| 3 | First run | **Yes**: the warm-up sits in the Continue spot (0 of N) in place of the explainer text and demo row. The intro's "Bring any puzzle" card shows the same card, and its copy says puzzles wait in the library as you left them | Keep the text: the place puzzles live doesn't exist until you leave one |
| 4 | Reopen after the app closes | **Yes**: if the app closes while a puzzle is open, it reopens on that puzzle. Backing out still lands on the library | Always open on the library |

## Build notes

- `boardAfter(puzzle, events)` in core gives the board for a thumbnail.
- `SavedPuzzle.lastSelection` keeps the cells selected when you left; the
  Continue card lights them.
- `Settings.openPuzzle` holds the id of the open puzzle; it's cleared on back.
- No new colour tokens.

## Open

- Partner digits in thumbnails use the same ink colour as yours (CellView
  doesn't carry who wrote a digit).

## Contrast and motion (project rule, 2026-12-09)

WCAG 2.x AA in both themes, colours from `theme.ts` tokens only. The table is
in the page's Appendix ("Contrast").

- Fixed here: section labels, the link hint and the placeholder move from
  `ink3` (3.2:1 on bg in light) to `ink2` (6.4 light, 8.1 dark). `SectionLabel`
  is only used by the library and the Find puzzles sheet. The "together" badge
  is now `ink2` text (5.9:1) with a `partner` dot (3.7:1 as non-text). Before,
  it was `partner` text on `surface2` at 3.7:1 in light.
- Depends on board-contrast: the lit "where you were" cell is drawn by
  `BoardLayers`. With that branch's `selectEdge` outline it's 3.85:1 on
  surface; on today's `main` the outline is `select`, 1.5:1 in light.
- Exempt: the progress track (1.5:1) repeats what the "38 of 73" text says.
  Card and thumbnail edges aren't needed to find the card: the board's ink
  frame and the title identify it.
- Motion: the flight and the library fade run only when reduce-motion is off.
  Checked in Chromium with reduce-motion on (no flight, no fade) and off
  (flight plays).
