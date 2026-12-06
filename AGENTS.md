# AGENTS.md

Variant Sudoku: an open-source, touch-first, collaborative variant sudoku app.
pnpm workspace, Nix dev shells. `CLAUDE.md` is a symlink to this file.

## Layout
- `packages/core`: Effect v4 TypeScript, no UI. Puzzle model, f-puzzles and
  SudokuPad import, the order-independent solve state (`board.ts`), and the
  input/undo rules (`input.ts`). All tests live here (vitest).
- `packages/app`: Expo SDK 58 app (Android first, web for quick checks).
  The board is one Skia canvas (`Board.tsx`); tools follow design decision 1A/2A.
- `design/`: mockups and decisions. `design/_kit/kit.css` mirrors
  `packages/app/src/theme.ts`; keep them in step.
- `docs/research/`: landscape and stack research.

## Commands
- `nix develop` (node + pnpm); `pnpm install`; `pnpm check` (typecheck + tests).
- Web check: `cd packages/app && pnpm web:setup && npx expo export --platform web`,
  then serve `dist/`.
- Android: `nix develop --profile .direnv/mobile-profile .#mobile`, then
  `cd packages/app && pnpm android:apk` → `android/app/build/outputs/apk/release/app-release.apk`
  (arm64, signed with the debug key; ~3.5 min on butternut). `android/` is generated, never committed.

## Rules
- Puzzles belong to their setters: test fixtures are synthetic; never commit real puzzles.
- `packages/core/src/import/puzzlezipper.ts` is MPL-2.0 (ported from SudokuPad's sudokutools).
- New screens and redesigns start as mockups (`design/<feature>/`); no UI code
  for a feature until its `decision.md` exists.
- Board logic goes in core with a test, not in the app.
