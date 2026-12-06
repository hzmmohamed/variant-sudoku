# Name and icon: decided (2026-12-06)

Picks: **1A 2A 3C** (all three recommendations). Review page: `branding.html`.

1. **Name: Cellmates (1A).** The people who share the cells. Says the one
   thing other sudoku apps don't (solving together) and turned up no other
   app in a store search. "Sudoku" goes in the store subtitle and the share
   card footer ("Cellmates · variant sudoku together").
   - Not 1B Pencilmark: reads as a solo notes app; also a file-format name.
   - Not 1C Ninefold: says nothing about two people.
   - Not 1D Duet: dozens of apps share it; unfindable.
2. **Icon mark: Two marks (2A).** A 3×3 box: your selection (top-left cell,
   a pencilled blue 4), a given 7, your partner's dashed clay outline
   (bottom-right). The dashes blur below 32 px; the grid still reads.
   - Not 2B Pencil cell: marks vanish at launcher size.
   - Not 2C Thermo: says "variant" but not "together".
3. **Icon ground: selection yellow (3C).** Found at a glance on a home
   screen; yellow already means "selected" in the app. Inside the icon the
   selected cell turns paper-white.
   - Not 3A Paper: lost among white icons.
   - Not 3B Ink: disappears on dark wallpapers.

## Built

- `packages/app/scripts/make-icons.py` renders every icon from one drawing
  (adaptive foreground/background/monochrome, icon.png, splash-icon.png,
  favicon) with resvg and Inter.
- The name in app.json, permission strings, the join page, invite message,
  settings footer, share sheet and card, release titles and APK file name,
  README, AGENTS.md, flake description.

## Kept as is

- Package id `dev.variantsudoku.app` and URL scheme `variantsudoku`:
  renaming the package makes Android treat it as a different app (no update
  path from installed builds). Rename both before the first public release
  if wanted.
- The repo name and the Cloudflare worker names.
- The signing certificate's CN ("Variant Sudoku"): baked into the key.

## Tokens to add to the app

None for the UI. The brand colours are the light theme's own values, fixed
(`--brand-*` in design/_kit/kit.css).
