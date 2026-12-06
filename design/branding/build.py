#!/usr/bin/env python3
"""Build design/branding/branding.html: name, icon mark and icon ground.

    python3 design/branding/build.py

Starts from the ui-mockups skill template, pastes design/_kit/kit.css into
the kit block, and draws every icon as inline SVG from kit tokens. Stdlib only.
"""
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
KIT = (HERE.parent / "_kit" / "kit.css").read_text()
TEMPLATE = pathlib.Path.home() / ".claude/skills/ui-mockups/template.html"

NAMES = {
    "1A": ("Cellmates", "Variant sudoku, solved together", "1 day"),
    "1B": ("Pencilmark", "Variant sudoku for two", "1 day"),
    "1C": ("Ninefold", "Variant sudoku, solved together", "1 day"),
    "1D": ("Duet", "Variant sudoku for two", "1 day"),
}
REC_NAME = "Cellmates"

GROUNDS = {
    # bg, fg (lines and digits), thin grid, the "my selection" cell fill
    "paper": ("var(--brand-paper)", "var(--brand-ink)", "var(--brand-grid)", "var(--brand-yellow)"),
    "ink": ("var(--brand-ink)", "var(--brand-paper)", "color-mix(in srgb, var(--brand-paper) 35%, var(--brand-ink))", "var(--brand-yellow)"),
    "yellow": ("var(--brand-yellow)", "var(--brand-ink)", "color-mix(in srgb, var(--brand-ink) 30%, var(--brand-yellow))", "var(--brand-paper)"),
}

def grid3(fg, thin, x0=30, s=16, thick=2.8, thin_w=1.4):
    d = []
    for i in (1, 2):
        d.append(f'<path d="M{x0 + i * s},{x0}v{3 * s}M{x0},{x0 + i * s}h{3 * s}" stroke="{thin}" stroke-width="{thin_w}"/>')
    d.append(f'<rect x="{x0}" y="{x0}" width="{3 * s}" height="{3 * s}" rx="3" fill="none" stroke="{fg}" stroke-width="{thick}"/>')
    return "".join(d)


def mark(kind, ground, mono=False):
    bg, fg, thin, cell = GROUNDS[ground]
    blue, clay = "var(--brand-blue)", "var(--brand-clay)"
    if mono:  # themed icon: one tint on a pale ground
        bg, fg, thin, cell = (
            "color-mix(in srgb, var(--brand-blue) 18%, var(--brand-paper))",
            "color-mix(in srgb, var(--brand-blue) 70%, var(--brand-ink))",
            "color-mix(in srgb, var(--brand-blue) 40%, var(--brand-paper))",
            "color-mix(in srgb, var(--brand-blue) 32%, var(--brand-paper))",
        )
        blue = clay = fg
    if kind == "2A":  # two players' marks on one box
        body = (
            f'<rect x="30" y="30" width="16" height="16" fill="{cell}"/>'
            + grid3(fg, thin)
            + f'<text x="54" y="59.5" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-weight="700" font-size="15" fill="{fg}">7</text>'
            + f'<text x="38" y="42" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-weight="500" font-size="11.5" fill="{blue}">4</text>'
            + f'<rect x="63.6" y="63.6" width="10.8" height="10.8" rx="1.5" fill="none" stroke="{clay}" stroke-width="2.3" stroke-dasharray="3.4 2.2"/>'
        )
    elif kind == "2B":  # one cell with pencil marks
        body = (
            f'<rect x="31" y="31" width="46" height="46" rx="6" fill="{cell if ground != "yellow" else "none"}" fill-opacity=".55" stroke="{fg}" stroke-width="3.2"/>'
            + f'<text x="54" y="66" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-weight="500" font-size="32" fill="{blue}">5</text>'
            + "".join(
                f'<text x="{x}" y="{y}" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="8.5" fill="{fg}">{t}</text>'
                for x, y, t in ((37, 41, "1"), (71, 41, "3"), (37, 74, "8"))
            )
        )
    else:  # 2C: a thermometer through the box
        body = (
            grid3(fg, thin)
            + f'<path d="M38,70L54,54L70,38" stroke="{blue}" stroke-width="6" stroke-linecap="round" fill="none"/>'
            + f'<circle cx="38" cy="70" r="6.5" fill="{blue}"/>'
            + f'<text x="38" y="73.3" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-weight="700" font-size="9" fill="var(--brand-paper)">1</text>'
        )
    return bg, body


def icon(kind, ground, px, shape="circle", mono=False):
    """What a launcher shows: the central 72 dp of the 108 dp adaptive canvas, masked."""
    bg, body = mark(kind, ground, mono)
    shape_el = (
        f'<circle cx="54" cy="54" r="36" fill="{bg}"/>' if shape == "circle"
        else f'<rect x="18" y="18" width="72" height="72" rx="21" fill="{bg}"/>' if shape == "squircle"
        else f'<rect x="18" y="18" width="72" height="72" rx="6" fill="{bg}"/>'
    )
    return f'<svg width="{px}" height="{px}" viewBox="18 18 72 72" role="img" aria-label="icon">{shape_el}{body}</svg>'


# ---- frames -----------------------------------------------------------------
LAUNCHER_CSS = "background: linear-gradient(170deg, var(--wall-1), var(--wall-2));"
OTHER_APPS = ["Phone", "Messages", "Camera", "Maps", "Clock", "Files", "Calendar"]


def app_cell(svg, label, diff=False):
    ring = ' class="rv-diff" style="border-radius:50%"' if diff else ""
    return (
        f'<div style="display:grid;justify-items:center;gap:6px;width:72px">'
        f'<div{ring}>{svg}</div>'
        f'<span style="color:var(--brand-paper);font-size:12px;max-width:72px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{label}</span></div>'
    )


def blank_icon():
    return '<div style="width:56px;height:56px;border-radius:50%;background:color-mix(in srgb, var(--brand-paper) 22%, transparent)"></div>'


def home(name, kind="2A", ground="yellow", diff_label=True):
    cells = [app_cell(blank_icon(), a) for a in OTHER_APPS[:6]]
    cells.insert(5, app_cell(icon(kind, ground, 56), name, diff=diff_label))
    rows = "".join(cells)
    return (
        f'<div style="position:absolute;inset:0;{LAUNCHER_CSS}">'
        '<div style="display:flex;justify-content:space-between;padding:10px 20px;color:var(--brand-paper);font-size:13px"><span>10:24</span><span>▾ ◢ ▮</span></div>'
        '<div style="padding:48px 28px 0;color:var(--brand-paper)"><div style="font-size:64px;font-weight:300;line-height:1">10:24</div><div style="font-size:15px;opacity:.85">Sunday, 6 December</div></div>'
        f'<div style="position:absolute;left:0;right:0;bottom:120px;display:grid;grid-template-columns:repeat(4,72px);justify-content:space-evenly;row-gap:22px">{rows}</div>'
        '<div style="position:absolute;left:24px;right:24px;bottom:40px;height:52px;border-radius:26px;background:color-mix(in srgb, var(--brand-paper) 85%, transparent);display:flex;align-items:center;padding:0 20px;color:var(--ink-2)">Search</div>'
        "</div>"
    )


def splash(name, tagline, kind="2A", ground="yellow"):
    return (
        '<div style="position:absolute;inset:0;background:var(--brand-paper);display:grid;place-content:center;justify-items:center;gap:18px">'
        f'<div>{icon(kind, ground, 132, "squircle")}</div>'
        f'<div class="rv-diff" style="text-align:center;padding:4px 10px"><div style="font:700 30px var(--font-ui);color:var(--brand-ink);letter-spacing:-.01em">{name}</div>'
        f'<div style="color:var(--ink-2);font-size:15px;margin-top:4px">{tagline}</div></div>'
        "</div>"
    )


def invite(name, kind="2A", ground="yellow"):
    bubble = "background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:10px 12px;max-width:300px"
    return (
        '<div style="position:absolute;inset:0;background:var(--surface-2);display:flex;flex-direction:column">'
        '<div class="topbar" style="background:var(--surface);border-bottom:1px solid var(--line)"><button class="icon-btn">←</button>'
        '<div class="title"><b>Mona</b><small>online</small></div></div>'
        '<div style="flex:1;padding:16px;display:flex;flex-direction:column;gap:10px;justify-content:flex-end">'
        f'<div style="{bubble};align-self:flex-start">Got a new one from Cracking the Cryptic, want to try it tonight?</div>'
        f'<div class="rv-diff" style="{bubble};align-self:flex-end;background:color-mix(in srgb, var(--me) 12%, var(--surface))">'
        f'<div style="display:flex;gap:10px;align-items:center;border-radius:10px;background:var(--surface);border:1px solid var(--line);padding:8px;margin-bottom:8px">{icon(kind, ground, 44, "squircle")}'
        f'<div style="min-width:0"><b style="display:block;font-size:14px">Join a puzzle · {name}</b><small style="color:var(--ink-2)">rooms.workers.dev</small></div></div>'
        f'Solve “Thermal Drift” with me in {name}: <span style="color:var(--me)">https://rooms.workers.dev/j/k3f9q2?k=…</span></div>'
        '<div style="align-self:flex-start;color:var(--ink-3);font-size:12px">Mona is typing…</div>'
        "</div></div>"
    )


def icon_sheet(kind, ground):
    def sized(svg, label):
        return f'<div style="display:grid;justify-items:center;gap:6px">{svg}<span style="color:var(--brand-paper);font-size:12px">{label}</span></div>'

    return (
        f'<div style="position:absolute;inset:0;{LAUNCHER_CSS}">'
        f'<div class="rv-diff" style="margin:56px auto 0;width:196px;height:196px;display:grid;place-items:center;border-radius:48px">{icon(kind, ground, 176, "squircle")}</div>'
        '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:28px 8px;padding:48px 20px 0;justify-items:center">'
        + sized(icon(kind, ground, 64, "circle"), "Circle")
        + sized(icon(kind, ground, 64, "squircle"), "Squircle")
        + sized(icon(kind, ground, 64, "circle", mono=True), "Themed")
        + sized(icon(kind, ground, 40, "circle"), "40 px")
        + sized(icon(kind, ground, 24, "circle"), "24 px")
        + sized(icon(kind, ground, 48, "square"), "Store")
        + "</div>"
        f'<div style="position:absolute;left:0;right:0;bottom:56px;display:grid;grid-template-columns:repeat(4,72px);justify-content:space-evenly">'
        + app_cell(blank_icon(), "Phone") + app_cell(icon(kind, ground, 56), REC_NAME) + app_cell(blank_icon(), "Camera") + app_cell(blank_icon(), "Maps")
        + "</div></div>"
    )


def frame(inner, key=False, crop=None):
    k = " data-key" if key else ""
    c = f' data-crop="{crop}"' if crop else ""
    return f'<div class="rv-frame" style="max-width:390px" data-w="390" data-h="844"{k}{c}><div class="app">{inner}</div></div>'


# ---- views ------------------------------------------------------------------
def name_view(vid):
    name, tag, cost = NAMES[vid]
    ideas = {
        "1A": "the people who share the cells; a pun on solving together",
        "1B": "the solver's own word for the small digits in a cell",
        "1C": "nine of everything: rows, columns, boxes, digits",
        "1D": "two players, one board",
    }
    rec = ' class="rec"' if name == REC_NAME else ""
    return f'''<section class="rv-view" id="{vid}" data-decision="1">
  <p class="rv-lede"><b>{vid} {name}</b> · {ideas[vid]} · {cost}</p>
  <div class="rv-states"><button data-state="home">Home screen</button><button data-state="invite">Invite</button><button data-state="splash">Splash</button></div>
  <div class="rv-state" data-state="home">{frame(home(name), key=True, crop="0,520,390,240")}</div>
  <div class="rv-state" data-state="invite">{frame(invite(name))}</div>
  <div class="rv-state" data-state="splash">{frame(splash(name, tag))}</div>
</section>'''


def mark_view(vid, name, idea, cost):
    return f'''<section class="rv-view" id="{vid}" data-decision="2">
  <p class="rv-lede"><b>{vid} {name}</b> · {idea} · {cost}</p>
  <div class="rv-state on" data-state="sheet">{frame(icon_sheet(vid, "yellow"), key=True, crop="0,40,390,420")}</div>
  <p class="rv-notes">Drawn on the recommended yellow ground (3C).</p>
</section>'''


def ground_view(vid, ground, name, idea):
    return f'''<section class="rv-view" id="{vid}" data-decision="3">
  <p class="rv-lede"><b>{vid} {name}</b> · {idea} · same cost</p>
  <div class="rv-state on" data-state="sheet">{frame(icon_sheet("2A", ground), key=True, crop="0,40,390,420")}</div>
</section>'''


def opt(q, v, label, cost, rec=False):
    tag = '<span class="rv-tag">Recommended</span>' if rec else ""
    cls = ' class="rec"' if rec else ""
    chk = " checked" if rec else ""  # round 1 picks = the recommendations
    return f'<label{cls}><input type="radio" name="q{q}" value="{v}"{chk}><span><b>{q}{v}</b> {label} <small>· {cost}</small></span>{tag}</label>'


DECIDE = f'''<section class="rv-view" id="decide">
  <p class="rv-lede">The app is called “Variant Sudoku” and has Expo's placeholder icon. Pick a name, an icon mark and its background.</p>

  <article class="rv-q" data-q="1" data-status="decided">
    <h3><b>1</b>What is the app called?</h3>
    <div class="rv-opts">
      {opt(1, "A", "Cellmates", "1 day", True)}{opt(1, "B", "Pencilmark", "1 day")}{opt(1, "C", "Ninefold", "1 day")}{opt(1, "D", "Duet", "1 day")}
    </div>
    <p class="rv-why" data-why><b>Why 1A:</b> it says the one thing other sudoku apps don't, solving together, and is easy to find in a store.
      <span class="rv-principle">Information scent</span></p>
    <details><summary>What 1A gives up, and why not the others</summary><ul class="rv-notes">
      <li><b>1A gives up:</b> “sudoku” isn't in the name, so the store subtitle has to say it; the prison pun is there for anyone who looks.</li>
      <li><b>Not 1B:</b> reads as a solo notes app, and “pencilmark” is also a file format other apps use.</li>
      <li><b>Not 1C:</b> handsome, but says nothing about two people.</li>
      <li><b>Not 1D:</b> dozens of apps called Duet; it would never come up in a search.</li>
      <li>No app with any of these four names turned up in a store search (6 Dec); check Play before publishing.</li>
    </ul></details>
  </article>

  <article class="rv-q" data-q="2" data-status="decided">
    <h3><b>2</b>What does the icon show?</h3>
    <div class="rv-opts">
      {opt(2, "A", "Two marks", "½ day", True)}{opt(2, "B", "Pencil cell", "½ day")}{opt(2, "C", "Thermo", "½ day")}
    </div>
    <p class="rv-why" data-why><b>Why 2A:</b> your yellow selection and your partner's dashed outline on one box: the app's two-player board, shrunk.
      <span class="rv-principle">Recognition over recall</span></p>
    <details><summary>What 2A gives up, and why not the others</summary><ul class="rv-notes">
      <li><b>2A gives up:</b> the dashed outline blurs below 32 px; the grid still reads.</li>
      <li><b>Not 2B:</b> the pencil marks vanish at launcher size, leaving a digit in a square, like every sudoku app.</li>
      <li><b>Not 2C:</b> strongest at small sizes and says “variant”, but not “together”. Ask for “2A with 2C's thermo” if you want both.</li>
    </ul></details>
  </article>

  <article class="rv-q" data-q="3" data-status="decided">
    <h3><b>3</b>What colour is the icon's background?</h3>
    <div class="rv-opts">
      {opt(3, "A", "Paper", "same")}{opt(3, "B", "Ink", "same")}{opt(3, "C", "Selection yellow", "same", True)}
    </div>
    <p class="rv-why" data-why><b>Why 3C:</b> the one yellow icon on a home screen is found at a glance, and yellow already means “selected” in the app.
      <span class="rv-principle">Isolation effect</span><span class="rv-principle">Consistency</span></p>
    <details><summary>What 3C gives up, and why not the others</summary><ul class="rv-notes">
      <li><b>3C gives up:</b> the calm of the paper look; the selected cell inside the icon turns paper-white instead of yellow.</li>
      <li><b>Not 3A:</b> matches the app exactly but disappears among the many white icons.</li>
      <li><b>Not 3B:</b> sharp on light wallpapers, a dark hole on dark ones.</li>
    </ul></details>
  </article>

  <details><summary>Already decided (0)</summary><ul class="rv-notes"></ul></details>
  <div class="rv-answer"><output id="rv-answer">Pick above, then paste this in the chat</output><button id="rv-copy">Copy</button></div>
</section>'''

COMPARE = '''<section class="rv-view" id="compare">
  <h2>1 · Name</h2>
  <div class="rv-strip" data-strip="1"></div>
  <div class="rv-scroll"><table class="rv-matrix">
    <thead><tr><th></th><th class="rec">1A Cellmates ★</th><th>1B Pencilmark</th><th>1C Ninefold</th><th>1D Duet</th></tr></thead>
    <tbody>
      <tr><th>Says “together”</th><td class="best">Yes, as a pun</td><td class="worst">No, reads solo</td><td class="worst">No</td><td class="best">Yes</td></tr>
      <tr><th>Found by searching</th><td class="best">Unique</td><td>Shared with a file format</td><td class="best">Unique</td><td class="worst">Dozens of Duets</td></tr>
      <tr><th>Says “sudoku”</th><td>Hints: cells</td><td class="best">Solver jargon</td><td>Hints: nine</td><td class="worst">No</td></tr>
      <tr><th>Launcher label</th><td>9 letters, fits</td><td>10 letters, fits</td><td>8 letters, fits</td><td class="best">4 letters</td></tr>
    </tbody>
  </table></div>
  <h2>2 · Icon mark</h2>
  <div class="rv-strip" data-strip="2"></div>
  <div class="rv-scroll"><table class="rv-matrix">
    <thead><tr><th></th><th class="rec">2A Two marks ★</th><th>2B Pencil cell</th><th>2C Thermo</th></tr></thead>
    <tbody>
      <tr><th>Says “together”</th><td class="best">Two players' marks</td><td class="worst">No</td><td class="worst">No</td></tr>
      <tr><th>Reads at 24 px</th><td>Grid yes, dashes blur</td><td class="worst">Digit only</td><td class="best">Yes, bold line</td></tr>
      <tr><th>Says “variant”</th><td>No</td><td>No</td><td class="best">Yes, a thermometer</td></tr>
      <tr><th>Unlike other sudoku icons</th><td class="best">Yes</td><td class="worst">Looks like all of them</td><td class="best">Yes</td></tr>
    </tbody>
  </table></div>
  <h2>3 · Icon background</h2>
  <div class="rv-strip" data-strip="3"></div>
  <div class="rv-scroll"><table class="rv-matrix">
    <thead><tr><th></th><th>3A Paper</th><th>3B Ink</th><th class="rec">3C Yellow ★</th></tr></thead>
    <tbody>
      <tr><th>Found on a home screen</th><td class="worst">Among white icons</td><td>On light walls only</td><td class="best">At a glance</td></tr>
      <tr><th>Matches the app</th><td class="best">The paper itself</td><td>The dark theme</td><td>The selection colour</td></tr>
      <tr><th>Selection cell inside</th><td>Yellow, soft</td><td class="best">Yellow, vivid</td><td>Turns paper-white</td></tr>
    </tbody>
  </table></div>
</section>'''

APPENDIX = '''<section class="rv-view" id="appendix">
  <details><summary>Design system used</summary><p class="rv-notes">design/_kit/kit.css (paper and ink). New tokens, marked NEW in the kit: --brand-paper, --brand-ink, --brand-yellow, --brand-blue, --brand-clay, --brand-grid (the light theme's own values, fixed so the icon does not follow dark mode) and --wall-1/--wall-2 (a stand-in wallpaper, mockups only). Digits in the icon use Inter, the board's font.</p></details>
  <details><summary>Icon geometry</summary><p class="rv-notes">Drawn on Android's 108 dp adaptive-icon canvas; the mark stays inside the 66 dp safe circle, so every launcher mask (circle, squircle, square) keeps it whole. The themed version is one shape in one tint, which is what Android 13+ themed icons need (the monochrome layer).</p></details>
  <details><summary>For engineering</summary><p class="rv-notes">After the pick: icon.png (1024), the adaptive foreground/background/monochrome PNGs and splash-icon.png rendered from one SVG by a script in packages/app/scripts; the name in app.json, the join page title, the invite message, the settings footer and the README. Package id and URL scheme stay as they are unless you want them renamed too (a renamed package installs as a new app).</p></details>
</section>'''


def nav():
    links = ['<a href="#decide">Decide</a>', '<a href="#compare">Compare</a>']
    for vid, (name, _, _) in NAMES.items():
        rec = ' class="rec"' if name == REC_NAME else ""
        links.append(f'<a href="#{vid}"{rec}>{vid} {name}</a>')
    links += ['<a href="#2A" class="rec">2A Two marks</a>', '<a href="#2B">2B Pencil cell</a>', '<a href="#2C">2C Thermo</a>']
    links += ['<a href="#3A">3A Paper</a>', '<a href="#3B">3B Ink</a>', '<a href="#3C" class="rec">3C Yellow</a>']
    links.append('<a href="#appendix">Appendix</a>')
    return "".join(links)


def main():
    t = TEMPLATE.read_text()
    t = re.sub(r"(/\* kit:start[\s\S]*?\*/)[\s\S]*?(/\* kit:end \*/)", lambda m: m.group(1) + "\n" + KIT + "\n" + m.group(2), t)
    t = t.replace("<title>FEATURE — design review, round 1</title>", "<title>Branding — design review, round 1</title>")
    t = re.sub(r'<div class="rv-title">[\s\S]*?</div>', '<div class="rv-title"><h1>Name and icon</h1><span>Round 1 · decided: 1A 2A 3C (decision.md) · design system: design/_kit/kit.css</span></div>', t, count=1)
    t = re.sub(r'<nav class="rv-nav">[\s\S]*?</nav>', f'<nav class="rv-nav">{nav()}</nav>', t, count=1)
    views = [DECIDE, COMPARE]
    views += [name_view(v) for v in NAMES]
    views += [
        mark_view("2A", "Two marks", "your selection and your partner's outline on one box", "½ day"),
        mark_view("2B", "Pencil cell", "one cell with a digit and corner pencil marks", "½ day"),
        mark_view("2C", "Thermo", "a thermometer clue through the box: the variant", "½ day"),
        ground_view("3A", "paper", "Paper", "the app's own paper"),
        ground_view("3B", "ink", "Ink", "the dark ink, the board reversed"),
        ground_view("3C", "yellow", "Selection yellow", "the app's selection colour"),
        APPENDIX,
    ]
    t = re.sub(r'<main class="rv-wrap">[\s\S]*?</main>', lambda m: '<main class="rv-wrap">\n' + "\n\n".join(views) + "\n</main>", t, count=1)
    (HERE / "branding.html").write_text(t)
    print("wrote", HERE / "branding.html")


if __name__ == "__main__":
    main()
