# Hints that teach: plan (2026-12-09)

Status: step 1 decided (`decision.md`: 1A capsules, 2A lens key, step 2 as
a ladder) and built in this branch. Phase 1b (tidy marks) added from the
owner's notes, not built yet.

## Why

Pencil marks already hold the player's reasoning. We can build tools on top
of them that help beginners learn the techniques experienced solvers use:
pairs and triples, pointing, hidden singles and so on.

At every stage of a puzzle some step unlocks the next one. Finding it is the
game. So help is **opt in, never forced**, and comes in small doses: first
*where* to look, then *what* to look for, and only then the deduction. It
should feel playful, like a friend leaning over and saying "have a look at
box 5", not like a solver taking over.

## Goals, non-goals, anti-goals

- **Goals:** a step-by-step path from "I'm stuck" to "I see it", where each
  step reveals as little as possible. Techniques are named, distinct
  constructs a player can learn and recognise next time. Works from the
  board as it is now, on any puzzle we can open.
- **Non-goals (for now):** solving the puzzle for the player; grading
  puzzles; perfect coverage of variant logic.
- **Anti-goals (a failure even if it works):**
  - A hint shows up that the player didn't ask for, or a highlight gives
    away an elimination they wanted to find.
  - The tool disagrees with the player's marks without saying why.
  - In a room, one player's hint spoils the puzzle for the other.
  - A highlight readable only by colour, or illegible on a coloured cell.

## Roadmap

| Phase | What | Spoils? | Needs |
|---|---|---|---|
| **1. Tools** | Toggle that highlights every pair and triple in the player's own centre marks | No: it only restates what the player wrote | Core: units + subset finder. App: toggle and overlay |
| **1b. Tidy marks** | One tap removes the marks the rules rule out, and lists what it removed (one undo) | Mildly: it does the bookkeeping, not the insight. Two levels (below) | Core: computed candidates + propagators |
| **2. Nudges** | "Stuck?" opens a hint ladder: *where* (a unit), *what* (the technique's name), *show* (the deduction). One rung per tap | Only as far as the player climbs | A technique engine on the current board (below) |
| **3. Coach** | Each technique gets a short, playable explainer (a 4×4 or 9×9 mini-board, using the existing `MiniBoard`), a "techniques you've found" log, and gentle "you used an X-wing!" moments when the player makes a deduction that matches one | No | Phase 2's engine, run *after* a move to recognise it |
| **4. Pre-analysis (maybe)** | A human-style step solver that runs the whole puzzle ahead of time: difficulty grade, "techniques this puzzle needs", and better-ranked hints | Grade only, shown on request | The same engine, run to completion; variant propagation |

Phases ship separately. Phase 1 is built in this branch.

## Where candidates come from

Two sources, and the plan uses both, for different jobs.

| | Player's marks | Computed candidates |
|---|---|---|
| What it is | The centre marks the player wrote | Every digit the rules still allow, given the digits on the board |
| Respects their work | Yes: it restates what they wrote | No: it fills in marks they hadn't reached |
| Spoils | Never | Easily: it can show an elimination before they look |
| Correct | Only as correct as the marks | Correct for the rules we understand |
| Variants | Free: the player did the variant logic | Needs a propagator per constraint |

**Recommendation: both, with a clear line.**

- **Phase 1 tools use only the player's marks.** A pair is two cells in a
  unit whose centre marks are the same two digits. The tool never adds,
  removes or doubts a mark. If the marks are wrong, the highlight is "wrong"
  in the same way, which is honest: it shows what they wrote.
- **Phase 2 hints use computed candidates, intersected with the player's
  marks where they have any.** In a cell the player has marked, we trust
  their marks (narrowed by what the rules forbid; a mark the rules forbid is
  itself a hint: "check row 3"). In a cell they haven't marked, we use the
  computed set. Hints then point at a step that is real, and still built on
  the player's own picture where they have one.
- **Mistakes come first.** If the player's digits or marks contradict the
  solution (when the puzzle has one) or the rules, the first rung says so
  ("something in row 3 doesn't add up") before any technique hint.

Corner marks follow Snyder notation (a digit sits in one of these cells of
the box), not a cell's full candidate list, so phase 1 ignores them (see
decision 3 on the page). Phase 2 can read them as "this digit is confined
to these cells", which is what they mean.

## The technique catalogue

Each technique is a module with the same shape, so the coach, the hint
ladder and pre-analysis all use one list:

```ts
interface Technique {
  id: "naked-single" | "hidden-single" | "naked-pair" | ...
  name: string                 // "Naked pair"
  level: 1 | 2 | 3 | 4         // rough difficulty, for ordering hints
  find(grid: CandidateGrid, units: ReadonlyArray<Unit>): Array<Step>
}
interface Step {
  technique: Technique["id"]
  where: ReadonlyArray<Unit>          // rung 1: "look here"
  cells: ReadonlyArray<CellIndex>     // rung 2: the construct (the pair)
  digits: ReadonlyArray<string>
  eliminations: ReadonlyArray<{ cell: CellIndex; digit: string }>  // rung 3
  placements: ReadonlyArray<{ cell: CellIndex; digit: string }>
}
```

Classic techniques, in the order the ladder tries them (cheapest and most
teachable first):

| Level | Technique | Construct a player learns to spot |
|---|---|---|
| 1 | Full house | A unit with one empty cell |
| 1 | Hidden single | A digit with only one place in a unit |
| 1 | Naked single | A cell with only one candidate |
| 2 | Pointing (box → line) | A digit in a box confined to one row or column |
| 2 | Claiming (line → box) | A digit in a row or column confined to one box |
| 2 | Naked pair / triple | 2 (3) cells in a unit with 2 (3) candidates between them |
| 2 | Hidden pair / triple | 2 (3) digits with only 2 (3) places in a unit |
| 3 | Naked / hidden quad | As above, with 4 |
| 3 | X-wing, swordfish | A digit confined to the same columns in 2 (3) rows |
| 3 | XY-wing, XYZ-wing | Three bivalue cells that pin one digit |
| 4 | Simple colouring, chains | Alternating digit chains (ties into colour mode's Alternate) |

## Variant constraints plug in

Two seams, so the classic techniques work on variant boards without
knowing about them:

1. **Units (all-different groups).** Any set of cells known to hold
   different digits is a unit, and every subset technique (pairs, triples,
   hidden singles in a full-size group) works on it unchanged. Units come
   from: rows, columns, regions; global rules (diagonals, disjoint groups);
   and constraints whose cells can't repeat (killer cages, thermometers,
   renban lines). Phase 1 already uses this: `houses(puzzle)` in core.
   Only units with as many cells as there are digits support "hidden"
   techniques (a digit *must* appear in them); smaller ones support "naked"
   techniques only.
2. **Propagators (one per constraint type).** A function that narrows
   candidates from the constraint alone, and says why:

   ```ts
   interface Propagator<C extends Constraint> {
     tag: C["_tag"]
     narrow(c: C, grid: CandidateGrid): Array<{ cell: CellIndex; digit: string; reason: string }>
   }
   ```

   | Constraint | First propagator (bounds and simple sets) |
   |---|---|
   | Thermometer | Increasing: cell k ≥ k+1, from the bulb and the tip |
   | Whispers (difference d) | A digit needs a neighbour candidate at least d away |
   | Renban | Digits form a run: drop digits that can't be in any run of that length |
   | Killer (sum) | Sum ranges and the classic cage combinations |
   | Arrow | Bulb ≥ path minimum sum, ≤ path maximum sum |
   | Kropki, XV | Pairs that satisfy the dot or the sum |
   | Palindrome | Mirrored cells share candidates |
   | Between | Cells strictly between the two bulbs' values |
   | Global: antiknight, antiking, nonconsecutive | A placed digit removes candidates from the cells it sees |
   | Unknown | Nothing: never claim a hint we can't justify |

   A propagator's eliminations are a technique of their own ("thermo
   bounds", "whisper") so the ladder can teach them too. With the
   propagators run to a fixed point first, the classic techniques run on
   what's left.

**If we don't understand every rule on a puzzle** (an `Unknown`
constraint, or rules text only), computed candidates may be wrong. Then the
ladder runs on the player's marks only, says "this puzzle has rules I can't
check", and offers only marks-based steps. It never invents a deduction.

## Tidy marks (phase 1b)

From the owner: often a deduction somewhere (a green renban line can only
hold consecutive digits, a placed digit in the row) rules out marks you
already wrote, and cleaning them up is chores, not insight. A tool can do
the chores:

- **Tidy** (one tap, opt in, undoable as one step) removes from the
  player's centre and corner marks every digit the rules forbid. It never
  adds a mark and never places a digit. A short list says what it removed
  and why ("3 marks: 5 is already in row 2", "renban line can't hold 9").
- **Two levels**, a setting: *Seen digits* (a placed digit removes itself
  from every unit it's in; safe, pure bookkeeping) and *Rules too* (also
  the propagators below, so thermos, whispers, renbans, cages). The second
  can do a step the player wanted to find, so it's off by default.
- In a room, tidying is an edit like any other: it goes into the shared
  log, your partner sees the marks change, and undo works for both.

**What we can know about a puzzle's rules.** There is no "set of
equations" behind a puzzle link, and nothing checks that the rules text
matches the drawing. Two formats, two situations:

- **f-puzzles links** carry typed constraints (a "renban" entry *is* a
  renban), so the importer knows the rules for the types it reads.
- **SudokuPad links** are mostly a drawing: lines, circles and colours, plus
  the rules text. A green line is just a green line; only the text says
  it's a whisper. We recognise killer cages there, little else.

So tidy (and phase 2) uses only constraints the importer recognised, and
says so when a puzzle has rules it can't check. Reading SudokuPad lines
needs either matching the rules text to drawn styles (fragile) or asking
the player once ("the green lines are…?", a one-tap rule picker); that's a
later decision.

## Opt in, spoiler-safe, playful

- **Nothing appears unasked.** The pairs toggle is off by default and is
  remembered on the device. Hints live behind one button and never pop up on their own.
- **Offered, not pushed.** When `solveArc` says the player has been stuck
  (no digit for well over their usual gap), the hint button may glow once,
  quietly. No toast, no sound. A setting turns even that off.
- **The ladder.** Each tap reveals one rung and costs nothing:
  1. *Where*: a unit is outlined ("have a look at box 5").
  2. *What*: the technique is named, with a one-line reminder and a "what's
     this?" link to its explainer ("there's a naked pair here").
  3. *Show*: the construct is highlighted and the eliminations are struck
     through on the player's marks. A button applies them for the player
     only if they ask.
  Closing the card at any rung keeps the board as it was.
- **Playful:** the hint card speaks like a friend, not an error message.
  A found technique adds a stamp to a "techniques you've spotted" page. No
  score penalties; the solve story may note "3 hints" only if the player
  wants that.
- **Spoilers:** the app never shows a solution digit through a hint. Rung 3
  shows eliminations and, at most, a placement the technique proves.

## In a collaborative room

Edits are shared; views are not. Hints follow the view side:

- **The pairs toggle is per player.** Each device decides; nothing goes
  over the wire. Two players can disagree on whether they want it.
- **Hints are private by default.** Climbing the ladder changes only your
  screen. Your partner sees nothing until you choose to share.
- **Sharing is a ping.** At any rung, "Show Sara" sends the rung to the
  partner as an ephemeral presence message (like the existing ping): their
  board outlines the same unit with "Hazem asks: look here". It is not an
  edit and isn't recorded in the event log; it can't spoil more than the
  rung you chose.
- **Applying eliminations is an edit,** so it goes into the shared log like
  any other mark change, and the partner sees the marks change (their
  existing flash for partner edits).
- Room protocol change for phase 2: one new presence field or message,
  `Look { unit: CellIndex[], label: string }`. Phase 1 needs none.

## Pre-analysis (phase 4)

A human-style step solver applies the catalogue in level order until the
puzzle is solved or no technique applies. That yields: a grade (the
hardest technique needed and how often), the list of techniques a puzzle
teaches, and a check that the puzzle is solvable with what we know.

Feasibility:
- **Classic sudoku:** well understood and cheap (milliseconds per puzzle
  for techniques up to chains). Fine on a phone.
- **Variants:** feasible for the constraints with propagators, but grades
  are rough: the real difficulty in variants is often a global insight
  ("the 45 rule", "set theory", "the thermo must start low") that simple
  propagation doesn't model. Expect "solved by our engine" on easy and
  medium variants and "beyond our engine" on the setter-showcase ones.
- **Unknown rules:** not feasible; show no grade.
- Cost to run: once per puzzle on import, off the main thread, cached with
  the puzzle. The runtime engine (phase 2) doesn't depend on it.

## Phase 1, as built in this branch

- **Core** (`packages/core/src/hints.ts`):
  - `houses(puzzle)`: the units of a puzzle, each with its kind (row,
    column, region, diagonal, disjoint group, cage, thermo, renban).
  - `markSubsets(puzzle, view)`: every naked pair and triple in the
    player's centre marks, one entry per group of cells, listing every unit
    it belongs to. Triples that are a pair plus one cell are left out
    (the pair already says it). Filled cells and cells without centre marks
    never count.
  - Tests in `packages/core/test/hints.test.ts` on synthetic boards.
- **App:** capsules on the board (`Board.tsx`), the lens key after the
  mode tabs (`Tools.tsx`), the count line above the tools. The switch is a
  local setting (remembered on the device, not synced).

## Phase 2 engine (core), as built

No UI yet; the ladder's look is still in mockups.

- `candidates.ts`: `candidateGrid(puzzle, view)` (centre marks where a cell
  has any, else every digit, minus what placed digits forbid through units,
  antiknight, antiking and nonconsecutive; corner marks never feed it), and
  `ruleCoverage(puzzle)` (`unknown` for `Unknown` constraints or SudokuPad
  drawings, `unused` for recognised types without a propagator).
- `propagators.ts`: `thermometer` and `killerSum` behind `Propagator`.
- `techniques.ts`: the catalogue, in ladder order. Adds a level-1 "already
  placed" step (marks a placed digit rules out) ahead of the classics, and
  naked/hidden quads at level 3.
- `mistakes.ts`: `checkMistakes`, graded `where` then `cells`, never the digit.
- `nextHint.ts`: mistakes first, then the cheapest step that moves the
  player's board (a placement, or a mark they wrote). Steps that only touch
  unmarked cells are applied silently and returned as `via`.
- One change from the plan above: with rules we can't check, hints still use
  computed candidates rather than falling back to marks only. Every technique
  is sound on a superset of the true candidates, so an ignored rule can only
  hide a deduction, never fake one; `coverage.complete === false` tells the UI
  to say "hints use only the sudoku rules here".

## Left to the builder

- Exact copy for the hint ladder and the explainers.
- How long "stuck" must last before the hint button glows (start from
  `solveArc`'s `stuckMs`, 90 s, and the player's median gap).
- Whether a technique log lives in the library or the solve story.

## Step 2, the hint ladder, as built

- **Core** (`hintSpots.ts`, tests in `test/hintSpots.test.ts`): `hintSpots`
  (up to 5 places, each a unit, easiest first; mistakes replace them),
  `SharedHint` and the `Hint` room message (relayed by the Node server and the
  Worker, never logged), `hintHolds` (a hint watches the cells of its spots and
  is dropped on every device when they change), `applyHintOps` ("Cross them
  out" / "Write it in" as one batch) and `clearMistakeOps`.
- **App** (`src/hint/`): the bulb after the lens, the panel in the pad's place
  (`HintPanel`), the board's spots, outline, construct and grey strikes
  (`Board.tsx`, `BoardHint`), the room wiring (`useHint`), and the 6A
  explainer sheet with naked pair, naked triple and hidden single as data
  (`explainers.ts`).
- Choices the mockups left open: ✕ in the panel closes the hint for both; the
  bulb only flips back to the pad (the outline stays). A hint closed by the
  partner while the panel is up leaves a note ("Ben closed the hint") with
  Look again / Back to the pad, rather than flipping on its own. A single's
  cell is ringed only on "show" (ringing it on "what" gives the answer away).
  Faded spots draw at 60 % (3:1 on the surface), not the mockup's 35 %.
- Since built (`feat/hints-finish`):
  - **Stuck glow**: core `stuckGlow` (arc.ts): no new digit for
    max(90 s, 3× the median gap that wasn't a break), counted from the later of
    the last digit and the start of the sitting; once per stretch; a bulb tap
    or a new digit clears it. The ring is solid `hint`, 2.5 px, 4 px outside
    the key (the mockup's 35 % halo can't reach 3:1); Settings has a switch,
    on by default.
  - **Try one** next to Play: tap the cell (singles), or a cell then its marks
    (44 px chips), to cross out; right or wrong in words; Reset.
  - **Explainers for all 16 techniques** as data in core (`explainers.ts`). The
    answers aren't scripted: `practice.ts` runs the technique on the example
    embedded in an empty 9×9, and a test pins every answer.
  - **6B mechanism** (`videos.ts`, `VideoLink`): shipped with an empty table;
    an entry needs a person to confirm the video and the moment.
  - **Tidy marks, core only** (`tidy.ts`): `tidyMarks(puzzle, view, "seen" |
    "rules")` with a reason per removal, and `tidyOps`. Rules run on the
    board's digits only, never the player's marks. No UI until it has a
    mockup and decision.
