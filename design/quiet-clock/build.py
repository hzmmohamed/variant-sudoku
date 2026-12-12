#!/usr/bin/env python3
"""Build design/quiet-clock/quiet-clock.html (round 1).

    python3 design/quiet-clock/build.py

Reuses the board drawing in design/solve/build.py and pastes
design/_kit/kit.css into the ui-mockups template. Stdlib only.
"""
import importlib.util
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("solve_build", HERE.parent / "solve" / "build.py")
sb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sb)
KIT = (HERE.parent / "_kit" / "kit.css").read_text()

CROP = "0,16,390,96"
CLOCK_ICON = ('<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" style="display:block">'
              '<circle cx="9" cy="9" r="7" style="fill:none;stroke:currentColor;stroke-width:1.6"/>'
              '<path d="M9 5v4l2.5 2" style="fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round"/></svg>')


def diff(inner):
    return f'<span class="rv-diff" style="display:inline-flex;border-radius:99px">{inner}</span>'


def topbar(clock):
    return f'''<div class="topbar"><span class="icon-btn">‹</span>
<div class="title"><b>Thermal Drift</b><small>by Ines Moreau</small></div>
<span class="chip">Invite</span>{clock}<span class="icon-btn">⋯</span></div>'''


def screen(clock, key=False, overlay=""):
    k = " data-key" if key else ""
    body = (sb.abs_(0, 24, 390, topbar(clock)) + sb.abs_(10, 84, 370, sb.board(size=41)
            .replace('width="369" height="369"', 'width="370" height="370"')) + overlay
            + sb.abs_(12, 470, 366, sb.modebar() + '<div style="margin-top:10px">' + sb.pad_1a() + "</div>"))
    return (f'<div class="rv-frame" data-w="390" data-h="844"{k} data-crop="{CROP}">'
            f'<div class="app" style="background:var(--bg);position:relative;overflow:hidden">{body}</div></div>')


def finger(x, y):
    return (f'<div style="position:absolute;left:{x - 22}px;top:{y - 22}px;width:44px;height:44px;border-radius:99px;'
            'background:color-mix(in srgb, var(--rv-mark) 22%, transparent);border:2px dashed var(--rv-mark)"></div>')


QUIET = '<span class="timer" style="min-width:44px;height:44px;display:inline-flex;align-items:center;justify-content:center">{}</span>'
ICON_BTN = f'<span class="icon-btn" style="color:var(--ink-2)">{CLOCK_ICON}</span>'

frames = {
    # Now (main): a pill, pause glyph + running time; hidden = glyph only
    "now": screen('<span class="chip" style="color:var(--ink)">⏸ 12:41</span>', key=True),
    "now_hidden": screen('<span class="chip" style="color:var(--ink)">⏸</span>'),
    "now_paused": screen('<span class="chip on">▶ 12:41</span>'),
    # 1A tap to peek
    "1A": screen(diff(ICON_BTN), key=True),
    "1A_peek": screen(diff('<span class="chip" style="color:var(--ink)">⏸ 12:41</span>')),
    "1A_paused": screen('<span class="chip on">▶ 12:41</span>'),
    # 1B hold to peek
    "1B": screen(diff('<span class="chip" style="color:var(--ink)">⏸</span>'), key=True),
    "1B_hold": screen(diff('<span class="chip" style="color:var(--ink)">⏸ 12:41</span>'), overlay=finger(312, 70)),
    # 1C only by pausing (today + the menu toggle)
    "1C": screen('<span class="chip" style="color:var(--ink)">⏸</span>', key=True),
    "1C_paused": screen('<span class="chip on">▶ 12:41</span>'),
    # 2: the visible clock
    "2A": screen(diff(QUIET.format("12 min")), key=True),
    "2B": screen(diff(QUIET.format("12:41")), key=True),
    "2C": screen('<span class="chip" style="color:var(--ink)">⏸ 12:41</span>', key=True),
}

PAGE = (HERE / "page.html").read_text()
for k, v in frames.items():
    PAGE = PAGE.replace("{{%s}}" % k, v)
missing = re.findall(r"\{\{[^}]+\}\}", PAGE)
assert not missing, missing
tpl = sb.TEMPLATE.read_text()
head = tpl[: tpl.index("<body>")]
head = re.sub(r"<title>.*?</title>", "<title>Quiet clock — design review, round 1</title>", head)
head = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), head)
(HERE / "quiet-clock.html").write_text(head + "<body>\n" + PAGE + "\n" + tpl[tpl.index("<script>"):])
print("wrote", HERE / "quiet-clock.html")
