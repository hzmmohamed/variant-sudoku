# Colour palettes: decisions (2026-12-12)

**Request:** the owner asked directly (UI hill-climb session, 2026-12-12) for
multiple colour palettes the solver can choose, each with a light and a dark
variant. That request is the decision; no mockup round was held. The picker
layout below follows the hill-climb scorecard (round 1, fix 2).

| # | Decision | Pick |
|---|---|---|
| 1 | Which palettes | **Paper** (`paper`, the default, today's colours), **Slate** (`slate`, cool grey-blue), **Sage** (`sage`, soft green), **Dusk** (`dusk`, muted violet), **High contrast** (`contrast`, black/white, for low vision and bright sun) |
| 2 | Light and dark | Every palette has both. Settings → Appearance: **System / Light / Dark** (`settings.appearance`, default System) |
| 3 | Where the choice lives | `settings.palette` (string id, default `paper`), applied live, saved with the other settings |
| 4 | Picker | Settings, an "Appearance" group under "Your name": the System/Light/Dark segmented control, then one tile per palette in a row. Each tile is a tiny 3×3 board drawn in that palette for the scheme on screen (paper, grid, a given 5, your 3 in a selected cell), the name under it. Chosen: ink ring and a check badge. A radio group ("Colour palette"), each tile "Slate palette" etc. |

**What a palette sets.** UI tokens per palette and scheme: `bg`, `surface`,
`surface2`, `lineStrong`, `ink`, `ink2`, `ink3`, `gridThin`, `accent`,
`select`, `selectEdge`, `danger`, `partner`, `sameDigit`, `hint`. The rest
follow: `line` = 35 % of the way from `surface2` to `lineStrong`; ink draws
the thick grid, givens and cages; the accent is "me" (your digits, marks,
pen and links); `danger` marks conflicts. The scrim is ink at 32 % (light) or
black at 62 % (dark). Solver colours 1–9 keep SudokuPad's index meaning and
are shared by every palette (one light set, one dark set).

**New roles** (all palettes, Paper included): `accent` for links and text
actions (no longer the `me` token), `danger` for errors and destructive
actions (no longer the partner's terracotta), `lineStrong` for boundaries
that identify a control (inputs, switch tracks: 3:1).

**Partner colour** stays terracotta in every palette, so the other player
reads the same everywhere and never shares a hue with the accent. In Slate,
Sage and Dusk light it is a step darker (`#A64826`) to keep 4.5:1 on their
cooler `surface2`.

**Contrast:** `packages/core/test/contrast.test.ts` runs the board matrix and
the UI matrix on every palette in both schemes, and checks that
`design/_kit/kit.css` mirrors `theme.ts` (regenerate with
`node scripts/kit-tokens.mjs`).

**Kit:** `kit.css` gains `--line-strong`, `--accent`, `--danger`, `--hint`
and a `.app[data-palette="<id>"]` block per palette and scheme.

## Revision (hill-climb round 2)

The light palettes were within 5 RGB units of each other and every board
looked the same. Now each palette owns its page and its **selection**:

| | light bg / surface2 | selection / edge (light) | selection / edge (dark) |
|---|---|---|---|
| Paper | #F6F4EF / #EEEBE4 | yellow #F3CF55 / #A87A00 | #8A7420 / #C9A93A |
| Slate | #E9EEF5 / #DCE3EE | blue #9EC3F0 / #3A6CB5 | #2E5383 / #7FAAE8 |
| Sage | #E9F0E6 / #DAE5D5 | green #B9DDA0 / #4E7F2E | #3F6A2E / #9CCB7A |
| Dusk | #F1EAF3 / #E4D9E9 | mauve #E7B8E0 / #9A4D8E | #6A3A64 / #D69ACB |
| Contrast | #F2F2F2 / #E4E4E4 | cyan #5CD0F0 / #006A85 | #00546B / #6FDCFA |

Contrast's same-digit fill is warm (light #F0C860, dark #9A7A3A, both at
0.35) so it is never a second cyan selection: the two fills are ≥ 9 apart
(OKLab x 100) in both schemes (hill-climb round 6).

ink2 / ink3 / lineStrong are a step darker in Slate, Sage and Dusk light to
keep AA on the deeper `surface2`; Dusk light's partner is `#9E4323`.

**Solver colours** are harmonised for paper and ink instead of SudokuPad's
cold set (same index meaning), tuned so the closest pair stays at least 6
apart (OKLab x 100) under protan, deutan and tritan simulation on every
surface: light `#E3E1DC #DF967C #F2CF6B #A9E8A6 #8DC7E9 #AE9FD4 #CBA1AD
#AFCBBD #CDC08B`, dark `#6A6F60 #75482D #79620E #6E865B #087BA6 #624297
#91437D #305F54 #9B7C1E`.

**Layers:** new token `raised` (sheets): the surface in light, halfway from
surface to surface2 in dark, so dark sheets lift off the page. Checked as a
text ground in the UI matrix; mirrored as `--raised`.

**Picker:** 80 px tiles: a 2x2 corner of the palette's board on top, its
page colour with three dots (you, partner, selection) below; names 13/600.
