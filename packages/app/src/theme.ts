/**
 * App theme: "paper and ink", draft 1. Values come from design/_kit/kit.css
 * (picked in design/solve/decision.md, board colours in
 * design/board-contrast/decision.md); keep the two in step:
 * packages/core/test/contrast.test.ts checks they match and that every
 * combination on the board passes WCAG AA.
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

export const light: Theme = {
  bg: "#F6F4EF",
  surface: "#FFFFFF",
  surface2: "#EEEBE4",
  line: "#DAD5CB",
  ink: "#1C1A17",
  ink2: "#5D5850",
  ink3: "#6F6A62",
  gridThin: "#9A9489",
  gridThick: "#1C1A17",
  given: "#1C1A17",
  entered: "#2E5C8A",
  pencil: "#2E5C8A",
  select: "#F3CF55",
  selectEdge: "#A87A00",
  conflict: "#B3261E",
  sameDigit: "#A9C8E8",
  me: "#2E5C8A",
  partner: "#AF4D2A",
  hint: "#5B2C9E",
  colours: ["", "#E8E8E8", "#C59080", "#F0CD6F", "#B9FAAE", "#6CD5FF", "#A598B1", "#EB9ED1", "#B7D6CD", "#C9B78F"],
}

export const dark: Theme = {
  bg: "#171614",
  surface: "#211F1C",
  surface2: "#2B2925",
  line: "#3A3732",
  ink: "#ECE8E0",
  ink2: "#B3ADA2",
  ink3: "#948F86",
  gridThin: "#6C6963",
  gridThick: "#ECE8E0",
  given: "#ECE8E0",
  entered: "#8DB7E2",
  pencil: "#8DB7E2",
  select: "#8A7420",
  selectEdge: "#C9A93A",
  conflict: "#F08A7E",
  sameDigit: "#3A5F86",
  me: "#8DB7E2",
  partner: "#E38B67",
  hint: "#D2B8FF",
  colours: ["", "#6F6D67", "#4F3E35", "#805F00", "#7E8467", "#087BA6", "#654590", "#6F2B62", "#366049", "#9B7C1E"],
}
