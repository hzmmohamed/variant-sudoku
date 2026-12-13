#!/usr/bin/env python3
"""Build design/sure-cell/sure-cell.html: "the next cell you'll surely know" (round 1).

    python3 design/sure-cell/build.py

Same structure as design/hints: page.html holds the words and {{frame}}
placeholders; this script draws the frames, pastes design/_kit/kit.css into
the ui-mockups template and writes the page. The phone, board, mode row, bulb
key and hint panel come from design/hints/build.py (as decided there: 8B bulb
flips the pad, 9A spots first, 10A board + badge). Stdlib only.
"""
import importlib.util
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
KIT = (HERE.parent / "_kit" / "kit.css").read_text()
TEMPLATE = pathlib.Path.home() / ".claude/skills/ui-mockups/template.html"

spec = importlib.util.spec_from_file_location("hints", HERE.parent / "hints" / "build.py")
h = importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)
solve = h.solve
CELL, W = h.CELL, h.W
phone, abs_, base_board, inject_top, inject_under_text = h.phone, h.abs_, h.base_board, h.inject_top, h.inject_under_text

# --- the fictional board's sure cells -------------------------------------------
ROOT = (4, 4)          # r5c5, marks 3 5: one step away (a hidden single in box 5)
FOLLOWS = (3, 4)       # r4c5: a single once ROOT is in, so it's never drawn
ROOTS = [ROOT, (7, 2), (2, 0)]   # easiest first
FAR = (8, 7)           # r9c8: four steps away, the first in box 7
BOX5 = [(r, c) for r in range(3, 6) for c in range(3, 6)]


def ring(rc, n=None, dashed=False, thin=False):
    """The sure cell: a cased violet ring inside the cell (solid; dashed for a follower)."""
    x, y = rc[1] * CELL + 3.5, rc[0] * CELL + 3.5
    s = CELL - 7
    sw = 2 if thin else 3
    dash = ' stroke-dasharray="4 3"' if dashed else ""
    out = (f'<rect class="sv-hint-case" x="{x}" y="{y}" width="{s}" height="{s}" rx="9" stroke-width="{sw + 4}"/>'
           f'<rect class="sv-hint-ring" x="{x}" y="{y}" width="{s}" height="{s}" rx="9" style="stroke-width:{sw}"{dash}/>')
    if n is not None:
        cx, cy = rc[1] * CELL + 9, rc[0] * CELL + 9
        out += (f'<circle cx="{cx}" cy="{cy}" r="7.5" class="sv-hint-cap" style="stroke-width:2"/>'
                f'<text x="{cx}" y="{cy + 0.5}" text-anchor="middle" dominant-baseline="central" '
                f'style="fill:var(--hint);font:700 10.5px var(--font-ui)">{n}</text>')
    return out


def tether(a, b):
    (x1, y1), (x2, y2) = solve.centre(a, CELL), solve.centre(b, CELL)
    # from ring edge to ring edge (vertical neighbours here)
    return f'<line class="sv-hint-tether" x1="{x1}" y1="{y1 - CELL / 2 + 3}" x2="{x2}" y2="{y2 + CELL / 2 - 3}"/>'


def cross(rc):
    """2C: the cell's row and column outlined as one plus shape; the cell is where they cross."""
    cells = [(rc[0], c) for c in range(9)] + [(r, rc[1]) for r in range(9) if r != rc[0]]
    return h.cells_outline(cells).replace('class="sv-hint-unit"', 'class="sv-hint-unit" style="stroke-width:2.5"')


def b_ring(rc=ROOT, extra=""):
    return inject_top(base_board(), ring(rc) + extra)


B_PLAIN = base_board()
B_RING = b_ring()
B_RINGS = inject_top(base_board(), "".join(ring(rc, i + 1) for i, rc in enumerate(ROOTS))
                     + ring(FOLLOWS, dashed=True, thin=True) + tether(ROOT, FOLLOWS))
B_CROSS = inject_top(base_board(), cross(ROOT))
B_FAR = inject_top(base_board(), ring(FAR))
B_MISTAKE = inject_top(base_board(), h.cells_outline(h.ROW6))


def solved_board():
    """A filled grid for the Solved state: the givens and entries plus a classic fill (synthetic)."""
    fixed = {**solve.GIVENS, **solve.BASE_ENTERED}
    grid = [[0] * 9 for _ in range(9)]
    for (r, c), d in fixed.items():
        grid[r][c] = int(d)

    def ok(r, c, d):
        if any(grid[r][j] == d for j in range(9)) or any(grid[i][c] == d for i in range(9)):
            return False
        br, bc = r // 3 * 3, c // 3 * 3
        return all(grid[i][j] != d for i in range(br, br + 3) for j in range(bc, bc + 3))

    def fill(k=0):
        if k == 81:
            return True
        r, c = divmod(k, 9)
        if grid[r][c]:
            return fill(k + 1)
        for d in range(1, 10):
            if ok(r, c, d):
                grid[r][c] = d
                if fill(k + 1):
                    return True
        grid[r][c] = 0
        return False

    assert fill()
    entered = {(r, c): str(grid[r][c]) for r in range(9) for c in range(9) if (r, c) not in solve.GIVENS}
    return solve.board(size=CELL, entered=entered, corner={(6, 0): "", (0, 7): ""}, centre_marks={(2, 6): "", (5, 2): ""})


B_SOLVED = solved_board()


# --- the panel (in the pad's place, as decided in design/hints 8B) -------------
def panel(rung, text, actions, *, n=4, foot="", extra="", sync=None, seg=None):
    steps = '<div class="steps">' + "".join(f'<i class="{"on" if k <= rung else ""}"></i>' for k in range(1, n + 1)) + "</div>"
    top = seg or steps
    return (f'{top}<p style="flex:1;margin-bottom:6px">{text}</p>{extra}{sync or ""}'
            f'<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">{h.btns(actions, 40)}{foot}</div>')


def tools(panel_html, diff=False):
    return h.hint_tools(panel_html, tab=False, diff=diff)


def count_line(text, diff=False):
    d = ' class="rv-diff"' if diff else ""
    return f'<p{d} style="margin:0 0 8px;font-size:12.5px;color:var(--ink-2)">{text}</p>'


def of(i, total):
    return f'<span class="hint" style="margin-left:auto;font-size:12.5px;color:var(--ink-2)">{i} of {total}</span>'


def nb(label, cls="btn", diff=False):
    return (f'{cls}{" rv-diff" if diff else ""}', label)


T_CELL = "<b>Row 5, column 5</b> is the next cell you can be sure of."
T_FOLLOW = "It’s one step from your board, and 1 more cell follows from it."
T_COUNT = "<b>3 cells</b> are one step from your board."
CELL_ACTIONS = [nb("What should I look for?", "btn btn-primary"), nb("Another cell")]
CROP_LOWER = f"0,{h.BOARD_Y + CELL * 3},{W},{h.H - h.BOARD_Y - CELL * 3}"  # rows 4–9, the tools and the panel
CROP_BOARD = h.CROP_BOARD

# Now: the ladder as decided (8B, 9A): spots first, three rungs
now = phone(h.B_SPOTS, tools=tools(panel(0, h.T_SPOTS, [nb("Pick the easiest", "btn btn-primary")], n=3)),
            key=True, crop=CROP_LOWER)

# ---- 1 Where it sits in the ladder ---------------------------------------------
spots_1a = phone(h.B_SPOTS, tools=tools(panel(1, h.T_SPOTS, [nb("Pick the easiest", "btn btn-primary"),
                                                             nb("Which cell is next?", diff=True)])))
cell_1a = phone(B_RING, tools=tools(panel(2, f"{T_CELL} {T_FOLLOW}", CELL_ACTIONS, foot=of(1, 3)), diff=True),
                key=True, crop=CROP_LOWER)
what_1a = phone(inject_under_text(inject_top(base_board(), h.unit_outline(BOX5) + ring(ROOT)), ""),
                tools=tools(panel(3, "Look at <b>box 5</b>: one digit has only one place left there, and it’s that cell. "
                                     f"<span {h.LINK}>What’s that?</span>",
                                  [nb("Show me", "btn btn-primary")], foot=of(1, 3))))
far_1a = phone(B_FAR, tools=tools(panel(
    2, "<b>Row 9, column 8</b> is the next cell you can be sure of, but it’s <b>4 steps away</b>: "
       "some marks need crossing out first.",
    [nb("Where do I start?", "btn btn-primary"), nb("Another cell")], foot=of(1, 2))))
mistake_1a = phone(B_MISTAKE, tools=tools(panel(
    1, "Before I point at a cell: something in <b>row 6</b> doesn’t add up.",
    [nb("Which cell?", "btn btn-primary"), nb("I’ll find it")], n=3)))
none_1a = phone(B_PLAIN, tools=tools(panel(
    0, "I can’t find a cell I’m sure of with the rules I know. This one may need an idea of the setter’s; "
       "the rules text is worth a re-read.", [nb("Read the rules")])))
unknown_1a = phone(B_RING, tools=tools(panel(
    2, T_CELL, CELL_ACTIONS, foot=of(1, 3),
    extra=count_line("This puzzle has rules I can’t read, so I use the sudoku rules only. "
                     "The real next cell may be closer."))))
solved_1a = phone(B_SOLVED, tools=tools(panel(
    0, "Every cell is filled in and right. Nothing left to find: well solved.", [nb("Back to the pad", "btn btn-primary")])))

# 1B Separate mode: a switch at the top of the panel
SEG = ('<div class="modebar rv-diff" style="padding:3px;margin-bottom:10px;grid-template-columns:1fr 1fr;grid-auto-flow:row">'
       '<span style="height:32px">Spots</span><span class="on" style="height:32px">Next cell</span></div>')
cell_1b = phone(B_RING, tools=tools(panel(0, f"{T_CELL} {T_FOLLOW}", CELL_ACTIONS, foot=of(1, 3), seg=SEG)),
                key=True, crop=CROP_LOWER)
SEG_S = SEG.replace('<span style="height:32px">Spots</span><span class="on" style="height:32px">Next cell</span>',
                    '<span class="on" style="height:32px">Spots</span><span style="height:32px">Next cell</span>')
spots_1b = phone(h.B_SPOTS, tools=tools(panel(0, h.T_SPOTS, [nb("Pick the easiest", "btn btn-primary")], seg=SEG_S)))

# 1C Cell instead of spots: the first look is the cell; spots are gone
cell_1c = phone(B_RING, tools=tools(panel(1, f"{T_CELL} {T_FOLLOW}", CELL_ACTIONS, n=3, foot=of(1, 3)), diff=True),
                key=True, crop=CROP_LOWER)

# ---- 2 How the cell is drawn ------------------------------------------------------
d2a = phone('<div class="rv-diff">' + B_RING + "</div>", tools=tools(panel(2, f"{T_CELL} {T_FOLLOW}", CELL_ACTIONS, foot=of(1, 3))),
            key=True, crop=CROP_BOARD)
d2a_next = phone(b_ring(ROOTS[1]), tools=tools(panel(2, "<b>Row 8, column 3</b> is another cell you can be sure of. "
                                                        "It’s two steps from your board.", CELL_ACTIONS, foot=of(2, 3))))
d2b = phone('<div class="rv-diff">' + B_RINGS + "</div>", tools=tools(panel(
    2, "<b>3 cells</b> you can be sure of, numbered easiest first. The dashed one follows from 1.",
    [nb("What should I look for?", "btn btn-primary")])), key=True, crop=CROP_BOARD)
d2c = phone('<div class="rv-diff">' + B_CROSS + "</div>", tools=tools(panel(2, f"{T_CELL} {T_FOLLOW}", CELL_ACTIONS, foot=of(1, 3))),
            key=True, crop=CROP_BOARD)
d2c_next = phone(inject_top(base_board(), cross(ROOTS[1])),
                 tools=tools(panel(2, "<b>Row 8, column 3</b> is another cell you can be sure of. It’s two steps from your board.",
                                   CELL_ACTIONS, foot=of(2, 3))))

# ---- 3 The count and the "steps away" words --------------------------------------
d3a_spots = phone(h.B_SPOTS, tools=tools(panel(1, h.T_SPOTS, [nb("Pick the easiest", "btn btn-primary"), nb("Which cell is next?")],
                                               extra=count_line(T_COUNT + " Tap “Which cell is next?” to see one.", diff=True))),
                  key=True, crop=CROP_LOWER)
d3a_cell = cell_1a
d3b = phone(B_PLAIN, tools=h.tools2(h.bulb_key().replace('aria-label="Hint">', 'aria-label="Hint, 3 cells within reach">', 1)
                                    .replace('style="width:48px;height:48px', 'style="position:relative;width:48px;height:48px', 1)
                                    .replace("</span>", '<i style="position:absolute;top:3px;right:3px;min-width:16px;height:16px;'
                                             'border-radius:99px;background:var(--hint);color:var(--surface);font:700 10.5px/16px var(--font-ui);'
                                             'font-style:normal;text-align:center">3</i></span>', 1)),
            key=True, crop=CROP_LOWER)
d3c = phone(h.B_SPOTS, tools=tools(panel(1, h.T_SPOTS, [nb("Pick the easiest", "btn btn-primary"), nb("Which cell is next?")])),
            key=True, crop=CROP_LOWER)
d3c_cell = phone(B_RING, tools=tools(panel(2, T_CELL, CELL_ACTIONS)))

# ---- 4 The partner's screen --------------------------------------------------------
me_4 = phone(B_RING, tools=tools(panel(2, f"{T_CELL} {T_FOLLOW}", CELL_ACTIONS, foot=of(1, 3), sync=h.SYNC)))


TOAST = lambda t: abs_(20, h.TOOLS_Y - 44, 350, f'<div style="text-align:center"><span class="toast rv-diff">{t}</span></div>')
p4a = phone(B_RING, tools=h.tools2(h.dot_bulb), key=True, crop=CROP_LOWER,
            overlay=TOAST("Hazem asked which cell is next · tap the bulb to follow"))
p4b = phone(B_PLAIN, tools=h.tools2(h.dot_bulb), key=True, crop=CROP_LOWER,
            overlay=TOAST("Hazem is looking at a sure cell · tap the bulb to see it"))
p4b_tap = phone(B_RING, tools=tools(panel(2, f"{T_CELL} {T_FOLLOW}", CELL_ACTIONS, foot=of(1, 3),
                                          sync=h.SYNC_P)))

FRAMES = dict(now=now, spots_1a=spots_1a, cell_1a=cell_1a, what_1a=what_1a, far_1a=far_1a, mistake_1a=mistake_1a,
              none_1a=none_1a, unknown_1a=unknown_1a, solved_1a=solved_1a, cell_1b=cell_1b, spots_1b=spots_1b,
              cell_1c=cell_1c, d2a=d2a, d2a_next=d2a_next, d2b=d2b, d2c=d2c, d2c_next=d2c_next,
              d3a_spots=d3a_spots, d3a_cell=d3a_cell, d3b=d3b, d3c=d3c, d3c_cell=d3c_cell,
              me_4=me_4, p4a=p4a, p4b=p4b, p4b_tap=p4b_tap)


def main():
    page = (HERE / "page.html").read_text()
    for name, html in FRAMES.items():
        page = page.replace("{{%s}}" % name, html)
    missing = re.findall(r"\{\{(\w+)\}\}", page)
    assert not missing, missing
    tpl = TEMPLATE.read_text()
    head = tpl[: tpl.index("<body>")]
    head = re.sub(r"<title>.*?</title>", "<title>Sure cell — design review, round 1</title>", head)
    head = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), head)
    script = tpl[tpl.index("<script>"):]
    (HERE / "sure-cell.html").write_text(head + "<body>\n" + page + "\n" + script)
    print("wrote", HERE / "sure-cell.html")


if __name__ == "__main__":
    main()
