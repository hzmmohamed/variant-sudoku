/**
 * App theme: "paper and ink", draft 1. Values come from design/_kit/kit.css
 * (picked in design/solve/decision.md); keep the two in step.
 */
export interface Theme {
  readonly bg: string
  readonly surface: string
  readonly surface2: string
  readonly line: string
  readonly ink: string
  readonly ink2: string
  readonly ink3: string
  readonly gridThin: string
  readonly gridThick: string
  readonly given: string
  readonly entered: string
  readonly select: string
  readonly me: string
  readonly partner: string
  /** Pairs-and-triples highlight and hint outlines (design/hints): always drawn cased by the surface. */
  readonly hint: string
  /** Solver colour palette, index 1–9 (index 0 unused). */
  readonly colours: ReadonlyArray<string>
}

export const light: Theme = {
  bg: "#F6F4EF",
  surface: "#FFFFFF",
  surface2: "#EEEBE4",
  line: "#DAD5CB",
  ink: "#1C1A17",
  ink2: "#5D5850",
  ink3: "#8D877C",
  gridThin: "#BDB6A8",
  gridThick: "#1C1A17",
  given: "#1C1A17",
  entered: "#2E5C8A",
  select: "#F3CF55",
  me: "#2E5C8A",
  partner: "#C4572F",
  hint: "#5B2C9E",
  colours: ["", "#D3CEC5", "#F0AE98", "#F5CF7F", "#BFDD98", "#9FCBE3", "#C3B0E6", "#F0ABCB", "#A9DCCB", "#E3D3A6"],
}

export const dark: Theme = {
  bg: "#171614",
  surface: "#211F1C",
  surface2: "#2B2925",
  line: "#3A3732",
  ink: "#ECE8E0",
  ink2: "#B3ADA2",
  ink3: "#847E74",
  gridThin: "#4A463F",
  gridThick: "#ECE8E0",
  given: "#ECE8E0",
  entered: "#8DB7E2",
  select: "#8A7420",
  me: "#8DB7E2",
  partner: "#E38B67",
  hint: "#D2B8FF",
  colours: ["", "#4A4640", "#7A4A3B", "#7A6430", "#4E6A33", "#345F78", "#56467A", "#7A4460", "#2F6A58", "#6B5F3A"],
}
