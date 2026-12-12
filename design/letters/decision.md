# Letter placeholders

## Round 2: letters become a tool tab (2026-12-12)

**Status: decided by the owner, 2026-12-12 (all decisions, including the tab position: 1A).**
Mockup: `design/letters/letters-tab.html` (built by `design/letters/build.py`).

Why: the owner wanted letters to be a tool like Colour and Digit, picked from
the mode tabs, not a switch that changes what the other pads write.

| # | Question | Pick | Replaces |
|---|---|---|---|
| 1 | How to enter letters | A sixth mode tab, **Letters**. Its pad shows A–I (A–F on 6×6) plus Undo / Redo / Delete and writes big letters (values) into the selected cells | Round 1's ABC switch beside the mode bar, which is removed |
| 2 | Letters in marks | **Values only.** Corner and Centre pads are digits only again | Round 1: letters in values *and* corner/centre marks |
| 3 | "A is …" | **Kept as in round 1**: hold a letter key on the Letters pad, every A is selected, one digit replaces every A as one undo step | — |

Layout (checked at 390 px, light and dark): removing the ABC key frees 50 px,
so six tabs plus the pairs lens and hint bulb fit with idle tabs as wide as
today (37 px vs 36.5). At the app's current active-tab width (1.7 idle tabs)
"Corner", "Centre" and "Letters" touch or clip the pill, so the active tab grows
to **2 idle tabs** (73.7 px). The Letters icon is a cell with a big A, the
sibling of Digit's cell with a 5.

Tab position: **1A, right after Digit** (Digit · Letters · Corner · Centre ·
Colour · Pen), picked by the owner on 2026-12-12: the two value tools sit side
by side. Rejected: 1B, last after Pen (kept the old positions, but put a value
tool five tabs away from Digit).

Built: `Mode` gains `"letters"` (`useSolve.ts`), mapped to digit input; the
ABC key and `solve.letters` are gone; `ACTIVE` is 2. Core: `opsForKey` refuses
a letter as a corner or centre mark (`test/input.test.ts`).

No open questions.

For engineering: `Mode` gains `"letters"`; drop `solve.letters` / `setLetters`
and the `LetterKey`; `opsForResolveLetter` keeps resolving letters found in
marks, so marks written under round 1 still resolve.

## Round 1: the ABC switch (superseded by round 2)

**Status: accepted by the owner, 2026-12-12; decision 1 replaced by round 2 the same day** ("build directly with the recommendations").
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
