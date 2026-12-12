/**
 * App theme: "paper and ink", plus the other palettes (design/palettes).
 * Values mirror design/_kit/kit.css (picked in design/solve/decision.md,
 * board colours in design/board-contrast/decision.md, palettes in
 * design/palettes/decision.md); keep the two in step:
 * packages/core/test/contrast.test.ts checks they match and that every
 * combination on the board and in the UI passes WCAG AA, in every palette.
 *
 * This file is also imported by core's tests, so it must not import React
 * Native.
 */
export type Scheme = "light" | "dark"

export interface Theme {
  readonly scheme: Scheme
  readonly bg: string
  readonly surface: string
  readonly surface2: string
  /** Dividers and hairlines (decorative). */
  readonly line: string
  /** Boundaries that identify a control: input fields, switch tracks (3:1). */
  readonly lineStrong: string
  readonly ink: string
  readonly ink2: string
  readonly ink3: string
  /** Links and text actions. */
  readonly accent: string
  /** Errors and destructive actions. */
  readonly danger: string
  /** Colour under the sheets' and tips' dim layer, and its strength. */
  readonly scrim: string
  readonly scrimOpacity: number
  readonly gridThin: string
  readonly gridThick: string
  readonly given: string
  readonly entered: string
  /** Corner and centre marks. */
  readonly pencil: string
  /** Selection tint (drawn at 45 %). */
  readonly select: string
  /** Selection outline: 3:1 on the surface (design/board-contrast). */
  readonly selectEdge: string
  /** Conflicting digit (not drawn yet). */
  readonly conflict: string
  /** Same-digit tint (not drawn yet). */
  readonly sameDigit: string
  readonly me: string
  readonly partner: string
  /** Pairs-and-triples highlight and hint outlines (design/hints): always drawn cased by the surface. */
  readonly hint: string
  /** Solver colour palette, index 1–9 (index 0 unused). */
  readonly colours: ReadonlyArray<string>
}

export interface Palette {
  readonly id: string
  readonly name: string
  /** Shorter name for the picker tile, when the name is long. */
  readonly short?: string
  readonly light: Theme
  readonly dark: Theme
}

const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, "0").toUpperCase()
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]

/** `a` of the way from `from` to `to`. */
export const mix = (from: string, to: string, a: number) => {
  const f = rgb(from)
  const t = rgb(to)
  return `#${f.map((v, i) => hex2(v + (t[i]! - v) * a)).join("")}`
}

/** A hex colour at an opacity, as a CSS colour string. */
export const alpha = (hex: string, a: number) => {
  const [r, g, b] = rgb(hex)
  return `rgba(${r},${g},${b},${a})`
}

// Solver colours keep SudokuPad's index meaning; shared by every palette.
const LIGHT_COLOURS = ["", "#E8E8E8", "#C59080", "#F0CD6F", "#B9FAAE", "#6CD5FF", "#A598B1", "#EB9ED1", "#B7D6CD", "#C9B78F"]
const DARK_COLOURS = ["", "#6F6D67", "#4F3E35", "#805F00", "#7E8467", "#087BA6", "#654590", "#6F2B62", "#366049", "#9B7C1E"]

interface Spec {
  readonly bg: string
  readonly surface: string
  readonly surface2: string
  readonly lineStrong: string
  readonly ink: string
  readonly ink2: string
  readonly ink3: string
  readonly gridThin: string
  readonly accent: string
  readonly select: string
  readonly selectEdge: string
  readonly danger: string
  readonly partner: string
  readonly sameDigit: string
  readonly hint: string
}

// Board tokens follow from the UI ones: ink draws the grid and givens, the
// accent is "me" (my digits, marks and links), danger marks conflicts.
const make = (scheme: Scheme, s: Spec): Theme => ({
  scheme,
  bg: s.bg,
  surface: s.surface,
  surface2: s.surface2,
  line: mix(s.surface2, s.lineStrong, 0.35),
  lineStrong: s.lineStrong,
  ink: s.ink,
  ink2: s.ink2,
  ink3: s.ink3,
  accent: s.accent,
  danger: s.danger,
  scrim: scheme === "dark" ? "#000000" : s.ink,
  scrimOpacity: scheme === "dark" ? 0.62 : 0.32,
  gridThin: s.gridThin,
  gridThick: s.ink,
  given: s.ink,
  entered: s.accent,
  pencil: s.accent,
  select: s.select,
  selectEdge: s.selectEdge,
  conflict: s.danger,
  sameDigit: s.sameDigit,
  me: s.accent,
  partner: s.partner,
  hint: s.hint,
  colours: scheme === "dark" ? DARK_COLOURS : LIGHT_COLOURS,
})

export const palettes: ReadonlyArray<Palette> = [
  {
    id: "paper",
    name: "Paper",
    light: make("light", {
      bg: "#F6F4EF", surface: "#FFFFFF", surface2: "#EEEBE4", lineStrong: "#878175",
      ink: "#1C1A17", ink2: "#5D5850", ink3: "#6F6A62", gridThin: "#9A9489",
      accent: "#2E5C8A", select: "#F3CF55", selectEdge: "#A87A00", danger: "#B3261E",
      partner: "#AF4D2A", sameDigit: "#A9C8E8", hint: "#5B2C9E",
    }),
    dark: make("dark", {
      bg: "#171614", surface: "#211F1C", surface2: "#2B2925", lineStrong: "#77726A",
      ink: "#ECE8E0", ink2: "#B3ADA2", ink3: "#948F86", gridThin: "#6C6963",
      accent: "#8DB7E2", select: "#8A7420", selectEdge: "#C9A93A", danger: "#F08A7E",
      partner: "#E38B67", sameDigit: "#3A5F86", hint: "#D2B8FF",
    }),
  },
  {
    id: "slate",
    name: "Slate",
    light: make("light", {
      bg: "#F2F4F7", surface: "#FFFFFF", surface2: "#E6EAF0", lineStrong: "#7B8391",
      ink: "#151A22", ink2: "#4F5866", ink3: "#5F6876", gridThin: "#8A92A0",
      accent: "#2F5FB3", select: "#F5D36A", selectEdge: "#9A7500", danger: "#B42318",
      partner: "#A64826", sameDigit: "#A9C4EE", hint: "#5B2C9E",
    }),
    dark: make("dark", {
      bg: "#11151B", surface: "#1A1F27", surface2: "#242A33", lineStrong: "#6B7483",
      ink: "#E6EAF0", ink2: "#AAB2BF", ink3: "#8C95A3", gridThin: "#646D7B",
      accent: "#8EB4F5", select: "#7D6A1E", selectEdge: "#CDAE45", danger: "#F59A8F",
      partner: "#E38B67", sameDigit: "#36598F", hint: "#D2B8FF",
    }),
  },
  {
    id: "sage",
    name: "Sage",
    light: make("light", {
      bg: "#F1F4EE", surface: "#FFFFFF", surface2: "#E4EADF", lineStrong: "#7A8474",
      ink: "#18201A", ink2: "#4E5A50", ink3: "#5E6A5F", gridThin: "#8C9787",
      accent: "#2D6B4F", select: "#F0CF5A", selectEdge: "#9C7700", danger: "#B3261E",
      partner: "#A64826", sameDigit: "#A8D5BD", hint: "#5B2C9E",
    }),
    dark: make("dark", {
      bg: "#121613", surface: "#1B211C", surface2: "#252C26", lineStrong: "#6C7869",
      ink: "#E5EBE3", ink2: "#AAB5A8", ink3: "#8D9A8B", gridThin: "#657163",
      accent: "#8CCBA8", select: "#806C1E", selectEdge: "#C9AA40", danger: "#F08A7E",
      partner: "#E38B67", sameDigit: "#2F6048", hint: "#D2B8FF",
    }),
  },
  {
    id: "dusk",
    name: "Dusk",
    light: make("light", {
      bg: "#F5F2F6", surface: "#FFFFFF", surface2: "#ECE6EE", lineStrong: "#857C8B",
      ink: "#1E1724", ink2: "#5A5062", ink3: "#6A6072", gridThin: "#988F9E",
      accent: "#6A3FA0", select: "#F4D060", selectEdge: "#9E7600", danger: "#B3261E",
      partner: "#A64826", sameDigit: "#CDB8EA", hint: "#00696B",
    }),
    dark: make("dark", {
      bg: "#16121A", surface: "#201A25", surface2: "#2A2330", lineStrong: "#776D80",
      ink: "#ECE6F0", ink2: "#B6ABBE", ink3: "#988DA1", gridThin: "#6E6577",
      accent: "#C3A6F2", select: "#83701F", selectEdge: "#CBAA3E", danger: "#F49A8E",
      partner: "#E38B67", sameDigit: "#57407A", hint: "#7FD3D0",
    }),
  },
  {
    id: "contrast",
    name: "High contrast",
    short: "Contrast",
    light: make("light", {
      bg: "#FFFFFF", surface: "#FFFFFF", surface2: "#EDEDED", lineStrong: "#595959",
      ink: "#000000", ink2: "#2B2B2B", ink3: "#404040", gridThin: "#595959",
      accent: "#0040A8", select: "#FFD84D", selectEdge: "#7A5600", danger: "#A00000",
      partner: "#9A3A14", sameDigit: "#A9C8E8", hint: "#4B1C8E",
    }),
    dark: make("dark", {
      bg: "#000000", surface: "#0D0D0D", surface2: "#1F1F1F", lineStrong: "#A6A6A6",
      ink: "#FFFFFF", ink2: "#E0E0E0", ink3: "#C7C7C7", gridThin: "#8C8C8C",
      accent: "#8FC3FF", select: "#7A6400", selectEdge: "#FFD84D", danger: "#FF8A80",
      partner: "#FF9A6E", sameDigit: "#3A5F86", hint: "#D2B8FF",
    }),
  },
]

export const DEFAULT_PALETTE = "paper"
export const paletteById = (id: string | undefined): Palette => palettes.find((p) => p.id === id) ?? palettes[0]!

/** Paper, the default palette (the share card always uses its light side). */
export const light: Theme = palettes[0]!.light
export const dark: Theme = palettes[0]!.dark

// --- scale (design/palettes: one scale for every screen) ---------------------

/** Spacing steps. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const

/** Corner radii. */
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const

/** Type ramp: size / line height / weight. Weights are 500, 600 and 700 only. */
export const font = {
  caption: { fontSize: 12, lineHeight: 16 },
  footnote: { fontSize: 13, lineHeight: 18 },
  body: { fontSize: 15, lineHeight: 21 },
  bodyL: { fontSize: 17, lineHeight: 24 },
  title: { fontSize: 20, lineHeight: 26, fontWeight: "700" },
  h1: { fontSize: 28, lineHeight: 34, fontWeight: "700" },
  display: { fontSize: 44, lineHeight: 48, fontWeight: "700" },
} as const
