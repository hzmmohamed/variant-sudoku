/**
 * An icon from the app's set (ui/icons.ts), drawn with Skia. Decorative:
 * the control around it carries the accessibility label.
 */
import { Canvas, Group, Path } from "@shopify/react-native-skia"
import { ICON_STROKE, ICONS, type IconDef, type IconName } from "./icons"

export function Icon({ name, color, size = 24 }: { name: IconName; color: string; size?: number }) {
  const def: IconDef = ICONS[name]
  const k = size / 24
  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Group transform={[{ scale: k }]}>
        {def.fill && <Path path={def.fill} color={color} />}
        {def.stroke && <Path path={def.stroke} color={color} style="stroke" strokeWidth={ICON_STROKE} strokeCap="round" strokeJoin="round" />}
      </Group>
    </Canvas>
  )
}
