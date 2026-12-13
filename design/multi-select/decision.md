# Selecting cells that aren't connected (2026-12-13)

**Status: accepted by the owner, 2026-12-13: `1A 2A 3A 4A 5A 6A` (every recommended pick).**
Page: `design/multi-select/page.html` (mockups in `multi-select.html`, built by `build.py`).

Why: Cellmates already handles any set of cells (one key press, one undo
step, and the partner sees the whole set), but every touch started a new
selection, so on a phone you could only select cells you could drag through.
SudokuPad players select cells all over the grid to give them one colour or
one pencil mark in a single go.

The rules live in `packages/core/src/select.ts` (`toggleCell`, `addCells`,
`extendSelection`, `backClearsSelection`), tested in
`packages/core/test/multiSelect.test.ts`.

## Decisions

| # | Question | Pick | Rejected, and why |
|---|---|---|---|
| 1 | On touch, how do you add a cell that isn't connected? | **1A Add toggle**: while it is on, a tap on an unselected cell adds it, a tap on a selected cell removes it, a drag adds every cell it crosses. The toggle or Back turns it off; it also turns off when you leave the puzzle. Taps keep meaning "go here" until you ask for more, and the state is visible | 1B Tap toggles while cells are selected: the everyday tap-to-move stops working whenever anything is selected; you must clear first, every time. 1C Grow from the selection: a far cell is reached only by dragging through every cell between, so the set is never truly scattered, and it fights the long-press on a selected cell |
| 2 | With Add on, does holding a cell add its matches or replace? | **2A Adds the matches**: Add means "keep what I have". With Add off a hold replaces, as before; the match rules are design/long-press's | 2B Still replaces: a hold silently drops cells you spent several taps collecting |
| 3 | How do you clear the selection? | **3A Back clears, then leaves**: Back with two or more cells selected, or with Add on, clears and turns Add off; with one cell or none, Back leaves as before. iPhones: the top bar's ‹ does the same. Web: Esc. No confirmation (a selection isn't undoable work) | 3B Clear button: needs room above the tools (36 px on a 390×844 phone, 8 px at 360×640, so it covers the bottom row there). 3C Tap outside the grid: the only "outside" on a phone is an 8 px strip on small phones, and a near-miss of the board wipes the work |
| 4 | Keyboard and mouse: which modifiers add? | **4A Ctrl/Cmd toggles, Shift adds**: as SudokuPad and every file manager. Ctrl/Cmd + drag adds or removes, as the first cell decides; Shift + click or drag only adds | 4B Ctrl/Cmd only: Ctrl-drag over a selected cell has to choose between adding and removing; Shift gives "only add" a key of its own |
| 5 | A partner selects scattered cells: what do you see? | **5A The same dashed outline**: each dashed cell already shows where they are. No protocol change | 5B Outline plus a count: the pill sits over a cell's corner marks and moves every time their first cell changes |
| 6 | Where does the Add toggle sit? | **6A Beside the hint**: a third aid segment, icon only (a dashed cell and a plus), named "Add to selection" for screen readers (a switch with its state), filled in ink when on. Turning it on shows "Add · tap cells to add or remove" for a moment, like a mode name. Where three aids would push the six tabs under 44 px (phones under ~437 wide) or under 60 px side by side (1024×768, the open foldable), the pairs lens moves to ⋯; portrait tablets keep all three | 6B A named chip under the board: the gap is 36 px at 390 and 8 px at 360, so the board shrinks 24 and 52 px to make room for a 44 px chip |

## Already decided, unchanged

- Any set of cells can be selected; a key press applies to all of them as one undo step.
- Long-press a cell smart-selects (design/long-press); with Add off it still replaces.
- Two-finger tap pings a cell for the partner.
- Six mode tabs keep at least 44 px on phones (design/hints, design/tablet-tools).

## For engineering

- `useSolve` holds `adding`; `Board`'s pan gesture extends `before` (the
  selection when the touch began) through core's `extendSelection` when
  Add is on or a modifier is held, and replaces it otherwise.
- Long-press with Add on: `addCells(before, smartSelect(...).cells)`.
- `solveLayout` says whether the lens fits in the row (`lensInRow`).
- Hint spots: a touch on a spot cell still opens that spot while the hint
  panel is up, in every selection mode (the touched cell is checked, not the
  resulting set).

## As built (deviations from the page)

- **The "Add · tap cells…" note shows only where a mode name would show
  above the bar** (the gap under the board holds it: 390×844 and up). At
  360×640 there is no such gap; the snackbar there floats over the tools and
  covered the Add toggle itself in the web check, so on small phones the
  filled segment (and the switch's announced state) is the only feedback.
- **Lens rule, computed:** the lens stays in the row where six tabs keep 42 px
  drawn (44 to the touch, the existing rule) in a column, or 60 px side by
  side and on stacked tablets (`solveLayout.lensInRow`). That puts it in ⋯
  on phones under ~425 wide (360, 390, 412), at 1024×768 and 1104×884; it
  stays at 430+ phones, landscape phones (tabs ≥ 60), 1366×1024 and every
  portrait tablet. Aid order follows the mockup: Add, Hint without the lens;
  lens, Hint, Add with it.
- **The iOS ‹** clears first only on iOS (Android has Back; the web has Esc);
  while it would clear, its label reads "Clear selection".
- **Esc** clears any selection (one cell too) and turns Add off; it never
  leaves the puzzle.
- No keyboard digit entry exists, so on the web the keys still come from the pad.

## Contrast and labels (WCAG 2.x AA, both themes)

From `theme.ts`, as on the page: Add on, bg on ink 15.8:1 light, 14.8:1 dark;
Add off, ink on surface 17.4 / 13.5; selection edge against the board 3.9 /
7.9 (3:1 needed); aids border lineStrong 3.6 / 3.7. No new colour tokens;
one new icon (`addCell`). Every icon-only control is named.
