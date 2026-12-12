/**
 * Whether, and how, the mode tabs show their names (owner ask: only where the
 * screen is wide enough). Pure: it takes the measured tab width and each
 * name's measured box (set in the tab's own font at the device's font scale),
 * so there's no device or width list, and a large font scale falls back to
 * icons by itself.
 *
 * - "beside": the name to the right of the icon (wide tabs).
 * - "below": the name under the icon (tabs too narrow for that, but as wide
 *   as the longest name; the bar's height must hold icon and name).
 * - "none": icons only.
 *
 * All or none: the longest name decides, so no single tab ever clips. A layout
 * turns on only with `margin` to spare and a tab at least `min` wide (the
 * tablet floor, design/tablet-tools 3); once on, it stays until a name no
 * longer fits at all, so a width near the edge can't flip back and forth.
 */
export type TabLabels = "beside" | "below" | "none"

export interface TabLabelFit {
  /** One tab's width (the bar's inner width over the number of tabs). */
  readonly tab: number
  /** The height the tab's content may take. */
  readonly height: number
  /** The icon's size (square). */
  readonly icon: number
  /** Between the icon and the name, beside it. */
  readonly gap: number
  /** Kept clear inside each tab, either side (clear of the active pill's outline). */
  readonly inset: number
  /** Each name's measured box; undefined until every one has been measured. */
  readonly labels: ReadonlyArray<{ readonly width: number; readonly height: number }> | undefined
  /** The spare width a layout needs before it turns on (the hysteresis). */
  readonly margin: number
  /** The narrowest tab that turns names on (0: no floor). */
  readonly min?: number
  /** What shows now. */
  readonly shown: TabLabels
}

export const tabLabels = ({ tab, height, icon, gap, inset, labels, margin, min = 0, shown }: TabLabelFit): TabLabels => {
  if (!labels || labels.length === 0 || tab <= 0) return "none"
  const w = Math.max(...labels.map((l) => l.width))
  const h = Math.max(...labels.map((l) => l.height))
  const fits = (layout: Exclude<TabLabels, "none">, slack: number) =>
    layout === "beside" ? w + slack <= tab - 2 * inset - icon - gap && Math.max(h, icon) <= height : w + slack <= tab - 2 * inset && icon + h <= height
  for (const layout of ["beside", "below"] as const) if ((tab >= min && fits(layout, margin)) || (shown === layout && fits(layout, 0))) return layout
  return "none"
}
