# Puzzle flow: decisions (round 2, 2026-12-06)

Page: `design/puzzle-flow/puzzle-flow.html` (built by `build.py` from `page.html`).
The owner picked all three recommendations.

| # | Decision | Pick | Rejected |
|---|---|---|---|
| 5 | Where the rules live on a phone | **5A Rules sheet**: a Rules button in the top bar opens the rules over the tool area, and the sheet opens by itself the first time you open a puzzle. On tablets the rules sit permanently in the right column above the tools | 5B Rules strip: costs 44 px, and real rules never fit in two lines |
| 6 | How puzzles get into the app | **6A Library**: the app opens on a list of in-progress and solved puzzles with a paste box at the top. A pasted link shows a preview (title, setter) before you open it. Puzzles stay on the device, keeping the original link and the setter. Sharing a link to the app opens it directly | 6B Straight to board: no home for past puzzles, replays or difficulty arcs |
| 7 | Inviting a friend | **7A Invite link**: share a link from the board; your friend taps it, sees a Join screen (with mic / muted), and the call pill appears for both. The link carries the room and a secret, and the puzzle travels with it. A QR code is offered for when you're side by side | 7B Room code: codes get mistyped, and it needs a code-to-room service |

**Open:**
- Android share target. Needs a share-intent module and a dev build.
- The domain for invite links, and the download page for friends who don't
  have the app.
