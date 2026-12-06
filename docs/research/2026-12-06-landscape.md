# Variant sudoku: landscape research (2026-12-06)

Goal: decide whether a free/open-source, touch-first, collaborative variant
sudoku app (Android phone + tablet first, web later) fills a real gap, and
what building blocks exist. Claims marked *(unverified)* were not checked
against a primary source.

## Verdict

**The gap is real.**
- SudokuPad is closed source. Its paid Android/iOS apps lag behind the web
  version (iOS last updated 12/2021, about 3.3★).
- Every open-source Android sudoku app is classic sudoku only.
- Every live co-op sudoku product is classic sudoku only.
- SudokuPad's author has listed "cooperative solving" as planned. Nothing has
  shipped *(as far as we could find)*.

**The ecosystem is importable.**
- Puzzles live behind a public SudokuPad API.
- The decoders are MIT/MPL.
- There is already an MIT open-source SudokuPad-compatible web player
  (sudocle).

## 1. Existing apps

| Tool | License / platform | Variants | Co-op | Notes |
|---|---|---|---|---|
| [SudokuPad](https://sudokupad.app/) (Sven Neumann) | Proprietary. Free web app; paid apps (~$2.99) for [iOS](https://apps.apple.com/us/app/svens-sudokupad/id1570622073), Android `com.svencodes.sudokupad`, [Steam/itch](https://svencodes.itch.io/sudokupad); Patreon | All (it draws whatever the puzzle contains) | No; "planned" ([hey.gg](https://www.hey.gg/blog/sudokupad)) | Digit/corner/centre/colour/pen modes, drag-select, long-press select-by. Checks only the basic rules plus the stored solution. Has "Save Replay". Users fill UX gaps with [caneff/sudokupad-scripts](https://github.com/caneff/sudokupad-scripts) (MIT) |
| [f-puzzles](https://f-puzzles.com) | Web, closed *(unverified)* | All | No | The main setting (puzzle-making) tool. Its JSON is the format that describes the rules themselves |
| [Penpa+](https://github.com/swaroopg92/penpa-edit) | MIT, web | General pencil-puzzle editor | No (share links, contest mode) | Solve-history replay URLs ([GMPuzzles](https://www.gmpuzzles.com/blog/?p=20035)) |
| [sudocle](https://github.com/michel-kraemer/sudocle) | **MIT**, web | CtC/SudokuPad links | No | Open player; fetches from the same API as SudokuPad. **Strong starting point** |
| [Logic Masters portal](https://logic-masters.de/Raetselportal/) | Web | All | No | Setter difficulty (1–5), approval %, solve counts. Links to SudokuPad |
| CtC apps (Classic, Chess, Miracle, Killer, Thermo, Sandwich, hub app) | Proprietary, iOS (Android *unverified*) | One fixed variant per app | No | |
| [Open Sudoku](https://f-droid.org/en/packages/org.moire.opensudoku/), [LibreSudoku](https://f-droid.org/en/packages/com.kaajjo.libresudoku/) | GPLv3, Android/F-Droid | Classic only | No | LibreSudoku is Compose |
| [sudokupadX](https://github.com/FanFront/sudokupadX) | No license | Claims to be an SudokuPad-compatible Android player | ? | Not inspected |
| [Sudoku Launchpad](https://sudokulaunchpad.com/) | Third-party beta, Chrome extension | Uses SudokuPad | No | Live solve sync, move-by-move replay, replay synced to the CtC video. **Closest existing "solve arc" product** |

Classic-only co-op products (useful as UX reference only):
- [UsDoku](https://www.usdoku.com/)
- [Sudoku Friends](https://www.sudokufriends.io/)
- [Foony](https://foony.com/games/sudoku-online) (live cursors)
- [Sudoku Together](https://apps.apple.com/us/app/sudoku-together-multiplayer/id6757874574)
- [WilliamChiu/sudoku](https://github.com/WilliamChiu/sudoku) (open source, URL rooms)

## 2. Puzzle formats (for import)

**f-puzzles**
- Link form: `f-puzzles.com/?load=<lz-string base64 JSON>`.
- It describes **rules as constraints**: `thermometer`, `arrow`, `killercage`,
  `littlekillersum`, Kropki `ratio`/`difference`, `xv`, `palindrome`,
  `betweenline`, `sandwichsum`, `extraregion`, `clone`, plus global flags
  (`antiknight`, `antiking`, `diagonal±`, `nonconsecutive`, …).
- Userscript extensions add `renban`, `whispers`, `regionsumline`,
  `entropicline`, `zipperline`, `fogofwar`, ….
- It also has pure drawing primitives: `line`, `rectangle`, `circle`, `text`.
- Schema (MIT TypeScript types): [yusitnikov/fpuzzles-data](https://github.com/yusitnikov/fpuzzles-data/blob/master/src/FPuzzlesPuzzle.ts).

**SudokuPad (SCL)**
- `https://sudokupad.app/api/puzzle/<id>` is public; we confirmed it returns
  `scl` + lz-string. Its CORS header only allows `https://localhost`, which
  doesn't matter for a native app.
- Link prefixes: `scl`/`ctc` (lz-string JSON), `fpuz`/`fpuzzles` (f-puzzles
  JSON), `scf` (compact classic), no prefix (a short id fetched from the API).
  Loader logic: [puzzleloader.js](https://github.com/marktekfan/sudokupad-penpa-import/blob/main/src/sudokupad/puzzleloader.js).
- SCL is **drawing-level**: a thermometer becomes a grey circle plus a thick
  grey line. Only cages, regions, givens and metadata (rules text, solution)
  carry meaning.
- Many modern puzzles (e.g. ones made in SudokuMaker) are coloured lines plus
  rules in plain text plus the solution. The solver reads the rules; the app
  only draws.
- SudokuPad's own format code is open: [SudokuPad/sudokutools](https://github.com/SudokuPad/sudokutools) (**MPL-2.0**).

**Penpa+**
- `&p=` is base64 of raw-deflated text, mostly drawing primitives.
- Converter to SCL: [marktekfan/sudokupad-penpa-import](https://github.com/marktekfan/sudokupad-penpa-import) (MIT).

**Open standards**
- [ipuz](https://puzzazz.com/ipuz) has cages and zones, but no thermos, arrows
  or lines.
- [OpenPuz](https://github.com/Willyham/openpuz) is a new JSON format with
  f-puzzles and SCL importers. Its idea of confidence levels
  (confirmed / guessed / cosmetic, "uplift when confident") is worth copying.
  It has **no license yet**, so it can't be reused.

**Implication for the model:** store puzzles as
`drawing layer (always) + semantic constraints (when known) + rules text + optional solution`.
- Render from the drawing layer, so any puzzle displays exactly as its setter
  intended.
- Use the constraints for checking, highlighting and hints.

## 3. Solvers / libraries

| Project | What | License |
|---|---|---|
| [dclamage/SudokuSolver](https://github.com/dclamage/SudokuSolver) | C#. All f-puzzles constraints, logical solve path | GPL-3.0 |
| [dclamage/SudokuSolverRust](https://github.com/dclamage/SudokuSolverRust) | Rust, last pushed 2023 | AGPL-3.0 |
| [dclamage/SudokuVariantSolverJS](https://github.com/dclamage/SudokuVariantSolverJS) | TypeScript solver; its sample puzzles are CC BY 4.0 | ISC |
| [sigh/Interactive-Sudoku-Solver](https://github.com/sigh/Interactive-Sudoku-Solver) | Fast JavaScript solver, many variants, active | MIT |

There is no Kotlin/JVM variant library. To use these from Android: port them,
call them through an embedded JS engine, or call a Rust solver through JNI.

## 4. Puzzle sources and etiquette

**Sources:**
- Logic Masters Germany
- Cracking the Cryptic (archive and video descriptions)
- GMPuzzles' GAS series
- SudokuPad's store: about 47k unique puzzles

**Etiquette:**
- Setters own their puzzles; there are no portal-wide licenses.
- Import from a link the user pastes, cache it on the device, and always show
  the setter, title and original link.
- Don't bundle collections without the setter's permission.

## 5. Collaboration stack

Recommended v1 is **plain P2P WebRTC**:

- **Android:** a community libwebrtc build. Google stopped publishing AARs at
  M80. Options:
  - [webrtc-sdk/android](https://github.com/webrtc-sdk/android) (LiveKit's fork, Maven Central)
  - [Stream webrtc-android](https://github.com/GetStream/webrtc-android) (Compose helpers)
  - [Snikket's build](https://github.com/snikket-im/webrtc-android) (already accepted by F-Droid)
- **One PeerConnection:** audio, optional video, a *reliable* data channel for
  board ops, and an *unreliable* one for presence (selection, "look here"
  pings).
- **Signalling:**
  - The invite link carries a room id and a secret.
  - A tiny stateless WebSocket relay forwards the call setup messages, with the
    payload encrypted by the link secret.
  - Alternatively use public Nostr relays the way
    [Trystero](https://github.com/dmotz/trystero) does.
- **NAT:**
  - Google's public STUN.
  - About 15–25% of mobile/CGNAT sessions need TURN
    ([fippo](https://medium.com/@fippo/what-kind-of-turn-server-is-being-used-d67dbfc2ff5d),
    [discuss-webrtc](https://groups.google.com/g/discuss-webrtc/c/5d_EJwM6iJM)).
  - So we need one small VPS running coturn and the relay.
- **State:**
  - **No CRDT library needed.** Each cell field (value, corner marks, centre
    marks, colours) is a last-writer-wins register tagged with
    (Lamport clock, peerId), which is itself a trivial CRDT.
  - Each side keeps its own op log, which also gives undo and replay.
  - On reconnect, send a full snapshot (a few KB).
  - Use Automerge (`automerge-java`, JNI) only if offline merging across many
    devices ever matters. Yjs's Kotlin bindings are dead; Loro has no Kotlin
    bindings.
- **F-Droid:** no FCM/GMS. Invites go through the share sheet. Check the
  dependency tree for `com.google.android.gms`.

**Alternative: self-hosted [LiveKit](https://github.com/livekit/livekit)**
(Apache-2.0). It gives you video and a web SDK cheaply, but media always goes
through the server.

**Rejected:**
- Media over QUIC: draft spec, built for broadcast.
- Iroh plus Opus: you would rebuild echo cancellation and jitter buffering
  yourself; its FFI releases are paused.
- Element Call: needs a homeserver, an SFU and a JWT service.
- Jami: not embeddable.

**Reference app:** [Meshenger](https://github.com/meshenger-app/meshenger-android)
(F-Droid, serverless P2P calls).

## 6. Solve arcs and difficulty

- SudokuPad records replays; the format is undocumented.
- Penpa+ replays with real timing.
- Sudoku Launchpad does move-by-move replay.
- [Pelánek 2011](https://www.fi.muni.cz/~xpelanek/publications/flairs-sudoku.pdf):
  a simulated human-step model correlates 0.95 with human solve times. See also
  the [overview](https://arxiv.org/pdf/1403.7373) and a
  [2025 follow-up](https://arxiv.org/pdf/2507.21137).
- **We found no work on the shape of difficulty within a solve, or on variant
  sudoku specifically.** This is open territory.
- Our op log already records it: placements per minute, how long each "stuck"
  stretch lasts, when each region gets resolved, and which player made which
  breakthrough.
