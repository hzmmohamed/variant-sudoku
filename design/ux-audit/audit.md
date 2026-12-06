# UX audit: flow of the game (2026-12-06)

Scope: `packages/app/src` on branch `cloudflare`, the three `design/*/decision.md`
files, and the screenshots in the scratchpad `shots/` folder. Nothing here
overturns decisions 1A–8A; two are adjusted and say so (5A rules entry point,
8A story entry point).

The one idea behind every change: **the board is the game, the thumb lives at
the bottom, and everything else waits its turn.** Today the top bar carries
five controls (c3-A-sees-B.png), the pad floats with about 110 px of dead space
under it, sheets pop in, and the reward for solving is a grey one-line banner.

Build order for tonight (dependencies first): 1 → 3 → 4 → 2 → 5 → 7 → 6 → 10 → 9 → 8.

New packages this needs (the implementer installs; none are installed now):
`react-native-safe-area-context` (insets for sheets and the top bar),
`expo-sharing` and `expo-screen-capture` (item 8 only), `expo-haptics`
(optional, items 4 and 10). Everything else uses what is already there.

---

## 1. Top 10 changes, ranked by impact on the flow of the game

### 1. One real sheet component, used by every sheet (L)

**Problem.** Four separate sheet implementations, each a conditionally
rendered `View` with a copy-pasted `scrim`/`sheet`/`grabber` style:
`SolveScreen.tsx:254` (rules), `SettingsSheet.tsx`, `collab/InviteSheet.tsx`,
`collab/CallControls.tsx`. They mount at full size on the first frame. The
grabber is decoration: nothing drags. The scrim appears at full strength in
one frame (c1-invite.png, c5-A-call-sheet.png). The rules "sheet" is a view
with `left: -12, right: -12, top: -8` inside the tools column, so it cannot
grow past the tools and long rules are stuck in a short scroll box.

**Proposal.** Build `Sheet` once (section 2) and move all four onto it, plus
the five new sheets in this document. Open 280 ms, close 220 ms, finger-tracked
drag, velocity-aware release, scrim opacity tied to sheet position, Android
back closes the top sheet, keyboard lifts the sheet. No blur anywhere.

### 2. Re-prioritise the solve screen: thumb zone at the bottom, top bar on a diet (M)

**Problem.** Top bar holds back, title, call pill, timer, Rules
(c3-A-sees-B.png): the title gets about 125 px and will truncate any real
puzzle name ("Thermal Drift" barely fits; "The Miracle of the Whispering
Thermometers" will not). The pad is top-aligned under the board, leaving the
bottom ~110 px of a 844 px screen empty (c3, app-3-chain.png), which is exactly
where the thumb rests. The pad changes height between Digit, Colour and Pen
(app-3-chain.png vs c3), so the mode bar's neighbours jump on every switch.
`paddingTop: 36` is hard-coded (`SolveScreen.tsx:201`).

**Proposal.**
- Top bar, 48 px high, below the real top inset:
  `‹` · title + setter (flex) · [Invite chip | call pill] · **timer chip** · `⋯`.
  Rules leaves the top bar (item 5). The timer becomes the pause control
  (item 3). `⋯` opens the puzzle menu (item 7).
- Call pill goes compact: avatar (28 px) + mic glyph, no name, 64 px wide. The
  name lives in the call sheet and in the "Sara joined" snackbar. Solo, the
  Invite chip stays as text ("Invite"): collaboration is the app's point and
  must stay one tap away.
- Tools column becomes `justifyContent: "flex-end"`: mode bar, pad, then the
  rules peek bar (item 5) sit against the bottom inset. Spare height goes
  between board and mode bar, not under the pad.
- Pad height is the same in all five modes: `3 × keyH + 2 × 6`. Key height
  `keyH = clamp(48, floor((toolsH − 44 − 40 − 28) / 3), 64)` where 44 is the
  mode bar, 40 the peek bar, 28 the gaps. If `keyH` would fall under 48, shrink
  the board instead: `boardSize = min(width − 16, height − insets − 48 − 300)`.
- Colour pad and Pen pad are re-laid to fit that height (section 3, Solve).

### 3. Pause, on the timer; and the timer no longer opens the story (M)

**Problem.** There is no pause. The timer stops only when the app leaves the
foreground (`SolveScreen.tsx:58–76`), and the board stays readable in the
recents thumbnail. Tapping the timer opens the solve story mid-game
(`SolveScreen.tsx:217`), which the owner finds counterintuitive: a control that
looks like a clock opens an analytics screen and spoils the arc.

**Proposal.**
- The timer is a chip: `⏸ 12:34` (32 px high, `surface` fill, `line` border,
  tabular numerals). Tap = pause. Accessibility label: "Pause, 12 minutes 34
  seconds".
- Paused: the board is **replaced** by a pause cover, not dimmed (section 3,
  Pause). The digits are not rendered at all, so nothing can be read through
  it. The pad is replaced by one 56 px primary button, "Resume". The chip reads
  `▶ 12:34` on `ink` fill.
- Auto-pause: when `AppState` leaves `active`, pause immediately (so the
  recents thumbnail shows the cover where the OS snapshots late enough; do not
  rely on it). On return: away under 5 s → resume by itself; 5 s or more →
  stay paused until "Resume". Idle auto-pause: 5 min without a touch on board
  or pad (setting, default on).
- Together: pause is local. It hides your board and stops your clock; your
  partner keeps solving and their edits still apply underneath. Send
  `paused: true` in presence if that is a one-field change, and show the
  partner's pill avatar at 50 % size with a `⏸` glyph; skip this if presence
  is not trivially extensible.
- Remove `onStory` from the timer. The story is reachable only after solving
  (item 4).

### 4. A solved moment worth finishing for; the story becomes its second act (M)

**Problem.** Solving produces `solvedBanner`: 14 px blue text, "Solved in 0:42
· see how it went ›", wedged above a keypad that still accepts input
(`SolveScreen.tsx:248–252`). The timer just turns blue. No motion, no pause in
the rhythm, and the pad you no longer need keeps the best part of the screen.
A full but wrong grid gets no feedback at all, and a puzzle without
`meta.solution` can never be "solved".

**Proposal.** Section 4 has the full choreography. In short: the last digit
lands, input locks, a single ink ring expands from that cell across the board
(700 ms), the frame thickens for a beat, then the pad cross-fades into an
inline **Solved panel** in the tools area: big time, one line about how it
went, a small arc that draws itself, and three actions: "See the story",
"Share", "Back to puzzles". The board stays on screen: it is the trophy. The
panel is inline, not a sheet, because there is nothing to dismiss it to;
reopening a solved puzzle from the library shows board + panel with no
animation.

Wrong or uncheckable full grids:
- Full and wrong: snackbar above the tools, 4 s: "Something isn't right yet."
  Never say where.
- Full, no solution in the puzzle data: snackbar with an action, stays until
  dismissed: "Board full. This puzzle has no answer to check against." ·
  [Mark as solved].

### 5. Rules as a docked sheet with a peek bar, and a real first open (M)

**Problem.** Rules auto-open only when `events.length === 0 && !tablet &&
!initial.invite` (`SolveScreen.tsx:157`), so a friend who joins never sees
them. The timer runs while you read them. The panel cannot grow
(f2-rules-auto.png shows four lines in a large white box; real variant rules
run to 150+ words). The trigger is a chip in the far top-right corner, the
hardest spot to reach one-handed, for something solvers re-read constantly.

**Proposal.** (Adjusts 5A: same sheet-over-tools idea, different handle.)
- A **peek bar** at the very bottom of the tools column, 40 px + bottom inset:
  grabber, then "Rules" left and the first rule line in `ink3`, one line,
  ellipsised, right of it. Tap or drag up to open. This is not the rejected
  5B strip: it costs no board or pad space (it uses the dead zone from item 2)
  and it is a handle, not the rules.
- Snap points: `peek` (40) → `tools` (covers mode bar and pad exactly, board
  fully visible and still interactive, no scrim) → `full` (up to 8 px under the
  top bar, scrim fades in between `tools` and `full`, for long rules).
- First open of a puzzle (no events yet), for host **and** joiner: sheet opens
  to `tools` 250 ms after the screen settles, with a pinned footer button
  "Start solving". The clock shows `0:00` and starts when the sheet first
  closes or the board is first touched, whichever comes first. Later opens have
  no footer button.
- Content: title 17/700, "by Setter" 13 `ink2`, then the rules as paragraphs
  (split on blank lines or line breaks, 15/22, 8 px between paragraphs), then a
  text link "Open the original puzzle ↗" (`meta.origin`). A 1 px `line`
  divider appears under the header once the text is scrolled.
- Tablet (≥ 700 px): unchanged, rules stay permanently in the right column.

### 6. Library that helps you get a puzzle in, and back into the one you left (M)

**Problem.** Empty state is a paste box and a demo row over 80 % blank paper
(f1-library-empty.png). Nothing says where puzzles come from. Every row has the
same generic 3×3 icon (f3-library-progress.png), so ten puzzles look
identical. The story hides behind a long-press explained by a grey footnote
(`LibraryScreen.tsx:113`). The input fires a network fetch on every keystroke
past 20 characters (`LibraryScreen.tsx:73–76`). There is no way to remove a
puzzle.

**Proposal.** Section 3, Library. Headlines: a "Paste" button inside the input
that appears when the clipboard holds text; a "Continue" card for the most
recent unfinished puzzle; real mini-board thumbnails; a "Find puzzles" sheet
with links out to SudokuPad, Cracking the Cryptic and Logic Masters Germany; a
visible "Story" button on solved rows; long-press opens row actions.

### 7. A `⋯` menu, and feedback in one tap (M app, S server)

**Problem.** No overflow menu exists, so every new action would fight for the
top bar. There is no feedback channel.

**Proposal.** `⋯` on the solve top bar and on the library header opens a menu
sheet. "Send feedback" opens the feedback sheet: three rating buttons; one tap
**sends** the rating with context attached; the sheet then offers an optional
text box. Section 3, Feedback, has the form, copy, payload and endpoint.

### 8. Share card, and the screenshot nudge (L)

**Problem.** A screenshot of this app is a tall phone frame with a keypad in
it; no title emphasis, no time, no setter credit, and after solving it leaks
the solution.

**Proposal.** A 1080×1350 share card drawn with Skia (section 4). "Share" in
the `⋯` menu, the Solved panel and the story. After a screenshot during a
solve, a snackbar offers the card: "Screenshot saved. Share a cleaner card
instead?" · [Share card]. The solved card hides your digits by default so it
does not spoil the puzzle.

### 9. Solving together: clearer call controls, calmer presence (M)

**Problem.** Call buttons are labelled with a mix of actions and states:
"Mute" (action) beside "Speaker on" and "Video off" (states), and the filled
style means "on" for one and "muted" for the other (c5-A-call-sheet.png).
"Leave the room" is a full-width button directly under "Invite someone": the
most destructive action is the easiest target. The invite sheet stays open
after the friend arrives. The video tile sits fixed over the `9` and `⌫` keys
(`CallControls.tsx` `tile`, `right: 12, bottom: 12`) and cannot be moved,
although 3A says draggable.

**Proposal.** Section 3, Together: three round toggles with state labels
underneath, a two-step leave, invite sheet that closes itself with "Sara is
here", a "Sara joined" snackbar, a draggable corner-snapping tile.

### 10. Input feel: the small things that make the pad disappear (S each)

**Problem.** Keys have a colour change on press and nothing else. Finished
digits look the same as open ones. The mode bar's active segment jumps.
Pen mode spends three full-width rows on Undo / Redo / Clear
(`Tools.tsx:81–98`).

**Proposal.**
- Key press: scale to 0.96 in 60 ms, back in 120 ms; `expo-haptics`
  `selectionAsync()` on digit entry if the package is added (setting: on).
- A digit placed in all 9 (or `size`) cells: its key text goes `ink3` and a
  1.5 px `ink3` underline appears; still tappable.
- Mode bar: the white active segment is one absolutely positioned view that
  slides, `withTiming(x, { duration: 180, easing: Easing.out(Easing.cubic) })`.
- Hold Undo: repeats every 120 ms after a 400 ms delay.
- Tap the only selected cell again: deselect. Tap the paper outside the board
  (not the tools): deselect.
- One-time hints, one line in `ink3` between board and mode bar, each shown
  once and dismissed by doing the thing: "Drag across cells to select
  several." → "Hold a digit key to select every cell with that digit." →
  (in a room) "Hold a cell to point at it for your partner."

---

## 2. The sheet system

### Files

- `packages/app/src/sheet/Sheet.tsx`: the component.
- `packages/app/src/sheet/SheetHost.tsx`: one absolutely filled layer rendered
  last inside `GestureHandlerRootView` in `App.tsx`. Modal sheets portal into
  it (a context with `mount(node)` is enough). Do **not** use RN `Modal`: it
  breaks the web build's layering and takes Skia and gesture-handler out of
  the root view.
- `packages/app/src/sheet/Snackbar.tsx`: the small inline message used by
  items 4, 8, 9 (not a sheet; spec at the end of this section).

### API

```tsx
type Snap = number | `${number}%` | "content"   // height of the sheet; % of the container

<Sheet
  open={boolean}
  onClose={() => void}
  snapPoints={["content"]}        // ascending; default ["content"]
  initialSnap={0}
  modal={true}                    // true: scrim, focus trap, back closes, portals to SheetHost
  dismissible={true}              // false: no scrim tap, no drag-to-close (unused today)
  peek={0}                        // px left visible when "closed"; > 0 makes it a docked sheet
  scrimFrom={0}                   // index of the snap where the scrim starts (rules: 1)
  title="Solve together"          // 17/700, also the accessibility label
  footer={<Button … />}           // pinned under the scroll area, above the bottom inset
  keyboard="lift"                 // "lift" | "none"
  onSnap={(index) => void}
>
  {children}                      // wrapped in a ScrollView when taller than the snap
</Sheet>
```

Imperative handle for the rules bar: `ref.snapTo(index)`, `ref.close()`.

Docked use (rules): `modal={false} peek={40} snapPoints={[toolsH, fullH]}
scrimFrom={1}` rendered inside the solve screen's own layout so it is bounded
by that screen; `toolsH` and `fullH` are measured numbers.

### Anatomy

- Surface: `theme.surface`, top radius 16, 1 px `theme.line` border on top and
  sides, no shadow.
- Handle zone: 28 px high, full width, grabber 36×4 `theme.line` centred. The
  zone, not the 4 px bar, is the touch target.
- Header: title row 44 px, 16 px side padding. Optional right slot (the share
  sheet's "Done").
- Body: 16 px side padding, 16 px gap under the header, bottom padding
  `max(16, insets.bottom)`.
- Maximum height: container height − top inset − 8. `"content"` is measured
  with `onLayout` and capped to that.
- Width ≥ 700 px: modal sheets are 480 px wide, centred, still bottom-attached.

### Motion (Reanimated 4)

One shared value `y` = translateY of the sheet (0 = fully open at the highest
snap; `H` = off-screen).

| Event | Animation |
|---|---|
| Open | `withTiming(target, { duration: 280, easing: Easing.bezier(0.2, 0.8, 0.2, 1) })` |
| Close (tap scrim, back, button) | `withTiming(H, { duration: 220, easing: Easing.bezier(0.4, 0, 1, 1) })`, then unmount |
| Release after drag | `withSpring(target, { damping: 28, stiffness: 320, mass: 0.9, velocity })` (no visible bounce) |
| Content height change (QR toggle, feedback text box) | `withTiming` on height, 200 ms, `Easing.out(Easing.cubic)` |
| Reduce motion (`useReducedMotion()`) | no translate; opacity 0↔1 in 120 ms |

Scrim: one `View`, `backgroundColor: theme.ink` in light, `#000` in dark,
opacity `interpolate(y, [yAt(scrimFrom − 1 or closed), yAt(scrimFrom)], [0, 0.32 light / 0.5 dark], CLAMP)`.
It follows the finger. It replaces the three hard-coded
`rgba(28,26,23,0.28)` values.

### Gestures (Gesture Handler 3, hook API as in `Board.tsx`)

- `usePanGesture` on the handle zone + header: always moves the sheet.
- On the body: moves the sheet only when the inner scroll offset is ≤ 0 and
  the drag is downward, or when the sheet is not at its highest snap. Keep the
  scroll offset in a shared value (`useAnimatedScrollHandler`) and run the pan
  simultaneously with the scroll's native gesture. **If the hand-off is flaky
  tonight, ship handle-and-header drag only**; it is the 90 % case and it never
  fights the scroll view.
- `activeOffsetY: [-8, 8]`, `failOffsetX: [-16, 16]` so horizontal moves and
  taps on buttons are not stolen.
- While dragging: `y = start + translationY`. Above the highest snap,
  rubber-band: extra travel × 0.15.
- Release: project `y + velocityY × 0.15`; go to the nearest snap to that
  point. Close when the projection is below the lowest snap by more than 35 %
  of that snap's height, or `velocityY > 900` px/s while under the lowest
  snap. A docked sheet "closes" to its peek.
- Scrim tap: close. Android back (`BackHandler`): close the top sheet; the
  host keeps a stack so `SolveScreen`'s hand-written chain
  (`SolveScreen.tsx:176–185`) goes away. Web: Escape closes.
- One modal sheet at a time. Opening B from A (call sheet → invite): close A
  (160 ms), then open B. Never stack two scrims.

### Keyboard

`keyboard="lift"`: listen to `Keyboard` `keyboardDidShow/Hide` (and
`keyboardWillShow/Hide` on iOS), animate a `kb` shared value to the keyboard
height over 220 ms, and translate the sheet up by `kb − insets.bottom`. The
sheet's max height shrinks by the same amount so the focused input and the
footer button stay visible. Scrim tap with the keyboard up: first tap
dismisses the keyboard, second closes the sheet. Dragging the sheet down
dismisses the keyboard first.

### Accessibility

- Modal: `accessibilityViewIsModal`, `importantForAccessibility="yes"` on the
  sheet and `"no-hide-descendants"` on the screen under it; focus moves to the
  title on open and returns to the trigger on close.
- Handle zone: `accessibilityRole="adjustable"`, label "Sheet handle",
  `accessibilityActions` increment / decrement = next / previous snap,
  `activate` = close.
- Scrim: `accessibilityRole="button"`, label "Close".
- Every sheet is fully usable without dragging (tap targets ≥ 44 px, a close
  path by button or scrim).

### Which sheet gets what

| Surface | Kind | Snap points | Notes |
|---|---|---|---|
| Rules | docked sheet | peek 40 → `toolsH` → `fullH` | no scrim until past `toolsH`; board stays interactive |
| Puzzle menu (`⋯`) | modal | content | list rows, 52 px each |
| Invite | modal | content | height animates when the QR shows |
| Call controls | modal | content | |
| Settings | modal | content | keyboard lift; saves on close, no Save button |
| Feedback | modal | content | grows after the rating; keyboard lift |
| Share card | modal | 92 % | preview + options + pinned Share |
| Find puzzles | modal | 60 % → 92 % | scrolls |
| Library row actions | modal | content | |
| Join | **full screen** | | a decision point with a name field; stays as is |
| Story | **full screen** | | chart + replay need the room |
| Pause cover, Solved panel | **inline** | | they replace board / pad; nothing to dismiss to |
| Wrong fill, partner joined, screenshot nudge, "Copied" | **snackbar** | | never block the board |

### Snackbar

Inline row, 48 px min height, radius 12, `theme.ink` fill, `theme.bg` text
14/500, optional action in `theme.select` text 14/700 on the right. Sits 8 px
above the mode bar, full tools width. In: translateY 12 → 0 and opacity 0 → 1,
200 ms. Out: opacity → 0, 160 ms. One at a time; a new one replaces the old.
Default life 4 s; with an action 6 s; swipe down to dismiss. `accessibilityLiveRegion="polite"`.

---

## 3. Screen by screen

### First run

No carousel, no account, no permission prompts. The library's empty state does
the teaching (below). The microphone permission is asked only on "Join with
microphone" or when a partner arrives; the name is asked only on the Join
screen or at the first invite (invite sheet shows the name field on top when
`settings.name` is empty: "Your name (shown to your partner)").

### Library

Layout, top to bottom, 16 px side padding, below the top inset + 12:

1. Header row: "Puzzles" 24/700 left; `⋯` 44×44 right (replaces the gear;
   menu: Find puzzles · Send feedback · Settings).
2. Link input, 48 px. Placeholder: "Paste a puzzle or invite link" (drop the
   🔗 emoji: draw a 16 px link glyph in `ink3`). When
   `Clipboard.hasStringAsync()` is true (checked on mount and on every return
   to foreground), a "Paste" text button (15/600 `me`) sits inside the right
   end of the field. Tapping it reads the clipboard and submits. **Do not read
   the clipboard without that tap**: Android shows a system "pasted from…"
   toast on every read, and silent reads feel like snooping.
   - Submit rule replaces the per-keystroke fetch: submit when a single change
     adds ≥ 10 characters (a paste), on the keyboard's Go, or 500 ms after
     typing stops if the text looks like a URL.
   - States under the field (12 px `ink3` unless noted):
     idle: "From SudokuPad, f-puzzles, Logic Masters or a video description." ·
     loading: "Opening the link…" ·
     not a puzzle (`partner` colour): "That link doesn't hold a puzzle we can read." ·
     network (`partner` colour): "Couldn't reach sudokupad.app. Check your connection and try again."
   - Preview card (as today) gains a thumbnail and constraint line:
     "Thermal Drift" / "Ines Moreau · thermo, whispers, killer" · [Open].
     If the puzzle is already in the library: [Continue] and the line
     "Already in your library · 38/81".
3. **Continue card** (only when an unfinished puzzle exists): the most
   recently updated one, as a card: 72 px thumbnail, title 17/700, "Ines
   Moreau", a 4 px progress bar (`ink` on `line`), "38 of 81 · 23 min ·
   yesterday", a "together" badge if it has a room. The whole card is the
   button. Section label above it: "CONTINUE".
4. "IN PROGRESS" (the rest), then "SOLVED". Rows 64 px: 44 px **real
   thumbnail** (render the puzzle's cages / lines / givens with the Board
   scene at 44 px into a Skia image once per puzzle and cache the PNG beside
   the save; fall back to the generic grid), title, sub line.
   - In progress sub line: "Ines Moreau · 38/81 · 23 min".
   - Solved sub line: "Ines Moreau · solved in 41:07 · with Sara". Right side:
     a "Story" text button (13/600 `me`, 44 px tall hit area). Tapping the row
     itself opens the solved board + Solved panel.
   - Long-press any row → row actions sheet: "Copy puzzle link" · "Start over…"
     · "Remove from library…". Destructive rows are two-step: the row turns
     `partner`-coloured and reads "Tap again to remove" for 3 s.
   - Delete the footnote "Hold a puzzle to see the story of its solve."
5. "FIND PUZZLES" row at the bottom (always), 56 px: "Find puzzles" / "Where
   to look, and how to bring one back" `›`. Opens the Find puzzles sheet.
6. Demo row, only while the library is empty, under the label "START HERE":
   "Thermal Drift" / "A warm-up: thermo, whispers, killer". Drop "(demo)" and
   "A layout demo" from user-facing copy. (If Thermal Drift is not a fair,
   uniquely solvable puzzle, replace it with one that is before shipping this
   label; a first puzzle that cannot be finished is the worst first run.)

Empty state (no puzzles): after the input, a short three-line explainer in
`ink2` 14/20, then START HERE, then FIND PUZZLES:

> Puzzles here come from their setters.
> Find one you like, copy its link, and paste it above.
> Or start with the warm-up below.

**Find puzzles sheet** (60 % → 92 %). Title "Find puzzles". Intro, 14/20
`ink2`: "This app opens puzzle links. The puzzles belong to the people who set
them, so none are bundled here." Then three rows, 72 px, each opens the system
browser with `Linking.openURL` (verify each URL loads before shipping):

| Row title | Sub line | URL |
|---|---|---|
| SudokuPad | "Sven's solving app. Most puzzle links you'll meet point here." | `https://sudokupad.app` |
| Cracking the Cryptic | "A new puzzle video every day. The link is in each video's description." | `https://www.youtube.com/@CrackingTheCryptic` |
| Logic Masters Germany | "The setters' portal: thousands of puzzles with ratings and difficulty. Look for the SudokuPad link on each page." | `https://logic-masters.de/Raetselportal/` |

Then "HOW TO BRING ONE BACK", numbered, 14/20:

> 1. Open a puzzle on one of those sites.
> 2. Copy its link (long-press the "SudokuPad" or "Solve online" link → Copy).
> 3. Come back here and tap Paste.

Footer line 12 `ink3`: "Know a good source we should list? Tell us in Send
feedback."

When the Android share target lands (open item in puzzle-flow), step 2 gains
"or Share → Variant Sudoku".

### Solve

Top bar and tools layout as in item 2. Details:

- **Timer chip states.** Before first input: `0:00` in `ink3`, no pause glyph.
  Running: `⏸ 12:34`. Paused: `▶ 12:34` on `ink`. Solved: `✓ 41:07` in `me`,
  not tappable. Setting "Show the clock" (default on): off shows just `⏸`.
- **Digit / Corner / Centre pad**: as today (3×3 + undo / redo / delete
  column), key height `keyH`.
- **Colour pad**, same total height: row 1 (height `keyH`): `⇄ Alternate`
  chip, then when on: `A` chip, `B` chip, `Swap`. Rows 2–3: nine swatches +
  delete in a 5×2 grid, each `keyH` high. The hint line ("Tap cells along the
  chain; colours alternate.") moves into the one-time hint slot above the mode
  bar instead of taking a row.
- **Pen pad**, same total height: row 1: hint, 13/18 `ink3`, centred
  vertically: "Drag on the board to draw. Tap a line to erase it." Row 2:
  `↶ Undo` and `↷ Redo` side by side. Row 3: "Clear my lines (3)", disabled
  look (`ink3`) when the count is 0.
- **Selection colour** stays `select` yellow; partner stays dashed `partner`
  (c3). Keep 4A flash exactly as is.
- **Board never moves.** No sheet, snackbar or keyboard ever resizes or
  shifts the board. Only pause replaces it.

**Puzzle menu (`⋯`)**, rows 52 px, icon-less, 16/500:

1. "Rules"
2. "Share where you are" (solved: "Share")
3. "Open the original puzzle ↗" (hidden without `meta.origin`)
4. "Start over…" (two-step: "Tap again to clear your work")
5. "Send feedback"
6. "Settings"

"See the story" appears as row 2 only when the puzzle is solved.

### Pause

- **Cover.** Same square as the board, same position. Fill `surface2`. Draw
  only the outer frame (the board's thick line) and the two + two box lines in
  `line` colour: a blank sheet of the same paper. No digits, no clues, no
  cages, no pen marks, no selection, no partner cursor: the Board's cell
  content must not be in the tree (render `<PauseCover>` instead of `<Board>`,
  or pass `hidden` and skip every layer but the frame).
- Centred on the cover: "Paused" 22/700 `ink`; under it the time, 40/700
  tabular `ink`; under it one line 14 `ink2`: "38 of 81 placed". In a room:
  "Sara is still solving." when a peer is present.
- Tools area: the mode bar and pad fade out (120 ms) and one button fades in:
  "Resume", 56 px, `ink` fill, full width, bottom-anchored where the pad's
  last row was. The rules peek bar stays: reading rules while paused is fine.
- Transition: board → cover is an opacity cross-fade, 180 ms in, 140 ms out.
  No scale, no blur.
- While paused: board gestures off, pad off, `⋯` menu still works except
  "Share where you are" (disabled: it would show the board), screenshot nudge
  off. Android back while paused: goes to the library (still paused, time
  saved).
- Leaving the solve screen for the library saves the time; coming back starts
  running again (no cover) unless the puzzle is untouched.
- Copy for the idle auto-pause snackbar on return: "Paused after 5 quiet
  minutes."

### Solved moment

Section 4.

### Story

Adjusts 8A's entry point only; the chart stays 8A.

- **Entry points:** Solved panel → "See the story"; library solved row →
  "Story"; puzzle menu on a solved puzzle. None before solving. Remove the
  library long-press route for unfinished puzzles and the timer route.
- Top bar: `‹`, title, sub "Solved in 41:07 · with Sara", "Share" text button
  right (opens the share sheet on the solved variant).
- Order on a phone, so chart and replay are both on screen without scrolling
  on an 800 px-tall device: stat chips (one row, horizontal scroll if needed)
  → chart, height 140 (was 180) → replay board `min(contentW, 340)` → track →
  controls.
- **The chart is the scrubber.** Dragging on the chart moves the replay
  (today only the 28 px bar under the board does, `StoryScreen.tsx:116–124`).
  Keep the bar too, but make it a 4 px track with a 20 px round thumb inside a
  44 px hit area, like every other slider the user knows.
- Controls row: `‹` step · **Play / Pause** (centre, 48 px, `ink` fill) ·
  step `›`. Play runs the whole solve in `clamp(8 s, events × 60 ms, 25 s)`,
  squeezing time evenly; the marker on the chart moves with it.
- Legend: two real swatches with labels under the chart, "stuck" (`partner`
  at 14 %) and "break-in" (`me` at 16 %), replacing the sentence "orange:
  stuck · blue: break-in". With a partner, add two dots: "you", "Sara" (use
  the peer's name, not "partner", when known).
- Opens with the replay at the end and the curve drawing itself left to right
  once (`Path` `end` 0 → 1, 600 ms).

### Together: invite, join, call

**Invite sheet** (content height).
- Title "Solve together". Body: "Send a link. When your friend opens it,
  you're both on this board, with a voice call."
- If `settings.name` is empty: name field first.
- Live status row at the top of the body, not the bottom: an 8 px dot
  (`ink3` waiting, `me` connected) + "Waiting for your friend to open the
  link." / "Sara is here."
- [Share invite link] primary, [Copy link] secondary ("Copied" for 2 s, then
  back to "Copy link"; today it stays "Copied" forever,
  `InviteSheet.tsx:47–52`).
- "Side by side? Show a QR code" toggles a 200 px QR in place of the two
  buttons; the sheet height animates (200 ms).
- When a peer arrives while the sheet is open: status flips to "Sara is
  here.", hold 800 ms, close the sheet. On the board: snackbar "Sara joined."
  and, when they go, "Sara left."
- No room server configured: instead of jumping to Settings with a red reason,
  the invite sheet itself shows: "Solving together needs a room server." +
  [Open settings]. With the build-time default this should be rare.

**Join screen** (full screen, keep).
- Loading: "Opening the invite…"; retrying: "Can't reach the room yet. Trying
  again…"; failed: title "Couldn't join", the reason, [Try again] [Back].
- Found: avatar, "Sara invites you to solve", then a 160 px read-only board
  thumbnail of the room's current state, then "Thermal Drift · Ines Moreau ·
  12 of 73 placed". Name field. [Join with microphone] primary, [Join muted]
  secondary, "Not now" text.
- Under the buttons, 12 `ink3`: "Voice goes directly between your two phones.
  You can mute at any time."
- Microphone permission denied after "Join with microphone": join muted and
  show the snackbar "Microphone is off. You can allow it in the call
  controls."
- After joining with no local events: the rules open to `tools` with "Start
  solving" (item 5).

**Call pill.** Avatar 28 px in `partner`, initial; mic glyph right of it
(muted = struck through, `partner` colour so it is noticed). States with no
peer: grey avatar with `…` and no glyph. Tap opens the call sheet.
Long-press toggles mute (accelerator; announce with the snackbar "Muted." /
"Microphone on.").

**Call sheet** (content height).
- Title: "With Sara" (peers present) or "Solving together" (nobody yet).
  Status line under it: "In a call." / "Connecting the call…" / "Nobody else
  is here yet." / "The call couldn't connect. You can still solve together."
- One row of three round toggles, 64 px circles, evenly spaced, label under
  each (12/500) that states the **current state**: "Mic on" / "Muted";
  "Speaker" / "Earpiece"; "Camera off" / "Camera on". Filled `ink` circle =
  active (mic on, speaker on, camera on); outlined = off. Muted is the
  outlined state with a struck-through glyph: one rule for all three.
- Not in the call: one primary button "Join the call" replaces the row.
- Row "Invite link" `›` (closes this sheet, opens Invite).
- 16 px gap, a `line` divider, then a text button in `partner` colour,
  44 px: "Leave the room". First tap changes it to "Tap again to leave" for
  3 s. Under it, 12 `ink3`: "The puzzle and everything on it stay in your
  library."

**Video tile.** 88×117, radius 12, 1 px `line`. Draggable
(`usePanGesture`), on release springs to the nearest of four corners of the
area below the top bar (12 px margins; same spring as the sheet). Default:
bottom-left of the board, where it covers cells rather than keys; one drag
moves it. Remove `pointerEvents="none"` so it can be dragged; a tap swaps
partner / self view. It hides while a modal sheet is open and while paused.

### Settings sheet

- Title "Settings". No Save button: values commit when the sheet closes
  (trim the name; strip trailing slashes from the server).
- "Your name": field, placeholder "Shown to your partner".
- Toggles, 52 px rows: "Show the clock" (on) · "Pause after 5 quiet minutes"
  (on) · "Offer a share card after a screenshot" (on) · "Vibrate on input"
  (on; only if `expo-haptics` is added).
- "Advanced" disclosure row, closed by default. Inside: "Room server" field,
  placeholder `https://rooms.example.org`, hint: "Both of you connect to this
  server to solve together. Leave it alone unless you run your own." Remove
  the reference to `packages/server` and the README from user-facing copy.
- Footer, 12 `ink3`: "Variant Sudoku 0.x.y" and a "Send feedback" text link.

### Feedback sheet

Entry points: library `⋯` → "Send feedback"; solve `⋯` → "Send feedback";
settings footer; story screen does not need one.

Step 1 (content height, about 220 px):
- Title "How is it going?"
- Three equal buttons in a row, 64 px high, radius 12, `surface` with `line`
  border, label 15/600: "Good" · "Rough" · "Broken".
- Under them, 12 `ink3`: "One tap sends it. Attached: app version, device,
  this screen and the puzzle's link. No names, no audio, nothing you typed
  elsewhere."

Tapping a button: it fills with `ink`, the other two fade to 40 %, and the
rating is **sent immediately**. The sheet grows (200 ms) into step 2:

- A line replaces the hint: "Sent. Thank you." (`me` colour)
- Multiline field, 96 px, placeholder by rating:
  Good: "What do you like? (optional)" ·
  Rough: "What got in your way? (optional)" ·
  Broken: "What happened, and what did you expect? (optional)"
- Row: checkbox "Include the board as it is now" (default off; shown only
  from the solve screen; adds the event log's current view, never the
  solution).
- [Send note] primary, disabled until there is text; "Done" text button.
  After sending the note: "Sent. Thank you." for 900 ms, then the sheet
  closes.

Closing at any point keeps what was already sent.

Payload and endpoint (worker, next to `/health` in
`packages/worker/src/worker.ts`):

```
POST /feedback
{ id: string,                // client-made, randomId(16); the note re-uses it
  rating: "good" | "rough" | "broken",
  text?: string,             // ≤ 2000 chars
  context: {
    app: string, platform: "android" | "ios" | "web", os: string, device?: string,
    screen: "library" | "solve" | "paused" | "solved" | "story" | "join",
    theme: "light" | "dark", window: [w, h],
    puzzle?: { id: string, origin?: string, size: [rows, cols], constraints: string[] },
    solve?: { mode: string, filled: number, toFill: number, elapsedMs: number, solved: boolean },
    room?: { status: string, peers: number, call: string, video: boolean },
    lastError?: string
  },
  board?: unknown }           // only with the checkbox
→ 204
```

Same `id` posted twice = update (rating first, note second). Store one row
per id with a server timestamp; limit to 10 posts per IP per hour; cap the
body at 32 kB. No actor id, no display name, no room id or secret in the
payload. Offline or failed: keep the payload in local storage and retry on
the next app start; the UI still says "Sent. Thank you." only after a 204,
and "Saved. It will send when you're back online." otherwise.

### Share

Entry points: `⋯` → "Share where you are"; Solved panel → "Share"; story →
"Share"; screenshot nudge.

**Screenshot nudge.** `expo-screen-capture`'s `addScreenshotListener`, only
on the solve screen, not paused, setting on. On Android 14+ it needs no
storage permission; on older Android it needs a media permission: do not ask
for it, just skip the nudge there. Snackbar, 6 s:

> Screenshot saved. Share a cleaner card instead? · **Share card**

Solved variant: "Screenshot saved. Share a card that doesn't give the answer
away? · **Share card**". At most once per puzzle per session.

**Share sheet** (92 %).
- Title "Share". Right slot: "Done".
- The card itself, live, at `min(sheetW − 32, 328)` wide, 4:5, with a 1 px
  `line` border so the paper-coloured card reads against the white sheet.
- Options under it, 52 px toggle rows:
  - In progress: "Show my pencil marks" (on) · "Show colours and pen lines"
    (on).
  - Solved: "Show the solution" (**off**) · "Show the arc" (on).
  - Both: "Show the time" (on).
- Pinned footer: [Share image] primary; "Copy puzzle link" text button.
- Share message that travels with the image:
  in progress: `“Thermal Drift” by Ines Moreau: 38 of 81 in 23:10. <origin link>` ·
  solved: `Solved “Thermal Drift” by Ines Moreau in 41:07. <origin link>` ·
  together: append ` With Sara.` before the link.
  The link is the **original puzzle link** (`meta.origin`), never the room
  invite.

---

## 4. Solved moment and share card, precisely

### Solved moment

Trigger: `isSolved` flips to true on a local or remote event
(`SolveScreen.tsx:93`). Everything below is driven by one shared value
`celebrate` (0 → 1) plus two delayed fades. Skip the animation (jump to the
end state) when the screen mounts on an already-solved puzzle or reduce
motion is on.

| t (ms) | What happens |
|---|---|
| 0 | Clock stops; chip becomes `✓ 41:07` in `me`. Input locks (board read-only, selection cleared, partner cursor hidden). `Haptics.notificationAsync(Success)` if available. Any open sheet closes. |
| 0–700 | **Ink ring.** In the Board canvas, one `Circle` centred on the last-placed cell: radius `0 → boardSize × 1.42` (reaches the far corner from any cell), `style="stroke"`, strokeWidth `3 → 1.5`, colour `me`, opacity `1 → 0` over the last 40 % of the travel. `withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) })`. Clip to the board rect. |
| 0–700 | As the ring passes each cell (cell-centre distance ≤ ring radius), that cell's entered digit switches from `entered` colour to `ink`: the solve "sets" into the paper. Cheap version: switch all digits at t = 350. |
| 350–650 | Outer frame strokeWidth `base → base + 2 → base`, 150 ms each way. |
| 700–900 | Mode bar + pad: opacity 1 → 0, 160 ms. Solved panel: opacity 0 → 1 and translateY 12 → 0, 240 ms, `Easing.out(Easing.cubic)`, starting at 740. |
| 900–1500 | In the panel, the arc sparkline draws left to right (`Path` `end` 0 → 1, 600 ms). The time counts up from 0 to the final value over the same 600 ms (tabular numerals; update every frame from the shared value). |

**Solved panel** (inline, replaces mode bar + pad, same column, bottom-
anchored, total height = old tools height; the rules peek bar stays under it):

```
┌──────────────────────────────────────────────┐
│  SOLVED                         (12/600, ink3, letter-spacing 0.6)
│  41:07                          (44/700, ink, tabular)
│  Longest stuck 6:20 · 2 break-ins   (14/20, ink2, one line)
│  ╭─ arc sparkline, full width × 56 ─────────╮
│  ╰──────────────────────────────────────────╯
│  [ See the story ]   (primary, 52 px, ink fill, flex 2)   [ Share ] (secondary, 52 px, flex 1)
│  Back to puzzles     (text button, 44 px, 14/600 ink2, centred)
└──────────────────────────────────────────────┘
```

- Second line variants: together: "With Sara · you 41, Sara 32" (digits
  placed each); no stuck stretch: "Never stuck for long"; under 5 placed
  digits of history (resumed from elsewhere): omit the line.
- Label variant together: "SOLVED TOGETHER".
- Sparkline: the 8A curve reduced: 2 px `ink` stroke, stuck spans as `partner`
  14 % rects, break-ins as `me` 16 % rects, no dots, no axis; a 1 px `line`
  baseline. Data from `solveArc` exactly as `StoryScreen.tsx:27`.
- If `keyH` is at its minimum and the panel does not fit: drop the sparkline
  first, then the second line.
- Tablet: the panel takes the tools' place in the right column, under the
  rules.

Both players see the moment at the same time (the event reaches both). The
call stays up; the pill stays.

### Share card

Canvas 1080×1350 (4:5), drawn in a Skia `Canvas` laid out at 360×450 dp
(scale `k = dpWidth / 1080`; all numbers below are in card pixels). Export:
`canvasRef.current.makeImageSnapshot()` at pixel ratio 3 →
`encodeToBase64()` → write `share-<id>.png` to the cache directory
(`expo-file-system`) → `Sharing.shareAsync(uri, { mimeType: "image/png" })`.
Web: `navigator.share` with a `File` when available, else download.

Prerequisite refactor: split `Board.tsx` into `BoardScene` (a Skia `Group`
that draws everything for a given `size`, no gestures, no `Canvas`) and
`Board` (`Canvas` + `BoardScene` + gestures). The card and the library
thumbnails both render `BoardScene` inside their own canvas. Always draw the
card with the **light** theme, whatever the app theme, so cards look the same
in every chat.

Layout (x, y from top-left):

| Element | Box | Style |
|---|---|---|
| Background | 0, 0, 1080×1350 | `#F6F4EF` |
| Title | x 120, baseline y 104, max width 840 | Inter 700, 52 px, `#1C1A17`, one line, ellipsis |
| Setter | x 120, baseline y 152 | Inter 400, 30 px, `#5D5850`: "by Ines Moreau" (omit when unknown) |
| Board | x 120, y 190, 840×840 | `BoardScene size={840}`; givens, clues, and per options: entered digits, pencil marks, colours, pen. No selection, no partner cursor, no chain order numbers |
| Band | x 120, y 1062, 840×96 | see below |
| Stat 1 | x 120, y 1190 | label "TIME" Inter 600 20 px `#8D877C` letter-spacing 1.5; value 44 px 700 tabular `#1C1A17` at baseline y 1262: "23:10" |
| Stat 2 | x 420, same rows | "PLACED" / "38 of 81" (solved: "SOLVED" / "81 of 81"… use "PLACED" / "all 81") |
| Stat 3 | x 720, same rows | together: "WITH" / "Sara"; solo solved: "STUCK" / "6:20" (longest stuck); solo in progress: omit |
| Footer rule | x 120, y 1290, 840×1 | `#DAD5CB` |
| Footer left | x 120, baseline y 1324 | Inter 600 22 px `#8D877C`: "variant sudoku" |
| Footer right | right edge x 960, baseline y 1324 | Inter 400 22 px `#8D877C`: the origin host, e.g. "sudokupad.app" |

Band, in progress: a progress bar 840×16 at y 1092, radius 8, track
`#DAD5CB`, fill `#1C1A17` at `placed / toFill`; above it at baseline y 1080,
Inter 500 22 px `#5D5850`: "in progress".

Band, solved with "Show the arc": the sparkline from the Solved panel at
840×96 (3 px stroke; stuck and break-in rects as above; with a partner, add
the 8A dots at radius 4 in `#2E5C8A` / `#C4572F`).

Band, solved without the arc: empty; move the stats up by 48.

"Show the time" off: drop Stat 1 and shift the others left.

Solved card with "Show the solution" off (default): the board shows givens
and clues only, and a stamp across the board's lower-right box: a rounded
rect 250×76 at x 690, y 934, rotated −6°, 3 px `#2E5C8A` stroke, no fill,
text "SOLVED" Inter 700 34 px `#2E5C8A` letter-spacing 3. No transparency
needed; it sits over empty cells or over givens the way a rubber stamp would.

---

## 5. What not to do, and what to keep

Keep as is:
- **1A mode bar + 3×3 pad with the undo / redo / delete column.** It works and
  the screenshots show it reads well. Only its position, height stability and
  press feel change.
- **2A alternate colouring** including Swap and the tap-order numbers
  (app-3-chain.png). Do not add link drawing.
- **3A call pill in the top bar** (made compact) and **4A 2 s flash**.
- **6A library with the paste box on top**, **7A invite link + QR**, the Join
  screen as a full screen.
- **8A progress curve** in the story; only its entry point and scrubbing
  change.
- The paper-and-ink palette and `theme.ts` tokens. No new colours: the solved
  moment uses `me`, warnings use `partner`.
- Skia board with drag-select, hold-digit-to-select-all, hold-to-ping.
- Active-time-only clock (`elapsedMs`); the story's 10-minute gap squeeze.

Do not:
- **No blur, no translucent surfaces, no glass.** The only opacity in the app
  is the solid scrim, cross-fades, and the story's shaded spans.
- **No RN `Modal`, no third-party bottom-sheet library tonight.** One small
  component on Reanimated + Gesture Handler is enough for nine sheets and
  keeps the web build identical.
- **No confetti, no star ratings, no streaks, no leaderboards.** The reward is
  the ring, the time, and the story of your own solve.
- **No bundled puzzle collections and no in-app browser/scraper for puzzle
  sites.** Links out, links in.
- **No silent clipboard reads.** Only on the Paste tap.
- **No dialogs (`Alert`) for confirmations.** Use the two-step "Tap again"
  pattern in place; it never covers the board.
- **Nothing may move or resize the board mid-solve**: not the keyboard, not a
  snackbar, not a sheet, not the video tile's presence.
- **Don't show the story, the arc, or "stuck" analysis before the puzzle is
  solved**, including in the library and on the in-progress share card.
- **Don't put the solution on a shared image by default.**
- **Don't make pause a shared, room-wide state.** One person's coffee break
  should not blank the other's board.
- **Don't auto-open rules on every visit**, only the first; after that the
  peek bar is always one thumb-reach away.
- **Don't add a tab bar or a home dashboard.** Two places (library, board) and
  one epilogue (story) is the whole app.
