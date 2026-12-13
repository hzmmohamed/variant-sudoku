/**
 * The app's one icon set: 24-unit grid, 1.75 stroke, round caps and joins
 * (the stroke weight of the mode icons). Drawn by `Icon` (Skia on native,
 * inline SVG on the web, where every Skia canvas costs a WebGL context).
 * `fill` paths are solid shapes; the rest are strokes.
 */
export interface IconDef {
  readonly stroke?: string
  readonly fill?: string
}

export const ICONS = {
  chevronLeft: { stroke: "M15 5l-7 7 7 7" },
  chevronRight: { stroke: "M9 5l7 7-7 7" },
  chevronDown: { stroke: "M6 9l6 6 6-6" },
  chevronUp: { stroke: "M6 15l6-6 6 6" },
  more: { fill: "M4 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0zM10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0zM16 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0z" },
  undo: { stroke: "M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" },
  redo: { stroke: "M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" },
  backspace: { stroke: "M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zM16 9.5l-5 5M11 9.5l5 5" },
  link: { stroke: "M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" },
  close: { stroke: "M6 6l12 12M18 6L6 18" },
  play: { fill: "M8 5.2v13.6a.6.6 0 0 0 .9.5l10.8-6.8a.6.6 0 0 0 0-1L8.9 4.7a.6.6 0 0 0-.9.5z" },
  pause: { fill: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" },
  check: { stroke: "M5 12.5l4.5 4.5L19 7" },
  external: { stroke: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" },
  mic: { stroke: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" },
  micOff: { stroke: "M15 9.5V6a3 3 0 0 0-5.8-1.1M9 9v3a3 3 0 0 0 4.6 2.5M18.5 11a6.5 6.5 0 0 1-1 3.4M5.5 11a6.5 6.5 0 0 0 10.4 5.2M12 17.5V21M4 4l16 16" },
  phone: { stroke: "M5 4h3.5l1.5 4.5-2 1.5a11 11 0 0 0 6 6l1.5-2 4.5 1.5V19a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z" },
  swap: { stroke: "M4 8h15l-3.5-3.5M20 16H5l3.5 3.5" },
  lens: { stroke: "M3.5 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0zM10.5 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" },
  clock: { stroke: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0zM12 7v5l3 2" },
  bulb: { stroke: "M12 3.4a6 6 0 0 0-3.6 10.8v2.6h7.2v-2.6a6 6 0 0 0-3.6-10.8zM9.6 20.2h4.8" },
  // a dashed cell and a plus: "add to selection" (design/multi-select 6A)
  addCell: { stroke: "M3 5.5V3h2.5M8 3h2M12.5 3H15v2.5M3 8v2M15 8v2M3 12.5V15h2.5M8 15h2M17.5 13v8M13.5 17h8" },
  personPlus: { stroke: "M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6" },
} as const satisfies Record<string, IconDef>

export type IconName = keyof typeof ICONS
export const ICON_STROKE = 1.75
