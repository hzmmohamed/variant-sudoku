# Letter placeholders (2026-12-12)

**Status: accepted by the owner, 2026-12-12** ("build directly with the recommendations").
Mockup: `design/letters/letters.html`.

Why: user feedback. "I want a tool for when I know the relationships between
the digits (e.g. a difference of 2) but not their values, replacing 1 and 3
with A and C." SudokuPad solvers do this with letters too.

| # | Question | Pick | Rejected |
|---|---|---|---|
| 1 | How to enter letters | **ABC key** next to the mode bar (a switch, like the pairs lens). While on, the Digit, Corner and Centre pads show A–I (A–F on 6×6) | A sixth mode tab: letters are wanted in values *and* marks, so a mode would need its own corner/centre split |
| 2 | What happens once you know A = 4 | **Hold the A key**: every cell showing A is selected and the pad becomes "A is …" (1–9 and Cancel). A digit replaces every A, values and marks alike, as **one undo step**; the partner sees it as ordinary edits | Retyping each A by hand: the point of placeholders is that resolving them is cheap |
| 3 | What a letter is | An ordinary value or mark string (`"A"`), so it syncs, undoes, shares and conflicts like a digit (two A's in a row are flagged) | A separate letter layer: more state for no extra power |

Rules in core (`packages/core/src/input.ts`, tested in `test/input.test.ts`):
`letterKeys`, `isLetter`, `opsForResolveLetter`; `isSolved` never counts a
letter as an answer.

Details:
- The ABC switch is local to the device and resets per session; it closes "A is …".
- Givens are never changed by resolving.
- Resolving a mark: A is removed and the digit added (not doubled if present).

Not in this change: resolving to another letter (A = C), and keyboard input.
