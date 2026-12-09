# AGENTS.md

Cellmates (repo: variant-sudoku): an open-source, touch-first, collaborative variant sudoku app.
pnpm workspace, Nix dev shells. `CLAUDE.md` is a symlink to this file.

## Layout
- `packages/core`: Effect v4 TypeScript, no UI. Puzzle model, f-puzzles and
  SudokuPad import, the order-independent solve state (`board.ts`), and the
  input/undo rules (`input.ts`). All tests live here (vitest).
- `packages/app`: Expo SDK 58 app (Android first, web for quick checks).
  The board is one Skia canvas (`Board.tsx`). Collaboration lives in
  `room/` (room client), `call/` (WebRTC, `rtc.ts` native / `rtc.web.ts`) and `collab/` (UI).
- `packages/server`: room server (Node + ws); `pnpm build` bundles it with esbuild.
- `design/`: mockups and decisions. `design/_kit/kit.css` mirrors
  `packages/app/src/theme.ts`; keep them in step.
- `docs/research/`: landscape and stack research.

## Commands
- `nix develop` (node + pnpm); `pnpm install`; `pnpm check` (typecheck + tests).
- Two-player check: run the server (`PORT=8787 node packages/server/dist/server.mjs`), export
  web with `EXPO_PUBLIC_ROOM_SERVER=http://127.0.0.1:8787`, open `?invite=<link>` in a second
  browser. Headless Chromium here gathers no ICE candidates, so calls need real devices.
- Web check: `cd packages/app && pnpm web:setup && npx expo export --platform web`,
  then serve `dist/`.
- Android: `nix develop --profile .direnv/mobile-profile .#mobile`, then
  `cd packages/app && pnpm android:apk` → `android/app/build/outputs/apk/release/app-release.apk`
  (arm64, signed with the debug key; ~3.5 min on a desktop). `android/` is generated, never committed.

## Rules
- Puzzles belong to their setters: test fixtures are synthetic; never commit real puzzles.
- `packages/core/src/import/puzzlezipper.ts` is MPL-2.0 (ported from SudokuPad's sudokutools).
- New screens and redesigns start as mockups (`design/<feature>/`); no UI code
  for a feature until its `decision.md` exists.
- Board logic goes in core with a test, not in the app.
- Accessibility: every UI change meets WCAG 2.x AA contrast in both themes:
  4.5:1 for text (pencil marks, hints and labels included), 3:1 for large
  digits and for non-text UI (outlines, focus and selection rings, lines,
  dots). On the board this holds for every layer combination (fills,
  selection, marks, setter shapes). Colours come only from `theme.ts`
  tokens (mirrored in `design/_kit/kit.css`), never literals in components.
  `packages/core/test/contrast.test.ts` enforces it in `pnpm check`: a new
  token must join a matrix in `packages/core/src/contrast.ts` (or
  `DECORATIVE_TOKENS`, with a reason), and a new pairing of tokens gets a
  row there. Colour must never be the only cue (see the board's patterns
  setting). Decisions: `design/board-contrast/decision.md`.
