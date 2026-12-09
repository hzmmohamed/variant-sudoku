# Long-press a cell: smart select (draft, 2026-12-09)

**Status: draft, waiting for the owner's OK.** No app code until then.

Why: holding a cell drew a "bullseye" (the collaborative ping) that nobody
understood, even when solving alone. SudokuPad users expect a long-press
(or double-click) to select every cell like the one pressed; SudokuPad's
help calls it a "tool sensitive selection". This keeps that model and
fixes the cases where it is vague.

The rules live in `packages/core/src/select.ts` (`smartSelect`), tested in
`packages/core/test/select.test.ts`.

## What each press does

| Gesture | Tool | Result |
|---|---|---|
| Tap a cell | any but Pen | Select that cell (as now) |
| Press and drag | any but Pen | Drag-select (as now). Moving into a second cell before 450 ms cancels the long-press |
| **Long-press a cell** (one finger, held still 450 ms) | Digit, Corner, Centre | **Smart select**, matching the first thing the cell shows, in this order: digit → marks (the current mark tool's kind first) → colours |
| **Long-press a cell** | Colour | **Smart select**, colours first: colours → digit → centre marks → corner marks |
| Long-press a cell | Colour with Alternate on | Nothing extra: the touch already painted |
| Long-press | Pen | Nothing (the touch draws) |
| **Two-finger tap a cell** | any | **Ping** that cell, only while a partner is in the room. Solo, nothing happens. Your selection stays as it was |
| Long-press a digit key | any | Select every cell showing that digit (as now) |

## How each kind of content matches

| The pressed cell shows | Selects | Why |
|---|---|---|
| A digit, given or entered | Every cell showing that digit, given or entered alike | The digit is what matters, not who wrote it. Same as the digit-key long-press |
| Centre marks (no digit) | Empty cells with **exactly** the same centre marks | Pressing a 37 pair finds the other 37 pairs; a "contains 3" match would flood the board |
| Corner marks only | Empty cells with exactly the same corner marks | Same reasoning |
| One or more colours | Cells holding **all** the pressed cell's colours | A split red/blue cell is red too, so pressing red finds it; pressing the split cell finds only other red/blue cells |
| Nothing | Just that cell (same as a tap) | Selecting "every empty cell" is rarely wanted and easy to trigger by mistake |

Marks hidden under a digit never count, on either side of the match.

## Edge cases and choices

- **Replace, not add.** A smart select replaces the selection. There is no
  add-to-selection gesture on touch yet; adding one is a separate decision.
- **After it fires, the rest of the touch is ignored**, so a finger that
  drifts while lifting doesn't change the new selection.
- **Feedback:** a light haptic tick when it fires (when "Vibrate on input"
  is on), so you know the hold registered even if the result is one cell.
- **Where SudokuPad is weaker:** its colour match on multi-colour cells and
  its fallback for a cell with nothing to match are not spelled out; the
  tables above fix both. The press order is the tool's own content first,
  so a coloured digit selects by colour only in the Colour tool.

## Considered, not in this change

- **Highlighting matching pencil marks** (e.g. long-press a 5, and every
  candidate 5 lights up). Useful, but it needs a new highlight style, and
  the board-contrast work owns the highlight colours. Follow-up.
