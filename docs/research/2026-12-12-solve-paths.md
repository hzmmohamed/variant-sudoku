# Solve paths: prior art and model (2026-12-12)

The idea: after finishing a puzzle, see how your route through it compares
with everyone else's. Not a leaderboard; a map of how the puzzle was played.
It has to work with one to three solves (today) and scale to hundreds.

Mockups: `design/solve-paths/`. Model: `packages/core/src/paths.ts`.

## 1. Prior art

| Where | What it shows | Reusable idea |
|---|---|---|
| Chess opening explorers ([Lichess](https://lichess.org/blog/Vs0xMTAAAD4We4Ey/opening-explorer), [lila-openingexplorer](https://github.com/lichess-org/lila-openingexplorer), Chess.com, [ChessTempo](https://fr.chesstempo.com/user-guide/en/openingExplorer.html)) | From the current position, each next move with how many games played it (and results). Explorers differ on counting the *move* or the *position reached*, which folds in **transpositions** (same position, different move order) | The opening tree with counts on each branch. Transpositions are our core problem too: a sudoku solve is order-independent state, so two solves that fill the same boxes in a different cell order "transpose". Count positions, not move strings |
| Process mining (directly-follows graphs, variant analysis; [DFG baseline](https://link.springer.com/chapter/10.1007/978-3-031-08848-3_2), [edge filtering](https://minerva.usc.gal/bitstreams/f11e4d60-9502-422b-9f0f-5c31963eaace/download), [mutual fingerprints](https://arxiv.org/pdf/1912.10598v2)) | An event log (case, activity, time) becomes a graph of "A then B" with frequencies; rare edges are filtered; whole traces are grouped into **variants** | Exactly our data shape (a solve = a case). Lessons: raw DFGs become spaghetti fast, so abstract the activities first (boxes, not cells) and filter by frequency; group identical traces into variants and show the top few |
| Speedrun splits (LiveSplit) and racing ghosts (Trackmania, Mario Kart) | Your run against a reference run, split by split, ahead/behind | Compare against *one* reference (the most common route, or your partner's) rather than against everybody |
| Asynchronous traces in games (Super Mario Maker death markers, Dark Souls bloodstains, Death Stranding structures) | Other players' traces drawn *on the level itself*, anonymous | Draw others on the grid the player already knows (spatial), anonymous by default |
| Daily word games (NYT Wordle/WordleBot, Connections) | Share grids that show a path without spoilers; aggregate "most players did X" lines | A route as a compact row of glyphs (shareable, spoiler-free: box order says nothing about digits) |
| Strava heatmaps / segments | Aggregate of many people's routes, opt-in, privacy zones | Aggregate-only storage, opt-in, and minimum counts before showing a crowd |
| Sequence sunbursts / Sankey (web navigation paths) | Prefix-tree of sequences with share per prefix | Another drawing of the same prefix tree; poor on a phone at depth > 3 |
| Sudoku specifically | Per-solver fill-order heatmaps exist in some apps; a [DiGRA study](https://dl.digra.org/index.php/dl/article/download/1376/1376/1373) found human solvers' strategies differ from what guides and solvers assume; Pelánek 2011 models human steps (see landscape §6) | **We found no aggregate, cross-solver view of solve order for sudoku.** Sudoku Launchpad replays one solve move by move |

Search note: three small searches on a metered link; nothing heavy fetched.

## 2. The model

**What is a step?** Candidates, from finest to coarsest:

1. A placed digit. Too noisy: two solvers who "did box 5 first" rarely
   fill its cells in the same order, and corrections and digit-first vs
   cell-first habits dominate.
2. A logical deduction (naked single, X-wing, a thermo break). The most
   meaningful, but needs a human-style solver for every variant constraint
   we import, and inferring *which* deduction a person made from a placed
   digit is guesswork. Later, maybe, for classic constraints.
3. **A region settled.** Coarse enough to be stable, fine enough to show
   where someone broke in, and spatial: players think "I started in the
   middle box". Regions come from the puzzle (boxes, or irregular regions
   for jigsaw puzzles).
4. A phase between stuck stretches (from `arc.ts`). Good as a second layer
   ("your first break-in opened boxes 5 and 2"), too few per solve to
   compare on its own.

Chosen: **3, with 4 as an annotation.** Definitions (in `paths.ts`):

- A cell is *settled* when its final digit was written. Corrections count
  once, at the moment the cell was really done.
- *Settle order*: each cell's rank among settled cells, normalised 0..1.
- *Route*: regions ordered by the median settle rank of their cells. The
  median keeps one early stray digit from moving a whole box.
- Routes compare like chess openings: the story is in the first two or
  three regions; the end always converges on the same solution. The
  *opening tree* (`routeTree`) merges shared prefixes and branches where
  solves differ; it is a single chain for one solve.
- *Distance* between routes: Kendall tau (fraction of region pairs ordered
  differently), for "closest to yours".

**Canonicalising.** Cell order is dropped; only per-region medians survive.
Transpositions within a region vanish by construction. Ties (two boxes
finished together) are broken by region index; worth revisiting with real
data (a "together" step may read better).

**Rooms.** A room's board is shared, so a room solve is one route, not one
per player. Who placed what already lives in the solve story.

## 3. What the server stores

Opt-in, per finished solve or room, per puzzle (keyed by the puzzle's
content hash, never its source link):

```
{ v: 1, route: [4, 1, 7, ...], ranks: [255, 12, ...] }   // PathSummary
```

- `route`: region ids in order (9 small ints).
- `ranks`: per cell, settle rank quantised to 0..254 (255 = given/empty),
  81 bytes. Enough for an aggregate fill-order map.
- **Not stored:** actors, names, timestamps, durations, marks, colours, pen,
  device, room id. The summary contains no digits, so it is not a spoiler.

The aggregate per puzzle is a prefix tree of routes with counts plus summed
ranks per cell; individual summaries can be dropped once folded in, but
keeping them (they are tiny and anonymous) lets us change the abstraction
later. With few solves the app shows others as "another solver", never by
name, except your own room's players. A crowd statistic ("most solvers")
appears only from 5 solves; below that each route is shown on its own.
