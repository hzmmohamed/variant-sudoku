#!/usr/bin/env python3
"""Build design/puzzle-flow/puzzle-flow.html (round 2: rules, import, invite).

    python3 design/puzzle-flow/build.py

Reuses the board drawing and screen helpers from design/solve/build.py.
"""
import importlib.util
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("solve_build", HERE.parent / "solve" / "build.py")
sb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sb)
KIT = (HERE.parent / "_kit" / "kit.css").read_text()

abs_, screen, board, topbar, modebar, pad_1a = sb.abs_, sb.screen, sb.board, sb.topbar, sb.modebar, sb.pad_1a
BX, BY, SIZE, TOOL_Y = sb.BX, sb.BY, sb.SIZE, sb.TOOL_Y


def solving(top_extra="", board_y=BY, tools_y=TOOL_Y, overlay=""):
    return (abs_(0, 24, 390, topbar(top_extra)) + abs_(BX - 2, board_y, 374, board()) +
            abs_(12, tools_y, 366, modebar("Digit") + '<div style="height:10px"></div>' + pad_1a()) + overlay)


RULES = """<p style="margin:0 0 8px"><b>NORMAL SUDOKU</b><br>Place 1–9 once in every row, column and box.</p>
<p style="margin:0 0 8px"><b>THERMO</b><br>Digits increase from the bulb end.</p>
<p style="margin:0 0 8px"><b>GERMAN WHISPERS</b><br>Neighbouring digits on a green line differ by at least 5.</p>
<p style="margin:0"><b>KILLER</b><br>Digits in a cage sum to its total and don't repeat.</p>"""


def thumb(seed=0):
    """A tiny board icon: grid, box lines and one coloured line."""
    s = 52 / 9
    lines = "".join(f'<path class="sv-thin" d="M{i * s:.1f},0V52M0,{i * s:.1f}H52"/>' for i in range(1, 9) if i % 3)
    box = "".join(f'<path class="sv-thick" style="stroke-width:1.5" d="M{i * s:.1f},0V52M0,{i * s:.1f}H52"/>' for i in (3, 6))
    path = ["M8,44 L8,30 L20,24 L26,14", "M30,8 L30,20 L42,30 L44,44", "M10,10 L26,26 L42,10"][seed % 3]
    cls = ["sv-thermo", "sv-whisper", "sv-thermo"][seed % 3]
    return f'<svg width="52" height="52" style="display:block"><rect class="sv-bg" width="52" height="52"/>{lines}{box}<path class="{cls}" stroke-width="4" d="{path}"/></svg>'


def row(title, by, status, badge="", seed=0):
    return f'''<div class="row"><div class="thumb">{thumb(seed)}</div>
<div class="meta"><b>{title}</b><small>{by} · {status}</small></div>{badge}</div>'''


def qr():
    cells = []
    for r in range(21):
        for c in range(21):
            finder = any(r0 <= r < r0 + 7 and c0 <= c < c0 + 7 for r0, c0 in ((0, 0), (0, 14), (14, 0)))
            on = (r * 7 + c * 13 + r * c) % 5 < 2 if not finder else (
                r % 6 == 0 or c % 6 == 0 or (2 <= r % 14 <= 4 and 2 <= c % 14 <= 4) or r in (0, 6, 14, 20) or c in (0, 6, 14, 20))
            if on:
                cells.append(f'<i style="grid-row:{r + 1};grid-column:{c + 1}"></i>')
    return f'<div class="qr" style="width:168px;height:168px;padding:10px;display:grid;grid-template:repeat(21,1fr)/repeat(21,1fr)">{"".join(cells)}</div>'


# --- 5: rules ---------------------------------------------------------------
rules_chip = '<span class="chip on">Rules</span>'
f5a = screen(solving(rules_chip, overlay=abs_(0, TOOL_Y - 20, 390, f'<div class="sheet" style="height:{844 - TOOL_Y + 20}px"><div class="grabber"></div><h3>Rules</h3><div class="rules">{RULES}</div></div>')))
f5a_closed = screen(solving('<span class="chip">Rules</span>'))
strip = abs_(12, 78, 366, '<div style="display:flex;gap:8px;align-items:flex-start"><p class="rules" style="margin:0;flex:1;font-size:13px;line-height:1.35">Normal sudoku. Thermo: digits increase from the bulb. German whispers: neighbours differ by…</p><span class="chip">More</span></div>')
f5b = screen(abs_(0, 24, 390, topbar()) + strip + abs_(BX - 2, BY + 44, 374, board()) +
             abs_(12, TOOL_Y + 44, 366, modebar("Digit") + '<div style="height:10px"></div>' + pad_1a()))

# --- 6: getting puzzles in --------------------------------------------------
library = f'''<div style="padding:52px 16px 0">
<p class="h1">Puzzles</p>
<div style="height:14px"></div>
<div class="input">🔗 Paste a SudokuPad or f-puzzles link</div>
<p class="hint" style="margin:6px 2px 0">Or share a link to Variant Sudoku from your browser or YouTube.</p>
<p class="section">In progress</p>
{row("Thermal Drift", "Ines Moreau", "12:41", '<span class="badge together">with Sara</span>', 0)}
{row("Fog Lines", "Tamsin Wolde", "3:05", "", 1)}
<p class="section">Solved</p>
{row("Quiet Arithmetic", "K. Okafor", "34:10", '<span class="badge done">solved</span>', 2)}
{row("The Long Whisper", "Ines Moreau", "1:02:48", '<span class="badge done">solved</span>', 1)}
{row("Bulb Garden", "Ruth Adeyemi", "21:37", '<span class="badge done">solved</span>', 0)}
</div>'''
f6a = screen(library)
f6a_paste = screen(library.replace('<div class="input">🔗 Paste a SudokuPad or f-puzzles link</div>',
                                   '<div class="input filled">🔗 sudokupad.app/m4qt7c2xpe</div><div style="height:8px"></div><div class="row" style="border:1px solid var(--line);border-radius:12px;padding:10px;background:var(--surface)"><div class="thumb">' + thumb(1) + '</div><div class="meta"><b>Fog Lines II</b><small>Tamsin Wolde · whispers, fog</small></div><span class="btn btn-primary" style="height:36px">Open</span></div>'))
plus = '<span class="icon-btn">＋</span>'
f6b = screen(solving(plus, overlay='<div class="scrim"></div>' + abs_(0, 520, 390, '<div class="sheet" style="height:324px"><div class="grabber"></div><h3>Open a puzzle</h3><div class="input">🔗 Paste a link</div><p class="hint" style="margin:8px 2px 14px">Or share a link to Variant Sudoku from your browser.</p><span class="btn" style="width:100%;justify-content:center">Recent puzzles…</span></div>')))

# --- 7: inviting ------------------------------------------------------------
invite = '''<div class="sheet" style="height:384px"><div class="grabber"></div><h3>Solve together</h3>
<p class="rules" style="margin:0 0 14px;color:var(--ink-2)">Send a link. When your friend opens it, you're both on this board with a voice call.</p>
<span class="btn btn-primary" style="width:100%;justify-content:center">Share invite link</span><div style="height:8px"></div>
<span class="btn" style="width:100%;justify-content:center">Copy link</span>
<p class="hint" style="margin:14px 2px 0">Next to each other? <u>Show a QR code</u> instead.</p>
<p class="hint" style="margin:6px 2px 0">The link stops working when you both leave.</p></div>'''
f7a = screen(solving('<span class="chip on">Invite</span>', overlay='<div class="scrim"></div>' + abs_(0, 460, 390, invite)))
join = f'''<div style="padding:120px 24px 0;text-align:center">
<span class="avatar me" style="width:56px;height:56px;font-size:20px;margin:0 auto">H</span>
<p style="font-size:18px;font-weight:700;margin:16px 0 4px">Hazem invites you to solve</p>
<p style="margin:0;color:var(--ink-2)">Thermal Drift · Ines Moreau</p>
<div style="width:200px;margin:24px auto">{thumb(0).replace('width="52" height="52"', 'width="200" height="200" viewBox="0 0 52 52"')}</div>
<span class="btn btn-primary" style="width:100%;justify-content:center">Join with microphone</span><div style="height:8px"></div>
<span class="btn" style="width:100%;justify-content:center">Join muted</span></div>'''
f7a_join = screen(join)
code = f'''<div class="sheet" style="height:444px;text-align:center"><div class="grabber"></div><h3>Room code</h3>
<p class="rules" style="margin:0 0 10px;color:var(--ink-2)">Your friend opens Variant Sudoku, taps Join and types:</p>
<p class="code" style="margin:6px 0 12px">K7Q 2MX</p>
<div style="display:flex;justify-content:center">{qr()}</div>
<p class="hint" style="margin:10px 0 0">Or scans the QR code.</p></div>'''
f7b = screen(solving('<span class="chip on">Invite</span>', overlay='<div class="scrim"></div>' + abs_(0, 400, 390, code)))
f7b_join = screen('''<div style="padding:120px 24px 0"><p class="h1">Join a room</p><div style="height:16px"></div>
<div class="input filled" style="justify-content:center;font:700 26px ui-monospace,monospace;letter-spacing:.18em;height:64px">K7Q 2M_</div>
<div style="height:12px"></div><span class="btn btn-primary" style="width:100%;justify-content:center">Join</span>
<p class="hint" style="text-align:center;margin-top:12px">or <u>scan a QR code</u></p></div>''')

frames = dict(f5a=f5a, f5a_closed=f5a_closed, f5b=f5b, f6a=f6a, f6a_paste=f6a_paste, f6b=f6b,
              f7a=f7a, f7a_join=f7a_join, f7b=f7b, f7b_join=f7b_join)

PAGE = (HERE / "page.html").read_text()
for name, html in frames.items():
    PAGE = PAGE.replace("{{%s:key}}" % name, html.replace(" KEY", " data-key"))
    PAGE = PAGE.replace("{{%s}}" % name, html.replace(" KEY", ""))

tpl = sb.TEMPLATE.read_text()
head = tpl[: tpl.index("<body>")]
head = re.sub(r"<title>.*?</title>", "<title>Puzzle flow — design review, round 2</title>", head)
head = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), head)
script = tpl[tpl.index("<script>"):]
(HERE / "puzzle-flow.html").write_text(head + "<body>\n" + PAGE + "\n" + script)
print("wrote", HERE / "puzzle-flow.html")
