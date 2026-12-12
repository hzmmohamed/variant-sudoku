#!/usr/bin/env python3
"""Build design/tablet-tools/tablet-tools.html: room for the tools on tablets
and in landscape (round 1).

    python3 design/tablet-tools/build.py          # writes the page
    python3 design/tablet-tools/build.py --table  # prints the measurements

Starts from the ui-mockups skill template, pastes design/_kit/kit.css into the
kit block, and reuses design/solve/build.py's `board()` and design/hints' tab
icons. Every size below is computed from the app's own layout rules
(packages/app/src/SolveScreen.tsx and Tools.tsx on main, 2026-12-12), so the
frames and the measurement table can't disagree. Stdlib only.
"""
import importlib.util
import math
import pathlib
import re
import sys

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
board_svg, ICONS20, svg = solve.board, dict(hints.ICONS), hints.svg
ICONS20["Letters"] = svg(hints.SQ + f'<text x="10" y="10.5" font-size="11" font-weight="600" {hints.TXT}>A</text>')


def icon(name, size):
    return ICONS20[name].replace('width="20" height="20"', f'width="{size}" height="{size}"', 1)


MODES = ("Digit", "Letters", "Corner", "Centre", "Colour", "Pen")
ACTIVE = "Corner"  # the longest name, so every frame shows the worst case

# --- the app's numbers (SolveScreen.tsx, Tools.tsx, ui/tabLabels.ts) ---------
INSET_TOP, INSET_BOTTOM = 24, 16  # Android status bar; gesture bar (assumed, both orientations)
TOP_BAR, COL_GAP, SIDE = 48, 16, 8  # top bar; board-to-tools gap; screen padding each side
MODE_H, MODE_GAP, GAP, AID_W = 52, 10, 6, 44
KEY_H = 60  # tablet keys
PAD_H = 3 * KEY_H + 2 * GAP  # 192
AIDS_W = 2 * AID_W + 2  # lens + bulb, bordered: 90
ROW_TOOLS_H = MODE_H + MODE_GAP + PAD_H  # 254
NAME_W = 40  # the longest tab name ("Corner"), caption 12/600 Roboto, font scale 1 (measured on web: 37-39)
ICON = 22
TOUCH = 44
# tabLabels(): inset 4 each side, margin 8 to turn on; beside adds the icon and a 4 gap
BELOW_AT = NAME_W + 8 + 2 * 4  # 56
BESIDE_AT = NAME_W + 8 + 2 * 4 + ICON + 4  # 82

# --- the proposals ------------------------------------------------------------
TAB_FLOOR = 60  # 1A: the tab width the tools column keeps; names show up to font scale 1.1
TOOLS_FLOOR = 6 * TAB_FLOOR + 8 + GAP + AIDS_W  # the tools' inner width: 464
COL_FLOOR = TOOLS_FLOOR + 2 * 4  # plus the column's own padding: 472
TWO_ROW_H = 4 + 46 + 4 + 46 + 4  # 1B: two rows of three tabs, names under icons: 104
RAIL_W, RAIL_TAB = 72, 44  # 1C: a vertical rail of six tabs
RAIL_H = 4 + 6 * RAIL_TAB + 4  # 272
STACK_TOOLS_MAX = 720  # 2A: the tools under the board are never wider than this


def labels(tab):
    return "beside" if tab >= BESIDE_AT else "below" if tab >= BELOW_AT else "none"


def layout(var, W, H):
    """var: now | 1A | 1B | 1C | 2A | 2B. Returns the frame's geometry."""
    hlim = H - INSET_TOP - INSET_BOTTOM - TOP_BAR - 24
    content_y = INSET_TOP + TOP_BAR
    g = dict(var=var, W=W, H=H)
    if var == "2A":  # stacked: the phone column, with tablet keys
        tools_h = ROW_TOOLS_H
        b = math.floor(min(W - 2 * SIDE, H - INSET_TOP - INSET_BOTTOM - TOP_BAR - COL_GAP - tools_h - 16))
        tw = min(b, STACK_TOOLS_MAX)
        tools_y = H - INSET_BOTTOM - 16 - tools_h
        free = tools_y - COL_GAP - content_y - b
        g.update(kind="stack", board=b, bx=(W - b) // 2, by=content_y + free // 2, tx=(W - tw) // 2, tw=tw,
                 ty=tools_y, th=tools_h, rows=1, tab=(tw - GAP - AIDS_W - 8) / 6, rules=None)
        g["names"] = labels(g["tab"])
        return g
    b = min(hlim, W * 0.58)
    if var == "1A":
        b = min(b, W - 2 * SIDE - COL_GAP - COL_FLOOR)
    b = math.floor(b)
    cw = W - 2 * SIDE - b - COL_GAP - 8  # the tools column's inner width
    tab1 = (cw - GAP - AIDS_W - 8) / 6
    rows = 1
    if var == "1C":
        rows, tab, th = "rail", RAIL_W, max(RAIL_H, ROW_TOOLS_H)
    elif var in ("1B", "2B") and tab1 < BELOW_AT:
        rows, tab, th = 2, (cw - GAP - (AID_W + 2) - 8) / 3, TWO_ROW_H + MODE_GAP + PAD_H
    else:
        tab, th = tab1, ROW_TOOLS_H
    tx = SIDE + b + COL_GAP + 4
    ty = H - INSET_BOTTOM - 16 - th
    rules_h = max(0, min(260, ty - 12 - content_y))
    g.update(kind="side", board=b, bx=SIDE, by=content_y, tx=tx, tw=cw, ty=ty, th=th, rows=rows, tab=tab,
             rules=(tx, ty - 12 - rules_h, cw, rules_h))
    g["names"] = "below" if rows == "rail" else labels(tab)
    return g


LAND = [("phone-844", "844×390 phone", 844, 390), ("phone-915", "915×412 phone", 915, 412),
        ("tab-1024", "1024×768 tablet", 1024, 768), ("fold-1104", "1104×884 foldable", 1104, 884),
        ("tab-1366", "1366×1024 tablet", 1366, 1024)]
PORT = [("tab-768", "768×1024 tablet", 768, 1024), ("fold-884", "884×1104 foldable", 884, 1104),
        ("tab-1024p", "1024×1366 tablet", 1024, 1366)]
ALL = LAND[:2] + [PORT[0], LAND[2]] + [PORT[2], LAND[4], PORT[1], LAND[3]]


def table():
    rows = []
    for _, name, W, H in ALL:
        n = layout("now", W, H)
        rows.append((name, n["board"], n["tab"], n["names"]))
    return rows


# --- drawing --------------------------------------------------------------------
def abs_(x, y, w, inner, h=None, extra=""):
    hh = f"height:{h}px;" if h is not None else ""
    return f'<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;{hh}{extra}">{inner}</div>'


LABEL = "font:600 12px/14px var(--font-ui);white-space:nowrap"
PILL = "background:var(--surface);border:1.5px solid var(--ink-2);border-radius:var(--radius-sm)"


def tab(name, names, *, h=None):
    on = name == ACTIVE
    col = "var(--ink)" if on else "var(--ink-2)"
    flow = "row" if names == "beside" else "column"
    lbl = f'<span style="{LABEL}">{name}</span>' if names != "none" else ""
    pill = PILL if on else ""
    hh = f"height:{h}px;flex:none;" if h else "flex:1;"
    return (f'<span role="tab" aria-selected="{str(on).lower()}" aria-label="{name}" style="{hh}min-width:0;display:flex;'
            f'flex-direction:{flow};gap:{4 if names == "beside" else 0}px;align-items:center;justify-content:center;'
            f'color:{col};{pill}">{icon(name, ICON)}{lbl}</span>')


def modebar(names, rows=1):
    if rows == 2:
        cells = "".join(tab(m, names) for m in MODES)
        return (f'<div role="tablist" aria-label="Tools" style="flex:1;min-width:0;height:{TWO_ROW_H}px;box-sizing:border-box;'
                f'padding:4px;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:1fr 1fr;gap:4px;'
                f'background:var(--surface-2);border-radius:var(--radius)">{cells}</div>')
    return (f'<div role="tablist" aria-label="Tools" style="flex:1;min-width:0;height:{MODE_H}px;box-sizing:border-box;'
            f'padding:4px;display:flex;background:var(--surface-2);border-radius:var(--radius)">'
            f'{"".join(tab(m, names) for m in MODES)}</div>')


def rail():
    return (f'<div role="tablist" aria-label="Tools" aria-orientation="vertical" style="flex:none;width:{RAIL_W}px;height:{RAIL_H}px;'
            f'box-sizing:border-box;padding:4px;display:flex;flex-direction:column;background:var(--surface-2);'
            f'border-radius:var(--radius)">{"".join(tab(m, "below", h=RAIL_TAB) for m in MODES)}</div>')


def aids(vertical=False, h=MODE_H):
    seg = lambda name, label, first: (
        f'<span role="{"switch" if name == "Pairs" else "button"}" aria-label="{label}" style="display:grid;place-items:center;'
        f'{"width:44px;flex:1" if vertical else "width:44px"};color:var(--ink);'
        f'{"" if first else ("border-top" if vertical else "border-left") + ":1px solid var(--line)"}">{icon(name, 24)}</span>')
    d = "column" if vertical else "row"
    size = f"width:{AID_W}px;height:{h}px" if vertical else f"height:{h}px"
    return (f'<div style="flex:none;display:flex;flex-direction:{d};{size};border:1px solid var(--line-strong);'
            f'border-radius:var(--radius);background:var(--surface);overflow:hidden">'
            f'{seg("Pairs", "Highlight pairs and triples", True)}{seg("Hint", "Hint", False)}</div>')


FN = [("↶", "Undo"), ("↷", "Redo"), ("⌫", "Delete")]


def pad():
    keys = []
    for r in range(3):
        for i in range(3):
            d = str(r * 3 + i + 1)
            keys.append(f'<div class="key" role="button" aria-label="Corner mark {d}" style="font-size:27px">{d}</div>')
        keys.append(f'<div class="key fn" role="button" aria-label="{FN[r][1]}">{FN[r][0]}</div>')
    return (f'<div class="pad" style="grid-template-columns:repeat(4,1fr);grid-auto-rows:{KEY_H}px;gap:{GAP}px">'
            f'{"".join(keys)}</div>')


def tools(g, diff):
    d = " rv-diff" if diff else ""
    if g["rows"] == "rail":
        head = f'<div style="display:flex;justify-content:flex-end;height:{MODE_H}px;margin-bottom:{MODE_GAP}px">{aids()}</div>'
        return (f'<div class="{d.strip()}" style="display:flex;gap:8px;align-items:flex-start">{rail()}'
                f'<div style="flex:1;min-width:0">{head}{pad()}</div></div>')
    if g["rows"] == 2:
        row = f'<div class="{d.strip()}" style="display:flex;gap:{GAP}px">{modebar(g["names"], 2)}{aids(True, TWO_ROW_H)}</div>'
    else:
        row = f'<div class="{d.strip()}" style="display:flex;gap:{GAP}px">{modebar(g["names"])}{aids()}</div>'
    return row + f'<div style="height:{MODE_GAP}px"></div>' + pad()


RULES = ("Normal sudoku rules apply. Along a thermometer, digits increase from the bulb. "
         "Adjacent digits on a green line differ by at least 5. Digits in a cage sum to the small total "
         "and don’t repeat. Every 3×3 box holds one digit from each green line.")


def topbar(stacked):
    if stacked:  # the phone's title: tap for the rules
        title = ('<div class="title" role="button" aria-label="Thermal Drift. Rules"><b>Thermal Drift</b>'
                 '<small><span style="color:var(--accent);font-weight:600">Rules ›</span> by Ines Moreau</small></div>')
    else:
        title = '<div class="title"><b>Thermal Drift</b><small>Ines Moreau</small></div>'
    return (f'<div class="topbar" style="height:{TOP_BAR}px;padding:0"><span class="icon-btn" role="button" aria-label="Back to puzzles">‹</span>{title}'
            '<span class="chip" role="button" aria-label="Invite a friend" style="color:var(--ink)">Invite</span>'
            '<span class="chip" role="button" aria-label="Pause" style="color:var(--ink)">12:41</span>'
            '<span class="icon-btn" role="button" aria-label="More">⋯</span></div>')


def frame(g, *, dark=False, key=False, diff_board=False, diff_tools=False):
    W, H = g["W"], g["H"]
    theme = "theme-dark" if dark else "theme-light"
    b = board_svg(size=41, select=[(6, 0), (6, 1)], corner={(6, 1): "27"})
    b = b.replace('width="369" height="369"', f'width="{g["board"]}" height="{g["board"]}"', 1)
    db = ' class="rv-diff"' if diff_board else ""
    body = abs_(0, 0, W, f'<div style="height:{INSET_TOP}px;padding:4px 16px;font:500 12px var(--font-ui);color:var(--ink-2)">9:41</div>')
    body += abs_(SIDE, INSET_TOP, W - 2 * SIDE, topbar(g["kind"] == "stack"))
    body += abs_(g["bx"], g["by"], g["board"], f'<div{db}>{b}</div>')
    if g.get("rules") and g["rules"][3] > 0:
        x, y, w, h = g["rules"]
        body += abs_(x, y, w, f'<div style="font:700 17px var(--font-ui);color:var(--ink);margin-bottom:6px">Rules</div>'
                     f'<div style="font:15px/1.4 var(--font-ui);color:var(--ink)">{RULES}</div>', h=h, extra="overflow:hidden")
    body += abs_(g["tx"], g["ty"], g["tw"], tools(g, diff_tools))
    k = " data-key" if key else ""
    return (f'<div class="rv-frame" style="max-width:{W}px" data-w="{W}" data-h="{H}"{k}>'
            f'<div class="app {theme}" style="background:var(--bg)">{body}</div></div>')


def names_word(n):
    return {"none": "icons only", "below": "names under icons", "beside": "names beside icons"}[n]


def size_line(g):
    rows = " (two rows)" if g["rows"] == 2 else " (rail)" if g["rows"] == "rail" else ""
    return f'board {g["board"]} · tabs {g["tab"]:.0f}{rows} · {names_word(g["names"])}'


def variant_view(vid, title, idea, sizes, *, diff_board=False, diff_tools=False, key_size=None, decision="1", rec=False):
    btns, states, notes = [], [], []
    for sid, name, W, H in sizes:
        g = layout(vid, W, H)
        btns.append(f'<button data-state="{sid}">{name.split(" ")[0]}</button>')
        states.append(f'<div class="rv-state" data-state="{sid}">'
                      f'{frame(g, key=(sid == key_size), diff_board=diff_board, diff_tools=diff_tools)}</div>')
        notes.append(f"<li><b>{name}:</b> {size_line(g)}</li>")
    for sid, name, W, H in sizes:
        g = layout(vid, W, H)
        btns.append(f'<button data-state="{sid}-dk">{name.split(" ")[0]} dark</button>')
        states.append(f'<div class="rv-state" data-state="{sid}-dk">{frame(g, dark=True, diff_board=diff_board, diff_tools=diff_tools)}</div>')
    return (f'<section class="rv-view" id="{vid if vid != "now" else "Now" + decision}" data-decision="{decision}">'
            f'<p class="rv-lede">{title} · {idea}</p>'
            f'<div class="rv-states">{"".join(btns)}</div>{"".join(states)}'
            f'<details><summary>Sizes ({len(sizes)})</summary><ul class="rv-notes">{"".join(notes)}</ul></details></section>')


def measure_table():
    head = "<tr><th>Size</th><th>Board</th><th>Tab</th><th>Names</th><th>With 1A + 2A</th></tr>"
    rows = []
    for _, name, W, H in ALL:
        n = layout("now", W, H)
        port = H > W
        p = layout("2A" if port else "1A", W, H)
        bad = n["tab"] < TOUCH
        rows.append(f'<tr><th>{name}</th><td>{n["board"]}</td><td class="{"worst" if bad else ""}">{n["tab"]:.1f}</td>'
                    f'<td>{names_word(n["names"])}</td><td class="best">{p["board"]} · {p["tab"]:.0f} · {names_word(p["names"])}</td></tr>')
    return f'<div class="rv-scroll"><table class="rv-matrix"><thead>{head}</thead><tbody>{"".join(rows)}</tbody></table></div>'


def compare_cell(var, sizes):
    """The narrowest tab over these sizes, in px."""
    return f'{min(layout(var, W, H)["tab"] for _, _, W, H in sizes):.0f} px'


def boards(var, sizes):
    return " / ".join(str(layout(var, W, H)["board"]) for _, _, W, H in sizes)


PAGE = r"""
<header class="rv-top"><div class="rv-wrap">
  <div class="rv-title"><h1>Tools on tablets and in landscape</h1><span>Round 1 · 3 decisions open · design system: design/_kit/kit.css</span></div>
  <nav class="rv-nav">
    <a href="#decide">Decide</a><a href="#compare">Compare</a>
    <a href="#Now1">Now (landscape)</a><a href="#1A" class="rec">1A Board yields</a><a href="#1B">1B Two rows</a><a href="#1C">1C Rail</a>
    <a href="#Now2">Now (portrait)</a><a href="#2A" class="rec">2A Stack</a><a href="#2B">2B Side by side</a>
    <a href="#appendix">Appendix</a>
  </nav>
</div></header>

<main class="rv-wrap">

<section class="rv-view" id="decide">
  <p class="rv-lede">From 700 px wide the board and the tools sit side by side, and the board takes 58% of the width whatever is left. On a 768 px portrait tablet that leaves the six tool tabs 30 px wide, on a foldable 38: under the 44 px touch size, and far too narrow for their names. This round gives the tools their room.</p>

  <article class="rv-q" data-q="1" data-status="open">
    <h3><b>1</b>Side by side, how do the tabs get 44 px and their names?</h3>
    <div class="rv-opts">
      <label class="rec"><input type="radio" name="q1" value="A"><span><b>1A</b> Board yields <small>· ½ day</small></span><span class="rv-tag">Recommended</span></label>
      <label><input type="radio" name="q1" value="B"><span><b>1B</b> Tabs in two rows <small>· 1 day</small></span></label>
      <label><input type="radio" name="q1" value="C"><span><b>1C</b> Tab rail <small>· 2 days</small></span></label>
    </div>
    <p class="rv-why" data-why><b>Why 1A:</b> the tools stay the one row solvers know from the phone; the board gives up a few pixels only where the row would not fit.
      <span class="rv-principle">Consistency (Jakob’s law)</span><span class="rv-principle">Fitts’s law</span></p>
    <details><summary>What 1A gives up, and why not 1B or 1C</summary>
      <ul class="rv-notes">
        <li><b>1A gives up:</b> board size on two screens: 1024×768 goes from 593 to 520 px (cells 58 px, still roomy), the open foldable from 640 to 600. Elsewhere nothing changes.</li>
        <li><b>Not 1B:</b> keeps the board, but the tools grow 52 px taller and the active tab outline moves in two directions; a second shape of the tab bar to keep in step.</li>
        <li><b>Not 1C:</b> a new control only tablets have; the reach from the rail to the keys is longer, and the rail needs 272 px of height (phones in landscape have 286).</li>
      </ul>
    </details>
  </article>

  <article class="rv-q" data-q="2" data-status="open">
    <h3><b>2</b>Portrait tablets and foldables: stack the tools under the board?</h3>
    <div class="rv-opts">
      <label class="rec"><input type="radio" name="q2" value="A"><span><b>2A</b> Stack, like the phone <small>· 1 day</small></span><span class="rv-tag">Recommended</span></label>
      <label><input type="radio" name="q2" value="B"><span><b>2B</b> Keep side by side <small>· with decision 1</small></span></label>
    </div>
    <p class="rv-why" data-why><b>Why 2A:</b> portrait screens are taller than wide, so stacking makes the board 45–65% bigger and the tabs wide enough for names.
      <span class="rv-principle">One focal point per screen</span><span class="rv-principle">Fitts’s law</span></p>
    <details><summary>What 2A gives up, and why not 2B</summary>
      <ul class="rv-notes">
        <li><b>2A gives up:</b> the rules no longer sit beside the board in portrait; they open from the title, as on phones. Turning the tablet swaps the layout.</li>
        <li><b>Not 2B:</b> at 768 px wide there is no width for both: with 1A the board shrinks to 264 px; with 1B it stays 445 but the tabs must wrap.</li>
      </ul>
    </details>
  </article>

  <article class="rv-q" data-q="3" data-status="open">
    <h3><b>3</b>Confirm: tabs keep at least 60 px, so names fit?</h3>
    <div class="rv-opts">
      <label class="rec"><input type="radio" name="q3" value="yes"><span>Yes, 60 px <small>· names at normal text size</small></span><span class="rv-tag">Recommended</span></label>
      <label><input type="radio" name="q3" value="no"><span>No, 46 px <small>· touch size only, names when they happen to fit</small></span></label>
    </div>
    <p class="rv-why" data-why><b>Why 60:</b> names under the icons mean nobody has to learn six icons; 60 is the narrowest tab that holds “Corner”.
      <span class="rv-principle">Recognition over recall</span></p>
    <details><summary>What 60 gives up, and why not 46</summary>
      <ul class="rv-notes">
        <li><b>60 gives up:</b> with 1A, 73 px of board at 1024×768 (a 46 px floor never bites in landscape: today’s tabs there are 48 or wider).</li>
        <li><b>Not 46:</b> meets the touch size, but at 1024×768 and on the open foldable the tabs stay icons only, which misses the goal of names on tablets.</li>
        <li>Large text sizes (above 1.1×) still drop to icons, with 44 px+ tabs: the measured all-or-none rule stays.</li>
      </ul>
    </details>
  </article>

  <details><summary>Already decided (2)</summary><ul class="rv-notes">
    <li>Six tabs, Digit · Letters · Corner · Centre · Colour · Pen, with the lens and hint after them. <i>design/letters, 2026-12-12.</i></li>
    <li>Names show only where every name fits, measured at the device’s text size; all or none. <i>Mode tab names, 2026-12-12.</i></li>
  </ul></details>

  <div class="rv-answer"><output id="rv-answer">Pick above, then paste this in the chat</output><button id="rv-copy">Copy</button></div>
</section>

<section class="rv-view" id="compare">
  <h2>Today, at eight sizes (board px · tab px)</h2>
  {{measure}}
  <p class="rv-notes">Marked: under 44 px. Names need a 56 px tab (under the icon) or 82 px (beside it). Phones in landscape already have room; the trouble is portrait tablets, the foldable and 1024×768.</p>

  <h2>1 · Side by side (landscape), at 1024×768</h2>
  <div class="rv-strip" data-strip="1"></div>
  <div class="rv-scroll"><table class="rv-matrix">
    <thead><tr><th></th><th>Now</th><th class="rec">1A Board yields ★</th><th>1B Two rows</th><th>1C Rail</th></tr></thead>
    <tbody>
      <tr><th>Tab width at 1024×768</th><td class="worst">48, no names</td><td>60, names under</td><td class="best">110, names beside</td><td>72, names under</td></tr>
      <tr><th>Board at 1024×768</th><td class="best">593</td><td class="worst">520</td><td class="best">593</td><td class="best">593</td></tr>
      <tr><th>Same tools as the phone</th><td class="best">Yes</td><td class="best">Yes</td><td>Taller bar, two rows</td><td class="worst">New vertical control</td></tr>
      <tr><th>Narrowest tab, any landscape size</th><td>{{cmp_now}}</td><td>{{cmp_1A}}</td><td>{{cmp_1B}}</td><td>{{cmp_1C}}</td></tr>
      <tr><th>Cost</th><td>—</td><td class="best">½ day</td><td>1 day</td><td class="worst">2 days</td></tr>
    </tbody>
  </table></div>

  <h2>2 · Portrait, at 768×1024</h2>
  <div class="rv-strip" data-strip="2"></div>
  <div class="rv-scroll"><table class="rv-matrix">
    <thead><tr><th></th><th>Now</th><th class="rec">2A Stack ★</th><th>2B Side by side</th></tr></thead>
    <tbody>
      <tr><th>Board at 768 / 884 / 1024 wide</th><td class="worst">{{cmp2_now}}</td><td class="best">{{cmp2_2A}}</td><td>{{cmp2_2B}}</td></tr>
      <tr><th>Narrowest tab, portrait</th><td class="worst">{{tab2_now}}</td><td class="best">{{tab2_2A}}</td><td>{{tab2_2B}}</td></tr>
      <tr><th>Rules beside the board</th><td class="best">Yes</td><td class="worst">From the title, as on phones</td><td class="best">Yes</td></tr>
      <tr><th>Same layout when turned</th><td class="best">Yes</td><td>No: stacks in portrait</td><td class="best">Yes</td></tr>
    </tbody>
  </table></div>
  <h2>3 · 60 px tabs</h2>
  <p class="rv-notes">Yes: every 1A and 2A frame. No: 1A’s floor drops to 46 px, so at 1024×768 and on the open foldable the board stays as Now and the tabs show icons only.</p>
</section>

{{views}}

<section class="rv-view" id="appendix">
  <details><summary>How the sizes were measured</summary><ul class="rv-notes">
    <li>From the layout code on main (2026-12-12), not from screenshots: board = the smaller of (height − 112) and 58% of the width; tools column = width − board − 40; mode bar = column − 96 (lens and hint, 90, and a 6 gap); tab = (bar − 8) / 6.</li>
    <li>Assumed Android insets: 24 px status bar on top, 16 px gesture bar below, in both orientations. Landscape phones with a side navigation bar lose another 48 px of width.</li>
    <li>Names: the longest, “Corner”, sets about 40 px wide in the caption style (12 px semibold) at normal text size. The tabs’ rule wants 8 px spare plus 4 px each side, so names go under the icon from a 56 px tab and beside it from 82 px.</li>
    <li>The brief mentions a 480 px cap on the mode bar; no such cap is on main (the bar is flex: 1 in the tools column). The 480 px width belongs to modal sheets on wide screens.</li>
    <li>Phones in landscape: the docked rules get only about 20 px above the tools (844×390). Not changed in this round; worth its own look.</li>
  </ul></details>
  <details><summary>Design system used</summary><p class="rv-notes">design/_kit/kit.css, mirrored from packages/app/src/theme.ts (paper palette) and Tools.tsx: 52 px mode bar with 4 px padding on surface-2, the active tab outlined 1.5 px in ink-2 on surface, 22 px tab icons, names in the caption step (12/14, semibold), the lens and hint as one bordered control (line-strong, 44 px segments), 60 px keys with 6 px gaps. Kit change: the forced light and dark classes now carry line, line-strong, raised, accent and danger from theme.ts (they were missing or stale). No new tokens.</p></details>
  <details><summary>Contrast (WCAG AA) and labels</summary><p class="rv-notes">Only existing tokens. Tab names and icons: ink-2 on surface-2, 5.9:1 light, 6.5:1 dark; the active one ink on surface, 17.4:1 and 13.5:1. Active tab outline ink-2 against surface-2: 5.9:1 / 6.5:1 (3:1 needed). Aids border line-strong on bg: 3.6:1 light, 3.7:1 dark. Every icon-only control carries a name: each tab its tool name, “Highlight pairs and triples”, “Hint”, “Back to puzzles”, “More”. The rail is a vertical tab list.</p></details>
  <details><summary>For engineering</summary><ul class="rv-notes">
    <li><b>1A:</b> in SolveScreen, board = min(height − insets − 72, width × 0.58, width − 16 − 16 − COL_FLOOR) with COL_FLOOR = 6 × 60 + 8 + 6 + 90 + 8 = 472. tabLabels() is unchanged; it just gets wider tabs.</li>
    <li><b>2A:</b> side by side only when width ≥ 700 and width ≥ height; otherwise the phone column, with the 600 px max width lifted to fit the board, keys kept at 60, the tools at most 720 wide and centred under the board. Rules: the phone’s Rules sheet and title button (the tablet’s docked rules and the onboarding tip rule follow the same test).</li>
    <li><b>1B:</b> the mode bar becomes a 3 × 2 grid when one row would give a tab under 56; the pill slides in x and y; the aids stack vertically at the bar’s height.</li>
    <li><b>1C:</b> a vertical ModeBar (72 wide, 44 per tab) left of the pad; the aids move above the pad.</li>
    <li>Useful either way: the side-by-side test reads the window, so split-screen and freeform windows on Android pick the right layout too.</li>
  </ul></details>
</section>

</main>
"""


def build():
    views = [
        variant_view("now", "<b>Now</b>", "side by side, board 58% of the width; tabs get what is left", LAND, key_size="tab-1024", decision="1"),
        variant_view("1A", "<b>1A Board yields</b>", "the tools column never drops below 472 px; the board takes the rest · ½ day", LAND, diff_board=True, key_size="tab-1024"),
        variant_view("1B", "<b>1B Two rows</b>", "board unchanged; when one row is too narrow, tabs wrap three by two · 1 day", LAND, diff_tools=True, key_size="tab-1024"),
        variant_view("1C", "<b>1C Rail</b>", "board unchanged; the tabs stand in a 72 px rail beside the keys · 2 days", LAND, diff_tools=True, key_size="tab-1024"),
        variant_view("now", "<b>Now</b>", "portrait screens use the same side-by-side layout", PORT, key_size="tab-768", decision="2"),
        variant_view("2A", "<b>2A Stack</b>", "portrait puts the tools under the board, as on phones; rules open from the title · 1 day", PORT, diff_board=True, diff_tools=True, key_size="tab-768", decision="2"),
        variant_view("2B", "<b>2B Side by side</b>", "portrait keeps the column; drawn with 1B’s two rows, the kindest to the board", PORT, diff_tools=True, key_size="tab-768", decision="2"),
    ]
    page = PAGE.replace("{{views}}", "\n".join(views)).replace("{{measure}}", measure_table())
    for v in ("now", "1A", "1B", "1C"):
        page = page.replace("{{cmp_%s}}" % v, compare_cell(v, LAND))
    for v in ("now", "2A", "2B"):
        page = page.replace("{{cmp2_%s}}" % v, boards(v, PORT)).replace("{{tab2_%s}}" % v, compare_cell(v, PORT))
    missing = re.findall(r"\{\{(\w+)\}\}", page)
    assert not missing, missing
    tpl = TEMPLATE.read_text()
    head = tpl[: tpl.index("<body>")]
    head = re.sub(r"<title>.*?</title>", "<title>Tablet tools — design review, round 1</title>", head)
    head = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), head)
    script = tpl[tpl.index("<script>"):]
    out = HERE / "tablet-tools.html"
    out.write_text(head + "<body>\n" + page + "\n" + script)
    print("wrote", out)


if __name__ == "__main__":
    if "--table" in sys.argv:
        for v in ("now", "1A", "1B", "1C", "2A", "2B"):
            print("==", v)
            for _, name, W, H in ALL:
                g = layout(v, W, H)
                print(f"  {name:20} {size_line(g)}  cols {g['tw']}")
    else:
        build()
