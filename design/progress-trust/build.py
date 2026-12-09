#!/usr/bin/env python3
"""Build design/progress-trust/progress-trust.html (round 1).

    python3 design/progress-trust/build.py

Reuses the board drawing in design/solve/build.py and pastes
design/_kit/kit.css into the ui-mockups template. Stdlib only.
"""
import importlib.util
import pathlib
import random
import re

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("solve_build", HERE.parent / "solve" / "build.py")
sb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sb)
KIT = (HERE.parent / "_kit" / "kit.css").read_text()

N = 9
CELLS = [(r, c) for r in range(N) for c in range(N)]


def solution(perm):
    return {(r, c): str(perm[(3 * (r % 3) + r // 3 + c) % 9]) for r, c in CELLS}


# --- the puzzles (fictional) -------------------------------------------------
TD = solution([4, 9, 2, 7, 5, 1, 8, 6, 3])  # Thermal Drift
TD_GIVENS = {rc: TD[rc] for rc in sb.GIVENS}
_free = [rc for rc in CELLS if rc not in TD_GIVENS]
random.Random(3).shuffle(_free)
CORNER = {_free[0]: "38", _free[1]: "19"}
CENTRE = {_free[2]: "268", _free[3]: "56"}
TD_ENTERED = {rc: TD[rc] for rc in _free[4:42]}  # 38 of 73
SESSION = _free[34:42]  # placed in the session just left (2B draws these in)
LAST = _free[41]
sb.GIVENS, sb.BASE_ENTERED, sb.BASE_CORNER, sb.BASE_CENTRE = TD_GIVENS, {}, {}, {}


def scaled(svg, px):
    return re.sub(r'width="[\d.]+" height="[\d.]+"', f'width="{px}" height="{px}"', svg, count=1)


def hero(px, entered=True, marks=True, last=True, faded=()):
    ent = {rc: d for rc, d in TD_ENTERED.items() if rc not in faded} if entered else {}
    svg = sb.board(size=41, entered=ent,
                   corner=CORNER if marks else {}, centre_marks=CENTRE if marks else {},
                   select=[LAST] if last else ())
    if faded:  # this session's digits, drawing in
        extra = "".join(
            f'<text class="sv-entered" style="opacity:.35" x="{(c + .5) * 41:.1f}" y="{(r + .5) * 41:.1f}">{TD[(r, c)]}</text>'
            f'<circle cx="{(c + .5) * 41:.1f}" cy="{(r + .5) * 41:.1f}" r="17" style="fill:none;stroke:var(--rv-mark);stroke-width:2;stroke-dasharray:4 3"/>'
            for r, c in faded)
        svg = svg.replace("</svg>", extra + "</svg>")
    return scaled(svg, px)


def mini(px, seed, filled, cages=False, givens=7, td=False):
    """A small board: grid, givens, the solver's digits (blue), optional cages."""
    if td:
        return hero(px, marks=False, last=False) if filled else hero(px, entered=False, marks=False, last=False)
    rnd = random.Random(seed)
    perm = list(range(1, 10))
    rnd.shuffle(perm)
    sol = solution(perm)
    cells = CELLS[:]
    rnd.shuffle(cells)
    gv = set(cells[:givens])
    ent = cells[givens:givens + filled]
    W = 41 * N
    o = [f'<svg width="{W}" height="{W}" viewBox="-2 -2 {W + 4} {W + 4}" style="display:block">',
         f'<rect class="sv-bg" width="{W}" height="{W}"/>']
    for i in range(1, N):
        if i % 3:
            o.append(f'<path class="sv-thin" d="M{i * 41},0V{W}M0,{i * 41}H{W}"/>')
    for i in range(0, N + 1, 3):
        o.append(f'<path class="sv-thick" d="M{i * 41},0V{W}M0,{i * 41}H{W}"/>')
    if cages:
        for r in range(0, N, 2):
            for c in range(0, N - 1, 3):
                o.append(f'<path class="sv-cage" d="{sb.cage_path([(r, c), (r, c + 1)], 41)}" transform="translate({0},{0})"/>')
    for rc in gv:
        o.append(f'<text class="sv-given" x="{(rc[1] + .5) * 41}" y="{(rc[0] + .5) * 41}">{sol[rc]}</text>')
    for rc in ent:
        o.append(f'<text class="sv-entered" x="{(rc[1] + .5) * 41}" y="{(rc[0] + .5) * 41}">{sol[rc]}</text>')
    o.append("</svg>")
    return scaled("".join(o), px)


# --- shared screen pieces ------------------------------------------------------
CARD = "background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);"
THUMB = "border-radius:var(--radius-sm);overflow:hidden;border:1px solid var(--line);flex:none;"


def screen(body, key=False, crop=None, h=844):
    k = " data-key" if key else ""
    cr = f' data-crop="{crop}"' if crop else ""
    return f'<div class="rv-frame" data-w="390" data-h="{h}"{k}{cr}><div class="app" style="background:var(--bg);position:relative;overflow:hidden">{body}</div></div>'


def header(sub=""):
    return ('<div style="padding:36px 16px 0"><div style="display:flex;align-items:center;margin-bottom:14px">'
            '<h1 class="h1" style="flex:1">Puzzles</h1><span class="icon-btn">⋯</span></div>'
            '<div class="input"><span>⌁</span><span style="flex:1">Paste a puzzle or invite link</span>'
            '<b style="color:var(--me);font-size:15px">Paste</b></div>'
            f'{sub}</div>')


def bar(frac, w="100%"):
    return (f'<div style="height:4px;border-radius:2px;background:var(--line);width:{w}">'
            f'<div style="height:4px;border-radius:2px;background:var(--ink);width:{frac * 100:.0f}%"></div></div>')


def find_row():
    return ('<p class="section">Find puzzles</p><div class="row"><div class="meta"><b>Find puzzles</b>'
            '<small>Where to look, and how to bring one back</small></div><span style="color:var(--ink-3)">›</span></div>')


def lrow(thumb, title, sub, right=""):
    return f'<div class="row"><div style="{THUMB}">{thumb}</div><div class="meta"><b>{title}</b><small>{sub}</small></div>{right}</div>'


IN_PROGRESS = [("Killer Garden", "Rafa Ortiz", 9, 12, 58, "6:02", True), ("Parity Lines", "Mei Tanaka", 21, 30, 72, "18:40", False)]
SOLVED = [("Quiet Corners", "Ines Moreau", 31, "41:07", "with Sara"), ("Little Arrows", "Tom Okafor", 41, "28:15", ""),
          ("Fog Walk", "Rafa Ortiz", 51, "1:02:44", "with Sara"), ("Long Division", "Mei Tanaka", 61, "33:50", "")]


def continue_card(thumb_px, inked):
    t = hero(thumb_px, marks=inked, last=inked) if inked else mini(thumb_px, 0, 0, td=True)
    ring = ' class="rv-diff"' if inked else ""
    return (f'<p class="section">Continue</p><div style="{CARD}display:flex;gap:12px;align-items:center;padding:12px;margin-top:8px">'
            f'<div{ring} style="{THUMB}">{t}</div><div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px">'
            '<b style="font-size:17px">Thermal Drift</b><small style="color:var(--ink-2);font-size:12px">Ines Moreau</small>'
            f'{bar(38 / 73)}<small style="color:var(--ink-2);font-size:12px">38 of 73 · 23:10 · yesterday</small></div></div>')


def library_rows(px, inked):
    o = ['<p class="section">In progress</p>']
    for i, (t, a, seed, n, tot, clock, cages) in enumerate(IN_PROGRESS):
        th = mini(px, seed, n if inked else 0, cages=cages, givens=0 if cages else 7)
        o.append(lrow(th, t, f"{a} · {n}/{tot} · {clock}", '<span class="badge together">together</span>' if i == 0 else ""))
    o.append('<p class="section">Solved</p>')
    for t, a, seed, clock, w in SOLVED[:2]:
        th = mini(px, seed, 74 if inked else 0)
        o.append(lrow(th, t, " · ".join(x for x in (a, f"solved in {clock}", w) if x),
                      '<b style="font-size:13px;color:var(--me)">Story</b>'))
    return "".join(o)


# --- Now ---------------------------------------------------------------------------
def now_library():
    hint = '<p class="hint" style="margin:6px 2px 0">From SudokuPad, f-puzzles, Logic Masters or a video description.</p>'
    body = header(hint) + f'<div style="padding:0 16px">{continue_card(72, False)}{library_rows(44, False)}{find_row()}</div>'
    return screen(body, key=True, crop="0,100,390,400")


def now_empty():
    hint = '<p class="hint" style="margin:6px 2px 0">From SudokuPad, f-puzzles, Logic Masters or a video description.</p>'
    txt = ('<p style="font-size:14px;line-height:20px;color:var(--ink-2);margin:20px 0 0">Puzzles here come from their setters.<br>'
           'Find one you like, copy its link, and paste it above.<br>Or try the board with the demo below.</p>')
    demo = lrow(mini(44, 0, 0, td=True), "Thermal Drift", "Try the board: thermo, whispers, killer")
    return screen(header(hint) + f'<div style="padding:0 16px">{txt}<p class="section">Start here</p>{demo}{find_row()}</div>')


# --- 1A Your desk ---------------------------------------------------------------
def hero_card(inked=True, first=False, diff=True):
    board = hero(196, marks=inked, last=inked) if inked else hero(196, entered=False, marks=False, last=False)
    prog = "0 of 73" if first else "38 of 73"
    when = "thermo, whispers, killer" if first else "23:10 · yesterday"
    btn = "Start" if first else "Continue"
    ring = ' class="rv-diff"' if diff else ""
    return (f'<div style="{CARD}padding:12px;margin-top:14px;display:flex;gap:12px">'
            f'<div{ring} style="{THUMB}">{board}</div>'
            '<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px">'
            '<b style="font-size:17px;line-height:1.2">Thermal Drift</b><small style="color:var(--ink-2);font-size:12px">Ines Moreau</small>'
            f'<div style="flex:1"></div>{bar(0 if first else 38 / 73)}'
            f'<small style="color:var(--ink-2);font-size:12px">{prog}<br>{when}</small>'
            f'<span class="btn btn-primary" style="justify-content:center;margin-top:4px">{btn}</span></div></div>')


def shelf():
    tiles = []
    for t, a, seed, n, tot, clock, cages in IN_PROGRESS + [("Sandwich Tiles", "Tom Okafor", 71, 14, 66, "9:12", False)]:
        tiles.append(f'<div style="width:112px;flex:none"><div style="{THUMB}width:110px">{mini(110, seed, n, cages=cages, givens=0 if cages else 7)}</div>'
                     f'<b style="display:block;font-size:13px;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{t}</b>'
                     f'<div style="margin-top:4px">{bar(n / tot)}</div></div>')
    return ('<p class="section">In progress</p><div class="rv-diff" style="display:flex;gap:12px;margin-top:8px;margin-right:-16px;overflow:hidden">'
            + "".join(tiles) + "</div>")


def solved_grid(n=4):
    tiles = "".join(
        f'<div style="position:relative"><div style="{THUMB}">{mini(78, seed, 74)}</div>'
        '<span class="badge done" style="position:absolute;right:4px;bottom:4px">✓</span></div>'
        for _, _, seed, _, _ in SOLVED[:n])
    return f'<p class="section">Solved</p><div style="display:grid;grid-template-columns:repeat(4,78px);justify-content:space-between;margin-top:8px">{tiles}</div>'


def desk(card=None):
    return screen(header() + f'<div style="padding:0 16px">{card or hero_card()}{shelf()}{solved_grid()}{find_row()}</div>',
                  key=card is None, crop="0,100,390,400")


# --- 1B Gallery -----------------------------------------------------------------------
def gallery():
    def tile(th, title, sub, frac, extra=""):
        return (f'<div style="{CARD}padding:8px;position:relative">{extra}<div style="{THUMB}">{th}</div>'
                f'<b style="display:block;font-size:14px;margin-top:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{title}</b>'
                f'<div style="margin:6px 0 4px">{bar(frac)}</div><small style="color:var(--ink-2);font-size:12px">{sub}</small></div>')
    first = tile(f'<div class="rv-diff">{hero(153, last=True)}</div>', "Thermal Drift", "38/73 · yesterday", 38 / 73)
    g = [first] + [tile(mini(153, seed, n, cages=c, givens=0 if c else 7), t, f"{n}/{tot} · {clock}", n / tot)
                   for t, a, seed, n, tot, clock, c in IN_PROGRESS[:1]]
    s = [tile(mini(153, seed, 74), t, f"✓ {clock}", 1) for t, a, seed, clock, w in SOLVED[:2]]
    grid = "display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px"
    body = header() + (f'<div style="padding:0 16px"><p class="section">In progress</p><div style="{grid}">{"".join(g)}</div>'
                       f'<p class="section">Solved</p><div style="{grid}">{"".join(s)}</div></div>')
    return screen(body, key=True, crop="0,100,390,400")


# --- 1C Inked rows -----------------------------------------------------------------------
def inked_rows():
    body = header() + f'<div style="padding:0 16px">{continue_card(112, True)}{library_rows(44, True)}{find_row()}</div>'
    return screen(body, key=True, crop="0,100,390,400")


# --- 1D Inked rows + gallery Continue card (round 2) ------------------------------
def gallery_continue(first=False):
    board = hero(240, entered=not first, marks=not first, last=not first)
    sub = "0 of 73 · thermo, whispers, killer" if first else "38 of 73 · 23:10 · yesterday"
    return (f'<p class="section">Continue</p><div style="{CARD}padding:12px;margin-top:8px">'
            f'<div class="rv-diff" style="{THUMB}width:240px;margin:0 auto">{board}</div>'
            '<b style="display:block;font-size:17px;margin-top:10px">Thermal Drift</b>'
            '<small style="color:var(--ink-2);font-size:12px">Ines Moreau</small>'
            f'<div style="margin:8px 0 4px">{bar(0 if first else 38 / 73)}</div>'
            f'<small style="color:var(--ink-2);font-size:12px">{sub}</small></div>')


def inked_gallery():
    body = header() + f'<div style="padding:0 16px">{gallery_continue()}{library_rows(44, True)}{find_row()}</div>'
    return screen(body, key=True, crop="0,100,390,400")


# --- 2: leaving a puzzle ----------------------------------------------------------------------
BOARD_Y = 84


def solve_screen(dim=False):
    top = sb.abs_(0, 24, 390, sb.topbar())
    b = sb.abs_(10, BOARD_Y, 370, hero(370))
    tools = sb.abs_(12, 470, 366, sb.modebar() + '<div class="pad" style="grid-template-columns:repeat(5,1fr);grid-template-rows:repeat(2,58px);margin-top:10px">'
                    + "".join(f'<span class="key">{d}</span>' for d in "12345") + "".join(f'<span class="key">{d}</span>' for d in "6789")
                    + '<span class="key fn">⌫</span></div>')
    back = '<div class="rv-diff" style="position:absolute;left:8px;top:28px;width:44px;height:44px;border-radius:22px"></div>' if dim else ""
    return top + b + tools + back


# Hero board rect on the 1A desk: x 29, y 167, size 196 (measured from the frame)
HX, HY, HS = 29, 167, 196


def flight(t):
    x = 10 + (HX - 10) * t
    y = BOARD_Y + (HY - BOARD_Y) * t
    s = 370 + (HS - 370) * t
    return x, y, s


def shrink(step):
    if step == 0:
        return screen(solve_screen(dim=True))
    if step == 2:
        return desk(card=hero_card())
    x, y, s = flight(0.6)
    lib = f'<div style="opacity:.55">{header()}<div style="padding:0 16px">{hero_card(diff=False).replace(hero(196, marks=True, last=True), '<div style="width:196px;height:196px;background:var(--surface-2)"></div>')}{shelf()}{solved_grid()}</div></div>'
    fly = sb.abs_(x, y, s, f'<div class="rv-diff" style="{THUMB}box-shadow:0 8px 24px color-mix(in srgb, var(--ink) 22%, transparent)">{hero(int(s))}</div>')
    trail = (f'<svg style="position:absolute;left:0;top:0" width="390" height="844"><path d="M{10 + 185},{BOARD_Y + 185} L{HX + 98},{HY + 98}" '
             'style="stroke:var(--rv-mark);stroke-width:2;stroke-dasharray:5 4;fill:none"/></svg>')
    return screen(lib + trail + fly, key=True, crop="0,60,390,440")


def ink_in(step):
    if step == 0:
        card = hero_card(diff=False).replace(hero(196, marks=True, last=True), hero(196, faded=SESSION))
        return screen(header() + f'<div style="padding:0 16px">{card}{shelf()}{solved_grid()}{find_row()}</div>', key=True, crop="0,100,390,400")
    return desk(card=hero_card())


# --- 3: first run -----------------------------------------------------------------------------
def first_run():
    return screen(header() + f'<div style="padding:0 16px">{hero_card(inked=False, first=True)}{find_row()}</div>', key=True)


def first_after():
    card = hero_card().replace("38 of 73", "6 of 73").replace("23:10 · yesterday", "2:40 · just now")
    few = {rc: TD_ENTERED[rc] for rc in list(TD_ENTERED)[:6]}
    svg = scaled(sb.board(size=41, entered=few, select=[list(few)[-1]]), 196)
    card = card.replace(hero(196, marks=True, last=True), svg)
    return screen(header() + f'<div style="padding:0 16px">{card}{find_row()}</div>')


frames = {
    "now": now_library(), "now_empty": now_empty(),
    "1A": desk(), "1B": gallery(), "1C": inked_rows(), "1D": inked_gallery(),
    "3d": screen(header() + f'<div style="padding:0 16px">{gallery_continue(first=True)}{find_row()}</div>'),
    "2A0": shrink(0), "2A1": shrink(1), "2A2": shrink(2),
    "2B0": ink_in(0), "2B1": ink_in(1),
    "3y": first_run(), "3y2": first_after(),
}

PAGE = (HERE / "page.html").read_text()
for k, v in frames.items():
    PAGE = PAGE.replace("{{%s}}" % k, v)
missing = re.findall(r"\{\{[^}]+\}\}", PAGE)
assert not missing, missing
tpl = sb.TEMPLATE.read_text()
head = tpl[: tpl.index("<body>")]
head = re.sub(r"<title>.*?</title>", "<title>Progress trust — design review, round 1</title>", head)
head = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), head)
(HERE / "progress-trust.html").write_text(head + "<body>\n" + PAGE + "\n" + tpl[tpl.index("<script>"):])
print("wrote", HERE / "progress-trust.html")
