#!/usr/bin/env python3
"""Build design/onboarding/onboarding.html: the first-run guide.

    python3 design/onboarding/build.py

Reuses the board and solve-screen pieces from design/solve/build.py and the
icon from design/branding/build.py. Stdlib only.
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
brand = load("branding")
board, modebar, pad, abs_, topbar = solve.board, solve.modebar, solve.pad_1a, solve.abs_, solve.topbar
icon = brand.icon


def frame(inner, key=False, crop=None):
    k = " data-key" if key else ""
    c = f' data-crop="{crop}"' if crop else ""
    return f'<div class="rv-frame" style="max-width:390px" data-w="390" data-h="844"{k}{c}><div class="app" style="background:var(--bg)">{inner}</div></div>'


# ---- intro steps ------------------------------------------------------------
def dots(i, n):
    return '<div style="display:flex;gap:6px;justify-content:center">' + "".join(
        f'<span style="width:{20 if j == i else 6}px;height:6px;border-radius:3px;background:{"var(--ink)" if j == i else "var(--line)"}"></span>' for j in range(n)
    ) + "</div>"


def step(i, n, art, title, body, cta="Next", extra="", diff=False):
    d = ' class="rv-diff"' if diff else ""
    skip = '<span class="btn" style="border:0;background:none;color:var(--ink-2)">Skip</span>' if i < n - 1 else ""
    return (
        '<div style="position:absolute;inset:0;display:flex;flex-direction:column">'
        f'<div style="height:52px;display:flex;align-items:center;justify-content:flex-end;padding:0 8px;margin-top:24px">{skip}</div>'
        f'<div style="height:400px;display:grid;place-items:center">{art}</div>'
        f'<div{d} style="padding:8px 28px 0"><div style="font:700 26px var(--font-ui);letter-spacing:-.01em">{title}</div>'
        f'<div style="color:var(--ink-2);font-size:16px;line-height:1.45;margin-top:10px">{body}</div>{extra}</div>'
        '<div style="margin-top:auto;padding:0 20px 36px;display:grid;gap:18px">'
        f'{dots(i, n)}<span class="btn btn-primary" style="justify-content:center;height:52px">{cta}</span></div>'
        "</div>"
    )


def mini(size=30, **kw):
    return board(size=size, **kw)


ART = {
    "welcome": f'<div style="display:grid;justify-items:center;gap:20px">{icon("2A", "yellow", 120, "squircle")}'
    f'<div style="opacity:.9">{mini(24, select=[(3, 1), (3, 2)], partner_select=[(6, 6)])}</div></div>',
    "puzzles": (
        '<div style="width:320px;display:grid;gap:10px">'
        '<div class="input filled" style="border-color:var(--ink)">⧉ sudokupad.app/ctc-thermal-drift</div>'
        '<div class="hint" style="text-align:center">or share a link to Cellmates from any app</div>'
        '<div style="background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:0 12px">'
        f'<div class="row"><div class="thumb">{mini(5.6)}</div><div class="meta"><b>Thermal Drift</b><small>Ines Moreau · 38 of 81</small></div></div>'
        f'<div class="row" style="border:0"><div class="thumb">{mini(5.6, select=[(1, 1)])}</div><div class="meta"><b>Whisper Garden</b><small>solved in 54 min</small></div></div>'
        "</div></div>"
    ),
    "solve": f'<div style="display:grid;gap:12px;justify-items:center">{mini(32, select=[(3, 1), (3, 2), (3, 3)])}'
    f'<div style="width:300px">{modebar("Corner")}</div></div>',
    "together": (
        '<div style="display:grid;gap:12px;justify-items:center">'
        f'{mini(32, select=[(3, 1)], partner_select=[(5, 5), (5, 6)], partner_entered={(4, 4): "8"})}'
        '<div style="display:flex;gap:8px;align-items:center"><span class="avatar me">H</span><span class="avatar partner">M</span>'
        '<span class="chip on">● 12:04 on call</span></div></div>'
    ),
}

COPY = {
    "welcome": ("Variant sudoku, together", "Solve puzzles from SudokuPad and f-puzzles on one shared board, with a friend on a call."),
    "puzzles": ("Bring any puzzle", "Paste a SudokuPad or f-puzzles link, or share it to Cellmates. Your puzzles wait in the library."),
    "solve": ("Your marks, your way", "Drag to select. Pick what a tap writes: a digit, corner or centre marks, a colour, or a pen line. Hold a digit to find all of them."),
    "together": ("Invite a friend", "Send a link. You'll see where they're looking, the digits they place, and you can talk while you solve."),
}


def intro(keys, i, **kw):
    t, b = COPY[keys[i]]
    cta = "Start solving" if i == len(keys) - 1 else "Next"
    return step(i, len(keys), ART[keys[i]], t, b, cta, **kw)


FOUR = ["welcome", "puzzles", "solve", "together"]
THREE = ["welcome", "puzzles", "together"]

# ---- coach marks on the real solve screen ---------------------------------
TOOL_Y = solve.TOOL_Y


def solve_screen():
    return (
        abs_(0, 24, 390, topbar('<span class="chip">Invite</span>'))
        + abs_(solve.BX - 2, solve.BY, 374, board(select=[(3, 1), (3, 2)]))
        + abs_(12, TOOL_Y, 366, modebar() + '<div style="height:8px"></div>' + pad())
        + abs_(0, 790, 390, '<div style="margin:0 12px;height:44px;border-radius:12px 12px 0 0;background:var(--surface);border:1px solid var(--line);display:flex;align-items:center;padding:0 14px;color:var(--ink-2);font-size:14px">▴ Rules · thermo, whispers, killer cages</div>')
    )


def spot(x, y, w, h, tip_y, n, title, body, arrow_up=True, r=12):
    hole = f'<div class="rv-diff" style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px;border-radius:{r}px;box-shadow:0 0 0 1200px color-mix(in srgb, var(--ink) 62%, transparent)"></div>'
    tip = (
        f'<div style="position:absolute;left:16px;right:16px;top:{tip_y}px;background:var(--surface);border-radius:var(--radius);padding:14px 16px;box-shadow:0 8px 24px color-mix(in srgb, var(--ink) 25%, transparent)">'
        f'<div class="hint">{n} of 4</div><div style="font:700 17px var(--font-ui);margin:2px 0 4px">{title}</div>'
        f'<div style="color:var(--ink-2);font-size:14px">{body}</div>'
        '<div style="display:flex;justify-content:space-between;margin-top:12px"><span class="btn" style="border:0;background:none;padding:0;color:var(--ink-2)">Skip tips</span><span class="btn btn-primary">Next</span></div></div>'
    )
    return solve_screen() + hole + tip


TIPS = {
    "modes": spot(10, TOOL_Y - 4, 370, 56, TOOL_Y - 190, 1, "What a tap writes", "Digit, corner, centre, colour or pen. Your mode stays until you change it."),
    "drag": spot(solve.BX, solve.BY + 3 * solve.SIZE, 4 * solve.SIZE, solve.SIZE, solve.BY + 4 * solve.SIZE + 16, 2, "Drag to select", "Drag across cells to select several. Hold a digit key to select every cell with that digit.", r=4),
    "rules": spot(10, 786, 370, 52, 590, 3, "The rules live here", "Pull up for the setter's rules at any time. They don't cover the board."),
    "invite": spot(204, 34, 74, 40, 92, 4, "Solve together", "Invite sends a link. Your friend joins the board and the call."),
}

# ---- views --------------------------------------------------------------------
STEP_BTNS = "".join(f'<button data-state="s{i}">{i + 1} {k.title()}</button>' for i, k in enumerate(FOUR))


def view_1a():
    states = "".join(
        f'<div class="rv-state" data-state="s{i}">{frame(intro(FOUR, i), key=(i == 0), crop="0,0,390,844" if i == 0 else None)}</div>' for i in range(4)
    )
    return f'''<section class="rv-view" id="1A" data-decision="1">
  <p class="rv-lede"><b>1A Intro cards</b> · four swipeable cards before the library, then nothing · 1 day</p>
  <div class="rv-states">{STEP_BTNS}</div>{states}
</section>'''


def view_1b():
    btns = "".join(f'<button data-state="{k}">{i + 1} {k.title()}</button>' for i, k in enumerate(TIPS))
    states = "".join(f'<div class="rv-state" data-state="{k}">{frame(v, key=(k == "modes"))}</div>' for k, v in TIPS.items())
    return f'''<section class="rv-view" id="1B" data-decision="1">
  <p class="rv-lede"><b>1B Tips in place</b> · four tips over the real board on your first puzzle · 1½ days</p>
  <div class="rv-states">{btns}</div>{states}
</section>'''


def view_1c():
    btns = "".join(f'<button data-state="s{i}">{i + 1} {k.title()}</button>' for i, k in enumerate(THREE)) + '<button data-state="tips">Tips</button>'
    states = "".join(f'<div class="rv-state" data-state="s{i}">{frame(intro(THREE, i, diff=(i == 0)), key=(i == 0))}</div>' for i in range(3))
    states += f'<div class="rv-state" data-state="tips">{frame(TIPS["modes"])}</div>'
    return f'''<section class="rv-view" id="1C" data-decision="1">
  <p class="rv-lede"><b>1C Both, shorter</b> · three cards on first launch; the controls as tips on your first puzzle · 2 days</p>
  <div class="rv-states">{btns}</div>{states}
  <p class="rv-notes">Tips: the same four as 1B.</p>
</section>'''


def view_2yes():
    t, b = COPY["together"]
    field = '<div style="margin-top:18px"><div class="hint" style="margin-bottom:6px">Your name, as your partner sees it</div><div class="input filled">Hazem</div></div>'
    return f'''<section class="rv-view" id="2-yes" data-decision="2">
  <p class="rv-lede"><b>Name in the guide</b> · the last card asks for your name · same cost</p>
  <div class="rv-state on" data-state="s">{frame(step(2, 3, ART["together"], t, b, "Start solving", extra=field, diff=True), key=True)}</div>
</section>'''


def view_2no():
    return f'''<section class="rv-view" id="2-no" data-decision="2">
  <p class="rv-lede"><b>Name later</b> · asked the first time you invite or join, as today · no cost</p>
  <div class="rv-state on" data-state="s">{frame(intro(THREE, 2), key=True)}</div>
</section>'''


def opt(q, v, label, cost, rec=False, letter=True):
    tag = '<span class="rv-tag">Recommended</span>' if rec else ""
    cls = ' class="rec"' if rec else ""
    lab = f"<b>{q}{v}</b> {label}" if letter else label
    chk = " checked" if rec else ""  # round 1 picks = the recommendations
    return f'<label{cls}><input type="radio" name="q{q}" value="{v}"{chk}><span>{lab} <small>· {cost}</small></span>{tag}</label>'


DECIDE = f'''<section class="rv-view" id="decide">
  <p class="rv-lede">A first-run guide so a new player knows what the app is for, where puzzles come from, how the controls work and how to solve with a friend.</p>

  <article class="rv-q" data-q="1" data-status="decided">
    <h3><b>1</b>What form does the guide take?</h3>
    <div class="rv-opts">{opt(1, "A", "Intro cards", "1 day")}{opt(1, "B", "Tips in place", "1½ days")}{opt(1, "C", "Both, shorter", "2 days", True)}</div>
    <p class="rv-why" data-why><b>Why 1C:</b> three cards say what the app is for; the controls are taught on the real board, where they're used.
      <span class="rv-principle">Learning in context</span><span class="rv-principle">Progressive disclosure</span></p>
    <details><summary>What 1C gives up, and why not the others</summary><ul class="rv-notes">
      <li><b>1C gives up:</b> the most work, and two moments of guidance instead of one.</li>
      <li><b>Not 1A:</b> describes buttons before you've seen them; by the first puzzle the card about modes is forgotten.</li>
      <li><b>Not 1B:</b> teaches controls well but never says what the app is for or where puzzles come from: an empty library with no orientation.</li>
      <li>Every card and tip has Skip; nothing blocks an experienced solver for more than one tap.</li>
    </ul></details>
  </article>

  <article class="rv-q" data-q="2" data-status="decided">
    <h3><b>2</b>Ask for your name inside the guide?</h3>
    <div class="rv-opts">{opt(2, "no", "No, when you first invite or join", "no cost", True, letter=False)}{opt(2, "yes", "Yes, on the last card", "same", letter=False)}</div>
    <p class="rv-why" data-why><b>Why no:</b> a name only matters once someone else sees it; asking then explains why.
      <span class="rv-principle">Progressive disclosure</span></p>
  </article>

  <article class="rv-q" data-q="3" data-status="decided">
    <h3><b>3</b>Can you replay the guide from Settings?</h3>
    <div class="rv-opts">{opt(3, "yes", "Yes, “Show the guide again”", "¼ day", True, letter=False)}{opt(3, "no", "No", "none", letter=False)}</div>
    <p class="rv-why" data-why><b>Why yes:</b> people skip guides, then want them; one row in Settings costs nothing.
      <span class="rv-principle">Error recovery</span></p>
  </article>

  <details><summary>Already decided (0)</summary><ul class="rv-notes"></ul></details>
  <div class="rv-answer"><output id="rv-answer">Pick above, then paste this in the chat</output><button id="rv-copy">Copy</button></div>
</section>'''

COMPARE = '''<section class="rv-view" id="compare">
  <h2>1 · Form</h2>
  <div class="rv-strip" data-strip="1"></div>
  <div class="rv-scroll"><table class="rv-matrix">
    <thead><tr><th></th><th>1A Intro cards</th><th>1B Tips in place</th><th class="rec">1C Both ★</th></tr></thead>
    <tbody>
      <tr><th>Says what the app is for</th><td class="best">Yes</td><td class="worst">No</td><td class="best">Yes</td></tr>
      <tr><th>Controls taught where used</th><td class="worst">No, before seeing them</td><td class="best">Yes</td><td class="best">Yes</td></tr>
      <tr><th>Taps before the library</th><td>4</td><td class="best">0</td><td>3</td></tr>
      <tr><th>Cost</th><td class="best">1 day</td><td>1½ days</td><td class="worst">2 days</td></tr>
    </tbody>
  </table></div>
  <h2>2 · Name</h2>
  <div class="rv-strip" data-strip="2"></div>
  <div class="rv-scroll"><table class="rv-matrix">
    <thead><tr><th></th><th class="rec">Later ★</th><th>In the guide</th></tr></thead>
    <tbody>
      <tr><th>Why it's asked is clear</th><td class="best">Yes, at the invite</td><td class="worst">Not yet</td></tr>
      <tr><th>Fields in the guide</th><td class="best">None</td><td>One</td></tr>
    </tbody>
  </table></div>
  <h2>3 · Replay</h2>
  <p class="rv-notes">Yes adds one row to Settings: “Show the guide again”. Nothing is drawn.</p>
</section>'''

APPENDIX = '''<section class="rv-view" id="appendix">
  <details><summary>Design system used</summary><p class="rv-notes">design/_kit/kit.css. No new tokens: the scrim is ink at 62% (color-mix), cards use .btn, .input, .row, .chip, .avatar and the board classes. The icon comes from design/branding.</p></details>
  <details><summary>Behaviour</summary><p class="rv-notes">Cards: swipe or Next; Skip on every card but the last; back button goes back a card. Shown once, on first launch (a flag in settings). An invite link opened on first launch skips the cards and goes straight to joining; the tips still show on that first board. Tips: shown on the first puzzle opened, after the rules sheet closes; tapping outside the hole does nothing, Skip tips ends them all. Reduced motion: cards cross-fade.</p></details>
  <details><summary>For engineering</summary><p class="rv-notes">Cards: a horizontal pager (Reanimated) with the board art drawn by the real BoardLayers at small size, so it matches the app. Tips: measure targets with onLayout/measureInWindow; the scrim is one View with a large box-shadow-like border around the hole (or four rects). Settings flags: introSeen, tipsSeen.</p></details>
</section>'''


def nav():
    return "".join([
        '<a href="#decide">Decide</a>', '<a href="#compare">Compare</a>',
        '<a href="#1A">1A Intro cards</a>', '<a href="#1B">1B Tips in place</a>', '<a href="#1C" class="rec">1C Both</a>',
        '<a href="#2-no" class="rec">2 Name later</a>', '<a href="#2-yes">2 Name in guide</a>', '<a href="#appendix">Appendix</a>',
    ])


def main():
    t = TEMPLATE.read_text()
    t = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), t)
    t = t.replace("<title>FEATURE — design review, round 1</title>", "<title>Onboarding — design review, round 1</title>")
    t = re.sub(r'<div class="rv-title">[\s\S]*?</div>', '<div class="rv-title"><h1>First-run guide</h1><span>Round 1 · decided: 1C 2:no 3:yes (decision.md) · design system: design/_kit/kit.css</span></div>', t, count=1)
    t = re.sub(r'<nav class="rv-nav">[\s\S]*?</nav>', f'<nav class="rv-nav">{nav()}</nav>', t, count=1)
    views = [DECIDE, COMPARE, view_1a(), view_1b(), view_1c(), view_2no(), view_2yes(), APPENDIX]
    t = re.sub(r'<main class="rv-wrap">[\s\S]*?</main>', lambda m: '<main class="rv-wrap">\n' + "\n\n".join(views) + "\n</main>", t, count=1)
    (HERE / "onboarding.html").write_text(t)
    print("wrote", HERE / "onboarding.html")


if __name__ == "__main__":
    main()
