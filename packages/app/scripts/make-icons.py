#!/usr/bin/env python3
"""Render the app icons from one drawing (design/branding/decision.md: 2A on 3C).

    nx resvg --version >/dev/null && python3 packages/app/scripts/make-icons.py

The mark is drawn on Android's 108 dp adaptive-icon canvas and stays inside
the 66 dp safe circle. Writes, into packages/app/assets:

- android-icon-foreground.png  the mark on transparent (512)
- android-icon-background.png  plain selection yellow (512)
- android-icon-monochrome.png  the mark in one colour, for themed icons (432)
- icon.png                     the full square icon (1024)
- splash-icon.png              the icon, rounded, on transparent (1024)
- favicon.png                  48 px

Needs resvg (`nx resvg` or on PATH). Digits are set in Inter, the board's
font, from node_modules. Stdlib only otherwise.
"""
import pathlib
import shutil
import subprocess
import tempfile

APP = pathlib.Path(__file__).resolve().parent.parent
ASSETS = APP / "assets"
FONTS = APP / "node_modules/@expo-google-fonts/inter"

# packages/app/src/theme.ts, light theme: fixed brand colours (no dark mode).
PAPER, INK, YELLOW, BLUE, CLAY = "#F6F4EF", "#1C1A17", "#F3CF55", "#2E5C8A", "#C4572F"
GRID = "#B29942"  # thin lines: ink at 30% over yellow


def mark(fg=INK, thin=GRID, cell=PAPER, blue=BLUE, clay=CLAY):
    """Two marks on one box: your selection (cell, a pencilled 4) and your partner's dashed outline."""
    x0, s = 30, 16
    lines = "".join(f'<path d="M{x0 + i * s},{x0}v{3 * s}M{x0},{x0 + i * s}h{3 * s}" stroke="{thin}" stroke-width="1.4"/>' for i in (1, 2))
    return (
        f'<rect x="30" y="30" width="16" height="16" fill="{cell}"/>'
        + lines
        + f'<rect x="30" y="30" width="48" height="48" rx="3" fill="none" stroke="{fg}" stroke-width="2.8"/>'
        + f'<text x="54" y="59.5" text-anchor="middle" font-family="Inter" font-weight="700" font-size="15" fill="{fg}">7</text>'
        + f'<text x="38" y="42" text-anchor="middle" font-family="Inter" font-weight="500" font-size="11.5" fill="{blue}">4</text>'
        + f'<rect x="63.6" y="63.6" width="10.8" height="10.8" rx="1.5" fill="none" stroke="{clay}" stroke-width="2.3" stroke-dasharray="3.4 2.2"/>'
    )


def svg(body, view="0 0 108 108"):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}">{body}</svg>'


WHITE = "#FFFFFF"
SOURCES = {
    # name: (svg, size)
    "android-icon-foreground.png": (svg(mark()), 512),
    "android-icon-background.png": (svg(f'<rect width="108" height="108" fill="{YELLOW}"/>'), 512),
    # Themed icons: Android takes the alpha only, so one opaque colour; the
    # selection cell becomes a soft fill so the shape still reads.
    "android-icon-monochrome.png": (
        svg(
            '<rect x="30" y="30" width="16" height="16" fill="#FFFFFF" fill-opacity=".35"/>'
            + mark(fg=WHITE, thin=WHITE, cell="none", blue=WHITE, clay=WHITE).replace('stroke-width="1.4"', 'stroke-width="1.4" stroke-opacity=".6"', 2)
        ),
        432,
    ),
    # Full-bleed square: what the store and iOS mask themselves (the central 72 dp, enlarged).
    "icon.png": (svg(f'<rect x="18" y="18" width="72" height="72" fill="{YELLOW}"/>' + mark(), "18 18 72 72"), 1024),
    "splash-icon.png": (svg(f'<rect x="18" y="18" width="72" height="72" rx="21" fill="{YELLOW}"/>' + mark(), "6 6 96 96"), 1024),
    "favicon.png": (svg(f'<rect x="18" y="18" width="72" height="72" rx="14" fill="{YELLOW}"/>' + mark(), "18 18 72 72"), 48),
}


def main():
    resvg = shutil.which("resvg")
    cmd = [resvg] if resvg else ["nx", "resvg"]
    fonts = [str(FONTS / "700Bold/Inter_700Bold.ttf"), str(FONTS / "500Medium/Inter_500Medium.ttf")]
    with tempfile.TemporaryDirectory() as tmp:
        for name, (src, size) in SOURCES.items():
            path = pathlib.Path(tmp) / (name + ".svg")
            path.write_text(src)
            args = [*cmd, "--skip-system-fonts", "-w", str(size), "-h", str(size)]
            for f in fonts:
                args += ["--use-font-file", f]
            subprocess.run([*args, str(path), str(ASSETS / name)], check=True)
            print("wrote", ASSETS / name, size)


if __name__ == "__main__":
    main()
