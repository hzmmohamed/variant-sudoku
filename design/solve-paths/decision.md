# Solve paths: decisions (round 1, 2026-12-12)

Picked by the owner: `1A 2A 3A 4:yes`.

| # | Decision | Pick | Rejected |
|---|---|---|---|
| 1 | How to draw your route against others' | **1A Opening tree**: like a chess opening explorer. The first three boxes of every shared route as a tree; each node a mini 3x3 grid (step's box solid, earlier boxes tinted), edge width by solve count, your route in your colour with a thick ring. Headline sentence above ("You broke in at the centre box, like 26 of 40 solvers"), your whole route as a strip of mini grids below | 1B Fill-order map: averaging blurs two popular starts into neither. 1C Route list: hides where groups split and grows long |
| 2 | Where routes appear | **2A** A "Your solve / Routes" tab at the top of the solve story screen | 2B Section under the curve: the replay scrolls away, long scroll |
| 3 | Consent | **3A** A sheet at the finish: "Add your route to the map?", showing the route strip, an "Always add my routes" switch, "Add route and see the map" / "Not now". "Not now" still shows others' routes; yours can be added later from the Routes tab | 3B A setting off by default: almost nobody turns it on |
| 4 | Rooms | **Yes**: a room's solve is one route. Anyone in the room can add it, once; it carries no names | One per player: half-routes |

## Behaviour to keep from the page

- Works from one solve: a single chain plus "You're the first to share a route for this puzzle".
- Others are always anonymous ("another solver"); "most solvers" lines only from 5 solves.
- Over about 6 branches at a step, thin branches fold into "+N other starts".
- Tapping a node of your route jumps the replay to when that box was finished.

## Model and storage

`packages/core/src/paths.ts`: a step is a region settled (median settle rank of its
cells); `pathSummary` is what the server keeps (box order + quantised per-cell rank;
no actors, times, digits). Write-up: `docs/research/2026-12-12-solve-paths.md`.

## Open questions

- Puzzle identity for the aggregate: a content hash of the puzzle (none exists in core yet).
- Ties (two boxes finished together) are broken by box number; revisit with real data.
- Stuck stretches and break-ins from the solve story could annotate tree edges later.

## Tokens

None new.

## Implemented (2026-12-12)

- Core `paths.ts`: `puzzleKey` (content hash, no source link), `routeKey` (room id or
  device, hashed with the puzzle), `aggregatePaths`, `foldBranches`, `routeHeadline`,
  `regionName`, `regionDoneAt`.
- Server: `GET/POST /paths/<puzzle key>` (`packages/server/src/paths.ts`), one JSON
  file per puzzle under `DATA_DIR/paths`; posting the same key replaces the route.
- App: `paths/` (RoutesView, RouteGlyph, RouteSheet, routes.ts). Routes tab on the
  story screen; the sheet when the Solved panel appears; Settings "Add my routes to
  puzzle maps". A failed add says so and can be retried from the Routes tab.
- Differs from the page: the per-step mini grids draw the puzzle's own regions (so
  jigsaw puzzles work); box names are positional ("the centre box") for classic grids.
- Not built: "Sara added your route" in rooms (the shared key keeps it to one route
  anyway).
