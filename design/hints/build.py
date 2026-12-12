#!/usr/bin/env python3
"""Build design/hints/hints.html: the hints review page (round 1).

    python3 design/hints/build.py

Starts from the ui-mockups skill template, pastes design/_kit/kit.css into
the kit block, and draws the boards with design/solve/build.py's `board()`.
The tab icons and the top bar follow design/solve-layout (decided 2026-12-09:
icon tabs, the active one named; "Rules ›" under the title). Stdlib only.
"""
import importlib.util
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
KIT = (HERE.parent / "_kit" / "kit.css").read_text()
TEMPLATE = pathlib.Path.home() / ".claude/skills/ui-mockups/template.html"

spec = importlib.util.spec_from_file_location("solve", HERE.parent / "solve" / "build.py")
solve = importlib.util.module_from_spec(spec)
spec.loader.exec_module(solve)
board, abs_ = solve.board, solve.abs_

W, H = 390, 844
STATUS, TOP = 24, 52
CELL = 41
BOARD_Y = STATUS + TOP + 4            # 80
BOARD_END = BOARD_Y + CELL * 9 + 4    # 453
KEY_H, GAP = 64, 6
TOOLS_H = 48 + 10 + 3 * KEY_H + 2 * GAP   # 262
TOOLS_Y = H - 16 - 8 - TOOLS_H            # 558: the gap above holds messages and the hint card

# --- the board's marks (fictional) --------------------------------------------
CENTRE = {(3, 0): "28", (3, 3): "28", (6, 1): "59", (8, 1): "59", (0, 8): "26", (2, 8): "68",
          (3, 4): "1289", (8, 3): "159", (4, 4): "35", (7, 5): "347", (1, 6): "2569"}
COLOURS = {(6, 1): "c5", (2, 8): "c3", (3, 4): "c2", (4, 4): "c6", (8, 1): "c4"}
GROUPS = [
    ("pair", [(3, 0), (3, 3)], "28", "row 4"),
    ("pair", [(6, 1), (8, 1)], "59", "column 2 and box 7"),
    ("triple", [(2, 6), (0, 8), (2, 8)], "268", "box 3"),
]
ALL_CENTRE = {**solve.BASE_CENTRE, **CENTRE}
BOX3 = [(r, c) for r in range(3) for c in range(6, 9)]


def base_board(extra="", centre=None, **kw):
    svg = board(size=CELL, centre_marks=centre if centre is not None else CENTRE, colours=COLOURS, **kw)
    return svg


def inject_under_text(svg, elements):
    """Put elements above fills, grid and setter lines, below digits and marks."""
    i = svg.index('<text class="sv-given"')
    return svg[:i] + elements + svg[i:]


def inject_top(svg, elements):
    i = svg.rindex("</svg>")
    return svg[:i] + elements + svg[i:]


def capsule(rc, digits, kind, bold=False):
    w = len(digits) * 6.6 + 9
    h = 15
    x = (rc[1] + 0.5) * CELL - w / 2
    y = (rc[0] + 0.5) * CELL - h / 2
    sw = 2.4 if bold else 1.6
    return (f'<rect class="sv-hint-case" x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h}" rx="7.5" stroke-width="{sw + 3}"/>'
            f'<rect class="sv-hint-cap{" triple" if kind == "triple" else ""}" x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h}" rx="7.5" style="stroke-width:{sw}"/>')


def ring(rc, kind):
    x, y = rc[1] * CELL + 4.5, rc[0] * CELL + 4.5
    s = CELL - 9
    dash = ' stroke-dasharray="5 3"' if kind == "triple" else ""
    return (f'<rect class="sv-hint-case" x="{x}" y="{y}" width="{s}" height="{s}" rx="8" stroke-width="6.5"/>'
            f'<rect class="sv-hint-ring" x="{x}" y="{y}" width="{s}" height="{s}" rx="8"{dash}/>')


def unit_outline(cells, inset=2.5):
    rs = [r for r, _ in cells]
    cs = [c for _, c in cells]
    x, y = min(cs) * CELL + inset, min(rs) * CELL + inset
    w, h = (max(cs) - min(cs) + 1) * CELL - 2 * inset, (max(rs) - min(rs) + 1) * CELL - 2 * inset
    return (f'<rect class="sv-hint-case" x="{x}" y="{y}" width="{w}" height="{h}" rx="6" stroke-width="7.5"/>'
            f'<rect class="sv-hint-unit" x="{x}" y="{y}" width="{w}" height="{h}" rx="6"/>')


def board_capsules(only=None, bold=None):
    els = "".join(capsule(rc, ALL_CENTRE[rc], kind, bold=(bold == i))
                  for i, (kind, cells, _, _) in enumerate(GROUPS) if only is None or i == only for rc in cells)
    return inject_under_text(base_board(), els)


def board_rings():
    els = "".join(ring(rc, kind) for kind, cells, _, _ in GROUPS for rc in cells)
    return inject_under_text(base_board(), els)


def board_spotlight(i):
    kind, cells, _, _ = GROUPS[i]
    dim = "".join(f'<rect class="sv-dim" x="{c * CELL}" y="{r * CELL}" width="{CELL}" height="{CELL}"/>'
                  for r in range(9) for c in range(9) if (r, c) not in cells)
    rings = "".join(ring(rc, kind) for rc in cells)
    return inject_under_text(base_board(), dim + rings)


# --- chrome: tabs and top bar, after design/solve-layout -----------------------
def svg(inner, size=20):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" '
            f'stroke-width="1.5" style="display:block;flex:none" aria-hidden="true">{inner}</svg>')


SQ = '<rect x="2.5" y="2.5" width="15" height="15" rx="2.5"/>'
TXT = 'fill="currentColor" stroke="none" text-anchor="middle" dominant-baseline="central" font-family="var(--font-ui)"'
ICONS = {
    "Digit": svg(SQ + f'<text x="10" y="10.5" font-size="11" font-weight="600" {TXT}>5</text>'),
    "Corner": svg(SQ + f'<text x="6.4" y="6.6" font-size="5.5" font-weight="700" {TXT}>1</text>'
                  f'<text x="13.6" y="6.6" font-size="5.5" font-weight="700" {TXT}>2</text>'
                  f'<text x="6.4" y="13.8" font-size="5.5" font-weight="700" {TXT}>7</text>'),
    "Centre": svg(SQ + f'<text x="10" y="10.4" font-size="6" font-weight="700" {TXT}>127</text>'),
    "Colour": svg('<path d="M2.5 15V5a2.5 2.5 0 0 1 2.5-2.5h10z" fill="var(--c3)" stroke="none"/>'
                  '<path d="M17.5 5v10a2.5 2.5 0 0 1-2.5 2.5H5z" fill="var(--c5)" stroke="none"/>'
                  '<path d="M3 17L17 3"/>' + SQ),
    "Pen": svg('<path d="M3 16.5c2.5-4 4.5-1 6.5-4.5s2-6 6.5-8" stroke-linecap="round"/>'
               '<circle cx="16" cy="4" r="1.4" fill="currentColor" stroke="none"/>'),
    # NEW: two capsules, the pairs lens
    "Pairs": svg('<rect x="1.5" y="6.5" width="7.5" height="7" rx="3.5"/><rect x="11" y="6.5" width="7.5" height="7" rx="3.5"/>'
                 '<path d="M9 10h2" stroke-dasharray="1 1"/>'),
    "Hint": svg('<path d="M10 2.8a5 5 0 0 0-3 9v2.2h6v-2.2a5 5 0 0 0-3-9z" stroke-linejoin="round"/><path d="M8 16.8h4" stroke-linecap="round"/>'),
}
MODES = ("Digit", "Corner", "Centre", "Colour", "Pen")


def modebar(on="Centre", lens=None, hint=False, diff=False, modes=MODES):
    """lens: None (no key), "off" or "on"."""
    seg = []
    for name in modes:
        if name == on:
            seg.append(f'<span class="on" style="box-shadow:0 0 0 1px var(--ink-2);display:flex;gap:5px;justify-content:center;'
                       f'align-items:center;font-size:12.5px">{ICONS[name]}{name}</span>')
        else:
            seg.append(f'<span aria-label="{name}">{ICONS[name]}</span>')
    cols = " ".join("1.7fr" if n == on else "1fr" for n in modes)
    bar = f'<div class="modebar" style="grid-template-columns:{cols};grid-auto-flow:row;flex:1">{"".join(seg)}</div>'
    extra = ""
    if lens:
        d = " rv-diff" if diff else ""
        on_cls = " on" if lens == "on" else ""
        extra += (f'<span class="key lens{on_cls}{d}" style="width:48px;height:48px;font-size:12px" '
                  f'aria-label="Highlight pairs and triples" aria-pressed="{str(lens == "on").lower()}">{ICONS["Pairs"]}</span>')
    if hint:
        extra += f'<span class="key rv-diff" style="width:48px;height:48px" aria-label="Hint">{ICONS["Hint"]}</span>'
    return f'<div style="display:flex;gap:6px;align-items:center">{bar}{extra}</div>'


def pad3():
    keys = []
    for i, dg in enumerate("123456789"):
        keys.append(f'<div class="key" style="font-size:26px">{dg}</div>')
        if i % 3 == 2:
            keys.append(['<div class="key fn">↶</div>', '<div class="key fn">↷</div>', '<div class="key fn">⌫</div>'][i // 3])
    return f'<div class="pad" style="grid-template-columns:repeat(4,1fr);grid-auto-rows:{KEY_H}px;gap:{GAP}px">{"".join(keys)}</div>'


SUB = '<span style="color:var(--me);font-weight:600">Rules ›</span> · by Ines Moreau'


def topbar(lens=None):
    btn = ""
    if lens:
        on = " lens on" if lens == "on" else ""
        btn = f'<span class="icon-btn rv-diff{on}" aria-label="Highlight pairs and triples">{ICONS["Pairs"]}</span>'
    return (f'<div class="topbar"><span class="icon-btn">‹</span><div class="title"><b>Thermal Drift</b><small>{SUB}</small></div>'
            f'<span class="chip" style="color:var(--ink)">⏸ 12:41</span>{btn}<span class="icon-btn">⋯</span></div>')


def status_line(text, diff=False):
    d = " rv-diff" if diff else ""
    return abs_(16, TOOLS_Y - 34, W - 32, f'<p class="hint{d}" style="margin:0;text-align:center;font-size:13px;color:var(--ink-2)">{text}</p>')


COUNT = "Highlighting <b>2 pairs</b> and <b>1 triple</b> in your centre marks"


def phone(board_svg, *, top=None, tools=None, overlay="", key=False, crop=None):
    k = " data-key" if key else ""
    c = f' data-crop="{crop}"' if crop else ""
    body = (abs_(0, STATUS, W, top or topbar())
            + abs_((W - CELL * 9 - 4) // 2, BOARD_Y, CELL * 9 + 4, board_svg)
            + abs_(12, TOOLS_Y, W - 24, tools or (modebar() + '<div style="height:10px"></div>' + pad3()))
            + overlay)
    return (f'<div class="rv-frame" style="max-width:390px" data-w="{W}" data-h="{H}"{k}{c}>'
            f'<div class="app" style="background:var(--bg)">{body}</div></div>')


def tools(lens="on", hint=False, diff=False):
    return modebar(lens=lens, hint=hint, diff=diff) + '<div style="height:10px"></div>' + pad3()


CROP_BOARD = f"0,{BOARD_Y - 4},{W},{CELL * 9 + 12}"

# --- frames -------------------------------------------------------------------------
now = phone(base_board(), tools=tools(lens=None), key=True, crop=CROP_BOARD)

v1a = phone('<div class="rv-diff">' + board_capsules() + "</div>", tools=tools(), overlay=status_line(COUNT, True), key=True, crop=CROP_BOARD)
v1a_tap = phone(board_capsules(bold=0), tools=tools(),
                overlay=abs_(70, TOOLS_Y - 44, 250, '<span class="toast">Pair 2 8 · row 4</span>'))
v1b = phone('<div class="rv-diff">' + board_rings() + "</div>", tools=tools(), overlay=status_line(COUNT, True), key=True, crop=CROP_BOARD)
SPOT_BAR = lambda i, n: abs_(12, TOOLS_Y - 50, W - 24, (
    '<div class="rv-diff" style="display:flex;align-items:center;gap:8px;height:40px;padding:0 6px 0 12px;'
    'background:var(--surface);border:1px solid var(--line);border-radius:var(--radius)">'
    f'<span style="flex:1;font:600 14px var(--font-ui)">{GROUPS[i][0].capitalize()} {" ".join(GROUPS[i][2])} · {GROUPS[i][3]}</span>'
    f'<span class="hint">{i + 1} of {n}</span><span class="icon-btn" style="width:36px;height:36px">‹</span>'
    '<span class="icon-btn" style="width:36px;height:36px">›</span></div>'))
v1c = phone('<div class="rv-diff">' + board_spotlight(0) + "</div>", tools=tools(), overlay=SPOT_BAR(0, 3), key=True, crop=CROP_BOARD)
v1c_next = phone(board_spotlight(2), tools=tools(), overlay=SPOT_BAR(2, 3))

v2a_off = phone(base_board(), tools=tools(lens="off", diff=True), key=True)
v2a_on = phone(board_capsules(), tools=tools(lens="on", diff=True), overlay=status_line(COUNT))
v2b = phone(board_capsules(), top=topbar(lens="on"), tools=tools(lens=None), overlay=status_line(COUNT), key=True)
MENU = abs_(0, H - 380, W, (
    '<div class="sheet" style="height:380px"><div class="grabber"></div><h3>Thermal Drift</h3>'
    '<div class="row"><span style="flex:1">Restart puzzle</span></div>'
    '<div class="row"><span style="flex:1">Share</span></div>'
    '<div class="row rv-diff"><span style="flex:1">Highlight pairs and triples<br><small class="hint">In your centre marks</small></span>'
    '<span class="chip on">On</span></div>'
    '<div class="row"><span style="flex:1">Settings</span></div>'
    '<div class="row" style="border:0"><span style="flex:1">Send feedback</span></div></div>'))
v2c = phone(base_board(), tools=tools(lens=None), overlay='<div class="scrim"></div>' + MENU, key=True)


# step 2 sketch: the ladder
def card(rung, text, actions):
    steps = "".join(f'<i class="{"on" if k <= rung else ""}"></i>' for k in range(1, 4))
    btns = "".join(f'<span class="{c}" style="height:36px;font-size:13px;padding:0 12px">{t}</span>' for c, t in actions)
    return abs_(12, BOARD_END + 8, W - 24, (
        f'<div class="hint-card rv-diff"><div class="steps">{steps}</div><p>{text}</p>'
        f'<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">{btns}'
        '<span class="hint" style="margin-left:auto">✕ close</span></div></div>'))


# the card covers the gap and the tab row; the pad stays usable below it
rung_tools = '<div style="height:58px"></div>' + pad3()
s0 = phone(base_board(), tools=tools(lens="off", hint=True), key=True,
           overlay=status_line("Stuck for a while? The bulb has a nudge, whenever you want it."))
s1 = phone(inject_top(base_board(), unit_outline(BOX3)), tools=rung_tools,
           overlay=card(1, "Have a look at <b>box 3</b>. Something there unlocks the next step.",
                        [("btn btn-primary", "What should I look for?"), ("btn", "Show Sara")]))
s2 = phone(inject_under_text(inject_top(base_board(), unit_outline(BOX3)),
                             "".join(capsule(rc, ALL_CENTRE[rc], "triple") for rc in GROUPS[2][1])),
           tools=rung_tools,
           overlay=card(2, "Three cells in box 3 share just <b>2 6 8</b>: a <b>naked triple</b>. "
                           '<span style="color:var(--me);font-weight:600">What’s a triple?</span>',
                        [("btn btn-primary", "Show me"), ("btn", "Show Sara")]))
# rung 3: strike 2 and 6 in r2c7
struck = base_board(centre={**CENTRE, (1, 6): ""})
x, y = (6 + 0.5) * CELL, (1 + 0.5) * CELL
strike_text = (f'<text class="sv-centre" x="{x:.1f}" y="{y:.1f}"><tspan class="sv-strike">2</tspan>5'
               f'<tspan class="sv-strike">6</tspan>9</text>')
s3 = phone(inject_top(inject_under_text(struck, "".join(capsule(rc, ALL_CENTRE[rc], "triple") for rc in GROUPS[2][1])),
                      unit_outline(BOX3) + strike_text),
           tools=rung_tools,
           overlay=card(3, "So 2 and 6 can’t go anywhere else in box 3: cross them out of <b>row 2, column 7</b>.",
                        [("btn btn-primary", "Cross them out"), ("btn", "I’ll do it")]))

# =============================================================================
# Round 2 (2026-12-12): step 2, the hint ladder, drawn for real.
# =============================================================================
ROW6 = [(5, c) for c in range(9)]


def cells_outline(cells, cls="sv-hint-unit"):
    """Outline any set of cells (a line's cells, a row), cased like the unit outline."""
    d = solve.edges(cells, CELL)
    return (f'<path class="sv-hint-case" d="{d}" stroke-width="7.5" stroke-linecap="round"/>'
            f'<path class="{cls}" d="{d}" stroke-linecap="round"/>')


def struck_marks(rc, digits, strike):
    x, y = (rc[1] + 0.5) * CELL, (rc[0] + 0.5) * CELL
    spans = "".join(f'<tspan class="sv-strike">{d}</tspan>' if d in strike else d for d in digits)
    return f'<text class="sv-centre" x="{x:.1f}" y="{y:.1f}">{spans}</text>'


def bulb_key(glow=False, on=False, diff=True):
    g = ";box-shadow:0 0 0 3px color-mix(in srgb, var(--hint) 35%, transparent)" if glow else ""
    o = " lens on" if on else ""
    d = " rv-diff" if diff else ""
    return f'<span class="key{o}{d}" style="width:48px;height:48px{g}" aria-label="Hint">{ICONS["Hint"]}</span>'


def tools2(bulb=None):
    bar = modebar(lens="off")
    i = bar.rindex("</div>")
    bar = bar[:i] + (bulb if bulb is not None else bulb_key()) + bar[i:]
    return bar + '<div style="height:10px"></div>' + pad3()


def steps_html(rung, n=3):
    return '<div class="steps">' + "".join(f'<i class="{"on" if k <= rung else ""}"></i>' for k in range(1, n + 1)) + "</div>"


def btns(actions, h=36):
    return "".join(f'<span class="{c}" style="height:{h}px;font-size:13px;padding:0 12px">{t}</span>' for c, t in actions)


LINK = 'style="color:var(--me);font-weight:600"'


def card2(rung, text, actions, extra="", diff=True):
    d = " rv-diff" if diff else ""
    return abs_(12, BOARD_END + 8, W - 24, (
        f'<div class="hint-card{d}">{steps_html(rung)}<p>{text}</p>{extra}'
        f'<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">{btns(actions)}'
        '<span class="hint" style="margin-left:auto">✕ close</span></div></div>'))


RUNG_TOOLS = '<div style="height:58px"></div>' + pad3()
TRIPLE_CAPS = "".join(capsule(rc, ALL_CENTRE[rc], "triple") for rc in GROUPS[2][1])
B_PLAIN = base_board()
B_WHERE = inject_top(base_board(), unit_outline(BOX3))
B_WHAT = inject_under_text(B_WHERE, TRIPLE_CAPS)
B_SHOW = inject_top(inject_under_text(base_board(centre={**CENTRE, (1, 6): ""}), TRIPLE_CAPS),
                    unit_outline(BOX3) + struck_marks((1, 6), "2569", "26"))
T_WHERE = "Have a look at <b>box 3</b>. Something there unlocks your next step."
T_WHAT = f"Three cells in box 3 share just <b>2 6 8</b>: a <b>naked triple</b>. <span {LINK}>What’s that?</span>"
T_SHOW = "So 2, 6 and 8 belong to those three cells: cross 2 and 6 out of <b>row 2, column 7</b>."
CROP_LOWER = f"0,{BOARD_Y - 4},{W},{H - BOARD_Y + 4}"

# Now (round 2): step 1 as built, no hint key
r2_now = phone(base_board(), tools=tools(lens="off"), key=True, crop=CROP_LOWER)
r1_now = now

# 4A Card: the card sits over the tabs, the pad stays usable
a_stuck = phone(B_PLAIN, tools=tools2(bulb_key(glow=True)),
                overlay=status_line("Stuck for a while? The bulb has a nudge, whenever you want it."))
a_where = phone(B_WHERE, tools=RUNG_TOOLS, overlay=card2(1, T_WHERE, [("btn btn-primary", "What should I look for?"), ("btn", "Show Sara")]))
a_what = phone(B_WHAT, tools=RUNG_TOOLS, key=True, crop=CROP_LOWER,
               overlay=card2(2, T_WHAT, [("btn btn-primary", "Show me"), ("btn", "Show Sara")]))
a_show = phone(B_SHOW, tools=RUNG_TOOLS, overlay=card2(3, T_SHOW, [("btn btn-primary", "Cross them out"), ("btn", "I’ll do it")]))
B_WHISPER = inject_top(base_board(centre={**CENTRE, (1, 6): ""}),
                       cells_outline(solve.WHISPER) + struck_marks((1, 6), "2569", "5"))
a_variant = phone(B_WHISPER, tools=RUNG_TOOLS, overlay=card2(
    2, "Neighbours on the <b>green whisper line</b> differ by at least 5, so a 5 can never sit on it. "
       "Cross 5 out of <b>row 2, column 7</b>.",
    [("btn btn-primary", "Cross it out"), ("btn", "I’ll do it")]))
a_unknown = phone(B_WHERE, tools=RUNG_TOOLS, overlay=card2(
    1, T_WHERE, [("btn btn-primary", "What should I look for?"), ("btn", "Show Sara")],
    extra='<p style="margin:-4px 0 10px;font-size:12.5px;color:var(--ink-2)">This puzzle has rules I can’t read yet, '
          'so my hints use the sudoku rules only.</p>'))


# 4B Sheet: a bottom sheet over the tools; bigger text, the pad hidden
def sheet(rung, text, actions):
    return abs_(0, BOARD_END + 14, W, (
        f'<div class="sheet rv-diff" style="height:{H - BOARD_END - 14}px;box-shadow:0 0 0 1.5px var(--hint)">'
        '<div class="grabber"></div><div class="sheet-head"><b>Hint</b><span>✕</span></div>'
        f'<div class="hint-card" style="box-shadow:none;border:0;padding:4px 0">{steps_html(rung)}'
        f'<p style="font-size:16px;line-height:1.45">{text}</p></div>'
        '<div style="display:grid;gap:8px;margin-top:12px">'
        + "".join(f'<span class="btn-lg{"" if i == 0 else " secondary"}">{t}</span>' for i, t in enumerate(actions))
        + '</div></div>'))


b_what = phone(B_WHAT, tools="", key=True, crop=CROP_LOWER, overlay=sheet(2, T_WHAT, ["Show me", "Show Sara"]))
b_show = phone(B_SHOW, tools="", overlay=sheet(3, T_SHOW, ["Cross them out", "I’ll do it"]))


# 4C Strip: the hint takes the top bar's place; board and tools untouched
def strip(rung, text):
    return ('<div class="topbar rv-diff" style="gap:8px;padding:0 6px 0 12px;box-shadow:inset 0 -1.5px 0 var(--hint)">'
            '<div style="flex:1;min-width:0"><div class="hint-card" style="box-shadow:none;border:0;padding:0;background:none">'
            f'{steps_html(rung)}</div><p style="margin:0;font-size:13px;line-height:1.3">{text}</p></div>'
            '<span class="icon-btn" aria-label="Next rung">›</span><span class="icon-btn" aria-label="Close">✕</span></div>')


c_what = phone(B_WHAT, top=strip(2, "Box 3: <b>2 6 8</b> make a <b>naked triple</b>."), tools=tools2(bulb_key(on=True)),
               key=True, crop=CROP_LOWER)
c_show = phone(B_SHOW, top=strip(3, "Cross <b>2 6</b> out of row 2, column 7."), tools=tools2(bulb_key(on=True)))

# 5 Mistakes first (confirm), drawn with 4A
m1 = phone(inject_top(base_board(), cells_outline(ROW6)), tools=RUNG_TOOLS, key=True, crop=CROP_LOWER, overlay=card2(
    1, "Before anything new: something in <b>row 6</b> doesn’t add up.",
    [("btn btn-primary", "Which cell?"), ("btn", "I’ll find it")]))
m2 = phone(inject_top(base_board(), unit_outline([(5, 1)])), tools=RUNG_TOOLS, overlay=card2(
    2, "It’s the <b>4</b> in row 6, column 2. It can’t stay, but I won’t tell you what goes there.",
    [("btn btn-primary", "Clear it"), ("btn", "Leave it")]))

# 6 Learning more about a technique
MINI = 52


def mini_box():
    s3 = MINI * 3
    o = [f'<svg width="{s3 + 4}" height="{s3 + 4}" viewBox="-2 -2 {s3 + 4} {s3 + 4}" style="display:block;margin:0 auto">',
         f'<rect class="sv-bg" x="0" y="0" width="{s3}" height="{s3}"/>']
    for i in (1, 2):
        o.append(f'<path class="sv-thin" d="M{i * MINI},0V{s3}M0,{i * MINI}H{s3}"/>')
    o.append(f'<rect class="sv-thick" x="0" y="0" width="{s3}" height="{s3}" fill="none"/>')
    marks = {(0, 0): "268", (0, 2): "68", (2, 1): "26", (1, 0): "2569", (1, 2): "4", (2, 2): "7"}
    for rc in ((0, 0), (0, 2), (2, 1)):
        w = len(marks[rc]) * 7.5 + 10
        x, y = (rc[1] + .5) * MINI - w / 2, (rc[0] + .5) * MINI - 9
        o.append(f'<rect class="sv-hint-case" x="{x}" y="{y}" width="{w}" height="18" rx="9" stroke-width="4.6"/>'
                 f'<rect class="sv-hint-cap triple" x="{x}" y="{y}" width="{w}" height="18" rx="9"/>')
    for rc, m in marks.items():
        x, y = (rc[1] + .5) * MINI, (rc[0] + .5) * MINI
        if len(m) == 1:
            o.append(f'<text class="sv-given" x="{x}" y="{y}" font-size="26">{m}</text>')
        elif rc == (1, 0):
            o.append(f'<text class="sv-centre" x="{x}" y="{y}" font-size="13"><tspan class="sv-strike">2</tspan>5'
                     f'<tspan class="sv-strike">6</tspan>9</text>')
        else:
            o.append(f'<text class="sv-centre" x="{x}" y="{y}" font-size="13">{m}</text>')
    return "".join(o) + "</svg>"


EXPLAIN = abs_(0, H - 470, W, (
    '<div class="sheet rv-diff" style="height:470px"><div class="grabber"></div>'
    '<div class="sheet-head"><b>Naked triple</b><span>Done</span></div>'
    '<p style="margin:0 0 12px;color:var(--ink-2);font-size:14px">Three cells in one box, row or column that hold only '
    'three digits between them. Those digits must go in those cells, so they leave every other cell of the group.</p>'
    + mini_box() +
    '<p class="hint" style="text-align:center;margin:8px 0 14px;font-size:13px">Play it step by step, then try one yourself</p>'
    '<div style="display:flex;gap:8px"><span class="btn-lg secondary" style="flex:1">▶ Play</span>'
    '<span class="btn-lg secondary" style="flex:1">Try one</span></div></div>'))
e6a = phone(B_WHAT, tools=RUNG_TOOLS, key=True, crop=CROP_LOWER, overlay='<div class="scrim"></div>' + EXPLAIN)

VIDEO_ROW = ('<div class="rv-diff" style="display:flex;gap:10px;align-items:center;padding:8px;margin:0 0 10px;'
             'border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--bg)">'
             '<span style="width:56px;height:36px;border-radius:6px;background:var(--surface-2);display:grid;place-items:center;'
             'color:var(--ink);font-size:14px" aria-hidden="true">▶</span>'
             '<span style="flex:1;min-width:0;font-size:13px;line-height:1.3"><b>Watch a triple being found</b><br>'
             '<span style="color:var(--ink-2)">Cracking the Cryptic · from 14:20 · opens YouTube</span></span></div>')
VIDEO_LINK = (f'<span class="rv-diff" {LINK}>▶ Watch one being found</span> '
              '<span style="color:var(--ink-2);font-size:12.5px">Cracking the Cryptic, 14:20 ↗</span>')
e6b = phone(B_WHAT, tools=RUNG_TOOLS, key=True, crop=CROP_LOWER, overlay=card2(
    2, f"Three cells in box 3 share just <b>2 6 8</b>: a <b>naked triple</b>. {VIDEO_LINK}",
    [("btn btn-primary", "Show me"), ("btn", "Show Sara")], diff=False))

# 7 Show Sara (confirm): my side, then Sara's
SENT = abs_(12, BOARD_END + 8, W - 24, (
    f'<div class="hint-card">{steps_html(1)}<p>{T_WHERE}</p>'
    '<div style="display:flex;gap:8px;align-items:center">'
    + btns([("btn btn-primary", "What should I look for?")]) +
    '<span class="chip rv-diff" style="height:36px">✓ Shown to Sara</span>'
    '<span class="hint" style="margin-left:auto">✕</span></div></div>'))
p_me = phone(B_WHERE, tools=RUNG_TOOLS, overlay=SENT)
_x, _s = 6 * CELL + 2.5, 3 * CELL - 5
p_sara = phone(inject_top(base_board(), (
    f'<rect class="sv-hint-case" x="{_x}" y="2.5" width="{_s}" height="{_s}" rx="6" stroke-width="7.5"/>'
    f'<rect class="sv-ping" x="{_x}" y="2.5" width="{_s}" height="{_s}" rx="6" stroke-width="3.5" stroke-dasharray="7 4"/>')),
    tools=tools(lens="off"), key=True, crop=CROP_LOWER,
    overlay=abs_(40, TOOLS_Y - 44, 310, '<span class="toast rv-diff">Hazem asks: have a look at box 3</span>'))

# =============================================================================
# Round 3 (2026-12-12): the hint panel takes the pad's place (no layout shift),
# and the first tap can show only *where* hints are.
# =============================================================================
PAD_Y = TOOLS_Y + 58                      # the pad's top: the panel sits exactly there
PAD_H = 3 * KEY_H + 2 * GAP               # 204: same height as the pad, so nothing moves
HMODES = MODES + ("Hint",)


def hint_tools(panel_html, *, tab=True, diff=True):
    """Mode row (with a Hint tab, or the bulb key on) and the panel in the pad's place."""
    d = " rv-diff" if diff else ""
    if tab:
        bar = modebar(on="Hint", lens="off", modes=HMODES)
    else:
        bar = modebar(lens="off")
        i = bar.rindex("</div>")
        bar = bar[:i] + bulb_key(on=True, diff=diff) + bar[i:]
    panel = (f'<div class="hint-card{d}" style="height:{PAD_H}px;display:flex;flex-direction:column">{panel_html}</div>')
    return bar + '<div style="height:10px"></div>' + panel


SYNC = ('<p style="margin:0 0 8px;font-size:12px;color:var(--ink-2)">'
        '<span class="avatar me" style="display:inline-block;width:8px;height:8px;border-radius:50%;vertical-align:middle"></span> '
        'Hazem asked · Sara sees this too</p>')


def panel_body(rung, text, actions, foot="", sync=True):
    """Round 3: hints are shared room state, so there is no "Show Sara"; a line says who asked."""
    actions = [a for a in actions if a[1] != "Show Sara"]
    return (f'{steps_html(rung)}<p style="flex:1">{text}</p>{SYNC if sync else ""}'
            f'<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">{btns(actions, 40)}{foot}</div>')


def spot(cells, n, dim=False, anchor=None):
    """A place where a hint exists: dashed, cased outline and a numbered badge. Says nothing about what."""
    d = solve.edges(cells, CELL)
    r0 = min(r for r, _ in cells)
    c0 = min(c for r, c in cells if r == r0)
    if anchor:
        r0, c0 = anchor
    x, y = c0 * CELL + 2, r0 * CELL + 2
    op = ' opacity="0.35"' if dim else ""
    return (f'<g{op}><path class="sv-hint-case" d="{d}" stroke-width="7"/>'
            f'<path class="sv-hint-unit" d="{d}" stroke-width="2.5" stroke-dasharray="6 4"/>'
            f'<circle cx="{x + 8}" cy="{y + 8}" r="9" class="sv-hint-cap" style="stroke-width:2"/>'
            f'<text x="{x + 8}" y="{y + 8.5}" text-anchor="middle" dominant-baseline="central" '
            f'style="fill:var(--hint);font:700 11px var(--font-ui)">{n}</text></g>')


BOX7 = [(r, c) for r in range(6, 9) for c in range(3)]
SPOTS = [BOX3, solve.WHISPER, BOX7]
B_SPOTS = inject_top(base_board(), spot(BOX3, 1) + spot(solve.WHISPER, 2, anchor=(3, 8)) + spot(BOX7, 3))
B_SPOT_PICKED = inject_under_text(inject_top(base_board(), unit_outline(BOX3) + spot(solve.WHISPER, 2, True, anchor=(3, 8)) + spot(BOX7, 3, True)), TRIPLE_CAPS)
T_SPOTS = "I see <b>3 places</b> where you can make progress. Tap one on the board to hear about it."

# 8A Hint tab: Hint is a sixth mode; choosing it swaps the pad for the panel
h_off = phone(B_PLAIN, tools=modebar(lens="off", modes=HMODES, diff=False).replace('aria-label="Hint"', 'class="rv-diff" aria-label="Hint"', 1)
              + '<div style="height:10px"></div>' + pad3(), key=False)
h_spots = phone(B_SPOTS, tools=hint_tools(panel_body(0, T_SPOTS, [("btn btn-primary", "Pick the easiest"), ("btn", "Show Sara")])))
h_what = phone(B_WHAT, tools=hint_tools(panel_body(2, T_WHAT, [("btn btn-primary", "Show me"), ("btn", "Show Sara")],
               '<span class="hint" style="margin-left:auto">‹ all spots</span>')), key=True, crop=CROP_LOWER)
h_show = phone(B_SHOW, tools=hint_tools(panel_body(3, T_SHOW, [("btn btn-primary", "Cross them out"), ("btn", "I’ll do it")])))
h_mistake = phone(inject_top(base_board(), cells_outline(ROW6)), tools=hint_tools(panel_body(
    1, "Before anything new: something in <b>row 6</b> doesn’t add up.", [("btn btn-primary", "Which cell?"), ("btn", "I’ll find it")])))
h_none = phone(B_PLAIN, tools=hint_tools(panel_body(
    0, "I can’t find a next step with the rules I know. This one may need an idea of the setter’s; the rules text is worth a re-read.",
    [("btn", "Read the rules")])))

# 8B Bulb flips the pad: the key after the lens turns the pad over to the panel
f_what = phone(B_WHAT, tools=hint_tools(panel_body(2, T_WHAT, [("btn btn-primary", "Show me"), ("btn", "Show Sara")],
               '<span class="hint" style="margin-left:auto">‹ all spots</span>'), tab=False), key=True, crop=CROP_LOWER)
f_off = phone(B_PLAIN, tools=tools2(bulb_key()))

# 9A Spots first vs 9B One at a time (both drawn in 8A)
s9a = phone(B_SPOTS, tools=hint_tools(panel_body(0, T_SPOTS, [("btn btn-primary", "Pick the easiest"), ("btn", "Show Sara")]), diff=False),
            key=True, crop=CROP_LOWER)
s9a_picked = phone(B_SPOT_PICKED, tools=hint_tools(panel_body(2, T_WHAT, [("btn btn-primary", "Show me"), ("btn", "Show Sara")],
                   '<span class="hint" style="margin-left:auto">‹ all spots</span>'), diff=False))
s9b = phone(B_WHERE, tools=hint_tools(panel_body(1, T_WHERE, [("btn btn-primary", "What should I look for?"), ("btn", "Show Sara")]), diff=False),
            key=True, crop=CROP_LOWER)

# 10 The partner's side of a shared hint
B_SPOTS_P = B_SPOTS  # the spots sync: same board on both phones
# Round 3 pick 8B: the dot sits on the bulb key, not on a tab.
dot_bulb = bulb_key().replace('aria-label="Hint">', 'aria-label="Hint, Hazem asked for a hint">', 1).replace(
    'style="width:48px;height:48px', 'style="position:relative;width:48px;height:48px', 1).replace(
    "</span>", '<i style="position:absolute;top:6px;right:7px;width:8px;height:8px;border-radius:50%;background:var(--partner)"></i></span>', 1)
p10a = phone(B_SPOTS_P, tools=tools2(dot_bulb), key=True, crop=CROP_LOWER,
             overlay=abs_(30, TOOLS_Y - 44, 330, '<span class="toast rv-diff">Hazem asked for a hint · tap the bulb to follow</span>'))
SYNC_P = SYNC.replace("avatar me", "avatar partner").replace("Hazem asked · Sara sees this too", "Hazem asked · you both see this")
p10b = phone(B_SPOTS_P, tools=hint_tools(panel_body(0, T_SPOTS, [("btn btn-primary", "Pick the easiest")], sync=False)
                                         .replace('<div style="display:flex', SYNC_P + '<div style="display:flex', 1)),
             key=True, crop=CROP_LOWER)

R3 = dict(p10a=p10a, p10b=p10b, h_off=h_off, h_spots=h_spots, h_what=h_what, h_show=h_show, h_mistake=h_mistake, h_none=h_none,
          f_what=f_what, f_off=f_off, s9a=s9a, s9a_picked=s9a_picked, s9b=s9b)

FRAMES = dict(**R3, r2_now=r2_now, r1_now=r1_now, a_stuck=a_stuck, a_where=a_where, a_what=a_what, a_show=a_show,
              a_variant=a_variant, a_unknown=a_unknown, b_what=b_what, b_show=b_show, c_what=c_what, c_show=c_show,
              m1=m1, m2=m2, e6a=e6a, e6b=e6b, p_me=p_me, p_sara=p_sara,
              now=now, v1a=v1a, v1a_tap=v1a_tap, v1b=v1b, v1c=v1c, v1c_next=v1c_next,
              v2a_off=v2a_off, v2a_on=v2a_on, v2b=v2b, v2c=v2c, s0=s0, s1=s1, s2=s2, s3=s3)


def main():
    page = (HERE / "page.html").read_text()
    for name, html in FRAMES.items():
        page = page.replace("{{%s}}" % name, html)
    missing = re.findall(r"\{\{(\w+)\}\}", page)
    assert not missing, missing
    tpl = TEMPLATE.read_text()
    head = tpl[: tpl.index("<body>")]
    head = re.sub(r"<title>.*?</title>", "<title>Hints — design review, round 2</title>", head)
    head = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), head)
    script = tpl[tpl.index("<script>"):]
    (HERE / "hints.html").write_text(head + "<body>\n" + page + "\n" + script)
    print("wrote", HERE / "hints.html")


if __name__ == "__main__":
    main()
