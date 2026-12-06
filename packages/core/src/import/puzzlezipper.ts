/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from SudokuPad's `puzzlezipper_lib.js`
 * (https://github.com/SudokuPad/sudokutools, MPL-2.0, (c) Sven Neumann).
 * Only the unzip direction is ported. This file stays under MPL-2.0.
 */

const PROP_MAP: Record<string, string> = {
  color: "c",
  cages: "ca",
  center: "ct",
  borderColor: "c1",
  backgroundColor: "c2",
  cells: "ce",
  cellSize: "cs",
  arrows: "a",
  overlays: "o",
  underlays: "u",
  width: "w",
  height: "h",
  value: "v",
  videos: "vd",
  lines: "l",
  rounded: "r",
  regions: "re",
  fontSize: "fs",
  thickness: "th",
  headLength: "hl",
  wayPoints: "wp",
  title: "t",
  text: "te",
  duration: "d",
}

const REVERSE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(PROP_MAP).map(([long, short]) => [short, long]),
)

const mapProps = (o: unknown): void => {
  if (Array.isArray(o)) {
    o.forEach(mapProps)
  } else if (o !== null && typeof o === "object") {
    const rec = o as Record<string, unknown>
    for (let key of Object.keys(rec)) {
      const target = REVERSE_MAP[key]
      if (target !== undefined) {
        if (rec[target] !== undefined) {
          throw new Error(`Prop mapping collision from ${key} to ${target}`)
        }
        rec[target] = rec[key]
        delete rec[key]
        key = target
      }
      mapProps(rec[key])
    }
  }
}

const mapColours = (o: unknown): unknown => {
  if (Array.isArray(o)) return o.map(mapColours)
  if (o !== null && typeof o === "object") {
    const rec = o as Record<string, unknown>
    for (const key of Object.keys(rec)) rec[key] = mapColours(rec[key])
    return rec
  }
  if (typeof o === "string" && /^[0-9a-fA-F]{6}$/.test(o)) return `#${o}`
  return o
}

const unzipQuotes = (str: string): string =>
  str.includes('"') ? str : str.replace(/\\'/g, "’").replace(/'/g, '"').replace(/’/g, "'")

/** Turn SudokuPad's "zipped" pseudo-JSON (short keys, `t`/`f`, bare colours) into JSON text. */
export const unzipPuzzle = (zipped: string): string => {
  const json = unzipQuotes(zipped)
    .replace(/([,{[])([a-zA-Z0-9]+):/gm, '$1"$2":')
    .replace(/([,{[])(?=[,}\]])/gm, "$1_")
    .replace(/{_}/gm, "{}")
    .replace(/([,{[])_/gm, "$1{}")
    .replace(/(:)f([,}\]])/gm, "$1false$2")
    .replace(/(:)t([,}\]])/gm, "$1true$2")
    .replace(/(:)#0([,}\]])/gm, '$1"#000000"$2')
    .replace(/(:)#F([,}\]])/gm, '$1"#FFFFFF"$2')
    .replace(/(:)([0-9a-fA-F]{6})([,}\]])/gm, '$1"#$2"$3')
  const parsed: unknown = JSON.parse(json)
  mapProps(parsed)
  return JSON.stringify(mapColours(parsed))
}
