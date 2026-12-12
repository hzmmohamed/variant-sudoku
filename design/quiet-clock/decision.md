# Quiet clock: decision

Decided 2026-12-12 (round 1). Page: `quiet-clock.html`.

Why: a running clock can feel like pressure. Players should see the time when
they choose to, and otherwise barely notice it.

1. **1A Tap to peek.** With the clock hidden, the top bar shows a small clock
   icon (ink-2). A tap shows the exact-time pill (`⏸ 12:41`) for 4 s; a tap on
   the pill pauses. Pause, solve or a settings change ends the peek.
   - Not 1B (hold to peek): nobody finds a hold, and a hold on the board
     already means ping.
   - Not 1C (pause to see it): seeing the time shouldn't stop the solve.
2. **2A Minutes, plain text.** Shown, the clock is grey `12 min` (`1 h 05`
   past an hour), no pill, 44 px tap target; tap pauses. Paused (`▶ 12:41`)
   and solved (`✓ 41:07`) keep the exact-time pill.
   - Not 2B (seconds, plain): still ticks every second.
   - Not 2C (pill as now): the loudest thing in the top bar.
3. **No, keep the clock shown by default.** It is quiet now; SudokuPad
   players expect a time. "Hide the clock" lives in the ⋯ menu and Settings.

No new tokens. Open: once the UI polish branch (ui-hillclimb) lands its icon
set, swap ClockChip's drawn clock face for the set's clock icon.
