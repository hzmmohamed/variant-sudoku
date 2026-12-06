#!/usr/bin/env python3
"""Build design/solve-story/solve-story.html (round 3: the solve story screen)."""
import importlib.util
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("solve_build", HERE.parent / "solve" / "build.py")
sb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sb)
KIT = (HERE.parent / "_kit" / "kit.css").read_text()
abs_, screen, board = sb.abs_, sb.screen, sb.board

# A plausible solve: slow start, a long stuck stretch, then a breakthrough.
PTS = [(0, 0), (1.5, 2), (3, 4), (4, 5), (6, 7), (7, 8), (16, 9), (17, 13), (18, 18), (19.5, 23), (22, 28), (24, 33), (27, 38), (29, 44), (31, 50), (34, 56), (36, 61), (37.5, 66), (39, 71)]
W, H, T, N = 358, 180, 40, 71


def curve():
    x = lambda t: 8 + t / T * (W - 16)
    y = lambda n: H - 20 - n / N * (H - 36)
    stuck = f'<rect x="{x(7):.1f}" y="10" width="{x(16) - x(7):.1f}" height="{H - 30}" style="fill:color-mix(in srgb, var(--partner) 12%, transparent)"/>'
    burst = f'<rect x="{x(16):.1f}" y="10" width="{x(19.5) - x(16):.1f}" height="{H - 30}" style="fill:color-mix(in srgb, var(--me) 14%, transparent)"/>'
    path = "M" + " L".join(f"{x(t):.1f},{y(n):.1f}" for t, n in PTS)
    dots = "".join(f'<circle cx="{x(t):.1f}" cy="{y(n):.1f}" r="2.5" style="fill:var({"--partner" if i % 3 == 1 else "--me"})"/>' for i, (t, n) in enumerate(PTS))
    axis = f'<path d="M8,{H - 20}H{W - 8}" style="stroke:var(--line)"/>'
    labels = f'<text x="{x(11.5):.1f}" y="24" class="sv-order" text-anchor="middle">stuck 9 min</text><text x="{x(17.8):.1f}" y="40" class="sv-order" text-anchor="middle">break-in</text>'
    return f'<svg width="{W}" height="{H}">{stuck}{burst}{axis}<path d="{path}" style="fill:none;stroke:var(--ink);stroke-width:2"/>{dots}{labels}<text x="8" y="{H - 4}" class="sv-order">0</text><text x="{W - 8}" y="{H - 4}" class="sv-order" text-anchor="end">39 min</text></svg>'


def bars():
    per = [2, 2, 1, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 4, 5, 5, 5, 3, 2, 3, 2, 3, 3, 3, 3, 2, 3, 3, 3, 2, 3, 3, 2, 3, 2, 3]
    bw = (W - 16) / len(per)
    rects = "".join(f'<rect x="{8 + i * bw:.1f}" y="{H - 20 - v * 24:.1f}" width="{bw - 1.5:.1f}" height="{v * 24:.1f}" style="fill:var({"--me" if v >= 4 else "--ink-3"})"/>' for i, v in enumerate(per))
    return f'<svg width="{W}" height="{H}"><path d="M8,{H - 20}H{W - 8}" style="stroke:var(--line)"/>{rects}<text x="8" y="{H - 4}" class="sv-order">0</text><text x="{W - 8}" y="{H - 4}" class="sv-order" text-anchor="end">39 min</text></svg>'


def story(chart, caption):
    top = abs_(0, 24, 390, '<div class="topbar"><span class="icon-btn">‹</span><div class="title"><b>Thermal Drift</b><small>Solved in 39:12 with Sara</small></div></div>')
    stats = '<div style="display:flex;gap:8px"><span class="chip">39:12</span><span class="chip">71 digits · you 48, Sara 23</span><span class="chip">stuck 9 min</span></div>'
    body = abs_(16, 84, 358, stats + f'<p class="section">{caption}</p>{chart}')
    mini = abs_(70, 400, 250, board(size=27.7))
    scrub = abs_(16, 664, 358, '<div style="height:4px;background:var(--line);border-radius:2px;position:relative"><div style="position:absolute;left:0;width:44%;height:4px;background:var(--ink);border-radius:2px"></div><div style="position:absolute;left:43%;top:-8px;width:20px;height:20px;border-radius:10px;background:var(--ink)"></div></div><p class="hint" style="margin:12px 0 0;text-align:center">Replay · 17:04 · drag to scrub</p>')
    return screen(top + body + mini + scrub)


frames = dict(s8a=story(curve(), "Progress over time"), s8b=story(bars(), "Digits per minute"))
PAGE = (HERE / "page.html").read_text()
for k, v in frames.items():
    PAGE = PAGE.replace("{{%s:key}}" % k, v.replace(" KEY", " data-key"))
tpl = sb.TEMPLATE.read_text()
head = tpl[: tpl.index("<body>")]
head = re.sub(r"<title>.*?</title>", "<title>Solve story — design review, round 3</title>", head)
head = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), head)
(HERE / "solve-story.html").write_text(head + "<body>\n" + PAGE + "\n" + tpl[tpl.index("<script>"):])
print("wrote", HERE / "solve-story.html")
