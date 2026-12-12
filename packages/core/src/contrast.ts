/**
 * Board contrast: WCAG 2.x contrast ratios for every layer that can stack in
 * a cell, so the board's palette is checked by a test.
 *
 * WCAG 2.0, 2.1 and 2.2 share the criteria: 4.5:1 for small text (pencil
 * marks, cage sums, clue text), 3:1 for large text (digits: 0.62 of a ~42 px
 * cell, so 24 px and up) and 3:1 for graphics needed to read the board
 * (selection outlines, constraint lines, pen strokes, dots, grid).
 *
 * The renderer composites translucent layers over what is below; the matrix
 * does the same, in sRGB as the GPU does. A halo (text) or casing (lines) is a
 * thin surface-coloured edge drawn under the mark: the mark then meets the
 * surface colour, whatever the fill underneath.
 *
 * Setter colours come from the puzzle file and are designed for white paper.
 * `setterInk` adapts them (dark mode, and wherever they would be too faint)
 * keeping their hue, so a thermo stays grey and a whisper stays green.
 */
import type { BoxShape, CageShape, LineShape } from "./puzzle"

/** Colour as 0–255 sRGB channels. */
export type Rgb = readonly [number, number, number]

export const parseHex = (hex: string): Rgb => {
  const h = hex.trim().replace("#", "")
  const full = h.length === 3 || h.length === 4 ? h.slice(0, 3).split("").map((c) => c + c).join("") : h.slice(0, 6)
  const n = Number.parseInt(full, 16)
  if (full.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(full) || Number.isNaN(n)) throw new Error(`not a hex colour: ${hex}`)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Parses a setter colour; `undefined` for anything we can't read (named colours, rgba()). */
export const tryHex = (hex: string): string | undefined => {
  try {
    return toHex(parseHex(hex))
  } catch {
    return undefined
  }
}

const clamp = (v: number) => Math.round(Math.min(255, Math.max(0, v)))
export const toHex = ([r, g, b]: Rgb): string => "#" + [r, g, b].map((v) => clamp(v).toString(16).padStart(2, "0")).join("").toUpperCase()

const lin = (v: number) => {
  const s = v / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const unlin = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

/** WCAG relative luminance. */
export const luminance = (hex: string): number => {
  const [r, g, b] = parseHex(hex)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** WCAG contrast ratio, 1–21. */
export const contrast = (a: string, b: string): number => {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** `top` at `alpha` over opaque `bottom` (source-over, sRGB). */
export const over = (top: string, alpha: number, bottom: string): string => {
  const t = parseHex(top)
  const b = parseHex(bottom)
  return toHex([t[0] * alpha + b[0] * (1 - alpha), t[1] * alpha + b[1] * (1 - alpha), t[2] * alpha + b[2] * (1 - alpha)])
}

const isDark = (surface: string) => luminance(surface) < 0.18

// --- OKLab (perceptual lightness, distance) ---------------------------------

export const oklab = (hex: string): readonly [number, number, number] => {
  const [r, g, b] = parseHex(hex).map(lin) as unknown as Rgb
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

export const fromOklab = ([L, a, b]: readonly [number, number, number]): string => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return toHex([
    unlin(Math.max(0, 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)),
    unlin(Math.max(0, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)),
    unlin(Math.max(0, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)),
  ])
}

export const distance = (a: string, b: string): number => {
  const x = oklab(a)
  const y = oklab(b)
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
}

/**
 * For dark mode: a quiet, near-grey setter colour (thermo, arrow, palindrome
 * grey, white circles) keeps its quietness by mirroring its lightness, so a
 * light grey thermo becomes a dark grey one. Colourful ones (a green whisper)
 * keep their colour; `legibleOn` then fixes their contrast.
 */
export const mirror = (hex: string, surface: string): string => {
  const [L, a, b] = oklab(hex)
  const Ls = oklab(surface)[0]
  // White maps to the surface itself, black to white.
  return Math.hypot(a, b) < 0.05 ? fromOklab([Ls + (1 - L) * (1 - Ls), a, b]) : hex
}

// --- legibility --------------------------------------------------------------

/**
 * The colour nearest to `hex` (same hue, mixed towards black, or towards white
 * on dark grounds) that reaches `min` contrast against every one of `grounds`.
 * Returns `hex` unchanged when it already passes.
 */
export const legibleOn = (hex: string, grounds: ReadonlyArray<string>, min: number, dark: boolean): string => {
  const worst = (c: string) => Math.min(...grounds.map((g) => contrast(c, g)))
  if (worst(hex) >= min) return hex
  const towards = dark ? "#FFFFFF" : "#000000"
  let lo = 0
  let hi = 1
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2
    if (worst(over(towards, mid, hex)) >= min) hi = mid
    else lo = mid
  }
  return over(towards, hi, hex)
}

// --- the board's palette and how it is layered -------------------------------

/** The colours the board draws with. The app's `Theme` satisfies this. */
export interface BoardPalette {
  readonly surface: string
  readonly ink: string
  readonly ink2: string
  readonly gridThin: string
  readonly gridThick: string
  readonly given: string
  readonly entered: string
  /** Corner and centre marks. */
  readonly pencil: string
  /** Selection tint. */
  readonly select: string
  /** Selection outline. */
  readonly selectEdge: string
  readonly me: string
  readonly partner: string
  /** Conflicting digit (not drawn yet; checked so it is ready). */
  readonly conflict?: string
  /** Same-digit tint (not drawn yet; checked so it is ready). */
  readonly sameDigit?: string
  /** Pairs-and-triples highlight (design/hints); always drawn with a surface casing. */
  readonly hint?: string
  /** Solver colours, index 1–9 (index 0 unused). */
  readonly colours: ReadonlyArray<string>
}

export interface BoardRender {
  /** Opacity of the selection tint. */
  readonly selectAlpha: number
  readonly sameDigitAlpha: number
  /** Opacity of a hint's house tint (the explainer's "look at this row, column and box"). */
  readonly shadeAlpha: number
  /** The same tint on a dark surface, where 0.12 barely shows (default: `shadeAlpha`). */
  readonly shadeAlphaDark?: number
  /** Opacity of pen strokes. */
  readonly penAlpha: number
  /** Digits and marks get a surface-coloured halo. */
  readonly halo: boolean
  /** Our own outlines (selection, partner, pen, ping) get a surface-coloured casing. */
  readonly casing: boolean
  /** Setter lines and cage outlines get a casing too. */
  readonly setterCasing: boolean
  /** Setter colours pass through `setterInk`; off = drawn as the file says. */
  readonly adaptSetter: boolean
}

/** What the renderer does once the fix lands. */
export const FIXED_RENDER: BoardRender = {
  selectAlpha: 0.45,
  sameDigitAlpha: 0.35,
  shadeAlpha: 0.12,
  shadeAlphaDark: 0.18,
  penAlpha: 1,
  halo: true,
  casing: true,
  setterCasing: true,
  adaptSetter: true,
}

/** The house tint's opacity on this palette's surface (stronger on dark surfaces). */
export const shadeAlphaOn = (p: Pick<BoardPalette, "surface">, r: BoardRender): number => (isDark(p.surface) ? (r.shadeAlphaDark ?? r.shadeAlpha) : r.shadeAlpha)

/** The solver-colour fills as drawn (opaque) and those with the selection or same-digit tint over them. */
export const cellFills = (p: BoardPalette, r: BoardRender): ReadonlyArray<{ readonly name: string; readonly hex: string }> => {
  const base = [{ name: "empty", hex: p.surface }, ...p.colours.slice(1).map((hex, k) => ({ name: `colour ${k + 1}`, hex }))]
  const out = [...base]
  for (const f of base) {
    const pre = f.name === "empty" ? "" : `${f.name} + `
    out.push({ name: `${pre}selected`, hex: over(p.select, r.selectAlpha, f.hex) })
    if (p.sameDigit) out.push({ name: `${pre}same digit`, hex: over(p.sameDigit, r.sameDigitAlpha, f.hex) })
  }
  // the house tint lies on paper only (explainer boards carry no colours)
  const shade = shadeAlphaOn(p, r)
  if (p.hint) out.push({ name: "hint tint", hex: over(p.hint, shade, p.surface) }, { name: "hint tint + selected", hex: over(p.select, r.selectAlpha, over(p.hint, shade, p.surface)) })
  return out
}

/**
 * A setter colour as the board draws it. Dark mode mirrors its lightness
 * (hue kept); then it is moved just far enough to reach 3:1 against what it
 * meets: the surface when it has a casing, every cell fill when it doesn't.
 */
export const setterInk = (hex: string, p: BoardPalette, r: BoardRender, min = 3): string => {
  const c = tryHex(hex)
  if (c === undefined) return p.ink
  if (!r.adaptSetter) return c
  const dark = isDark(p.surface)
  const base = dark ? mirror(c, p.surface) : c
  const against = r.setterCasing ? [p.surface] : cellFills(p, r).map((f) => f.hex)
  return legibleOn(base, against, min, dark)
}

/** A setter fill that digits sit on (arrow circles, between bulbs): mirrored in dark mode. */
export const setterPaper = (hex: string, p: BoardPalette, r: BoardRender): string => {
  const c = tryHex(hex) ?? p.surface
  return r.adaptSetter && isDark(p.surface) ? mirror(c, p.surface) : c
}

/** Colours for one setter shape. Cage defaults to ink. */
export const lineColours = (s: LineShape, p: BoardPalette, r: BoardRender) => ({ color: setterInk(s.color, p, r) })
export const cageColours = (s: CageShape, p: BoardPalette, r: BoardRender) => ({ color: s.color === undefined ? p.ink : setterInk(s.color, p, r) })

/**
 * Box colours. A box with an outline (arrow bulb, kropki dot) keeps its
 * fill as paper, except dots, whose black or white is the clue; a box with
 * no outline (thermo bulb, shaded cell) is the graphic, so its fill is ink.
 */
export const boxColours = (s: BoxShape, p: BoardPalette, r: BoardRender) => {
  const dot = s.width <= 0.45 && s.height <= 0.45 && s.text === undefined
  const fill = s.fill === undefined ? undefined : s.stroke !== undefined ? (dot ? tryHex(s.fill) ?? p.ink : setterPaper(s.fill, p, r)) : setterInk(s.fill, p, r)
  const stroke = s.stroke === undefined ? undefined : setterInk(s.stroke, p, r)
  const textGround = fill !== undefined && s.stroke !== undefined ? [fill] : [p.surface]
  const textColor =
    s.text === undefined
      ? undefined
      : r.adaptSetter
        ? legibleOn(isDark(p.surface) ? mirror(tryHex(s.textColor ?? "#000000") ?? p.ink, p.surface) : tryHex(s.textColor ?? "#000000") ?? p.ink, textGround, 4.5, isDark(p.surface))
        : s.textColor ?? "#000000"
  return { fill, stroke, textColor }
}

// --- the matrix --------------------------------------------------------------

/** The f-puzzles defaults the importer writes (fpuzzles.ts STYLE). */
export const SETTER_DEFAULTS = {
  thermo: "#CFCFCF",
  arrow: "#A1A1A1",
  whispers: "#67F067",
  renban: "#F067F0",
  palindrome: "#C0C0C0",
  between: "#C0C0F0",
  black: "#000000",
  white: "#FFFFFF",
} as const

export type Need = "text" | "large" | "graphic"
export const MIN: Record<Need, number> = { text: 4.5, large: 3, graphic: 3 }

export interface Pair {
  /** What is drawn on top, e.g. "corner mark". */
  readonly fg: string
  /** What is under it, e.g. "colour 5 + selected". */
  readonly bg: string
  readonly fgHex: string
  readonly bgHex: string
  readonly need: Need
  readonly ratio: number
  readonly pass: boolean
}

/** Every foreground/background pair the board can draw, with its ratio. */
export const contrastMatrix = (p: BoardPalette, r: BoardRender): ReadonlyArray<Pair> => {
  const pairs: Array<Pair> = []
  const add = (fg: string, fgHex: string, bg: { name: string; hex: string }, need: Need) => {
    const ratio = contrast(fgHex, bg.hex)
    pairs.push({ fg, bg: bg.name, fgHex, bgHex: bg.hex, need, ratio, pass: ratio >= MIN[need] - 1e-9 })
  }
  const surface = { name: "empty", hex: p.surface }
  const S = SETTER_DEFAULTS
  const line = (color: string, width = 0.25): LineShape => ({ _tag: "Line", points: [], color, width, layer: "under" })
  const ink = (hex: string) => lineColours(line(hex), p, r).color
  const thermo = boxColours({ _tag: "Box", center: [0, 0], width: 0.85, height: 0.85, rounded: true, fill: S.thermo, layer: "under" }, p, r)
  const bulb = boxColours({ _tag: "Box", center: [0, 0], width: 0.8, height: 0.8, rounded: true, fill: S.white, stroke: S.arrow, layer: "over" }, p, r)
  const blackDot = boxColours({ _tag: "Box", center: [0, 0], width: 0.25, height: 0.25, rounded: true, fill: S.black, stroke: S.black, layer: "over" }, p, r)
  const clue = boxColours({ _tag: "Box", center: [0, 0], width: 0.3, height: 0.3, rounded: false, text: "X", textColor: S.black, layer: "over" }, p, r)

  const fills = cellFills(p, r)
  // Setter shapes text can sit on: thermo bulb and line, arrow circle, lines through the cell.
  const setterGrounds = [
    { name: "thermo", hex: thermo.fill! },
    { name: "arrow circle", hex: bulb.fill! },
    { name: "whisper line", hex: ink(S.whispers) },
    { name: "renban line", hex: ink(S.renban) },
    { name: "palindrome line", hex: ink(S.palindrome) },
    { name: "between line", hex: ink(S.between) },
  ]

  for (const g of [...fills, ...setterGrounds]) {
    const tg = r.halo ? surface : g
    add("given digit", p.given, tg, "large")
    add("entered digit", p.entered, tg, "large")
    add("partner's digit", p.partner, tg, "large")
    if (p.conflict) add("conflicting digit", p.conflict, tg, "large")
    add("corner mark", p.pencil, tg, "text")
    add("centre mark", p.pencil, tg, "text")
    add("colour order number", p.ink2, tg, "text")

    const ug = r.casing ? surface : g
    add("selection outline", p.selectEdge, ug, "graphic")
    add("partner outline", p.partner, ug, "graphic")
    add("your pen stroke", over(p.me, r.penAlpha, ug.hex), ug, "graphic")
    add("partner pen stroke", over(p.partner, r.penAlpha, ug.hex), ug, "graphic")
    add("ping ring", p.partner, ug, "graphic")
    if (p.hint) add("pairs and triples highlight", p.hint, surface, "graphic")
  }
  for (const g of fills) {
    add("thick grid line", p.gridThick, g, "graphic")
    const sg = r.setterCasing ? surface : g
    add("cage outline", p.ink, sg, "graphic")
    add("thermo", thermo.fill!, sg, "graphic")
    add("arrow line and circle", bulb.stroke!, sg, "graphic")
    add("whisper line", ink(S.whispers), sg, "graphic")
    add("renban line", ink(S.renban), sg, "graphic")
    add("palindrome line", ink(S.palindrome), sg, "graphic")
    add("between line", ink(S.between), sg, "graphic")
    add("black dot", r.adaptSetter ? blackDot.stroke! : S.black, sg, "graphic")
    add("white dot outline", r.adaptSetter ? blackDot.stroke! : S.black, sg, "graphic")
  }
  add("thin grid line", p.gridThin, surface, "graphic")
  add("cage sum", p.ink, surface, "text")
  add("setter clue text", clue.textColor!, surface, "text")
  return pairs
}

export const failures = (pairs: ReadonlyArray<Pair>) => pairs.filter((x) => !x.pass)

// --- the rest of the UI ------------------------------------------------------

/** The app's UI colours beyond the board. The app's `Theme` satisfies this. */
export interface UiPalette extends BoardPalette {
  readonly bg: string
  readonly surface2: string
  /** Sheets and layers over the page. */
  readonly raised: string
  readonly line: string
  /** Boundaries that identify a control (inputs, switch tracks). */
  readonly lineStrong: string
  readonly ink3: string
  /** Links and text actions. */
  readonly accent: string
  /** Errors and destructive actions. */
  readonly danger: string
}

/** Tokens used as text on the app's surfaces (labels, hints, links, badges). */
export const UI_TEXT = ["ink", "ink2", "ink3", "accent", "danger", "me", "partner", "entered", "conflict"] as const
/** The surfaces text sits on: page, cards and sheets, keys and chips. */
export const UI_SURFACES = ["bg", "surface", "surface2", "raised"] as const

/**
 * Every UI colour pair: each text token on each surface (4.5:1, so it holds
 * for small text), inverted text (buttons, toasts, avatars, the snackbar),
 * and graphics that identify a control or state (3:1).
 */
export const uiContrastMatrix = (p: UiPalette): ReadonlyArray<Pair> => {
  const pairs: Array<Pair> = []
  const add = (fg: string, fgHex: string, bg: string, bgHex: string, need: Need) => {
    const ratio = contrast(fgHex, bgHex)
    pairs.push({ fg, bg, fgHex, bgHex, need, ratio, pass: ratio >= MIN[need] - 1e-9 })
  }
  for (const fg of UI_TEXT) for (const bg of UI_SURFACES) add(fg, p[fg]!, bg, p[bg], "text")
  // Inverted: primary buttons, chips that are on, toasts and the snackbar (bg on ink),
  // avatars (surface on a player colour).
  add("bg", p.bg, "ink", p.ink, "text")
  add("surface", p.surface, "ink", p.ink, "text")
  add("surface", p.surface, "me", p.me, "text")
  add("surface", p.surface, "partner", p.partner, "text")
  // Graphics: focus and tip rings, player dots and progress on their track.
  for (const bg of UI_SURFACES) {
    add("selectEdge", p.selectEdge, bg, p[bg], "graphic")
    add("me", p.me, bg, p[bg], "graphic")
    add("partner", p.partner, bg, p[bg], "graphic")
    add("lineStrong", p.lineStrong, bg, p[bg], "graphic")
  }
  add("me", p.me, "line", p.line, "graphic")
  // Route map (design/solve-paths): others' edges and the mini grids' outlines
  // on the page and on the node cards; a step's box filled ink or me on a card.
  for (const bg of ["bg", "surface"] as const) add("ink3", p.ink3, bg, p[bg], "graphic")
  add("ink", p.ink, "surface", p.surface, "graphic")
  // The stuck glow (design/hints round 3): a hint-coloured ring round the bulb key,
  // on whatever the tool row sits on, and the key's own face.
  if (p.hint) for (const bg of UI_SURFACES) add("hint (stuck glow ring)", p.hint, bg, p[bg], "graphic")
  // The hint panel (a surface card): its "Hint" label and border, the step bar on its track.
  if (p.hint) {
    add("hint", p.hint, "surface", p.surface, "text")
    add("hint", p.hint, "surface2", p.surface2, "graphic")
  }
  // The tool row's aids control: its edge on the page; the mode name label (bg on ink) is covered above.
  add("lineStrong", p.lineStrong, "bg", p.bg, "graphic")
  return pairs
}

/**
 * Tokens that never carry information alone, so no contrast minimum applies
 * (WCAG 1.4.11 exempts decoration). Every other token must appear in the
 * board or UI matrix; contrast.test.ts fails on a token in neither.
 */
export const DECORATIVE_TOKENS: Readonly<Record<string, string>> = {
  line: "dividers and the outlines of controls already identified by their label or fill",
  surface2: "a surface; checked as a ground under every text token",
  bg: "a surface; checked as a ground under every text token",
  scheme: "not a colour: light or dark",
  scrim: "the dim layer under sheets; text never sits on it",
  scrimOpacity: "not a colour: the scrim's strength",
}

/** Tokens the board and UI matrices measure. */
export const CHECKED_TOKENS: ReadonlyArray<string> = [
  ...UI_TEXT, ...UI_SURFACES, "surface", "line", "lineStrong", "ink", "ink2", "gridThin", "gridThick", "given", "entered", "pencil",
  "select", "selectEdge", "me", "partner", "conflict", "sameDigit", "hint", "colours",
]

// --- colour-blind distinguishability of the solver colours ------------------

/** Machado et al. (2009) severity-1.0 simulation matrices, linear RGB. */
const CVD = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
} as const
export type Vision = "normal" | keyof typeof CVD
export const VISIONS: ReadonlyArray<Vision> = ["normal", "protan", "deutan", "tritan"]

export const simulate = (hex: string, vision: Vision): string => {
  if (vision === "normal") return hex
  const [r, g, b] = parseHex(hex).map(lin) as unknown as Rgb
  const m = CVD[vision]
  const out = [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b]
  return toHex(out.map((v) => unlin(Math.min(1, Math.max(0, v)))) as unknown as Rgb)
}

/**
 * The closest pair of solver colours (OKLab distance × 100) under each kind of
 * vision. Index 0 stands for the empty cell (`surface`), so a fill that
 * vanishes against an empty cell counts too.
 */
export const closestFills = (colours: ReadonlyArray<string>, surface: string) => {
  const fills = [surface, ...colours.slice(1)]
  return VISIONS.map((vision) => {
    let best = { vision, a: 0, b: 0, d: Infinity }
    for (let i = 0; i < fills.length; i++)
      for (let j = i + 1; j < fills.length; j++) {
        const d = 100 * distance(simulate(fills[i]!, vision), simulate(fills[j]!, vision))
        if (d < best.d) best = { vision, a: i, b: j, d }
      }
    return best
  })
}
