#!/usr/bin/env python3
"""Build design/solve-layout/solve-layout.html: solve screen layout, round 1.

    python3 design/solve-layout/build.py

Where the rules live, icon tabs for the modes, and the pad shape, so the board
gets the height. Reuses the board drawing from design/solve/build.py. Stdlib only.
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

W = 390
STATUS, BOTTOM = 24, 16       # status bar and gesture bar
TOP = 52                      # kit .topbar
MODEBAR = 48                  # kit .modebar (40 px segments + 4 px padding)
GAP = 6

RULES = [
    "Normal sudoku rules apply.",
    "Along a grey thermometer, digits increase from the bulb end.",
    "Digits next to each other on a green line differ by at least 5.",
    "Digits in a dashed cage add up to the small number in its corner and don't repeat.",
]
SELECT = [(3, 1), (3, 2), (3, 3)]


# ---- icons: a mini cell per mode (currentColor, 20 px) -------------------------
def svg(inner, size=20):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" '
            f'stroke-width="1.5" style="display:block;flex:none" aria-hidden="true">{inner}</svg>')


CELL = '<rect x="2.5" y="2.5" width="15" height="15" rx="2.5"/>'
TXT = 'fill="currentColor" stroke="none" text-anchor="middle" dominant-baseline="central" font-family="var(--font-ui)"'
ICONS = {
    "Digit": svg(CELL + f'<text x="10" y="10.5" font-size="11" font-weight="600" {TXT}>5</text>'),
    "Corner": svg(CELL + f'<text x="6.4" y="6.6" font-size="5.5" font-weight="700" {TXT}>1</text>'
                  f'<text x="13.6" y="6.6" font-size="5.5" font-weight="700" {TXT}>2</text>'
                  f'<text x="6.4" y="13.8" font-size="5.5" font-weight="700" {TXT}>7</text>'),
    "Centre": svg(CELL + f'<text x="10" y="10.4" font-size="6" font-weight="700" {TXT}>127</text>'),
    "Colour": svg('<path d="M2.5 15V5a2.5 2.5 0 0 1 2.5-2.5h10z" fill="var(--c3)" stroke="none"/>'
                  '<path d="M17.5 5v10a2.5 2.5 0 0 1-2.5 2.5H5z" fill="var(--c5)" stroke="none"/>'
                  '<path d="M3 17L17 3"/>' + CELL),
    "Pen": svg('<path d="M3 16.5c2.5-4 4.5-1 6.5-4.5s2-6 6.5-8" stroke-linecap="round"/>'
               '<circle cx="16" cy="4" r="1.4" fill="currentColor" stroke="none"/>'),
    "Rules": svg('<path d="M4 3.5h8.5L16 7v9.5H4z" stroke-linejoin="round"/><path d="M7 9h6M7 12h6M7 6h3" stroke-linecap="round"/>'),
}
MODES = ("Digit", "Corner", "Centre", "Colour", "Pen")


def modebar(on="Digit", style="text", extra=(), diff=False):
    """style: text (Now) · active (2A icon, label on the active tab) · stacked (2B) · icon (2C)."""
    d = " rv-diff" if diff else ""
    items = list(MODES) + list(extra)
    seg = []
    for name in items:
        cls = "on" if name == on else ""
        sep = "margin-left:6px;" if name == "Rules" else ""
        if name == on and style != "text":  # Now keeps the kit's --line outline (~1.2:1)
            sep += "box-shadow:0 0 0 1px var(--ink-2);"
        if style == "text":
            seg.append(f'<span class="{cls}" style="{sep}">{name}</span>')
        elif style == "stacked":
            seg.append(f'<span class="{cls}" style="{sep}height:52px;display:flex;flex-direction:column;gap:2px;justify-content:center;align-items:center">'
                       f'{ICONS[name]}<small style="font-size:10.5px;font-weight:600">{name}</small></span>')
        elif style == "icon" or name != on:
            seg.append(f'<span class="{cls}" style="{sep}" aria-label="{name}">{ICONS[name]}</span>')
        else:
            seg.append(f'<span class="{cls}" style="{sep}display:flex;gap:5px;justify-content:center;align-items:center;font-size:12.5px">{ICONS[name]}{name}</span>')
    cols = f"grid-template-columns:repeat({len(MODES)},1fr)" + (" auto" if extra else "")
    if style == "active":
        # the active tab is wider so its label fits; the others share the rest
        cols = "grid-template-columns:" + " ".join("1.7fr" if n == on else "1fr" for n in items)
    return f'<div class="modebar{d}" style="{cols};grid-auto-flow:row">{"".join(seg)}</div>'


def pad3(key_h, press=None):
    keys = []
    for i, dg in enumerate("123456789"):
        keys.append(f'<div class="key{" press" if dg == press else ""}" style="font-size:{min(26, int(key_h * .45))}px">{dg}</div>')
        if i % 3 == 2:
            keys.append(['<div class="key fn">↶</div>', '<div class="key fn">↷</div>', '<div class="key fn">⌫</div>'][i // 3])
    return f'<div class="pad" style="grid-template-columns:repeat(4,1fr);grid-auto-rows:{key_h}px;gap:{GAP}px">{"".join(keys)}</div>'


def pad2(key_h, diff=False):
    d = " rv-diff" if diff else ""
    keys = "".join(f'<div class="key" style="font-size:24px">{dg}</div>' for dg in "123456789") + '<div class="key fn">⌫</div>'
    return f'<div class="pad{d}" style="grid-template-columns:repeat(5,1fr);grid-auto-rows:{key_h}px;gap:{GAP}px">{keys}</div>'


def pad_h(rows, key_h):
    return rows * key_h + (rows - 1) * GAP


# ---- top bars --------------------------------------------------------------------
INVITE = '<span class="chip">Invite</span>'


def topbar(sub="by Ines Moreau", diff=False):
    d = ' class="title rv-diff"' if diff else ' class="title"'
    return (f'<div class="topbar"><span class="icon-btn">‹</span><div{d}><b>Thermal Drift</b><small>{sub}</small></div>'
            f'{INVITE}<span class="chip" style="color:var(--ink)">⏸ 12:41</span><span class="icon-btn">⋯</span></div>')


SUB_1A = '<span style="color:var(--me);font-weight:600">Rules ›</span> · by Ines Moreau'


def rules_text(first=False, size=14):
    btn = '<span class="btn btn-primary" style="width:100%;justify-content:center;margin-bottom:12px">Start solving</span>' if first else ""
    ps = "".join(f'<p style="margin:0 0 6px">{p}</p>' for p in RULES)
    return (f'{btn}<div class="rules" style="font-size:{size}px">{ps}'
            '<p style="margin:8px 0 0;color:var(--me);font-weight:600">Open the original puzzle ↗</p></div>')


# ---- the phone ---------------------------------------------------------------------
def layout(h, pad="3x3", peek=False, now=False):
    """Board size and positions, as the app would compute them."""
    width_max = W - 16
    if now:  # SolveScreen.tsx today
        avail = h - STATUS - BOTTOM - 48 - 40 - 24
        key_h = max(48, min(64, (avail - width_max - 44 - 10 - 12 - 16) // 3))
        tools = 44 + 10 + pad_h(3, key_h)
        bsize = min(width_max, avail - tools - 16)
        return dict(cell=bsize // 9, key_h=key_h, tools=MODEBAR + 10 + pad_h(3, key_h), tools_bottom=h - BOTTOM - 40 - 8)
    rows, kmin, kmax = (3, 48, 64) if pad == "3x3" else (2, 52, 64)
    avail = h - STATUS - TOP - BOTTOM - 8 - 8
    tools_min = MODEBAR + 10 + pad_h(rows, kmin)
    bsize = min(width_max, avail - tools_min - 8)
    key_h = max(kmin, min(kmax, (avail - bsize - 8 - MODEBAR - 10 - (rows - 1) * GAP) // rows))
    return dict(cell=bsize // 9, key_h=key_h, tools=MODEBAR + 10 + pad_h(rows, key_h), tools_bottom=h - BOTTOM - 8)


def phone(h, *, top, tools, cell, tools_top, overlay="", board_kw=None, key=False, crop=None, board_diff=False):
    bw = cell * 9 + 4
    k = " data-key" if key else ""
    c = f' data-crop="{crop}"' if crop else ""
    ring = ' class="rv-diff"' if board_diff else ""
    body = (abs_(0, STATUS, W, top)
            + abs_((W - bw) // 2, STATUS + TOP + 4, bw, f'<div{ring}>{board(size=cell, **(board_kw or {"select": SELECT}))}</div>')
            + abs_(12, tools_top, W - 24, tools) + overlay)
    return (f'<div class="rv-frame" style="max-width:390px" data-w="{W}" data-h="{h}"{k}{c}>'
            f'<div class="app" style="background:var(--bg)">{body}</div></div>')


def caption(h, cell):
    return f'<p class="hint" style="margin:4px 0 14px">{W}×{h} · board {cell * 9} px</p>'


def screen(h=700, *, rules="1A", tabs="active", pad="3x3", mode="Digit", state="solving", key=False, crop=None,
           diffs=(), board_kw=None, now=False):
    L = layout(h, pad=pad, now=now)
    cell, key_h = L["cell"], L["key_h"]
    extra = ("Rules",) if rules == "1B" else ()
    on = "Rules" if (rules == "1B" and state in ("rules", "first")) else mode
    bar = modebar(on, "text" if now else tabs, extra, diff="tabs" in diffs)
    rows = 3 if pad == "3x3" else 2
    if rules == "1B" and on == "Rules":
        body = (f'<div class="rv-diff" style="height:{pad_h(rows, key_h)}px;overflow:hidden;background:var(--surface);'
                f'border:1px solid var(--line);border-radius:var(--radius);padding:12px 14px">'
                + rules_text(first=state == "first", size=13.5) + '</div>')
    else:
        body = pad3(key_h) if pad == "3x3" else pad2(key_h, diff="pad" in diffs)
    if pad == "2x5" and not now:
        # undo and redo move beside the mode bar
        bar = (f'<div style="display:flex;gap:6px"><div style="flex:1">{bar}</div>'
               '<div class="rv-diff" style="display:flex;gap:6px"><div class="key fn" style="width:48px;height:48px">↶</div>'
               '<div class="key fn" style="width:48px;height:48px">↷</div></div></div>')
    tools = bar + '<div style="height:10px"></div>' + body
    tools_top = L["tools_bottom"] - L["tools"]
    if now:
        sub = "by Ines Moreau"
    elif rules == "1A":
        sub = SUB_1A
    else:
        sub = "by Ines Moreau"
    top = topbar(sub, diff="title" in diffs)
    overlay = ""
    if now:
        overlay += abs_(8, h - BOTTOM - 40, W - 16,
                        '<div style="height:44px;border-radius:16px 16px 0 0;background:var(--surface);border:1px solid var(--line);'
                        'display:flex;align-items:center;gap:10px;padding:0 14px"><b style="font-size:15px">Rules</b>'
                        f'<span style="color:var(--ink-3);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{RULES[0]}</span></div>',
                        extra="" if "peek" not in diffs else "")
        if state in ("rules", "first"):
            sh = L["tools"] + 40 + 56
            overlay += abs_(0, h - sh, W, f'<div class="sheet" style="height:{sh}px;overflow:hidden"><div class="grabber"></div>'
                            f'<h3>Rules</h3>{rules_text(first=state == "first")}</div>')
    elif rules == "1A" and state in ("rules", "first"):
        sh = h - tools_top + 2
        overlay += abs_(0, h - sh, W, f'<div class="sheet rv-diff" style="height:{sh}px;overflow:hidden;box-shadow:0 -6px 24px color-mix(in srgb, var(--ink) 14%, transparent)">'
                        '<div class="grabber"></div><div style="display:flex;align-items:baseline;gap:8px"><h3 style="flex:1">Rules</h3>'
                        '<span style="color:var(--ink-3);font-size:13px">by Ines Moreau</span><span class="icon-btn" style="width:32px;height:32px;font-size:16px">✕</span></div>'
                        f'{rules_text(first=state == "first")}</div>')
    elif rules == "1C" and state == "menu":
        items = ["Rules", "Share where you are", "Open the original puzzle ↗", "Start over…", "Send feedback", "Settings"]
        rows_html = "".join(f'<div class="row" style="padding:14px 0{";font-weight:600" if i == 0 else ""}">{t}</div>' for i, t in enumerate(items))
        sh = 64 + 50 * len(items)
        overlay += '<div class="scrim"></div>' + abs_(0, h - sh, W, f'<div class="sheet" style="height:{sh}px"><div class="grabber"></div>{rows_html}</div>')
    elif rules == "1C" and state == "first":
        overlay += '<div class="scrim"></div>' + abs_(16, 150, W - 32, f'<div class="sheet rv-diff" style="border-radius:16px;padding:18px">'
                                                     f'<h3>Thermal Drift</h3><p class="hint" style="margin:0 0 10px">by Ines Moreau</p>{rules_text(first=True)}</div>')
    if state == "snack":
        overlay += abs_(0, tools_top - 48, W, '<div style="display:flex;justify-content:center"><span class="toast rv-diff">Sara joined.</span></div>')
    return phone(h, top=top, tools=tools, cell=cell, tools_top=tools_top, overlay=overlay, board_kw=board_kw, key=key, crop=crop,
                 board_diff="board" in diffs) + caption(h, cell)


def desktop(rules_beside=True):
    """Wide screen (1280×800): board left, tools column right."""
    cell = 76
    bw = cell * 9 + 4
    col = (abs_(0, 0, 420, f'<div style="font:700 17px var(--font-ui);margin-bottom:6px">Rules</div>{rules_text(size=14)}')
           if rules_beside else
           abs_(0, 0, 420, '<div class="row" style="border:1px solid var(--line);border-radius:var(--radius);padding:12px 14px;background:var(--surface)">'
                           '<b style="flex:1">Rules</b><span class="hint">thermo, whisper, killer cages ›</span></div>'))
    tools = modebar("Digit", "active") + '<div style="height:10px"></div>' + pad3(64)
    body = (abs_(0, 0, 1280, topbar(SUB_1A if not rules_beside else "by Ines Moreau")) + abs_(24, 60, bw, board(size=cell, select=SELECT))
            + abs_(bw + 64, 72, 420, col + abs_(0, 800 - 72 - 24 - (MODEBAR + 10 + pad_h(3, 64)), 420, tools)))
    return (f'<div class="rv-frame" data-w="1280" data-h="800"><div class="app" style="background:var(--bg)">{body}</div></div>')


# ---- crops for the chat card -----------------------------------------------------------
CROP_TABS = None  # set per frame below


def tabs_crop(h=700, pad="3x3"):
    L = layout(h, pad=pad)
    y = L["tools_bottom"] - L["tools"]
    return f"0,{y - 10},{W},{MODEBAR + 20 + 70}"


A11Y = {
    "Now": "Contrast: the active tab's outline (line on surface-2) is about 1.2:1, under the 3:1 non-text minimum.",
    "1A": "WCAG AA, both themes: “Rules ›” (me on bg) 6.3:1 light, 8.6:1 dark; the subtitle (ink-2) 6.4 / 8.1. Label: “&lt;puzzle title&gt;. Rules”, with expanded state.",
    "1B": "WCAG AA, both themes: same tab inks as 2A; the Rules tab is icon-only, labelled “Rules”.",
    "1C": "WCAG AA, both themes: menu rows are ink on surface (17 / 13:1).",
    "2A": "WCAG AA, both themes: active label and icon ink on surface 17 / 13:1; idle icons ink-2 on surface-2 5.9 / 6.5:1; active outline ink-2 (not line). Every tab has its mode's name as its label.",
    "2B": "WCAG AA, both themes: as 2A; the 10.5 px labels are ink-2 on surface-2 (5.9 / 6.5:1).",
    "2C": "WCAG AA, both themes: as 2A; with no visible names, the labels (screen reader, long press) carry the mode.",
    "3A": "WCAG AA, both themes: keys unchanged (ink on surface 17 / 13:1; ink-2 glyphs on surface-2 5.9 / 6.5:1).",
    "3B": "WCAG AA, both themes: as 3A; undo and redo keep their labels.",
    "4": "WCAG AA, both themes: rules text ink on bg (15.8 / 14.8:1).",
}


def a11y(vid):
    return f'<p class="rv-notes hint" style="margin:-6px 0 12px">{A11Y[vid]}</p>'


# ---- views -------------------------------------------------------------------------------
def states(view_id, pairs):
    btns = "".join(f'<button data-state="{k}">{label}</button>' for k, label, _ in pairs)
    st = "".join(f'<div class="rv-state" data-state="{k}">{html}</div>' for k, _, html in pairs)
    return f'<div class="rv-states">{btns}</div>{st}'


def grid(*frames):
    return '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,390px));gap:16px">' + "".join(f"<div>{f}</div>" for f in frames) + "</div>"


def view_now():
    return f'''<section class="rv-view" id="Now" data-decision="1">
  <p class="rv-lede"><b>Now</b> · the rules sit in a bar at the bottom all the time; text tabs; the space for messages is kept empty above the pad.</p>
  {a11y('Now')}
  {states("Now", [
      ("short", "Phone in a browser (700 tall)", screen(700, now=True, key=True)),
      ("tall", "Tall phone (844)", screen(844, now=True)),
      ("rules", "Rules open", screen(700, now=True, state="rules")),
  ])}
</section>'''


def view_1a():
    return f'''<section class="rv-view" id="1A" data-decision="1">
  <p class="rv-lede"><b>1A Title opens the rules</b> · no bar at the bottom; “Rules ›” starts the line under the title; first visit opens them · ½ day</p>
  {a11y('1A')}
  {states("1A", [
      ("solving", "Solving", screen(700, rules="1A", key=True, diffs=("title", "board"))),
      ("rules", "Rules open", screen(700, rules="1A", state="rules")),
      ("first", "First visit", screen(700, rules="1A", state="first")),
      ("tall", "Tall phone (844)", screen(844, rules="1A", diffs=("title",))),
  ])}
  <details><summary>Notes (4)</summary><ul class="rv-notes">
    <li>The whole title block is the button: a 44 px tall target, and it says what it does.</li>
    <li>The rules cover the tools only, never the board, so you can read a rule and look at the grid together. Swipe down, ✕ or Back closes them.</li>
    <li>First visit: open with “Start solving” on top; the clock starts when they close or when you touch the board (as today).</li>
    <li>The setter's name stays in the title bar, and again at the top of the rules.</li>
  </ul></details>
</section>'''


def view_1b():
    return f'''<section class="rv-view" id="1B" data-decision="1">
  <p class="rv-lede"><b>1B Rules tab</b> · a sixth tab beside the modes swaps the pad for the rules · 1 day</p>
  {a11y('1B')}
  {states("1B", [
      ("solving", "Solving", screen(700, rules="1B", key=True, diffs=("tabs", "board"))),
      ("rules", "Rules tab", screen(700, rules="1B", state="rules")),
      ("first", "First visit", screen(700, rules="1B", state="first")),
  ])}
  <details><summary>Notes (3)</summary><ul class="rv-notes">
    <li>The rules take exactly the pad's space, so nothing moves and the board stays in view.</li>
    <li>The tab isn't a mode: while it's open the digits are gone, and tapping a cell does nothing until you pick a mode again.</li>
    <li>Long rules scroll inside the pad area (a 3×48 px pad is about 9 lines).</li>
  </ul></details>
</section>'''


def view_1c():
    return f'''<section class="rv-view" id="1C" data-decision="1">
  <p class="rv-lede"><b>1C Menu only</b> · rules on a card at the start, then only in the ⋯ menu · ¼ day</p>
  {a11y('1C')}
  {states("1C", [
      ("solving", "Solving", screen(700, rules="1C", key=True, diffs=("board",))),
      ("first", "First visit", screen(700, rules="1C", state="first")),
      ("menu", "Menu open", screen(700, rules="1C", state="menu")),
  ])}
  <details><summary>Notes (2)</summary><ul class="rv-notes">
    <li>Two taps to the rules, and the menu's scrim hides the board while you pick.</li>
    <li>Nothing on the screen says the rules exist after the first card.</li>
  </ul></details>
</section>'''


def view_2(vid, style, name, idea, cost, notes):
    crop = tabs_crop()
    frames = [screen(700, tabs=style, key=True, crop=crop, diffs=("tabs",))]
    if style != "stacked":
        frames.append(screen(700, tabs=style, mode="Colour", board_kw={"select": SELECT, "colours": {(3, 1): "c3", (3, 2): "c5"}}))
    else:
        frames.append(screen(700, tabs=style, mode="Centre"))
    return f'''<section class="rv-view" id="{vid}" data-decision="2">
  <p class="rv-lede"><b>{vid} {name}</b> · {idea} · {cost}</p>
  {a11y(vid)}
  {states(vid, [("digit", "Digit", frames[0]), ("other", "Another mode", frames[1])])}
  <details><summary>Notes</summary><ul class="rv-notes">{"".join(f"<li>{n}</li>" for n in notes)}</ul></details>
</section>'''


def view_3(vid, pad, name, idea, cost):
    return f'''<section class="rv-view" id="{vid}" data-decision="3">
  <p class="rv-lede"><b>{vid} {name}</b> · {idea} · {cost}</p>
  {a11y(vid)}
  {states(vid, [
      ("short", "Short screen (640)", screen(640, pad=pad, key=True, diffs=("pad", "board"))),
      ("browser", "Phone in a browser (700)", screen(700, pad=pad)),
      ("tall", "Tall phone (844)", screen(844, pad=pad)),
  ])}
</section>'''


def view_4(vid, beside):
    lede = ("<b>4 · Yes</b> · on wide screens the rules stay beside the board, above the tools; the board doesn't lose anything"
            if beside else "<b>4 · No</b> · wide screens work like the phone: a Rules row you open when you want it")
    return f'''<section class="rv-view" id="{vid}" data-decision="4">
  <p class="rv-lede">{lede}</p>
  {a11y("4")}
  {desktop(beside).replace('data-h="800"', 'data-h="800" data-key', 1)}
</section>'''


DECIDE = '''<section class="rv-view" id="decide">
  <p class="rv-lede">The solving screen on a phone: the rules stop taking a permanent bar, the mode tabs become icons, and the board gets the height. All frames are 390 px wide; most are 700 tall, a phone in a browser, where the board is short of room today.</p>

  <article class="rv-q" data-q="1" data-status="decided">
    <h3><b>1</b>Where do the rules live once you've started?</h3>
    <div class="rv-opts">
      <label class="rec"><input type="radio" name="q1" value="A" checked><span><b>1A</b> Title opens them <small>· ½ day</small></span><span class="rv-tag">Recommended</span></label>
      <label><input type="radio" name="q1" value="B"><span><b>1B</b> Rules tab <small>· 1 day</small></span></label>
      <label><input type="radio" name="q1" value="C"><span><b>1C</b> Menu only <small>· ¼ day</small></span></label>
    </div>
    <p class="rv-why" data-why><b>Why 1A:</b> one tap from where you look for puzzle info, and they open over the tools, never the board.
      <span class="rv-principle">Progressive disclosure</span><span class="rv-principle">Information scent</span></p>
    <details><summary>What 1A gives up, and why not 1B or 1C</summary>
      <ul class="rv-notes">
        <li><b>1A gives up:</b> the first rule is no longer visible at a glance while solving.</li>
        <li><b>Not 1B:</b> a tab that isn't a mode: open it and the digits vanish, which breaks the tabs' one meaning.</li>
        <li><b>Not 1C:</b> two taps and nothing on screen says the rules are there (out of sight, forgotten).</li>
      </ul>
    </details>
  </article>

  <article class="rv-q" data-q="2" data-status="decided">
    <h3><b>2</b>How do the mode tabs show their icons?</h3>
    <div class="rv-opts">
      <label class="rec"><input type="radio" name="q2" value="A" checked><span><b>2A</b> Icons, active one named <small>· ½ day</small></span><span class="rv-tag">Recommended</span></label>
      <label><input type="radio" name="q2" value="B"><span><b>2B</b> Icon over label <small>· ½ day</small></span></label>
      <label><input type="radio" name="q2" value="C"><span><b>2C</b> Icons only <small>· ½ day</small></span></label>
    </div>
    <p class="rv-why" data-why><b>Why 2A:</b> you always see in words which mode you're in, and the bar stays one row high.
      <span class="rv-principle">Visibility of system status</span></p>
    <details><summary>What 2A gives up, and why not 2B or 2C</summary>
      <ul class="rv-notes">
        <li><b>2A gives up:</b> the active tab is wider, so tabs shift a little when you switch.</li>
        <li><b>Not 2B:</b> 4 px taller and the labels shrink to 10.5 px; costs the board height.</li>
        <li><b>Not 2C:</b> Corner and Centre differ only by where the tiny digits sit; easy to mix up at a glance.</li>
      </ul>
    </details>
  </article>

  <article class="rv-q" data-q="3" data-status="decided">
    <h3><b>3</b>Keep the 3×3 number pad, or go to two rows?</h3>
    <div class="rv-opts">
      <label class="rec"><input type="radio" name="q3" value="A" checked><span><b>3A</b> Keep 3×3, board first <small>· ½ day</small></span><span class="rv-tag">Recommended</span></label>
      <label><input type="radio" name="q3" value="B"><span><b>3B</b> Two rows of five <small>· 1 day</small></span></label>
    </div>
    <p class="rv-why" data-why><b>Why 3A:</b> with the rules bar gone the board is full width on any screen 700 px tall, and the familiar pad stays.
      <span class="rv-principle">Consistency (Jakob's law)</span></p>
    <details><summary>What 3A gives up, and why not 3B</summary>
      <ul class="rv-notes">
        <li><b>3A gives up:</b> below about 700 px tall (split screen, small browsers) the board still shrinks.</li>
        <li><b>Not 3B:</b> loses the phone-keypad layout every sudoku app uses, to win room only on rare short screens.</li>
      </ul>
    </details>
  </article>

  <article class="rv-q" data-q="4" data-status="decided">
    <h3><b>4</b>On wide screens, keep the rules visible beside the board?</h3>
    <div class="rv-opts">
      <label class="rec"><input type="radio" name="q4" value="yes" checked><span>Yes, beside the board</span><span class="rv-tag">Recommended</span></label>
      <label><input type="radio" name="q4" value="no"><span>No, a Rules row like the phone</span></label>
    </div>
    <p class="rv-why" data-why><b>Why yes:</b> on a wide screen the board is limited by height, so the rules cost it nothing.
      <span class="rv-principle">Recognition over recall</span></p>
  </article>

  <details><summary>The same in every option (3)</summary><ul class="rv-notes">
    <li>Messages (“Sara joined.”) float over the gap above the tools instead of keeping an empty strip.</li>
    <li>The board takes all the height it can first; the keys shrink to 48 px before the board does.</li>
    <li>Undo, redo and delete keep their keys and glyphs.</li>
  </ul></details>

  <div class="rv-answer"><output id="rv-answer">Pick above, then paste this in the chat</output><button id="rv-copy">Copy</button></div>
</section>'''

COMPARE = '''<section class="rv-view" id="compare">
  <h2>1 · Where the rules live (390×700)</h2>
  <div class="rv-strip" data-strip="1"></div>
  <div class="rv-scroll"><table class="rv-matrix">
    <thead><tr><th></th><th>Now</th><th class="rec">1A Title ★</th><th>1B Tab</th><th>1C Menu</th></tr></thead>
    <tbody>
      <tr><th>Board at 390×700</th><td class="worst">315 px</td><td class="best">369 px</td><td class="best">369 px</td><td class="best">369 px</td></tr>
      <tr><th>Taps to the rules</th><td class="best">1</td><td class="best">1</td><td class="best">1</td><td class="worst">2</td></tr>
      <tr><th>Board visible while reading</th><td>Yes</td><td class="best">Yes</td><td class="best">Yes</td><td class="worst">No, scrim</td></tr>
      <tr><th>Rules visible while solving</th><td class="best">First line</td><td>“Rules ›” link</td><td>Tab icon</td><td class="worst">Nothing</td></tr>
      <tr><th>Cost</th><td>—</td><td>½ day</td><td class="worst">1 day</td><td class="best">¼ day</td></tr>
    </tbody>
  </table></div>

  <h2>2 · Mode tabs</h2>
  <div class="rv-strip" data-strip="2"></div>
  <div class="rv-scroll"><table class="rv-matrix">
    <thead><tr><th></th><th class="rec">2A Active named ★</th><th>2B Icon over label</th><th>2C Icons only</th></tr></thead>
    <tbody>
      <tr><th>Current mode in words</th><td class="best">Yes</td><td class="best">Yes, all tabs</td><td class="worst">No</td></tr>
      <tr><th>Bar height</th><td class="best">48 px</td><td class="worst">60 px</td><td class="best">48 px</td></tr>
      <tr><th>Label size</th><td>12.5 px</td><td class="worst">10.5 px</td><td>—</td></tr>
    </tbody>
  </table></div>

  <h2>3 · Pad shape</h2>
  <div class="rv-strip" data-strip="3"></div>
  <div class="rv-scroll"><table class="rv-matrix">
    <thead><tr><th></th><th class="rec">3A 3×3 ★</th><th>3B Two rows</th></tr></thead>
    <tbody>
      <tr><th>Board at 390×640</th><td class="worst">306 px</td><td class="best">351 px</td></tr>
      <tr><th>Board at 390×700 and taller</th><td class="best">369 px</td><td class="best">369 px</td></tr>
      <tr><th>Familiar keypad</th><td class="best">Yes</td><td class="worst">No</td></tr>
      <tr><th>Cost</th><td class="best">½ day</td><td>1 day</td></tr>
    </tbody>
  </table></div>

  <h2>4 · Wide screens</h2>
  <div class="rv-strip" data-strip="4"></div>
</section>'''

APPENDIX = '''<section class="rv-view" id="appendix">
  <details><summary>Design system used</summary><p class="rv-notes">design/_kit/kit.css, unchanged (a parallel thread is reworking the colours). No new tokens. The icons are drawn in currentColor, so they follow the tab's ink; the colour icon uses the solver palette (--c3, --c5). Gap found: the kit's font is the system stack while the app loads Inter; worth syncing when the colour work lands.</p></details>
  <details><summary>Regions and their limits</summary><p class="rv-notes">Top bar 48 px. Board: min(width − 16, height left after the smallest tools, 560). Tools: mode bar 44 + 10 + pad (3 rows of 48–64 px). Messages: float above the tools, overlapping the gap or the board's bottom edge for their 4 s. Rules sheet (1A): from the top of the tools to the bottom of the screen; taller rules scroll.</p></details>
  <details><summary>For engineering</summary><p class="rv-notes">Icons: small Skia (or View + Text) drawings of a cell, no icon font; each tab keeps accessibilityRole tab and a label. 1A: the title Pressable opens the existing Sheet (modal=false, peek 0, one snap at the tools' height); first visit keeps today's rulesFirst logic. Board-first sizing: compute the board from the minimum tools height, then grow the keys into what's left. Constraint names for the rules sheet come from puzzle.constraints.</p></details>
</section>'''


def nav():
    return "".join([
        '<a href="#decide">Decide</a>', '<a href="#compare">Compare</a>', '<a href="#Now">Now</a>',
        '<a href="#1A" class="rec">1A Title</a>', '<a href="#1B">1B Rules tab</a>', '<a href="#1C">1C Menu</a>',
        '<a href="#2A" class="rec">2A Active named</a>', '<a href="#2B">2B Icon over label</a>', '<a href="#2C">2C Icons only</a>',
        '<a href="#3A" class="rec">3A 3×3</a>', '<a href="#3B">3B Two rows</a>',
        '<a href="#4-yes" class="rec">4 Yes</a>', '<a href="#4-no">4 No</a>', '<a href="#appendix">Appendix</a>',
    ])


def main():
    views = [
        DECIDE, COMPARE, view_now(), view_1a(), view_1b(), view_1c(),
        view_2("2A", "active", "Icons, active one named", "each mode is a tiny cell; the active tab adds its name", "½ day",
               ["The icons draw what the mode writes: a big digit, corner digits, centre digits, a two-colour cell, a pen line.",
                "Every tab keeps its name for screen readers; a long press shows it too."]),
        view_2("2B", "stacked", "Icon over label", "every tab shows an icon and its name underneath", "½ day",
               ["The bar grows from 48 to 60 px; that height comes off the board on short screens."]),
        view_2("2C", "icon", "Icons only", "five icons, names only for screen readers and on long press", "½ day",
               ["The active tab is shown by its raised background only."]),
        view_3("3A", "3x3", "Keep 3×3, board first", "same pad; the board sizes first and the keys shrink to 48 px", "½ day"),
        view_3("3B", "2x5", "Two rows of five", "digits in two rows, undo and redo move beside the tabs", "1 day"),
        view_4("4-yes", True), view_4("4-no", False), APPENDIX,
    ]
    t = TEMPLATE.read_text()
    t = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), t)
    t = t.replace("<title>FEATURE — design review, round 1</title>", "<title>Solve layout — design review, round 1</title>")
    t = re.sub(r'<div class="rv-title">[\s\S]*?</div>', '<div class="rv-title"><h1>Solve screen layout</h1><span>Round 1 · decided: 1A 2A 3A 4:yes (decision.md) · design system: design/_kit/kit.css</span></div>', t, count=1)
    t = re.sub(r'<nav class="rv-nav">[\s\S]*?</nav>', lambda m: f'<nav class="rv-nav">{nav()}</nav>', t, count=1)
    t = re.sub(r'<main class="rv-wrap">[\s\S]*?</main>', lambda m: '<main class="rv-wrap">\n' + "\n\n".join(views) + "\n</main>", t, count=1)
    (HERE / "solve-layout.html").write_text(t)
    print("wrote", HERE / "solve-layout.html")


if __name__ == "__main__":
    main()
