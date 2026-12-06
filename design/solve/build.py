#!/usr/bin/env python3
"""Build design/solve/solve.html: the solving-screen review page.

    python3 design/solve/build.py

Starts from the ui-mockups skill template (review chrome + script), pastes
design/_kit/kit.css into the kit block, and draws every board as inline SVG
from the small scene descriptions below. Stdlib only.
"""
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
KIT = (HERE.parent / "_kit" / "kit.css").read_text()
TEMPLATE = pathlib.Path.home() / ".claude/skills/ui-mockups/template.html"

N = 9

# --- the (fictional) puzzle: same on every frame ---------------------------
GIVENS = {(0, 4): "7", (2, 2): "3", (4, 0): "1", (4, 8): "9", (6, 6): "5", (8, 4): "2", (3, 5): "6", (1, 7): "4"}
THERMO = [(7, 0), (6, 0), (5, 1), (5, 2), (4, 3)]
WHISPER = [(0, 6), (1, 6), (2, 7), (3, 7), (3, 8)]
CAGES = [([(0, 0), (0, 1), (1, 0)], "12"), ([(7, 7), (7, 8), (8, 8)], "20")]
BASE_ENTERED = {(1, 1): "5", (5, 1): "4", (7, 0): "2"}
BASE_CORNER = {(6, 0): "38", (0, 7): "19"}
BASE_CENTRE = {(2, 6): "268", (5, 2): "56"}


def edges(cells, size, x0=0.0, y0=0.0):
    """Outer edges of a set of cells, as SVG path data."""
    s = set(cells)
    d = []
    for r, c in s:
        x, y = x0 + c * size, y0 + r * size
        if (r - 1, c) not in s: d.append(f"M{x:.1f},{y:.1f}h{size:.1f}")
        if (r + 1, c) not in s: d.append(f"M{x:.1f},{y + size:.1f}h{size:.1f}")
        if (r, c - 1) not in s: d.append(f"M{x:.1f},{y:.1f}v{size:.1f}")
        if (r, c + 1) not in s: d.append(f"M{x + size:.1f},{y:.1f}v{size:.1f}")
    return "".join(d)


def cage_path(cells, size, inset=4.0):
    s = set(cells)
    d = []
    for r, c in s:
        x, y = c * size, r * size
        L, R = (r, c - 1) in s, (r, c + 1) in s
        U, D = (r - 1, c) in s, (r + 1, c) in s
        a = x if L else x + inset
        b = x + size if R else x + size - inset
        if not U: d.append(f"M{a:.1f},{y + inset:.1f}H{b:.1f}")
        if not D: d.append(f"M{a:.1f},{y + size - inset:.1f}H{b:.1f}")
        a = y if U else y + inset
        b = y + size if D else y + size - inset
        if not L: d.append(f"M{x + inset:.1f},{a:.1f}V{b:.1f}")
        if not R: d.append(f"M{x + size - inset:.1f},{a:.1f}V{b:.1f}")
    return "".join(d)


def centre(rc, size):
    return (rc[1] + 0.5) * size, (rc[0] + 0.5) * size


def board(size=41, entered=None, partner_entered=None, corner=None, centre_marks=None,
          colours=None, select=(), partner_select=(), links=(), order=None, ping=None):
    entered = {**BASE_ENTERED, **(entered or {})}
    corner = {**BASE_CORNER, **(corner or {})}
    centre_marks = {**BASE_CENTRE, **(centre_marks or {})}
    partner_entered = partner_entered or {}
    colours = colours or {}
    W = size * N
    o = [f'<svg width="{W}" height="{W}" viewBox="-2 -2 {W + 4} {W + 4}" style="display:block">',
         f'<rect class="sv-bg" x="0" y="0" width="{W}" height="{W}"/>']
    for rc, cls in colours.items():
        o.append(f'<rect class="sv-{cls}" x="{rc[1] * size}" y="{rc[0] * size}" width="{size}" height="{size}"/>')
    for rc in select:
        o.append(f'<rect class="sv-select" x="{rc[1] * size}" y="{rc[0] * size}" width="{size}" height="{size}"/>')
    # setter's drawing: thermo, whisper
    pts = " ".join("%.1f,%.1f" % centre(rc, size) for rc in THERMO)
    o.append(f'<polyline class="sv-thermo" stroke-width="{size * 0.32:.1f}" points="{pts}"/>')
    bx, by = centre(THERMO[0], size)
    o.append(f'<circle class="sv-thermo-bulb" cx="{bx:.1f}" cy="{by:.1f}" r="{size * 0.4:.1f}"/>')
    pts = " ".join("%.1f,%.1f" % centre(rc, size) for rc in WHISPER)
    o.append(f'<polyline class="sv-whisper" stroke-width="{size * 0.2:.1f}" points="{pts}"/>')
    # grid
    for i in range(1, N):
        if i % 3:
            o.append(f'<path class="sv-thin" d="M{i * size},0V{W}M0,{i * size}H{W}"/>')
    for i in range(0, N + 1, 3):
        o.append(f'<path class="sv-thick" d="M{i * size},0V{W}M0,{i * size}H{W}"/>')
    for cells, total in CAGES:
        o.append(f'<path class="sv-cage" d="{cage_path(cells, size)}"/>')
        r, c = min(cells)
        o.append(f'<rect class="sv-cage-sum-bg" x="{c * size + 2}" y="{r * size + 2}" width="15" height="11"/>')
        o.append(f'<text class="sv-cage-sum" x="{c * size + 3}" y="{r * size + 11}">{total}</text>')
    # links (chain colouring)
    for a, b in links:
        (x1, y1), (x2, y2) = centre(a, size), centre(b, size)
        o.append(f'<line class="sv-link" x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}"/>')
        for x, y in ((x1, y1), (x2, y2)):
            o.append(f'<circle class="sv-link-dot" cx="{x:.1f}" cy="{y:.1f}" r="3.5"/>')
    # digits and marks
    corner_pos = [(0.22, 0.22), (0.78, 0.22), (0.22, 0.78), (0.78, 0.78), (0.5, 0.22), (0.5, 0.78)]
    for rc, d in GIVENS.items():
        x, y = centre(rc, size)
        o.append(f'<text class="sv-given" x="{x:.1f}" y="{y:.1f}">{d}</text>')
    for mapping, extra in ((entered, ""), (partner_entered, " partner")):
        for rc, d in mapping.items():
            x, y = centre(rc, size)
            o.append(f'<text class="sv-entered{extra}" x="{x:.1f}" y="{y:.1f}">{d}</text>')
    for rc, ds in corner.items():
        for i, d in enumerate(ds):
            px, py = corner_pos[i]
            o.append(f'<text class="sv-corner" x="{(rc[1] + px) * size:.1f}" y="{(rc[0] + py) * size:.1f}">{d}</text>')
    for rc, ds in centre_marks.items():
        x, y = centre(rc, size)
        o.append(f'<text class="sv-centre" x="{x:.1f}" y="{y:.1f}">{ds}</text>')
    for rc, n in (order or {}).items():
        o.append(f'<text class="sv-order" x="{rc[1] * size + size - 10}" y="{rc[0] * size + 10}">{n}</text>')
    if select:
        o.append(f'<path class="sv-select-edge" d="{edges(select, size)}"/>')
    if partner_select:
        o.append(f'<path class="sv-partner-edge" d="{edges(partner_select, size)}"/>')
    if ping:
        x, y = centre(ping, size)
        for rad, w in ((size * 0.55, 3), (size * 0.85, 2), (size * 1.15, 1)):
            o.append(f'<circle class="sv-ping" cx="{x:.1f}" cy="{y:.1f}" r="{rad:.1f}" stroke-width="{w}"/>')
    o.append("</svg>")
    return "".join(o)


# --- screen pieces ----------------------------------------------------------
def topbar(extra=""):
    return f'''<div class="topbar"><span class="icon-btn">‹</span>
<div class="title"><b>Thermal Drift</b><small>by Ines Moreau · thermo, whispers, killer</small></div>
{extra}<span class="timer">12:41</span><span class="icon-btn">⋯</span></div>'''


def screen(body, h=844):
    return f'<div class="rv-frame" data-w="390" data-h="{h}" KEY><div class="app" style="background:var(--bg)">{body}</div></div>'


def abs_(x, y, w, inner, h=None, extra=""):
    hh = f"height:{h}px;" if h else ""
    return f'<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;{hh}{extra}">{inner}</div>'


def modebar(on="Digit", items=("Digit", "Corner", "Centre", "Colour", "Pen")):
    return '<div class="modebar">' + "".join(
        f'<span class="{"on" if i == on else ""}">{i}</span>' for i in items) + "</div>"


def pad_1a(press=None):
    keys = []
    for i, d in enumerate("123456789"):
        keys.append(f'<div class="key{" press" if d == press else ""}">{d}</div>')
        if i % 3 == 2:
            keys.append(['<div class="key fn">↶</div>', '<div class="key fn">↷</div>', '<div class="key fn">⌫</div>'][i // 3])
    return f'<div class="pad" style="grid-template-columns:repeat(4,1fr);grid-auto-rows:62px">{"".join(keys)}</div>'


def pad_1b(swipe=None):
    keys = []
    for d in "123456789":
        hint = '<small style="top:5px;right:8px">◹</small><small style="bottom:4px">•</small>'
        cls = " press" if d == swipe else ""
        keys.append(f'<div class="key{cls}">{d}{hint}</div>')
    return f'<div class="pad" style="grid-template-columns:repeat(3,1fr);grid-auto-rows:70px">{"".join(keys)}</div>'


def colour_pad(chain=False, nxt="B"):
    sw = "".join(f'<div class="key"><div class="swatch bg-c{i}"></div></div>' for i in range(1, 10))
    pad = f'<div class="pad" style="grid-template-columns:repeat(5,1fr);grid-auto-rows:52px">{sw}<div class="key fn">⌫</div></div>'
    if not chain:
        return pad
    bar = f'''<div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">
<span class="chip on">⇄ Alternate</span>
<span class="chip"><span class="avatar" style="width:16px;height:16px;border-radius:4px;background:var(--c3)"></span>A</span>
<span class="chip"><span class="avatar" style="width:16px;height:16px;border-radius:4px;background:var(--c5)"></span>B</span>
<span class="hint" style="margin-left:auto">next tap: <b>{nxt}</b></span></div>'''
    return bar + pad


BX, BY = 10, 96   # board origin on the phone
SIZE = 41


def phone(board_svg, tools, top=None, overlay="", board_y=BY):
    return screen(abs_(0, 24, 390, top or topbar()) + abs_(BX - 2, board_y, 374, board_svg) + tools + overlay)


def tools_at(y, inner):
    return abs_(12, y, 366, inner)


TOOL_Y = BY + SIZE * N + 14  # 479

# --- scenes -----------------------------------------------------------------
drag = [(3, 1), (3, 2), (3, 3), (2, 3)]
v1a_digit = phone(board(select=drag),
                  tools_at(TOOL_Y, modebar("Digit") + '<div style="height:10px"></div>' + pad_1a("6")),
                  overlay=abs_(12, 440 + 14 + 330, 366, '<p class="hint" style="text-align:center;margin:0">Drag across cells to select · tap a mode, then a digit</p>'))
v1a_centre = phone(board(select=[(2, 6), (2, 8)], centre_marks={(2, 8): "26"}),
                   tools_at(TOOL_Y, modebar("Centre") + '<div style="height:10px"></div>' + pad_1a("2")))
v1b_rest = phone(board(select=[(6, 1)]),
                 tools_at(TOOL_Y, '<div style="display:flex;gap:8px;margin-bottom:8px"><span class="chip on">Digits</span><span class="chip">Colour</span><span class="chip">Pen</span><span class="chip" style="margin-left:auto">↶</span><span class="chip">↷</span><span class="chip">⌫</span></div>' + pad_1b()),
                 overlay=abs_(12, 818 - 14, 366, '<p class="hint" style="text-align:center;margin:0">tap = digit · flick ↗ = corner · flick ↓ = centre</p>'))
v1b_flick = phone(board(select=[(6, 1)], corner={(6, 1): "7"}),
                  tools_at(TOOL_Y, '<div style="display:flex;gap:8px;margin-bottom:8px"><span class="chip on">Digits</span><span class="chip">Colour</span><span class="chip">Pen</span><span class="chip" style="margin-left:auto">↶</span><span class="chip">↷</span><span class="chip">⌫</span></div>' + pad_1b("7")),
                  overlay=abs_(150, TOOL_Y + 120, 160, '<span class="toast">↗ corner 7</span>'))

chain_cells = [(1, 3), (1, 5), (4, 5), (4, 2), (7, 2)]
chain_cols = {rc: ("c3" if i % 2 == 0 else "c5") for i, rc in enumerate(chain_cells)}
chain_order = {rc: i + 1 for i, rc in enumerate(chain_cells)}
v2a = phone(board(colours=chain_cols, order=chain_order, select=[(7, 2)]),
            tools_at(TOOL_Y, modebar("Colour") + '<div style="height:10px"></div>' + colour_pad(chain=True, nxt="B")))
v2a_flip = phone(board(colours={rc: ("c5" if c == "c3" else "c3") for rc, c in chain_cols.items()}, order=chain_order),
                 tools_at(TOOL_Y, modebar("Colour") + '<div style="height:10px"></div>' + colour_pad(chain=True, nxt="A")),
                 overlay=abs_(110, TOOL_Y - 52, 200, '<span class="toast">Swapped A ⇄ B on 5 cells</span>'))
links = list(zip(chain_cells, chain_cells[1:]))
v2b = phone(board(colours=chain_cols, links=links),
            tools_at(TOOL_Y, modebar("Colour") + '<div style="height:10px"></div>' + '<div style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><span class="chip on">⟷ Link</span><span class="hint">drag from a coloured cell to link the opposite colour</span></div>' + colour_pad()))
v2b_conflict = phone(board(colours={**chain_cols, (7, 5): "c3"}, links=links + [((7, 2), (7, 5))]),
                     tools_at(TOOL_Y, modebar("Colour") + '<div style="height:10px"></div>' + colour_pad()),
                     overlay=abs_(70, TOOL_Y - 52, 280, '<span class="toast">Contradiction: chain closes on A–A</span>'))

partner_sel = [(5, 6), (5, 7), (6, 7)]
call_pill = '<span class="pill"><span class="avatar partner">S</span>Sara · 🎙</span>'
v3a = phone(board(partner_select=partner_sel, select=[(1, 1)], partner_entered={(6, 8): "8"}, ping=(5, 7)),
            tools_at(TOOL_Y, modebar("Digit") + '<div style="height:10px"></div>' + pad_1a()),
            top=topbar(call_pill),
            overlay=abs_(BX + SIZE * 7 - 80, BY + SIZE * 5 - 34, 120, '<span class="toast" style="background:var(--partner)">Sara: look</span>'))
v3a_video = phone(board(partner_select=partner_sel, select=[(1, 1)]),
                  tools_at(TOOL_Y, modebar("Digit") + '<div style="height:10px"></div>' + pad_1a()),
                  top=topbar(call_pill),
                  overlay=abs_(282, TOOL_Y - 150, 96, '<div class="video" style="height:128px"><span>Sara</span></div>'))
SMALL = 36
v3b = screen(abs_(0, 24, 390, topbar()) +
             abs_(12, 80, 366, '<div style="display:flex;gap:8px"><div class="video" style="flex:1;height:96px"><span>Sara</span></div><div class="video" style="flex:1;height:96px"><span>You</span></div></div>') +
             abs_(30, 186, 330, board(size=SMALL, partner_select=partner_sel, select=[(1, 1)], ping=(5, 7))) +
             abs_(12, 186 + SMALL * 9 + 12, 366, modebar("Digit") + '<div style="height:8px"></div>' + pad_1a()))

frames = dict(v1a_digit=v1a_digit, v1a_centre=v1a_centre, v1b_rest=v1b_rest, v1b_flick=v1b_flick,
              v2a=v2a, v2a_flip=v2a_flip, v2b=v2b, v2b_conflict=v2b_conflict, v3a=v3a, v3a_video=v3a_video, v3b=v3b)


def f(name, key=False, crop=None):
    s = frames[name].replace(" KEY", (" data-key" if key else "") + (f' data-crop="{crop}"' if crop else ""))
    return s


CROP_TOOLS = f"0,{TOOL_Y - 60},390,{844 - TOOL_Y + 60}"
CROP_BOARD = f"0,24,390,{BY + SIZE * N + 10 - 24}"

def main():
    global PAGE
    PAGE = (HERE / "page.html").read_text()
    for name in frames:
        PAGE = PAGE.replace("{{%s}}" % name, f(name))
        PAGE = PAGE.replace("{{%s:key}}" % name, f(name, key=True, crop=CROP_TOOLS if name.startswith("v1") else CROP_BOARD))

    tpl = TEMPLATE.read_text()
    head = tpl[: tpl.index("<body>")]
    head = re.sub(r"<title>.*?</title>", "<title>Solving screen — design review, round 1</title>", head)
    head = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), head)
    script = tpl[tpl.index("<script>"):]
    (HERE / "solve.html").write_text(head + "<body>\n" + PAGE + "\n" + script)
    print("wrote", HERE / "solve.html")


if __name__ == "__main__":
    main()
