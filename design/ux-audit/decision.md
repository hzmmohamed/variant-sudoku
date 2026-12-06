# UX audit: what was built (2026-12-06)

Built overnight by the implementing agent while the owner was away, from
`audit.md`. The audit's picks were taken as decisions. Adjustments to 5A
(rules entry point) and 8A (story entry point) are as the audit proposes.

| Audit item | Status | Notes |
|---|---|---|
| 1. One sheet component | built | `src/ui/Sheet.tsx`. Drag works from the handle and header only, the audit's fallback, so it never fights scrolling. No portal host: each screen renders its sheets last, which keeps one layer and no RN `Modal` |
| 2. Solve-screen priorities | built | Thumb-zone tools, fixed pad height (`keyH` 48–64), compact top bar |
| 3. Pause | built | Timer chip; blank cover; auto-pause on background (resumes if back within 5 s) and after 5 idle minutes. Presence `paused` flag not added |
| 4. Solved moment | built | Ring (700 ms), digits set at 350 ms (the audit's cheap version), Solved panel at 740 ms with the arc and a counting time. Wrong-fill and no-solution snackbars. Frame-thickness pulse not done |
| 5. Rules dock | built, adjusted | Docked sheet with peek bar; "Start solving" sits at the top of the sheet, not as a pinned footer (footers only show at the highest snap). No scrim at the full snap (non-modal throughout) |
| 6. Library | built | Paste button, paste-to-submit, Continue card, live mini-board thumbnails (not cached PNGs), Story on solved rows, row actions, Find puzzles. Demo copy is "Try the board" because Thermal Drift is a layout demo with no single answer |
| 7. Menu + feedback | built | Same payload shape as the audit; server stores one entry per id; offline queue |
| 8. Share card + screenshot nudge | built | Android 14+ only for the nudge, per the audit |
| 9. Together | built | Compact pill (hold to mute), state-labelled toggles, two-step leave, self-closing invite sheet, joined/left snackbars, draggable tile |
| 10. Input feel | mostly | Sliding mode bar, press scale, haptics, dimmed complete digits, hold-to-repeat undo. Not done: tap-again-to-deselect, one-time hints |
| Story | built | Chart as scrubber, Play, legend, Share, 140 px chart |
| Settings | built | Toggles, Advanced server field, commit on close |
