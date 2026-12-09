#!/usr/bin/env python3
"""Build design/share/share.html: the Share sheet review page.

    python3 design/share/build.py

Starts from the ui-mockups skill template (review chrome + script), pastes
design/_kit/kit.css into the kit block, fills page.html's {{frame}} slots
with phone frames, and draws boards with design/solve/build.py's board().
Stdlib only.
"""
import importlib.util
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
KIT = (HERE.parent / "_kit" / "kit.css").read_text()
TEMPLATE = pathlib.Path.home() / ".claude/skills/ui-mockups/template.html"

spec = importlib.util.spec_from_file_location("solve_build", HERE.parent / "solve" / "build.py")
solve = importlib.util.module_from_spec(spec)
spec.loader.exec_module(solve)

PROGRESS = dict(colours={(4, 4): "c4", (4, 5): "c4", (3, 3): "c2"}, entered={(0, 0): "4", (2, 0): "6", (8, 8): "8"})


def board(fresh=False, **kw):
    """The demo board, scaled; fresh = givens only."""
    if not fresh:
        return solve.board(**{**PROGRESS, **kw})
    saved = solve.BASE_ENTERED, solve.BASE_CORNER, solve.BASE_CENTRE
    solve.BASE_ENTERED, solve.BASE_CORNER, solve.BASE_CENTRE = {}, {}, {}
    try:
        return solve.board(**kw)
    finally:
        solve.BASE_ENTERED, solve.BASE_CORNER, solve.BASE_CENTRE = saved


def scaled(svg, px):
    """Board drawn at 373 px, shown at px."""
    k = px / 373
    return f'<div style="width:{px}px;height:{px}px;overflow:hidden"><div style="transform:scale({k:.4f});transform-origin:0 0;width:373px">{svg}</div></div>'


# --- icons (stroke = currentColor) -------------------------------------------
def icon(d, label=None):
    aria = f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"'
    return f'<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" {aria}>{d}</svg>'


I_IMAGE = '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/>'
I_LINK = '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'
I_GRID = '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/>'
I_PEN = '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M7 15l3-3 2 2 5-6"/>'
I_FILE = '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 11v6M9 14l3 3 3-3"/>'
I_QR = '<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/>'
I_PEOPLE = '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c3 0 5.5 2 5.5 5"/>'
I_CHEV = '<path d="M9 6l6 6-6 6"/>'


# --- frame pieces ------------------------------------------------------------
def frame(body, h=844, under="solve"):
    """A phone with the solve screen (or library) dimmed under a sheet."""
    bg = (solve.abs_(0, 24, 390, solve.topbar()) + solve.abs_(8, 96, 374, board())) if under == "solve" else library_bg()
    return f'<div class="rv-frame" data-w="390" data-h="{h}" KEY><div class="app" style="background:var(--bg)">{bg}<div class="scrim"></div>{body}</div></div>'


def library_bg():
    rows = "".join(
        f'<div class="row"><div class="thumb"></div><div class="meta"><b>{t}</b><small>{s}</small></div></div>'
        for t, s in (("Thermal Drift", "Ines Moreau · 38 of 81 · 23:10"), ("Quiet Arrows", "Tomás Ek · 12 of 81"), ("Little Killer Garden", "A. Setter · solved"))
    )
    return solve.abs_(16, 40, 358, f'<p class="h1">Puzzles</p><div style="height:12px"></div>{rows}')


def sheet(inner, top=68, footer=""):
    foot = f'<div style="position:absolute;left:16px;right:16px;bottom:20px;display:grid;gap:8px">{footer}</div>' if footer else ""
    return solve.abs_(0, top, 390, f'<div class="sheet" style="height:{844 - top}px;position:relative;border-bottom:0"><div class="grabber"></div>{inner}{foot}</div>')


def head(title="Share"):
    return f'<div class="sheet-head"><b>{title}</b><span>Done</span></div>'


def card(w, fresh=False, marks=True, line=None):
    h = round(w * 5 / 4)
    bw = round(w * 0.78)
    sub = line or ("Fresh puzzle · thermo, whispers, killer" if fresh else "38 of 81 in 23:10")
    return f'''<div class="card-prev" style="width:{w}px;height:{h}px;margin:0 auto;padding:{round(w * .06)}px;display:flex;flex-direction:column;align-items:center">
<b style="font-size:{round(w * .058)}px;align-self:flex-start">Thermal Drift</b>
<small style="font-size:{round(w * .04)}px;color:var(--ink-2);align-self:flex-start;margin-bottom:{round(w * .04)}px">by Ines Moreau</small>
{scaled(board(fresh=fresh) if (fresh or marks) else board(fresh=True), bw)}
<small style="font-size:{round(w * .042)}px;color:var(--ink-2);margin-top:auto;align-self:flex-start">{sub}</small></div>'''


def toggle(label, on=True):
    return f'<div class="lrow"><span class="lbl">{label}</span><span class="switch{" on" if on else ""}" role="switch" aria-checked="{"true" if on else "false"}" aria-label="{label}"></span></div>'


def lrow(ico, label, sub=None, right=I_CHEV, diff=False):
    s = f"<small>{sub}</small>" if sub else ""
    cls = " rv-diff" if diff else ""
    return f'<div class="lrow{cls}">{icon(ico)}<span class="lbl">{label}{s}</span>{icon(right) if right else ""}</div>'


def btn(label, kind="", ico=None, extra=""):
    return f'<div class="btn-lg {kind}" style="{extra}">{icon(ico) if ico else ""}{label}</div>'


def seg(items, on, diff=False):
    return f'<div class="modebar{" rv-diff" if diff else ""}">' + "".join(f'<span class="{"on" if i == on else ""}">{i}</span>' for i in items) + "</div>"


LINK = "rooms.cellmates.app/s#1N4IgzgpgTgxglgN…"
ORIGIN = "sudokupad.app/inesmoreau/thermal-drift"

# --- Now ---------------------------------------------------------------------
now = frame(sheet(
    head() + '<div style="height:6px"></div>' + card(328) + '<div style="height:8px"></div>'
    + toggle("Show my pencil marks") + toggle("Show colours and pen lines") + toggle("Show the time"),
    footer=btn("Share image") + btn("Copy puzzle link", "text")))

# --- 1A Tabs: Image / Link / File ---------------------------------------------
tabs = lambda on: seg(("Image", "Link", "File"), on, diff=True)
v1a_image = frame(sheet(
    head() + tabs("Image") + '<div style="height:12px"></div>' + card(280) + '<div style="height:6px"></div>'
    + toggle("Show my pencil marks") + toggle("Show colours and pen lines") + toggle("Show the time"),
    footer=btn("Share image")))
v1a_link = frame(sheet(
    head() + tabs("Link") + '<div style="height:16px"></div>'
    + '<div class="lrow"><span class="lbl">Just the puzzle<small>The setter’s link: opens fresh, in Cellmates or SudokuPad</small></span><span class="switch" role="radio" aria-checked="false" aria-label="Just the puzzle" style="border-radius:50%;width:20px"></span></div>'
    + '<div class="lrow"><span class="lbl">With my progress<small>Their own copy of your board: digits, marks, colours, pen</small></span><span class="switch on" role="radio" aria-checked="true" aria-label="With my progress" style="border-radius:50%;width:20px"></span></div>'
    + f'<div style="height:16px"></div><div class="input filled" style="font-size:14px;overflow:hidden;white-space:nowrap">{LINK}</div>'
    + '<p style="color:var(--ink-2);font-size:13px;margin:8px 0 0">Not live: their changes don’t come back to you. To solve together, invite them.</p>',
    footer=btn("Send link", ico=I_LINK) + btn("Copy link", "text")))
v1a_file = frame(sheet(
    head() + tabs("File") + '<div style="height:16px"></div>'
    + '<div class="lrow">' + icon(I_FILE) + '<span class="lbl">Thermal Drift.cellmates.json<small>Puzzle and board · 6 KB · opens offline</small></span></div>'
    + '<p style="color:var(--ink-2);font-size:13px;margin:10px 0 0">Move your progress to another phone, or keep a copy. Open it in Cellmates with “Add puzzle → Open a file”.</p>',
    footer=btn("Save to Files", ico=I_FILE) + btn("Send file…", "secondary")))

# --- 1B One list -------------------------------------------------------------
v1b = frame(sheet(
    head() + '<div style="height:6px"></div>' + card(208) + '<div style="height:8px"></div>'
    + lrow(I_IMAGE, "Share a picture", "Your board as an image · options")
    + lrow(I_GRID, "Send the puzzle", "The setter’s link: opens fresh", diff=True)
    + lrow(I_PEN, "Send it with my progress", "Their own copy: 38 of 81, marks, colours, pen", diff=True)
    + lrow(I_FILE, "Save as a file", "Move your board to another device", diff=True)
    + lrow(I_QR, "Show a QR code", "For a phone beside you", diff=True)
    + lrow(I_PEOPLE, "Solve together instead", "Live, with a call: send an invite")))

# --- 1C What they get, then how ---------------------------------------------
what = lambda on: seg(("Just the puzzle", "With my progress"), on, diff=True)
outputs = '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">' + btn("Picture", "secondary", I_IMAGE, "padding:0 6px") + btn("File", "secondary", I_FILE, "padding:0 6px") + btn("QR", "secondary", I_QR, "padding:0 6px") + "</div>"
v1c_progress = frame(sheet(
    head() + what("With my progress") + '<div style="height:12px"></div>' + card(250)
    + '<p style="color:var(--ink-2);font-size:13px;margin:10px 0 0">They get their own copy: your digits, marks, colours and pen lines. Not live; to solve together, invite them.</p>'
    + lrow(I_IMAGE, "Picture options", "Marks on · colours on · time on"),
    footer=btn("Send link", ico=I_LINK) + outputs))
v1c_fresh = frame(sheet(
    head() + what("Just the puzzle") + '<div style="height:12px"></div>' + card(250, fresh=True)
    + f'<p style="color:var(--ink-2);font-size:13px;margin:10px 0 0">Sends the setter’s own link ({ORIGIN}). It opens in Cellmates, or in SudokuPad for anyone without the app.</p>'
    + lrow(I_IMAGE, "Picture options", "Time off"),
    footer=btn("Send link", ico=I_LINK) + outputs))
v1c_long = frame(sheet(
    head() + what("With my progress") + '<div style="height:12px"></div>' + card(250)
    + '<p style="color:var(--ink-2);font-size:13px;margin:10px 0 0">They get their own copy: your digits, marks, colours and pen lines. Not live; to solve together, invite them.</p>'
    + lrow(I_IMAGE, "Picture options", "Marks on · colours on · time on"),
    footer=btn("Making a short link…", ico=I_LINK, extra="opacity:.6") + outputs)
    + solve.abs_(16, 640, 358, '<div class="toast rv-diff" style="border-radius:10px;padding:10px 12px;font-weight:500;display:block">This board makes a long link that some chat apps cut. Shortening it through your room server.</div>'))

# --- 2 Receiving a board for a puzzle you have ------------------------------
def receive(inner, footer):
    return frame(sheet(inner, top=330, footer=footer), under="library")


THEIRS = dict(entered={(0, 0): "4", (2, 0): "6", (8, 8): "8", (0, 1): "8", (0, 2): "1", (1, 2): "2", (3, 0): "5", (4, 1): "7", (6, 4): "3", (7, 4): "9", (2, 4): "5"},
              colours={(4, 4): "c5", (4, 5): "c5", (5, 5): "c5", (6, 6): "c3"})
mini = lambda theirs, who, sub: f'''<div style="flex:1;text-align:left"><div class="card-prev" style="padding:6px;display:inline-block">{scaled(board(**THEIRS) if theirs else board(), 150)}</div>
<b style="display:block;font-size:14px;margin-top:6px">{who}</b><small style="color:var(--ink-2);font-size:13px">{sub}</small></div>'''
v2a = receive(
    head("You already have Thermal Drift").replace("<span>Done</span>", "")
    + '<div style="display:flex;gap:12px;margin-top:6px" class="rv-diff">' + mini(False, "Yours", "38 of 81 · 23:10") + mini(True, "From Sara’s link", "52 of 81 · 41:07") + "</div>",
    btn("Open as a new copy") + btn("Replace mine", "secondary"))
v2a_arm = receive(
    head("You already have Thermal Drift").replace("<span>Done</span>", "")
    + '<div style="display:flex;gap:12px;margin-top:6px">' + mini(False, "Yours", "38 of 81 · 23:10") + mini(True, "From Sara’s link", "52 of 81 · 41:07") + "</div>",
    btn("Open as a new copy") + '<div class="btn-lg secondary rv-diff" style="color:var(--partner)">Tap again: your board is replaced</div>')
v2b = receive(
    head("You already have this puzzle").replace("<span>Done</span>", "")
    + '<p class="rv-diff" style="margin:4px 0 0;font-size:15px">Thermal Drift, 38 of 81 on your phone. The link holds a board with 52 of 81. Open it as a new copy, or replace yours?</p>',
    btn("Open as a new copy") + btn("Replace mine", "secondary"))

frames = dict(now=now, v1a_image=v1a_image, v1a_link=v1a_link, v1a_file=v1a_file, v1b=v1b,
              v1c_progress=v1c_progress, v1c_fresh=v1c_fresh, v1c_long=v1c_long, v2a=v2a, v2a_arm=v2a_arm, v2b=v2b)

CROPS = {"1": "0,68,390,776", "2": "0,330,390,514"}


def main():
    page = (HERE / "page.html").read_text()
    for name, html in frames.items():
        crop = CROPS["2" if name.startswith("v2") else "1"]
        page = page.replace("{{%s:key}}" % name, html.replace(" KEY", f' data-key data-crop="{crop}"'))
        page = page.replace("{{%s}}" % name, html.replace(" KEY", ""))
    tpl = TEMPLATE.read_text()
    head_ = tpl[: tpl.index("<body>")]
    head_ = re.sub(r"<title>.*?</title>", "<title>Share sheet — design review, round 1</title>", head_)
    head_ = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), head_)
    script = tpl[tpl.index("<script>"):]
    (HERE / "share.html").write_text(head_ + "<body>\n" + page + "\n" + script)
    print("wrote", HERE / "share.html")


if __name__ == "__main__":
    main()
