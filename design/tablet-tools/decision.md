# Tools on tablets and in landscape

**Status: proposed, 2026-12-12. Not decided: the owner picks on the review page.**
Mockup: `design/tablet-tools/tablet-tools.html` (built by `design/tablet-tools/build.py`;
`python3 design/tablet-tools/build.py --table` prints every size below).

Why: from 700 px wide `SolveScreen` puts the board and the tools side by side
and gives the board 58% of the width, whatever that leaves the tools. With six
mode tabs plus the lens and hint, the tabs fall under the 44 px touch size on
portrait tablets and foldables, and below the 56 px a tab needs to show its
name (`ui/tabLabels`) on 1024×768 and the open foldable.

## Today (main, 2026-12-12)

Board = min(height − insets − 72, 0.58 × width); tab = (width − board − 144) / 6.
Assumed Android insets: 24 top, 16 bottom.

| Size | Board | Tab | Names |
|---|---|---|---|
| 844×390 phone, landscape | 278 | 70.3 | under icons |
| 915×412 phone, landscape | 300 | 78.5 | under icons |
| 768×1024 tablet | 445 | **29.8** | none |
| 1024×768 tablet | 593 | 47.8 | none |
| 1024×1366 tablet | 593 | 47.8 | none |
| 1366×1024 tablet | 792 | 71.7 | under icons |
| 884×1104 foldable | 512 | **38.0** | none |
| 1104×884 foldable | 640 | 53.3 | none |

Names need 56 px under the icon, 82 px beside it (“Corner”, about 40 px at
12/600, plus the rule’s 8 px margin and 4 px insets).

## Decisions (recommended picks)

| # | Question | Recommended | Others |
|---|---|---|---|
| 1 | Side by side, how do the tabs get 44 px and their names? | **1A Board yields**: the tools column keeps at least 472 px (six 60 px tabs, lens, hint); the board takes the rest, still capped at 58%. Changes only 1024×768 (593 → 520) and the open foldable (640 → 600) | 1B Tabs wrap to 3×2 when one row would be under 56 px: board kept, tools 52 px taller, a second bar shape. 1C A vertical 72 px tab rail beside the keys: board kept, a tablet-only control, 2 days |
| 2 | Portrait tablets and foldables: stack the tools under the board? | **2A Stack**: side by side only when width ≥ 700 and width ≥ height; portrait uses the phone column with 60 px keys, tools ≤ 720 wide. Board 445 → 650 (768×1024), 512 → 730 (foldable), 593 → 992 (1024×1366); tabs 91–103 px, names beside icons. Rules open from the title, as on phones | 2B Keep side by side: with 1A the board drops to 264 px at 768 wide; with 1B it stays 445 and the tabs wrap |
| 3 | Confirm: tabs keep at least 60 px so names fit? | **Yes**: names show up to text size 1.1×; larger text falls back to icons with 44 px+ tabs (the measured all-or-none rule stays) | No, 46 px: never bites in landscape (today’s tabs there are ≥ 48), so 1024×768 and the open foldable keep icons only |

Answer format: `1A 2A 3:yes`.

## Notes

- The brief mentions a 480 px cap on the mode bar; there is none on main (the
  bar is `flex: 1`). 480 px is the modal sheet width on wide screens.
- Phones in landscape: the docked rules get about 20 px above the tools at
  844×390. Out of scope here; worth its own look.
- The side-by-side test reads the window, so Android split-screen and
  freeform windows follow the same rule.
- No new tokens. Kit change: `.app.theme-light` / `.app.theme-dark` now carry
  `line`, `line-strong`, `raised`, `accent` and `danger` from `theme.ts`.

## For engineering (if 1A 2A 3:yes)

- `SolveScreen`: `side = width >= 700 && width >= height`; board =
  min(height − insets − 72, width × 0.58, width − 32 − 472).
- Portrait (`!side`): the phone path, with the 600 px max width lifted to the
  board, `keyH` 60 on tablets, tools min(board, 720) wide and centred; the
  Rules sheet, title button and onboarding rules tip use `!side` instead of
  `!tablet`.
- `Tools` / `tabLabels` unchanged; they just get wider tabs.
