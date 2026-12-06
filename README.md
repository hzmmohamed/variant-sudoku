# Variant Sudoku (working name)

A free/open-source, touch-first variant sudoku app for Android phones and
tablets, built for solving together. Two people share a board peer to peer,
talk over a voice or video call, and can see what the other is pointing at.
It imports puzzles from SudokuPad and f-puzzles links, and keeps a full solve
log so you can replay a solve and see how its difficulty unfolded.

Status: early. Research is in `docs/research/`:
- `2026-12-06-landscape.md`: the existing apps, puzzle formats and solvers
- `2026-12-06-stack-effect-vs-kotlin.md`: why the stack below

## Stack

- `packages/core`: Effect v4 TypeScript. Contains the puzzle model
  (drawing + constraints + rules text), the f-puzzles and SudokuPad import,
  and the solve state, where each field is last-writer-wins, so the board
  merges the same whatever order the events arrive in.
- Planned: the Android app (Expo + Skia + Gesture Handler + Effect Atom), sync
  through Effect EventLog with a self-hostable room server, and P2P WebRTC
  calls.

## Develop

```sh
nix develop        # or direnv: node 24 + pnpm
pnpm install
pnpm check         # typecheck + tests
```

Puzzles belong to their setters. Test fixtures are synthetic; never commit
real puzzles.

`packages/core/src/import/puzzlezipper.ts` is ported from SudokuPad's
sudokutools and stays under MPL-2.0. The project license is not chosen yet.
