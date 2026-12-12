/**
 * Pen strokes: where a dragging finger becomes stroke points.
 *
 * The only meaningful point in a cell is its centre, so strokes run centre to
 * centre through the cells the finger passes. A new cell joins the stroke
 * only once the finger reaches its centre zone, so a drag down a column gives
 * a straight line, jitter along a cell boundary adds nothing, and a diagonal
 * drag that clips a neighbour near the corner stays a clean diagonal.
 */

/** [row, col] in cell units. */
export type PenPoint = readonly [number, number]

/** Radius of a cell's centre zone, in cells: corners (0.71 away) are outside. */
export const PEN_CENTRE_ZONE = 0.42

/**
 * The centre of the cell under (fy, fx), a position in cell units.
 * Off the grid it clamps to the nearest cell unless `strict`; with `strict`
 * it also needs the position inside the cell's centre zone.
 */
export const penCentre = (
  fy: number,
  fx: number,
  rows: number,
  cols: number,
  strict = false,
): PenPoint | undefined => {
  if (strict && (fy < 0 || fx < 0 || fy >= rows || fx >= cols)) return undefined
  const r = Math.min(Math.max(Math.floor(fy), 0), rows - 1)
  const c = Math.min(Math.max(Math.floor(fx), 0), cols - 1)
  const centre: PenPoint = [r + 0.5, c + 0.5]
  if (strict && (fy - centre[0]) ** 2 + (fx - centre[1]) ** 2 > PEN_CENTRE_ZONE ** 2) return undefined
  return centre
}

/**
 * The stroke after the finger moves to (fy, fx). An empty stroke starts at the
 * touched cell's centre; after that a cell's centre is added when the finger
 * enters its centre zone and it isn't already the last point.
 */
export const extendPenStroke = (
  stroke: ReadonlyArray<PenPoint>,
  fy: number,
  fx: number,
  rows: number,
  cols: number,
): ReadonlyArray<PenPoint> => {
  const last = stroke[stroke.length - 1]
  const p = penCentre(fy, fx, rows, cols, last !== undefined)
  if (p === undefined) return stroke
  if (last !== undefined && last[0] === p[0] && last[1] === p[1]) return stroke
  return [...stroke, p]
}
