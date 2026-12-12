#!/usr/bin/env python3
"""Build design/solve-paths/solve-paths.html (round 1: the map of solve paths).

Reuses design/solve/build.py (screen, abs_, board helpers) and the skill
template, like design/solve-story/build.py.
"""
import importlib.util
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("solve_build", HERE.parent / "solve" / "build.py")
sb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sb)
KIT = (HERE.parent / "_kit" / "kit.css").read_text()
abs_, screen = sb.abs_, sb.screen

# ---------------------------------------------------------------------------
# Data: one puzzle, three crowd sizes. Boxes are numbered 1-9 for people.

YOU = [5, 2, 8, 4, 6, 1, 3, 7, 9]
# Opening trees (box, count, mine, children), three steps deep.
TREES = {
    "n1": ("Only you", 1, [(5, 1, True, [(2, 1, True, [(8, 1, True, [])])])]),
    "n3": ("3 solves", 3, [
        (5, 2, True, [(2, 1, True, [(8, 1, True, [])]), (8, 1, False, [(2, 1, False, [])])]),
        (3, 1, False, [(6, 1, False, [(9, 1, False, [])])]),
    ]),
    "n40": ("40 solves", 40, [
        (5, 26, True, [(8, 14, False, [(2, 9, False, []), (4, 5, False, [])]),
                       (2, 9, True, [(8, 9, True, [])]),
                       (4, 3, False, [(6, 3, False, [])])]),
        (3, 10, False, [(6, 8, False, [(9, 8, False, [])]), (2, 2, False, [(1, 2, False, [])])]),
        (7, 4, False, [(8, 4, False, [(9, 4, False, [])])]),
    ]),
}
HEADLINE = {
    "n1": ("You broke in at the centre box.", "You're the first to share a route for this puzzle. Others appear here as they finish."),
    "n3": ("You broke in at the centre box, like one other solver.", "They went on to box 8, you to box 2. A third started in box 3."),
    "n40": ("You broke in at the centre box, like 26 of 40 solvers.", "Most went on to box 8; you and 8 others took box 2."),
}
STATES = [("n1", "Only you"), ("n3", "3 solves"), ("n40", "40 solves")]


def glyph(box, seen=(), mine=False, s=10, gap=2, x=0, y=0):
    """A 3x3 grid of boxes: the step's box solid, earlier boxes of the path tinted."""
    o = []
    for b in range(1, 10):
        r, c = (b - 1) // 3, (b - 1) % 3
        bx, by = x + c * (s + gap), y + r * (s + gap)
        if b == box:
            st = f"fill:var({'--me' if mine else '--ink'})"
        elif b in seen:
            st = "fill:color-mix(in srgb, var(--ink) 30%, var(--surface))"
        else:
            st = "fill:var(--surface);stroke:var(--ink-3);stroke-width:1"
        o.append(f'<rect x="{bx}" y="{by}" width="{s}" height="{s}" rx="1.5" style="{st}"/>')
    return "".join(o)


def glyph_svg(box, seen=(), mine=False, s=10):
    w = 3 * s + 4
    return f'<svg width="{w + 2}" height="{w + 2}" viewBox="-1 -1 {w + 2} {w + 2}" style="display:block">{glyph(box, seen, mine, s)}</svg>'


def topbar(sub="Solved in 39:12 with Sara"):
    return abs_(0, 24, 390, f'<div class="topbar"><span class="icon-btn">‹</span><div class="title"><b>Thermal Drift</b><small>{sub}</small></div><span style="color:var(--me);font-weight:600;padding:0 10px">Share</span></div>')


def tabs(on="Routes"):
    return abs_(16, 80, 358, sb.modebar(on, ("Your solve", "Routes")))


# ---------------------------------------------------------------------------
# 1A Opening tree

def tree_svg(key, W=358, H=330):
    label, n, roots = TREES[key]
    rows = [22, 120, 218, 306]  # y of start, step 1, step 2, step 3 node centres
    leaves = []

    def count_leaves(node):
        return max(1, sum(count_leaves(ch) for ch in node[3]))

    total = sum(count_leaves(r) for r in roots)
    pos = []  # (x, y, box, count, mine, seen, parent xy)

    def place(node, depth, x0, x1, parent, seen):
        box, cnt, mine, kids = node
        x = (x0 + x1) / 2
        y = rows[depth]
        pos.append((x, y, box, cnt, mine, seen, parent))
        span = x1 - x0
        acc = x0
        for ch in kids:
            w = span * count_leaves(ch) / count_leaves(node)
            place(ch, depth + 1, acc, acc + w, (x, y), seen + (box,))
            acc += w

    acc = 8
    for r in roots:
        w = (W - 16) * count_leaves(r) / total
        place(r, 1, acc, acc + w, (W / 2, rows[0]), ())
        acc += w

    edges, nodes = [], []
    for x, y, box, cnt, mine, seen, (px, py) in pos:
        sw = 2 + 8 * cnt / n
        col = "--me" if mine else "--ink-3"
        sy = py + (6 if py == rows[0] else 34)
        edges.append(f'<path d="M{px:.1f},{sy:.1f} C{px:.1f},{(sy + y) / 2:.1f} {x:.1f},{(sy + y) / 2:.1f} {x:.1f},{y - 22:.1f}" style="fill:none;stroke:var({col});stroke-width:{sw:.1f};stroke-linecap:round"/>')
        g = 8
        gw = 3 * g + 4
        ring = f'<rect x="{x - gw / 2 - 4:.1f}" y="{y - gw / 2 - 4:.1f}" width="{gw + 8}" height="{gw + 8}" rx="6" style="fill:var(--surface);stroke:var({"--me" if mine else "--line"});stroke-width:{2.5 if mine else 1}"/>'
        nodes.append(ring + glyph(box, seen, mine, g, 2, x - gw / 2, y - gw / 2))
        who = f"{cnt}" + (" · you" if mine else "")
        nodes.append(f'<text x="{x:.1f}" y="{y + gw / 2 + 16:.1f}" class="sv-order" text-anchor="middle" style="font-size:11px">{who}</text>')
    start = f'<text x="{W / 2}" y="{rows[0] - 4}" class="sv-order" text-anchor="middle" style="font-size:12px">Start · {label.lower()}</text>'
    steps = "".join(f'<text x="0" y="{y - 30}" class="sv-order" style="font-size:10px">STEP {i}</text>' for i, y in enumerate(rows[1:], 1))
    return f'<svg width="{W}" height="{H + 20}" style="display:block">{steps}{start}{"".join(edges)}{"".join(nodes)}</svg>'


def route_row(route, mine=True, s=7):
    return '<div style="display:flex;gap:6px;align-items:center;flex-wrap:nowrap">' + "".join(
        glyph_svg(b, route[:i], mine, s) for i, b in enumerate(route)) + "</div>"


def headline(key, y=140):
    a, b = HEADLINE[key]
    return abs_(16, y, 358, f'<p style="margin:0;font-size:17px;font-weight:700;color:var(--ink)">{a}</p><p style="margin:4px 0 0;font-size:14px;color:var(--ink-2)">{b}</p>')


def frame_1a(key):
    legend = ('<div style="display:flex;gap:14px;align-items:center;font-size:12px;color:var(--ink-2)">'
              '<span><svg width="22" height="8"><path d="M1,4H21" style="stroke:var(--me);stroke-width:4;stroke-linecap:round"/></svg> your route, with Sara</span>'
              '<span><svg width="22" height="8"><path d="M1,4H21" style="stroke:var(--ink-3);stroke-width:2;stroke-linecap:round"/></svg> others · thicker = more</span></div>')
    body = (topbar() + tabs() + headline(key) +
            abs_(16, 238, 358, f'<div class="rv-diff">{tree_svg(key)}</div>') +
            abs_(16, 598, 358, legend) +
            abs_(16, 632, 358, '<p class="section" style="margin-top:0">Your whole route</p>' + route_row(YOU) +
                 '<p class="hint" style="margin:10px 0 0">After step 3 every route converges on the same solution. Tap a box to replay from there.</p>') +
            abs_(16, 790, 358, f'<p class="hint" style="margin:0;text-align:center">Routes are anonymous · {TREES[key][1]} shared</p>'))
    return screen(body)


# ---------------------------------------------------------------------------
# 1B Fill-order map

RANK_YOU = {b: i for i, b in enumerate(YOU)}
# Everyone (mean box order, 0 = earliest), per crowd size.
RANK_ALL = {
    "n1": RANK_YOU,
    "n3": {5: 0.3, 2: 2.0, 8: 1.7, 3: 2.0, 6: 3.0, 4: 4.7, 9: 4.3, 1: 6.3, 7: 6.7},
    "n40": {5: 0.7, 3: 1.6, 8: 2.0, 2: 2.6, 6: 3.4, 4: 4.6, 9: 5.0, 7: 6.2, 1: 6.9},
}
GIVENS = {(0, 4): "7", (2, 2): "3", (4, 0): "1", (4, 8): "9", (6, 6): "5", (8, 4): "2", (5, 3): "6", (1, 7): "4", (4, 4): "8"}


def heat_board(ranks, size=33):
    W = size * 9
    o = [f'<svg width="{W + 4}" height="{W + 4}" viewBox="-2 -2 {W + 4} {W + 4}" style="display:block">', f'<rect class="sv-bg" width="{W}" height="{W}"/>']
    order = sorted(ranks, key=lambda b: ranks[b])
    for r in range(9):
        for c in range(9):
            b = (r // 3) * 3 + c // 3 + 1
            if (r, c) in GIVENS:
                continue
            # within a box, cells nearer the box's break-in cell settle a bit earlier
            jitter = ((r * 7 + c * 3) % 9) / 9
            k = (ranks[b] + jitter) / 9.5
            pct = round(46 - 40 * k)
            o.append(f'<rect x="{c * size}" y="{r * size}" width="{size}" height="{size}" style="fill:color-mix(in srgb, var(--me) {pct}%, var(--surface))"/>')
    for i in range(10):
        cls = "sv-thick" if i % 3 == 0 else "sv-thin"
        o.append(f'<path class="{cls}" d="M{i * size},0V{W}M0,{i * size}H{W}"/>')
    for (r, c), d in GIVENS.items():
        o.append(f'<text class="sv-given" x="{c * size + size / 2}" y="{r * size + size / 2}" style="font-size:20px">{d}</text>')
    for i, b in enumerate(order):
        cx, cy = ((b - 1) % 3) * 3 * size + 1.5 * size + 22, ((b - 1) // 3) * 3 * size + 1.5 * size - 22
        o.append(f'<circle cx="{cx}" cy="{cy}" r="11" style="fill:var(--surface);stroke:var(--ink);stroke-width:1.5"/>'
                 f'<text x="{cx}" y="{cy + 0.5}" class="bc-txt" style="font:700 12px var(--font-ui);fill:var(--ink)">{i + 1}</text>')
    o.append("</svg>")
    return "".join(o)


def scale_legend():
    stops = "".join(f'<span style="flex:1;height:10px;background:color-mix(in srgb, var(--me) {p}%, var(--surface))"></span>' for p in (46, 36, 26, 16, 6))
    return (f'<div style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--ink-2)"><span>earlier</span>'
            f'<span style="display:flex;flex:1;border:1px solid var(--ink-3);border-radius:3px;overflow:hidden">{stops}</span><span>later</span></div>'
            '<p class="hint" style="margin:6px 0 0">Numbers show the order the boxes were finished.</p>')


def frame_1b(key, who="everyone"):
    n = TREES[key][1]
    chips = (f'<div style="display:flex;gap:8px"><span class="chip {"on" if who == "you" else ""}">You &amp; Sara</span>'
             f'<span class="chip {"on" if who == "everyone" else ""}">Everyone ({n})</span></div>')
    ranks = RANK_YOU if who == "you" else RANK_ALL[key]
    body = (topbar() + tabs() + headline(key) + abs_(16, 232, 358, chips) +
            abs_(44, 276, 310, f'<div class="rv-diff">{heat_board(ranks, 32)}</div>') +
            abs_(16, 596, 358, scale_legend()) +
            abs_(16, 664, 358, '<p class="section" style="margin-top:0">Your route</p>' + route_row(YOU)) +
            abs_(16, 790, 358, f'<p class="hint" style="margin:0;text-align:center">Routes are anonymous · {n} shared</p>'))
    return screen(body)


# ---------------------------------------------------------------------------
# 1C Route list

GROUPS = {
    "n1": [],
    "n3": [("Another solver", [5, 8, 2, 4, 6, 3, 1, 9, 7], "Same start, then box 8"),
           ("Another solver", [3, 6, 9, 5, 8, 2, 1, 4, 7], "Started in box 3")],
    "n40": [("25 others", [5, 8, 2, 4, 6, 1, 3, 9, 7], "Same start · most common route"),
            ("8 others", [5, 2, 8, 4, 6, 3, 1, 7, 9], "Same first three as you"),
            ("10 others", [3, 6, 9, 5, 8, 2, 1, 4, 7], "Started in box 3"),
            ("4 others", [7, 8, 9, 5, 4, 1, 2, 3, 6], "Started in box 7")],
}


def frame_1c(key):
    rows = [('You &amp; Sara', YOU, "Your route", True)] + [(a, r, d, False) for a, r, d in GROUPS[key]]
    html = ""
    for who, route, note, mine in rows:
        html += (f'<div class="lrow" style="flex-direction:column;align-items:stretch;gap:6px">'
                 f'<div style="display:flex;justify-content:space-between"><b style="font-size:15px;color:var({"--me" if mine else "--ink"})">{who}</b>'
                 f'<small style="color:var(--ink-2);font-size:13px">{note}</small></div>{route_row(route, mine, 6)}</div>')
    if key == "n1":
        html += '<p class="hint" style="margin:14px 0 0">No one else has shared a route yet. When they do, theirs appear here, grouped by how they started.</p>'
    body = (topbar() + tabs() + headline(key) + abs_(16, 232, 358, f'<div class="rv-diff">{html}</div>') +
            abs_(16, 790, 358, f'<p class="hint" style="margin:0;text-align:center">Routes are anonymous · {TREES[key][1]} shared</p>'))
    return screen(body)


# ---------------------------------------------------------------------------
# 2: where it lives. 3: asking to share.

NOW = re.search(r'<section class="rv-view" id="8A"[\s\S]*?(<div class="rv-frame"[\s\S]*?)</div>\n</section>',
                (HERE.parent / "solve-story" / "solve-story.html").read_text()).group(1).replace(" data-key", " KEY")


def frame_2b():
    """Routes as a section under the progress curve: the Story screen scrolled down."""
    curve_stub = abs_(16, 84, 358, '<p class="section" style="margin-top:0">Progress over time</p><div style="height:90px;border-bottom:1px solid var(--line);position:relative"><svg width="358" height="90"><path d="M8,84 L60,76 L120,74 L150,50 L200,34 L260,20 L350,8" style="fill:none;stroke:var(--ink);stroke-width:2"/></svg></div>'
                      '<p class="hint" style="margin:6px 0 0">Replay board and controls above · scroll for routes</p>')
    sect = abs_(16, 230, 358, f'<div class="rv-diff"><p class="section" style="margin-top:0">How others played it</p>'
                f'<p style="margin:0;font-size:15px;font-weight:700">{HEADLINE["n40"][0]}</p><p style="margin:4px 0 8px;font-size:14px;color:var(--ink-2)">{HEADLINE["n40"][1]}</p>'
                f'{tree_svg("n40", 358, 330)}</div>')
    return screen(topbar() + curve_stub + sect)


def frame_3a():
    sheet = ('<div class="sheet"><div class="grabber"></div><h3>Solved! Add your route to the map?</h3>'
             '<p style="margin:0 0 12px;font-size:14px;color:var(--ink-2)">Only the order you finished the boxes in is shared. No names, times or digits.</p>'
             f'<div style="display:flex;justify-content:center;margin:4px 0 14px">{route_row(YOU, True, 7)}</div>'
             '<div class="lrow"><div class="lbl">Always add my routes<small>Change this in Settings</small></div><span class="switch"></span></div>'
             '<div style="display:grid;gap:8px;margin-top:14px"><span class="btn-lg">Add route and see the map</span><span class="btn-lg text">Not now</span></div></div>')
    board = abs_(20, 90, 350, sb.board(size=38.8))
    return screen(topbar("Solved in 39:12 with Sara") + board + '<div class="scrim"></div>' + abs_(0, 444, 390, f'<div class="rv-diff">{sheet}</div>'))


def frame_3b():
    rows = ('<p class="section">Sharing</p>'
            '<div class="lrow rv-diff"><div class="lbl">Add my routes to puzzle maps<small>Only box order is shared: no names, times or digits</small></div><span class="switch"></span></div>'
            '<div class="lrow"><div class="lbl">Show others\' routes after solving<small>Anonymous</small></div><span class="switch on"></span></div>')
    body = abs_(0, 24, 390, '<div class="topbar"><span class="icon-btn">‹</span><div class="title"><b>Settings</b></div></div>') + abs_(16, 80, 358, rows)
    return screen(body)


# ---------------------------------------------------------------------------

def states(builder, keyed="n3", crop=None):
    btns = "".join(f'<button data-state="{k}">{lbl}</button>' for k, lbl in STATES)
    out = f'<div class="rv-states">{btns}</div>'
    for k, _ in STATES:
        f = builder(k)
        f = f.replace(" KEY", f' data-key data-crop="{crop}"' if k == keyed and crop else (" data-key" if k == keyed else ""))
        out += f'<div class="rv-state" data-state="{k}">{f}</div>'
    return out


def key(frame, crop=None):
    return frame.replace(" KEY", f' data-key data-crop="{crop}"' if crop else " data-key")


CROP1 = "0,130,390,480"
S = {
    "1A": states(frame_1a, "n40", CROP1),
    "1B": states(lambda k: frame_1b(k), "n40", CROP1)
          + '<p class="rv-notes">Toggle <b>You &amp; Sara</b>:</p>' + frame_1b("n40", "you").replace(" KEY", ""),
    "1C": states(frame_1c, "n40", CROP1),
    "Now": key(NOW),
    "2A": key(frame_1a("n40"), "0,60,390,120"),
    "2B": key(frame_2b(), "0,60,390,240"),
    "3A": key(frame_3a(), "0,430,390,414"),
    "3B": key(frame_3b(), "0,60,390,240"),
}

PAGE = (HERE / "page.html").read_text()
for k, v in S.items():
    PAGE = PAGE.replace("{{%s}}" % k, v)
tpl = sb.TEMPLATE.read_text()
head = tpl[: tpl.index("<body>")]
head = re.sub(r"<title>.*?</title>", "<title>Solve paths — design review, round 1</title>", head)
head = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), head)
(HERE / "solve-paths.html").write_text(head + "<body>\n" + PAGE + "\n" + tpl[tpl.index("<script>"):])
print("wrote", HERE / "solve-paths.html")
