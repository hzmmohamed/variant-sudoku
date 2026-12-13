#!/usr/bin/env python3
"""Build design/multi-select/multi-select.html: selecting cells that aren't
connected (round 1).

    python3 design/multi-select/build.py

Starts from the ui-mockups skill template, pastes design/_kit/kit.css into the
kit block, and takes the page text from page.html. Boards come from
design/solve/build.py's `board()`, tab icons from design/hints. Phone sizes
follow packages/app/src/ui/solveLayout.ts on main (2026-12-13):

    390×844: board 374 at y 92, tools at y 502 (mode bar 56, keys 80), gap under the board 36
    360×640: board 318 at y 72, tools at y 398 (mode bar 52, keys 48), gap 8; the lens is in ⋯

Stdlib only.
"""
import importlib.util
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
KIT = (HERE.parent / "_kit" / "kit.css").read_text()
TEMPLATE = pathlib.Path.home() / ".claude/skills/ui-mockups/template.html"


def load(name):
    spec = importlib.util.spec_from_file_location(name, HERE.parent / name / "build.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


solve = load("solve")
hints = load("hints")
svg, SQ, TXT = hints.svg, hints.SQ, hints.TXT
ICONS = dict(hints.ICONS)
ICONS["Letters"] = svg(SQ + f'<text x="10" y="10.5" font-size="11" font-weight="600" {TXT}>A</text>')
# NEW icon: a dashed cell behind, a plus in front: "add to selection"
ICONS["Add"] = svg('<rect x="2.5" y="2.5" width="10" height="10" rx="2" stroke-dasharray="2.2 1.6"/>'
                   '<path d="M14 9.5v8M10 13.5h8" stroke-width="1.8" stroke-linecap="round"/>')
MODES = ("Digit", "Letters", "Corner", "Centre", "Colour", "Pen")
GAP, MODE_GAP, AID_W = 6, 10, 44

# phone geometry (see the docstring)
P390 = dict(W=390, H=844, cell=41, by=92, ty=502, mode_h=56, key_h=80, lens=True)
P360 = dict(W=360, H=640, cell=35, by=72, ty=398, mode_h=52, key_h=48, lens=False)

# a scattered selection: six cells in six boxes
SCATTER = [(0, 3), (2, 7), (4, 1), (4, 6), (6, 4), (8, 8)]
FOURS = {(7, 3): "4"}  # with the given 4 at r2c8 and the entered 4 at r6c2
FOUR_CELLS = [(1, 7), (5, 1), (7, 3)]


def abs_(x, y, w, inner, h=None, extra=""):
    hh = f"height:{h}px;" if h is not None else ""
    return f'<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;{hh}{extra}">{inner}</div>'


def icon(name, size):
    return ICONS[name].replace('width="20" height="20"', f'width="{size}" height="{size}"', 1)


# --- tools ------------------------------------------------------------------------
def tab(name, on):
    col = "var(--ink)" if on else "var(--ink-2)"
    pill = "background:var(--surface);border:1.5px solid var(--ink-2);border-radius:var(--radius-sm);" if on else ""
    return (f'<span role="tab" aria-selected="{str(on).lower()}" aria-label="{name}" style="flex:1;min-width:0;display:flex;'
            f'align-items:center;justify-content:center;color:{col};{pill}">{icon(name, 22)}</span>')


def modebar(h, active="Centre"):
    return (f'<div role="tablist" aria-label="Tools" style="flex:1;min-width:0;height:{h}px;box-sizing:border-box;padding:4px;'
            f'display:flex;background:var(--surface-2);border-radius:var(--radius)">{"".join(tab(m, m == active) for m in MODES)}</div>')


AID = {"lens": ("Pairs", "Highlight pairs and triples", "switch"), "hint": ("Hint", "Hint", "button"),
       "add": ("Add", "Add to selection", "switch")}


def aids(keys, h, on=(), diff=()):
    segs = []
    for i, k in enumerate(keys):
        ic, label, role = AID[k]
        is_on = k in on
        st = "background:var(--ink);color:var(--bg);" if is_on else "color:var(--ink);"
        border = "" if i == 0 else "border-left:1px solid var(--line);"
        d = ' class="rv-diff"' if k in diff else ""
        state = f' aria-checked="{str(is_on).lower()}"' if role == "switch" else ""
        segs.append(f'<span{d} role="{role}" aria-label="{label}"{state} style="width:{AID_W}px;display:grid;place-items:center;'
                    f'{border}{st}">{icon(ic, 24)}</span>')
    return (f'<div style="flex:none;display:flex;height:{h}px;border:1px solid var(--line-strong);border-radius:var(--radius);'
            f'background:var(--surface);overflow:hidden">{"".join(segs)}</div>')


FN = [("↶", "Undo"), ("↷", "Redo"), ("⌫", "Delete")]


def pad(key_h):
    keys = []
    for r in range(3):
        for i in range(3):
            d = str(r * 3 + i + 1)
            keys.append(f'<div class="key" role="button" aria-label="Centre mark {d}" style="font-size:{min(28, round(key_h * .45))}px">{d}</div>')
        keys.append(f'<div class="key fn" role="button" aria-label="{FN[r][1]}">{FN[r][0]}</div>')
    return (f'<div class="pad" style="grid-template-columns:repeat(4,1fr);grid-auto-rows:{key_h}px;gap:{GAP}px">'
            f'{"".join(keys)}</div>')


def tools(p, aid_keys=None, on=(), diff=()):
    if aid_keys is None:
        aid_keys = ["lens", "hint"] if p["lens"] else ["hint"]
    row = f'<div style="display:flex;gap:{GAP}px">{modebar(p["mode_h"])}{aids(aid_keys, p["mode_h"], on, diff)}</div>'
    return row + f'<div style="height:{MODE_GAP}px"></div>' + pad(p["key_h"])


# --- the screen ---------------------------------------------------------------------
def topbar(compact=False):
    invite = ('<span class="icon-btn" role="button" aria-label="Invite a friend">＋</span>' if compact else
              '<span class="chip" role="button" aria-label="Invite a friend" style="color:var(--ink)">Invite</span>')
    return (f'<div class="topbar" style="height:48px;padding:0 4px"><span class="icon-btn" role="button" aria-label="Back to puzzles">‹</span>'
            '<div class="title" role="button" aria-label="Thermal Drift. Rules"><b>Thermal Drift</b>'
            '<small><span style="color:var(--me);font-weight:600">Rules ›</span> · by Ines Moreau</small></div>'
            f'{invite}<span class="chip" role="button" aria-label="Pause" style="color:var(--ink)">12:41</span>'
            '<span class="icon-btn" role="button" aria-label="More">⋯</span></div>')


def cell_xy(p, rc, bx):
    c = p["cell"]
    return bx + 2 + rc[1] * c + c / 2, p["by"] + 2 + rc[0] * c + c / 2


def touch(p, rc, bx, hold=False):
    """A fingertip on a cell (mockup annotation drawn from tokens)."""
    x, y = cell_xy(p, rc, bx)
    r = 20 if not hold else 24
    ring = (f'<circle cx="{r}" cy="{r}" r="{r - 2}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="4 3"/>'
            if hold else "")
    return (f'<svg aria-hidden="true" width="{2 * r}" height="{2 * r}" style="position:absolute;left:{x - r:.0f}px;top:{y - r:.0f}px">'
            f'<circle cx="{r}" cy="{r}" r="{r - 6}" fill="color-mix(in srgb, var(--ink) 22%, transparent)" stroke="var(--ink)" stroke-width="1.5"/>{ring}</svg>')


def back_edge(p):
    """Android's back-gesture arrow at the left edge."""
    y = p["H"] // 2 - 28
    return (f'<div aria-hidden="true" style="position:absolute;left:0;top:{y}px;width:34px;height:56px;border-radius:0 28px 28px 0;'
            'background:var(--ink);color:var(--bg);display:grid;place-items:center;font:600 22px var(--font-ui)">‹</div>')


def frame(p, *, select=(), partner=(), board_kw=None, tool=None, over="", dark=False, key=False, crop=None,
          diff_board=False, board_shift=0, board_cell=None):
    W, H = p["W"], p["H"]
    cell = board_cell or p["cell"]
    q = dict(p, cell=cell)
    b = solve.board(size=cell, select=select, partner_select=partner, **(board_kw or {}))
    bw = cell * 9 + 4
    bx = (W - bw) // 2
    d = ' class="rv-diff"' if diff_board else ""
    body = abs_(0, 0, W, f'<div style="height:24px;padding:4px 16px;font:500 12px var(--font-ui);color:var(--ink-2)">9:41</div>')
    body += abs_(4, 24, W - 8, topbar(compact=W < 380))
    body += abs_(bx, p["by"] + board_shift, bw, f'<div{d}>{b}</div>')
    body += abs_(12, p["ty"], W - 24, tool if tool is not None else tools(p))
    body += over(q, bx) if callable(over) else over
    k = " data-key" if key else ""
    c = f' data-crop="{crop}"' if crop else ""
    theme = "theme-dark" if dark else "theme-light"
    return (f'<div class="rv-frame" style="max-width:{W}px" data-w="{W}" data-h="{H}"{k}{c}>'
            f'<div class="app {theme}" style="background:var(--bg)">{body}</div></div>')


def crop(p):
    return f'0,{p["by"] - 8},{p["W"]},{p["ty"] + p["mode_h"] + 8 - p["by"] + 8}'


def caption(p, text, diff=True, y=None):
    """A short line in the gap above the tools (where the mode name and messages float)."""
    d = " rv-diff" if diff else ""
    yy = y if y is not None else p["ty"] - 30
    return abs_(0, yy, p["W"], f'<div style="text-align:center"><span class="toast{d}">{text}</span></div>')


# --- the variants -----------------------------------------------------------------
P = P390
CR = crop(P)
ADD = ["add", "hint"]  # 6A on phones: Add takes the lens's segment


def states(view_id, title, idea, decision, frames):
    """frames: [(state id, button label, html)]; adds a dark copy of each light frame."""
    btns = "".join(f'<button data-state="{sid}">{lab}</button>' for sid, lab, _ in frames)
    body = "".join(f'<div class="rv-state" data-state="{sid}">{html}</div>' for sid, _, html in frames)
    return (f'<section class="rv-view" id="{view_id}" data-decision="{decision}"><p class="rv-lede"><b>{title}</b> · {idea}</p>'
            f'<div class="rv-states">{btns}</div>{body}</section>')


def lightdark(sid, lab, fn, key=False):
    return [(sid, lab, fn(dark=False, key=key)), (sid + "-dk", lab + " dark", fn(dark=True))]


def F(**kw):
    """A frame factory with fixed arguments, taking dark and key."""
    p = kw.pop("p", P)
    return lambda dark=False, key=False: frame(p, dark=dark, key=key, crop=kw.get("crop", crop(p)),
                                               **{k: v for k, v in kw.items() if k != "crop"})


over_tap = lambda rc, hold=False: (lambda q, bx: touch(q, rc, bx, hold))

VIEWS = []
# Decision 1 --------------------------------------------------------------------------
VIEWS.append(states("Now1", "Now", "every touch starts a new selection; a tap on another cell moves it there", "1",
    lightdark("tap", "Tap", F(select=[(4, 6)], over=over_tap((4, 6))), key=True)
    + lightdark("drag", "Drag", F(select=[(4, 3), (4, 4), (4, 5), (4, 6)], over=over_tap((4, 6))))))
VIEWS.append(states("1A", "1A Add toggle", "turn Add on in the tool row: each tap adds or removes one cell; a drag adds", "1",
    lightdark("off", "Add off", F(select=[(0, 3)], tool=tools(P, ADD, diff=("add",))))
    + lightdark("on", "Add on, six cells", F(select=SCATTER, over=over_tap((8, 8)), tool=tools(P, ADD, on=("add",), diff=("add",)),
                                             diff_board=True), key=True)
    + lightdark("caption", "Turned on", F(select=SCATTER[:1], tool=tools(P, ADD, on=("add",), diff=("add",)),
                                          over=caption(P, "Add · tap cells to add or remove")))
    + lightdark("small", "360 wide", F(p=P360, select=SCATTER, tool=tools(P360, ADD, on=("add",), diff=("add",))))))
VIEWS.append(states("1B", "1B Tap toggles", "while cells are selected, every tap adds or removes one; no button", "1",
    lightdark("on", "Six cells", F(select=SCATTER, over=over_tap((8, 8)), diff_board=True), key=True)
    + lightdark("move", "Wanted to move", F(select=SCATTER + [(3, 7)], diff_board=True,
                                             over=lambda q, bx: touch(q, (3, 7), bx) + caption(q, "Seven cells: the tap added, it didn’t move")))))
VIEWS.append(states("1C", "1C Grow from the selection", "a touch that starts on a selected cell adds; one that starts elsewhere replaces", "1",
    lightdark("drag", "Drag out", F(select=[(4, 1), (4, 2), (4, 3), (4, 4), (4, 5), (4, 6)], over=over_tap((4, 6)), diff_board=True), key=True)
    + lightdark("far", "A far cell", F(select=[(8, 8)], over=over_tap((8, 8))))))

# Decision 2 --------------------------------------------------------------------------
base3 = SCATTER[:3]
VIEWS.append(states("2A", "2A Adds the matches", "with Add on, holding a 4 adds every 4 to what you had", "2",
    lightdark("before", "Before", F(select=base3, board_kw=dict(entered=FOURS), tool=tools(P, ADD, on=("add",)), over=over_tap((7, 3), True)))
    + lightdark("after", "After the hold", F(select=base3 + FOUR_CELLS, board_kw=dict(entered=FOURS), diff_board=True,
                                             tool=tools(P, ADD, on=("add",))), key=True)))
VIEWS.append(states("2B", "2B Still replaces", "holding a 4 selects only the 4s, Add on or off", "2",
    lightdark("after", "After the hold", F(select=FOUR_CELLS, board_kw=dict(entered=FOURS), diff_board=True,
                                           tool=tools(P, ADD, on=("add",)), over=caption(P, "3 cells: the other three were dropped", diff=False)), key=True)))

# Decision 3 --------------------------------------------------------------------------
VIEWS.append(states("3A", "3A Back clears", "the first Back (or Esc) clears the selection and turns Add off; the next leaves", "3",
    lightdark("before", "Six cells", F(select=SCATTER, tool=tools(P, ADD, on=("add",)), over=lambda q, bx: back_edge(q)))
    + lightdark("after", "After Back", F(select=[], tool=tools(P, ADD, diff=("add",)), diff_board=True), key=True)))
VIEWS.append(states("3B", "3B Clear button", "while two or more cells are selected, a Clear button floats above the tools", "3",
    lightdark("on", "Six cells", F(select=SCATTER, tool=tools(P, ADD, on=("add",)),
                                   over=abs_(0, P["ty"] - 34, P["W"], '<div style="text-align:center"><span class="chip rv-diff" role="button" '
                                             'aria-label="Clear the selection, 6 cells" style="color:var(--ink);background:var(--surface);border:1px solid var(--line-strong)">'
                                             '6 cells · Clear ✕</span></div>')), key=True)
    + lightdark("small", "360 wide", F(p=P360, select=SCATTER, tool=tools(P360, ADD, on=("add",)),
                                       over=abs_(0, P360["ty"] - 34, P360["W"], '<div style="text-align:center"><span class="chip rv-diff" role="button" '
                                                 'aria-label="Clear the selection, 6 cells" style="color:var(--ink);background:var(--surface);border:1px solid var(--line-strong)">'
                                                 '6 cells · Clear ✕</span></div>')))))
VIEWS.append(states("3C", "3C Tap outside", "a tap off the grid (margins, the gap above the tools) clears", "3",
    lightdark("tap", "Tap the gap", F(select=SCATTER, tool=tools(P, ADD, on=("add",)),
                                      over=lambda q, bx: f'<svg aria-hidden="true" width="40" height="40" style="position:absolute;left:175px;top:{q["ty"] - 34}px">'
                                      '<circle cx="20" cy="20" r="14" fill="color-mix(in srgb, var(--ink) 22%, transparent)" stroke="var(--ink)" stroke-width="1.5"/></svg>'
                                      '<div class="rv-diff" style="position:absolute;left:12px;right:12px;top:466px;height:36px"></div>'), key=True)
    + lightdark("small", "360 wide: 8 px", F(p=P360, select=SCATTER, tool=tools(P360, ADD, on=("add",)),
                                            over='<div class="rv-diff" style="position:absolute;left:12px;right:12px;top:390px;height:8px"></div>'))))

# Decision 5 --------------------------------------------------------------------------
PSEL = [(1, 1), (1, 4), (5, 7), (7, 2), (8, 5)]
VIEWS.append(states("5A", "5A Dashed outline", "Sam’s scattered cells, each outlined dashed in Sam’s colour, as today", "5",
    lightdark("view", "Sam selects five", F(select=[(4, 6)], partner=PSEL), key=True)))
VIEWS.append(states("5B", "5B Outline and count", "the same outline, plus “Sam · 5” on Sam’s first cell", "5",
    lightdark("view", "Sam selects five", F(select=[(4, 6)], partner=PSEL,
                                            over=lambda q, bx: abs_(bx + 2 + 1 * q["cell"] + 4, q["by"] + 2 + 1 * q["cell"] - 18, 80,
                                                                    '<span class="rv-diff" style="display:inline-block;padding:1px 7px;border-radius:99px;'
                                                                    'background:var(--partner);color:var(--bg);font:600 12px/16px var(--font-ui)">Sam · 5</span>')), key=True)))

# Decision 6 --------------------------------------------------------------------------
VIEWS.append(states("6A", "6A Beside the hint", "Add takes the lens’s segment on phones; the lens moves to ⋯, as on small phones today", "6",
    lightdark("390", "390 wide", F(select=SCATTER, tool=tools(P, ADD, on=("add",), diff=("add",))), key=True)
    + lightdark("360", "360 wide", F(p=P360, select=SCATTER, tool=tools(P360, ADD, on=("add",), diff=("add",))))))


def tools_chip(p, on):
    st = "background:var(--ink);color:var(--bg);border-color:var(--ink)" if on else "background:var(--surface);color:var(--ink)"
    return (f'<div style="text-align:left"><span class="rv-diff" role="switch" aria-checked="{str(on).lower()}" aria-label="Add to selection" '
            f'style="display:inline-flex;align-items:center;gap:6px;height:44px;padding:0 14px 0 10px;border-radius:99px;'
            f'border:1px solid var(--line-strong);font:600 14px var(--font-ui);{st}">{icon("Add", 22)}Add</span></div>')


def v6b(p, shrink):
    q = dict(p)
    return F(p=p, select=SCATTER, board_cell=p["cell"] - shrink, diff_board=True,
             over=lambda qq, bx: abs_(12, p["ty"] - 52, 120, tools_chip(p, True)))


VIEWS.append(states("6B", "6B Named chip under the board", "an “Add” chip left of the gap above the tools; the board gives up room for it", "6",
    lightdark("390", "390 wide", v6b(P, 3), key=True) + lightdark("360", "360 wide", v6b(P360, 6))))


# --- tablet strip: the row at 768 wide, portrait (tools 706 wide) ------------------
def tablet_row(dark=False):
    theme = "theme-dark" if dark else "theme-light"
    row = (f'<div style="display:flex;gap:{GAP}px">{modebar(52)}{aids(["lens", "hint", "add"], 52, on=("add",), diff=("add",))}</div>')
    return (f'<div class="rv-frame" style="max-width:722px" data-w="722" data-h="68"><div class="app {theme}" style="background:var(--bg)">'
            f'{abs_(8, 8, 706, row)}</div></div>')


def build():
    page = (HERE / "page.html").read_text()
    page = page.replace("{{views}}", "\n".join(VIEWS)).replace("{{tablet}}", tablet_row() + tablet_row(True))
    missing = re.findall(r"\{\{(\w+)\}\}", page)
    assert not missing, missing
    tpl = TEMPLATE.read_text()
    head = tpl[: tpl.index("<body>")]
    head = re.sub(r"<title>.*?</title>", "<title>Multi-select — design review, round 1</title>", head)
    head = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), head)
    script = tpl[tpl.index("<script>"):]
    out = HERE / "multi-select.html"
    out.write_text(head + "<body>\n" + page + "\n" + script)
    print("wrote", out)


if __name__ == "__main__":
    build()
