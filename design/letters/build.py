#!/usr/bin/env python3
"""Build design/letters/letters-tab.html: letters as a sixth mode tab (round 2).

    python3 design/letters/build.py

Starts from the ui-mockups skill template, pastes design/_kit/kit.css into the
kit block, and reuses design/solve/build.py's `board()` and design/hints'
tab icons. The tool row is drawn at the app's own sizes (packages/app/src/
Tools.tsx): a 44 px mode bar, 44 px square keys, 6 px gaps, the active tab
1.7 shares wide today, 2 with six tabs (so every name fits). Stdlib only.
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
board, abs_, ICONS, svg = solve.board, solve.abs_, dict(hints.ICONS), hints.svg

# NEW: the Letters tab icon, a cell with a big A (the Digit icon is a cell with a big 5)
ICONS["Letters"] = svg(hints.SQ + f'<text x="10" y="10.5" font-size="11" font-weight="600" {hints.TXT}>A</text>')

W, H = 390, 844
STATUS, TOP = 24, 52
CELL = 41
BOARD_Y = STATUS + TOP + 4
KEY_H, GAP, BAR = 64, 6, 44
TOOLS_H = BAR + 10 + 3 * KEY_H + 2 * GAP
TOOLS_Y = H - 16 - 8 - TOOLS_H
SIDE = 12  # SolveScreen: 8 + 4 px either side

ORDER_1A = ("Digit", "Letters", "Corner", "Centre", "Colour", "Pen")
ORDER_1B = ("Digit", "Corner", "Centre", "Colour", "Pen", "Letters")
ORDER_NOW = ("Digit", "Corner", "Centre", "Colour", "Pen")


def square(inner, label, *, on=False, diff=False, pressed=None):
    """A 44 px toggle key beside the mode bar (LetterKey / LensKey / BulbKey)."""
    style = ("background:var(--ink);color:var(--bg);border-color:var(--ink)" if on
             else "background:var(--surface);color:var(--ink);border-color:var(--line)")
    d = " rv-diff" if diff else ""
    p = f' aria-pressed="{str(pressed).lower()}"' if pressed is not None else ""
    return (f'<span class="{d.strip()}" role="button" aria-label="{label}"{p} style="flex:none;width:44px;height:44px;'
            f'box-sizing:border-box;border:1px solid;border-radius:var(--radius);display:grid;place-items:center;{style}">{inner}</span>')


ABC = '<span style="font:700 12.5px var(--font-ui);letter-spacing:.5px">ABC</span>'


def tool_row(order, on, *, abc=None, diff_tab=None):
    """The mode bar plus the keys after it. abc: None (no switch), False/True (switch off/on)."""
    cols, seg = [], []
    for name in order:
        active = name == on
        cols.append(("1.7fr" if len(order) == 5 else "2fr") if active else "1fr")
        d = " rv-diff" if name == diff_tab else ""
        if active:
            seg.append(f'<span role="tab" aria-selected="true" aria-label="{name}" class="{d.strip()}" style="display:flex;gap:5px;'
                       'align-items:center;justify-content:center;min-width:0;overflow:hidden;white-space:nowrap;'
                       'background:var(--surface);border:1px solid var(--ink-2);border-radius:var(--radius-sm);'
                       f'color:var(--ink);font:600 12.5px var(--font-ui)">{ICONS[name]}{name}</span>')
        else:
            seg.append(f'<span role="tab" aria-selected="false" aria-label="{name}" class="{d.strip()}" style="display:grid;'
                       f'place-items:center;min-width:0;color:var(--ink-2)">{ICONS[name]}</span>')
    bar = (f'<div role="tablist" aria-label="Tools" style="flex:1;min-width:0;display:grid;grid-template-columns:{" ".join(cols)};'
           f'height:{BAR}px;box-sizing:border-box;padding:4px;background:var(--surface-2);border-radius:var(--radius)">{"".join(seg)}</div>')
    keys = ""
    if abc is not None:
        keys += square(ABC, "Letters instead of digits", on=abc, pressed=abc)
    keys += square(ICONS["Pairs"], "Highlight pairs and triples", pressed=False)
    keys += square(ICONS["Hint"], "Hint")
    return f'<div style="display:flex;gap:{GAP}px;align-items:center">{bar}{keys}</div>'


def key(glyph, label, *, fn=False, size=26, extra=""):
    cls = "key fn" if fn else "key"
    return f'<div class="{cls}" role="button" aria-label="{label}" style="font-size:{size}px{extra}">{glyph}</div>'


FN = [("↶", "Undo"), ("↷", "Redo"), ("⌫", "Delete")]


def pad(glyphs, n=9, diff=False):
    keys = []
    for r in range(3):
        for i in range(3):
            k = r * 3 + i
            if k < n:
                g = glyphs[k]
                keys.append(key(g, f"Letter {g}" if g.isalpha() else f"Digit {g}"))
            else:
                keys.append('<div></div>')
        keys.append(key(FN[r][0], FN[r][1], fn=True, size=18))
    d = " rv-diff" if diff else ""
    return (f'<div class="pad{d}" style="grid-template-columns:repeat(4,1fr);grid-auto-rows:{KEY_H}px;gap:{GAP}px">'
            f'{"".join(keys)}</div>')


def resolve_pad(letter="A", n=9):
    keys = []
    side = [
        f'<div role="heading" style="display:grid;place-items:center;font:500 22px var(--font-ui);color:var(--ink)">{letter} is</div>',
        f'<div style="display:grid;place-items:center;text-align:center;white-space:normal;padding:0 4px;font-size:11.5px;line-height:15px;color:var(--ink-3)">replaces every {letter}</div>',
        key("Cancel", "Cancel", fn=True, size=14),
    ]
    for r in range(3):
        for i in range(3):
            k = r * 3 + i
            keys.append(key(str(k + 1), f"{letter} is {k + 1}") if k < n else "<div></div>")
        keys.append(side[r])
    return (f'<div class="pad rv-diff" style="grid-template-columns:repeat(4,1fr);grid-auto-rows:{KEY_H}px;gap:{GAP}px">'
            f'{"".join(keys)}</div>')


LETTERS = "ABCDEFGHI"
DIGITS = "123456789"

# --- the board (fictional) ------------------------------------------------------
A_CELLS = [(1, 3), (4, 6), (8, 1)]
LETTER_VALUES = {**{rc: "A" for rc in A_CELLS}, (6, 3): "C", (3, 0): "B"}


def phone(board_svg, tools, *, dark=False, key=False, crop=None, overlay=""):
    k = " data-key" if key else ""
    c = f' data-crop="{crop}"' if crop else ""
    theme = "theme-dark" if dark else "theme-light"
    body = (abs_(0, STATUS, W, hints.topbar())
            + abs_((W - CELL * 9 - 4) // 2, BOARD_Y, CELL * 9 + 4, board_svg)
            + abs_(SIDE, TOOLS_Y, W - 2 * SIDE, tools)
            + overlay)
    return (f'<div class="rv-frame" style="max-width:390px" data-w="{W}" data-h="{H}"{k}{c}>'
            f'<div class="app {theme}" style="background:var(--bg)">{body}</div></div>')


def tools(row, pad_html):
    return row + '<div style="height:10px"></div>' + pad_html


CROP_TOOLS = f"0,{TOOLS_Y - 8},{W},{TOOLS_H + 16}"
CROP_ROW = f"0,{TOOLS_Y - 6},{W},{BAR + 12}"

b_digits = board(size=CELL, select=[(6, 3)])
b_letters = board(size=CELL, entered=LETTER_VALUES, select=[(6, 3)])
b_resolve = board(size=CELL, entered=LETTER_VALUES, select=A_CELLS)

FRAMES = {}
# Now: the ABC switch beside the mode bar
for dark in (False, True):
    sfx = "_dk" if dark else ""
    FRAMES["now" + sfx] = phone(b_digits, tools(tool_row(ORDER_NOW, "Digit", abc=False), pad(DIGITS)), dark=dark, key=not dark, crop=CROP_TOOLS)
    FRAMES["now_on" + sfx] = phone(b_letters, tools(tool_row(ORDER_NOW, "Digit", abc=True), pad(LETTERS)), dark=dark)
    for var, order in (("1a", ORDER_1A), ("1b", ORDER_1B)):
        FRAMES[f"{var}_letters{sfx}"] = phone(
            b_letters, tools(tool_row(order, "Letters", diff_tab="Letters"), pad(LETTERS, diff=True)),
            dark=dark, key=not dark, crop=CROP_TOOLS)
        FRAMES[f"{var}_digit{sfx}"] = phone(b_digits, tools(tool_row(order, "Digit", diff_tab="Letters"), pad(DIGITS)), dark=dark)
    FRAMES["1a_resolve" + sfx] = phone(b_resolve, tools(tool_row(ORDER_1A, "Letters"), resolve_pad()), dark=dark)
    FRAMES["1a_six" + sfx] = phone(b_letters, tools(tool_row(ORDER_1A, "Letters"), pad(LETTERS, n=6, diff=True)), dark=dark)

# Every tab active in turn (1A order), light and dark: does each name fit?
def row_only(order, on, dark):
    theme = "theme-dark" if dark else "theme-light"
    return (f'<div class="rv-frame" style="max-width:390px" data-w="{W}" data-h="{BAR + 24}">'
            f'<div class="app {theme}" style="background:var(--bg)">{abs_(SIDE, 12, W - 2 * SIDE, tool_row(order, on))}</div></div>')


FRAMES["fit_light"] = "".join(row_only(ORDER_1A, m, False) for m in ORDER_1A)
FRAMES["fit_dark"] = "".join(row_only(ORDER_1A, m, True) for m in ORDER_1A)

PAGE = r"""
<header class="rv-top"><div class="rv-wrap">
  <div class="rv-title"><h1>Letters as a tool</h1><span>Round 2 · 1 decision open · design system: design/_kit/kit.css</span></div>
  <nav class="rv-nav">
    <a href="#decide">Decide</a><a href="#compare">Compare</a>
    <a href="#Now">Now</a><a href="#1A" class="rec">1A After Digit</a><a href="#1B">1B Last</a>
    <a href="#appendix">Appendix</a>
  </nav>
</div></header>

<main class="rv-wrap">

<section class="rv-view" id="decide">
  <p class="rv-lede">Letters become a sixth tool tab, like Digit and Colour: its pad writes A–I as big letters, and holding a letter still asks “A is …”. The ABC switch goes, and letters no longer go into corner or centre marks. Six tabs fit at phone width beside the pairs and hint keys. The active tab grows from 1.7 to 2 idle-tab widths so every name fits; idle tabs stay as wide as today.</p>

  <article class="rv-q" data-q="1" data-status="open">
    <h3><b>1</b>Where does the Letters tab go?</h3>
    <div class="rv-opts">
      <label class="rec"><input type="radio" name="q1" value="A"><span><b>1A</b> After Digit <small>· same cost</small></span><span class="rv-tag">Recommended</span></label>
      <label><input type="radio" name="q1" value="B"><span><b>1B</b> Last, after Pen <small>· same cost</small></span></label>
    </div>
    <p class="rv-why" data-why><b>Why 1A:</b> letters stand in for digits, so the two value tools sit side by side; switching between them is one short reach.
      <span class="rv-principle">Proximity</span><span class="rv-principle">Fitts’s law</span></p>
    <details><summary>What 1A gives up, and why not 1B</summary>
      <ul class="rv-notes">
        <li><b>1A gives up:</b> Corner, Centre, Colour and Pen each move one place right; hands used to the old row adjust once.</li>
        <li><b>Not 1B:</b> keeps the old positions, but puts a value tool after the drawing tools, far from Digit, the tab it alternates with.</li>
      </ul>
    </details>
  </article>

  <details><summary>Already decided (3)</summary><ul class="rv-notes">
    <li>Letters are a sixth tab, values only: the pad writes big A–I (A–F on 6×6). <i>Owner, 2026-12-12.</i></li>
    <li>The ABC switch is removed; corner and centre marks are digits only again. <i>Owner, 2026-12-12.</i></li>
    <li>Holding a letter key still opens “A is …”; one digit replaces every A in one undo step. <i>Round 1, kept.</i></li>
  </ul></details>

  <div class="rv-answer"><output id="rv-answer">Pick above, then paste this in the chat</output><button id="rv-copy">Copy</button></div>
</section>

<section class="rv-view" id="compare">
  <h2>1 · Where the Letters tab goes</h2>
  <div class="rv-strip" data-strip="1"></div>
  <div class="rv-scroll"><table class="rv-matrix">
    <thead><tr><th></th><th>Now</th><th class="rec">1A After Digit ★</th><th>1B Last</th></tr></thead>
    <tbody>
      <tr><th>Letters next to Digit</th><td class="worst">A switch, not a tab</td><td class="best">Yes, one tab over</td><td class="worst">No, five tabs away</td></tr>
      <tr><th>Old tab positions</th><td class="best">—</td><td>Four tabs shift right</td><td class="best">Unchanged</td></tr>
      <tr><th>Letters in marks</th><td>Yes</td><td>No (values only)</td><td>No (values only)</td></tr>
      <tr><th>Idle tab width</th><td>36.5 px</td><td>37 px</td><td>37 px</td></tr>
    </tbody>
  </table></div>
  <h2>Does the row fit? Every tab active in turn, light and dark</h2>
  <div class="rv-strip" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
    <figure>{{fit_light}}<figcaption>Light</figcaption></figure>
    <figure>{{fit_dark}}<figcaption>Dark</figcaption></figure>
  </div>
</section>

<section class="rv-view" id="Now" data-decision="1">
  <p class="rv-lede">Now · an ABC switch beside the tabs turns the Digit, Corner and Centre pads into A–I.</p>
  <div class="rv-states"><button data-state="off">Switch off</button><button data-state="on">Switch on</button><button data-state="dark">Dark</button></div>
  <div class="rv-state" data-state="off">{{now}}</div>
  <div class="rv-state" data-state="on">{{now_on}}</div>
  <div class="rv-state" data-state="dark">{{now_on_dk}}</div>
</section>

<section class="rv-view" id="1A" data-decision="1">
  <p class="rv-lede"><b>1A After Digit</b> · Digit, Letters, Corner, Centre, Colour, Pen · same cost as 1B</p>
  <div class="rv-states"><button data-state="letters">Letters pad</button><button data-state="letters-dk">Letters pad, dark</button><button data-state="resolve">A is …</button><button data-state="resolve-dk">A is …, dark</button><button data-state="digit">On Digit</button><button data-state="six">6×6</button></div>
  <div class="rv-state" data-state="letters">{{1a_letters}}</div>
  <div class="rv-state" data-state="letters-dk">{{1a_letters_dk}}</div>
  <div class="rv-state" data-state="resolve">{{1a_resolve}}</div>
  <div class="rv-state" data-state="resolve-dk">{{1a_resolve_dk}}</div>
  <div class="rv-state" data-state="digit">{{1a_digit}}</div>
  <div class="rv-state" data-state="six">{{1a_six}}</div>
  <details><summary>Notes (4)</summary><ul class="rv-notes">
    <li>Letters pad: A–I in the digit keys’ places, with Undo, Redo and Delete as on Digit. A letter is a big value in the cell, drawn like an entered digit.</li>
    <li>A is …: hold a letter key. Every cell showing A is selected and the pad asks for its digit; tapping 4 turns every A into 4 as one undo step. Cancel, or any tab, leaves it.</li>
    <li>6×6: A–F; the last row keeps only Delete, as the digit pad does.</li>
    <li>The Letters icon is a cell with a big A, the sibling of Digit’s cell with a big 5.</li>
  </ul></details>
</section>

<section class="rv-view" id="1B" data-decision="1">
  <p class="rv-lede"><b>1B Last</b> · the old five tabs keep their places; Letters goes after Pen · same cost as 1A</p>
  <div class="rv-states"><button data-state="letters">Letters pad</button><button data-state="letters-dk">Letters pad, dark</button><button data-state="digit">On Digit</button></div>
  <div class="rv-state" data-state="letters">{{1b_letters}}</div>
  <div class="rv-state" data-state="letters-dk">{{1b_letters_dk}}</div>
  <div class="rv-state" data-state="digit">{{1b_digit}}</div>
  <p class="rv-notes">A is … and 6×6: same as 1A.</p>
</section>

<section class="rv-view" id="appendix">
  <details><summary>Design system used</summary><p class="rv-notes">design/_kit/kit.css, mirrored from packages/app/src/theme.ts. The tool row is drawn at Tools.tsx’s sizes: 44 px mode bar with 4 px padding, active tab 2 shares (1.7 today) and outlined in ink-2, 44 px square keys, 6 px gaps, 64 px pad keys. Kit addition: <code>.app.theme-dark</code> / <code>.app.theme-light</code>, the theme.ts values as classes so light and dark frames sit side by side (no new colours). New icon: Letters, a cell with a big A.</p></details>
  <details><summary>Widths at 390 px</summary><p class="rv-notes">Row width 366 (12 px each side). Now: bar 216 = 366 − 3 × (44 + 6); idle tab (216 − 8) / 5.7 = 36.5 px, active 62 px. Six tabs, no ABC: bar 266. At the app’s 1.7 shares the active tab is 65.5 px and “Corner”, “Centre” and “Letters” (20 px icon + 5 + text at 12.5 px semibold) touch or clip its edge. At 2 shares: idle (266 − 8) / 7 = 36.9 px (today 36.5), active 73.7 px, and every name fits. Without the pairs or hint key the bar only grows.</p></details>
  <details><summary>Contrast (WCAG AA)</summary><p class="rv-notes">Every colour is an existing token. Letters on keys: ink on surface, 17.4:1 light, 13.5:1 dark. Idle tab icons: ink-2 on surface-2, 5.9:1 light, 6.5:1 dark. Entered letters on the board: entered on surface, 7.0:1 light, 7.8:1 dark; on the selection 5.8:1 light, 4.5:1 dark. “replaces every A”: ink-3 on bg, 4.9:1 light, 5.6:1 dark. Icon-only tabs and keys carry names: each tab its tool name, the keys “Highlight pairs and triples” and “Hint”, each letter key “Letter A”, each digit in A is … “A is 4”.</p></details>
  <details><summary>For engineering</summary><ul class="rv-notes">
    <li>Mode gains <code>"letters"</code>; MODES gets [“letters”, “Letters”] after Digit (1A) or last (1B); ACTIVE goes from 1.7 to 2. ModeIcon draws the A cell like Digit’s 5.</li>
    <li>The Letters pad is DigitPad with <code>letterKeys(size)</code>; it always writes values. Corner and Centre pads go back to digits only. The ABC key, <code>solve.letters</code> and <code>setLetters</code> go.</li>
    <li>Hold a letter → ResolvePad, unchanged. <code>opsForResolveLetter</code> keeps resolving letters in marks, so marks written before this change still resolve.</li>
    <li>Pressing a letter in Corner or Centre is no longer possible from the pad; keyboard input is still out of scope.</li>
  </ul></details>
</section>

</main>
"""


def main():
    page = PAGE
    for name, html in FRAMES.items():
        page = page.replace("{{%s}}" % name, html)
    missing = re.findall(r"\{\{(\w+)\}\}", page)
    assert not missing, missing
    tpl = TEMPLATE.read_text()
    head = tpl[: tpl.index("<body>")]
    head = re.sub(r"<title>.*?</title>", "<title>Letters as a tool — design review, round 2</title>", head)
    head = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), head)
    script = tpl[tpl.index("<script>"):]
    (HERE / "letters-tab.html").write_text(head + "<body>\n" + page + "\n" + script)
    print("wrote", HERE / "letters-tab.html")


if __name__ == "__main__":
    main()
