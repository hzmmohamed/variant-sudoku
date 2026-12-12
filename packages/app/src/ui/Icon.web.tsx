/**
 * Web build of `Icon`: inline SVG (a Skia canvas per icon would cost a
 * WebGL context each, and browsers allow only a handful).
 */
import { ICON_STROKE, ICONS, type IconDef, type IconName } from "./icons"

export function Icon({ name, color, size = 24 }: { name: IconName; color: string; size?: number }) {
  const def: IconDef = ICONS[name]
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ display: "block", flexShrink: 0, pointerEvents: "none" }}>
      {def.fill && <path d={def.fill} fill={color} />}
      {def.stroke && <path d={def.stroke} fill="none" stroke={color} strokeWidth={ICON_STROKE} strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  )
}
