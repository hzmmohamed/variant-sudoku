# Cellmates

<img src="packages/app/assets/icon.png" width="96" align="right" alt="">

A free/open-source, touch-first variant sudoku app for Android phones and
tablets, built for solving together. Two people share a board, talk over a
voice (or video) call, and see what the other is pointing at. Puzzles come
from SudokuPad and f-puzzles links. Every solve keeps its full log, so you
can replay it and see its arc: where it was hard and where it broke open.

## Install

- **F-Droid (recommended, gets updates):** open
  <https://variantsudoku-rooms-prod-elid2pbayxgr46go.hzmmohamed.workers.dev/fdroid/> on your phone and tap
  "Add the repo to F-Droid", then install Cellmates from F-Droid.
- **APK:** [cellmates.apk](https://github.com/hzmmohamed/variant-sudoku/releases/latest/download/cellmates.apk)
  from the latest release.

Every merge to `main` publishes a new version to both.

## What it does

- **Solving**:
  - SudokuPad-style modes: digit, corner, centre, colour and pen.
  - Drag to select, hold a digit key to select every cell with that digit.
  - Undo and redo.
  - Alternate colouring for chains, with a swap button.
- **Puzzles**:
  - Paste a SudokuPad or f-puzzles link (short ids are fetched from
    SudokuPad), or open those links straight from Android.
  - The library lists puzzles in progress and solved ones.
  - The rules sheet opens itself on a new puzzle.
- **Together**:
  - Invite with a link (or a QR code). Your friend taps it and joins.
  - Edits sync through a small room server.
  - Your partner's selection shows as a dashed outline. Holding a cell pings
    it for both of you, and your partner's new digits flash in their colour.
  - An opt-in peer-to-peer voice call (optional video): joining a room never takes the mic.
- **Solve story**: a progress curve over solving time with stuck stretches and
  break-ins marked, who placed what, and a replay you can scrub.

## Layout

- `packages/core`: the domain, in Effect v4 TypeScript.
  - The puzzle model: drawing + constraints + rules text.
  - Import of f-puzzles and SudokuPad data.
  - The order-independent solve state, where each field is last-writer-wins.
  - Input and undo rules, solve-arc analytics, and the room protocol.
- `packages/app`: the Expo SDK 58 app.
  - The board is one Skia canvas.
  - Calls use react-native-webrtc.
- `packages/server`: the room server (Node + ws). It stores and relays each
  room's events and the call signalling, and serves the invite page.
- `packages/worker`: the same room server on Cloudflare (Worker + Durable
  Objects + TURN), deployed with Alchemy.
- `design/`: mockups and design decisions, round by round.
- `docs/research/`: the landscape and the stack choice.

## Develop

```sh
nix develop          # node 24 + pnpm (or direnv)
pnpm install
pnpm check           # typecheck + tests (core, server, app)
```

Check the app in a browser (the same Skia board, via CanvasKit):

```sh
cd packages/app
pnpm web:setup
EXPO_PUBLIC_ROOM_SERVER=http://127.0.0.1:8787 npx expo export --platform web
# serve dist/ on any static server
```

## Android APK

```sh
nix develop --profile .direnv/mobile-profile .#mobile
cd packages/app
EXPO_PUBLIC_ROOM_SERVER=https://your-room-server.example pnpm android:apk
# → android/app/build/outputs/apk/release/app-release.apk (arm64, debug-signed)
```

`EXPO_PUBLIC_ROOM_SERVER` is only the default. Anyone can change the server
under Settings (⚙ in the library).

## Deploy on Cloudflare (Alchemy)

`packages/worker` deploys everything as **one Worker** with
[Alchemy v2](https://alchemy.run):
- **Rooms:** one SQLite Durable Object per room, with hibernating WebSockets.
- **Invite pages** at `/j/…`, each offering "open in the app" or "join in this
  browser".
- **`/turn`:** short-lived TURN credentials from a Cloudflare Realtime TURN
  key, so calls connect even on strict mobile networks.
- **The web app** as static assets.
- **Our F-Droid repo** at `/fdroid/` (landing page) and `/fdroid/repo`, from
  an R2 bucket that `release.yml` fills.

```sh
cd packages/worker
npx alchemy profile edit --profile default --add Cloudflare   # once: OAuth or API token
pnpm cf:deploy                                                # builds the web app, deploys stage "prod", prints the URL
pnpm cf:destroy                                               # removes the stage
```

Then build the APK against it: `EXPO_PUBLIC_ROOM_SERVER=<printed url> pnpm android:apk`.

To run it locally in workerd without a Cloudflare account:
`pnpm build:web && node scripts-local.mjs` (serves on http://127.0.0.1:8788).

## CI/CD

- `.github/workflows/ci.yml` runs on every push: the Nix dev shell, then
  `pnpm check`. On pull requests it also builds the APK (debug-signed) and
  attaches it as an artifact.
- `.github/workflows/release.yml` runs on every merge to `main`:
  1. Deploys the Cloudflare stack (`alchemy deploy --stage prod`).
  2. Builds an APK signed with the release key, pointing at the deployed URL,
     and checks it isn't debug-signed.
  3. Publishes it as GitHub release `v0.1.N` (`cellmates-0.1.N.apk`, plus
     `cellmates.apk` for a stable download link).
  4. Rebuilds the F-Droid repo (`scripts/fdroid-repo.sh`, app metadata in
     `fdroid/metadata/`) and uploads it with a landing page to the stack's R2
     bucket `cellmates-fdroid`; the Worker serves it at `/fdroid/`. The repo
     index is signed with the same release key.

One-time setup:

```sh
# Cloudflare: an API token (Account scope) with Workers Scripts: Edit, Workers R2 Storage: Edit,
# Secrets Store: Edit (Alchemy keeps its state in a Worker with Secrets Store secrets),
# Calls/Realtime: Edit, Account Settings: Read.
gh secret set CLOUDFLARE_API_TOKEN
gh secret set CLOUDFLARE_ACCOUNT_ID
# Signing key: creates ~/.config/variant-sudoku/release.jks and sets the VS_* secrets.
nix develop .#mobile -c scripts/make-signing-key.sh
# Optional: the room server the APK uses, if it isn't the workers.dev URL.
gh variable set ROOM_SERVER_URL --body https://rooms.example.org
```

## Feedback

The app sends feedback to its room server: `POST /feedback`, one entry per
id, so the optional note updates the rating's entry. On Cloudflare, entries
land in the stack's R2 bucket as `feedback/<date>/<id>.json`. The
self-hosted server writes them to `DATA_DIR/feedback/`.

## Room server (self-hosted)

```sh
cd packages/server
pnpm build                                     # → dist/server.mjs (one file)
PORT=8787 DATA_DIR=./rooms node dist/server.mjs
```

- Both players must reach it, so it needs a public HTTPS address: a VPS
  behind a reverse proxy, or a home box with
  `tailscale funnel --bg --https=10000 http://127.0.0.1:8787`.
- Invite links look like `https://<server>/j/<room>?k=<secret>`.
- The server keeps only a hash of the secret.
- Rooms are saved as JSON files in `DATA_DIR`.
- **Calls**: the call is peer to peer. The self-hosted server hands out public
  STUN only, or anything you set in `ICE_SERVERS` (JSON). The Cloudflare
  deployment adds TURN.

## Notes

- Puzzles belong to their setters. Test fixtures are synthetic; never commit
  real puzzles.
- License: MIT (`LICENSE`), except
  `packages/core/src/import/puzzlezipper.ts`, which is ported from
  SudokuPad's sudokutools and stays under MPL-2.0.
- Android app id: `io.github.hzmmohamed.cellmates`; deep links use
  `cellmates://` (links with the old `variantsudoku://` scheme still open).
- Official F-Droid inclusion: see `fdroid/README.md`.
