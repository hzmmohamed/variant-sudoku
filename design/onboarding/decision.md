# First-run guide: decided (2026-12-06)

Picks: **1C 2:no 3:yes** (all three recommendations). Review page: `onboarding.html`.

1. **Both, shorter (1C).** Three cards on first launch (what the app is for,
   bring a puzzle, invite a friend), then four tips over the real board on
   the first puzzle, after the rules sheet closes: what a tap writes (the
   tools), drag to select (the board), the rules (the peek bar, phones
   only), solve together (Invite, or the call pill).
   - Not 1A Intro cards: describes the controls before you've seen them.
   - Not 1B Tips only: never says what the app is for or where puzzles come from.
2. **Name: not in the guide.** Asked at the first invite or join, as before.
3. **Replay: yes.** Settings → "Show the guide again" resets both flags and
   returns to the library, where the cards start.

## Behaviour as built

- Flags in settings: `introSeen`, `tipsSeen`.
- Opening an invite link on first launch skips the cards (`introSeen` is set
  on joining); the tips still come on that board.
- Cards: swipe or Next, Skip on all but the last, Android back goes back a
  card; no slide animation with reduced motion. Art is the real board
  (BoardLayers) with the demo puzzle.
- Tips: the scrim swallows touches; Skip tips or Android back ends them.
  On tablets the rules tip is left out (the rules sit beside the board).

## Open

- The clock runs while the tips are up (seconds). Pause it during tips if it bothers anyone.
