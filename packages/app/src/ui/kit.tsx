/**
 * Small shared UI pieces in the paper-and-ink style: buttons, list rows,
 * toggles, section labels, icon buttons and chips. Destructive rows use the
 * two-step "Tap again" pattern (design/ux-audit §5: no confirmation dialogs).
 *
 * One pressed-state rule everywhere: surfaces darken to `surface2`, ink-filled
 * controls go to 86 % opacity.
 */
import { type ReactNode, useEffect, useRef, useState } from "react"
import { Platform, Pressable, StyleSheet, Text, TextInput, type TextInputProps, type TextStyle, View, type ViewStyle } from "react-native"
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from "react-native-reanimated"
import { font, radius, space, type Theme } from "../theme"
import { Icon } from "./Icon"
import type { IconName } from "./icons"
import { ease } from "./motion"

/**
 * Buttons. Text actions follow one rule: `link` (accent) goes somewhere or
 * opens something (Share, Show a QR code, What's that?); `text` (ink2)
 * dismisses or steps back (Done, Not now, Back to puzzles, Skip tips).
 */
export function Button({
  theme,
  label,
  onPress,
  kind = "primary",
  disabled,
  style,
  height = 52,
  accessibilityLabel,
}: {
  theme: Theme
  label: string
  onPress: () => void
  kind?: "primary" | "secondary" | "text" | "link" | "danger"
  disabled?: boolean
  style?: ViewStyle
  height?: number
  accessibilityLabel?: string
}) {
  const bg = kind === "primary" ? theme.ink : kind === "secondary" ? theme.surface : "transparent"
  const fg = kind === "primary" ? theme.bg : kind === "danger" ? theme.danger : kind === "text" ? theme.ink2 : kind === "link" ? theme.accent : theme.ink
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        // minWidth: a short text action ("Done", "Share") with its padding trimmed still meets the 44 pt target
        { minHeight: height, minWidth: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center", paddingHorizontal: space.lg, backgroundColor: bg },
        kind === "secondary" && { borderWidth: 1, borderColor: theme.lineStrong },
        pressed && (kind === "primary" ? { opacity: 0.86 } : { backgroundColor: theme.surface2 }),
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      <Text style={{ color: fg, ...font.body, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  )
}

/** A 52 px list row. `confirm` makes it two-step: the first tap arms it for 3 s. */
export function Row({
  theme,
  label,
  sub,
  onPress,
  right,
  confirm,
  danger,
  disabled,
}: {
  theme: Theme
  label: string
  sub?: string
  onPress: () => void
  right?: ReactNode
  confirm?: string
  danger?: boolean
  disabled?: boolean
}) {
  const [armed, setArmed] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => timer.current && clearTimeout(timer.current), [])
  const press = () => {
    if (confirm && !armed) {
      setArmed(true)
      timer.current = setTimeout(() => setArmed(false), 3000)
      return
    }
    setArmed(false)
    onPress()
  }
  return (
    <Pressable
      onPress={press}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, { borderColor: theme.line }, pressed && { backgroundColor: theme.surface2 }, disabled && { opacity: 0.4 }]}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ ...font.bodyL, fontWeight: "500", color: armed || danger ? theme.danger : theme.ink }}>{armed ? confirm : label}</Text>
        {sub && !armed && <Text style={{ ...font.footnote, color: theme.ink2, marginTop: 2 }}>{sub}</Text>}
      </View>
      {right}
    </Pressable>
  )
}

/** A row that opens something: label, optional value, and a chevron. */
export function LinkRow({ theme, label, onPress, expanded }: { theme: Theme; label: string; onPress: () => void; expanded?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      style={({ pressed }) => [styles.row, { borderColor: theme.line }, pressed && { backgroundColor: theme.surface2 }]}
    >
      <Text style={{ flex: 1, ...font.bodyL, fontWeight: "500", color: theme.ink }}>{label}</Text>
      <Icon name={expanded === undefined ? "chevronRight" : expanded ? "chevronUp" : "chevronDown"} color={theme.ink2} size={20} />
    </Pressable>
  )
}

/**
 * On/off switch drawn in theme tokens (the platform Switch paints its own
 * teal on the web). Off: a `lineStrong` outline (3:1), on: filled with ink.
 */
export function Toggle({ theme, value, onChange, label }: { theme: Theme; value: boolean; onChange: (v: boolean) => void; label: string }) {
  const reduced = useReducedMotion()
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: reduced ? (value ? 20 : 0) : withTiming(value ? 20 : 0, { duration: 150, easing: ease.out }) }],
  }))
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => ({
        opacity: pressed ? 0.86 : 1,
        width: 52,
        height: 32,
        borderRadius: radius.pill,
        justifyContent: "center",
        paddingHorizontal: 3,
        backgroundColor: value ? theme.ink : theme.surface2,
        borderWidth: 1.5,
        borderColor: value ? theme.ink : theme.lineStrong,
      })}
    >
      <Animated.View style={[{ width: 23, height: 23, borderRadius: radius.md, backgroundColor: value ? theme.surface : theme.lineStrong }, thumb]} />
    </Pressable>
  )
}

/** A label with a switch; `sub` is a footnote under the label, above the row's divider. */
export function ToggleRow({ theme, label, sub, value, onChange }: { theme: Theme; label: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable onPress={() => onChange(!value)} accessible={false} style={({ pressed }) => [styles.row, { borderColor: theme.line }, pressed && { backgroundColor: theme.surface2 }]}>
      <View style={{ flex: 1 }}>
        <Text style={{ ...font.bodyL, fontWeight: "500", color: theme.ink }}>{label}</Text>
        {sub && <Text style={{ ...font.footnote, color: theme.ink2, marginTop: 2 }}>{sub}</Text>}
      </View>
      <Toggle theme={theme} label={label} value={value} onChange={onChange} />
    </Pressable>
  )
}

/**
 * A segmented control (the mode bar's look, design/share 1C): one choice of a
 * few, announced as radio buttons. The chosen segment has an ink-2 outline
 * (3:1 on the track, like the mode bar).
 */
export function Segmented<T extends string>({
  theme,
  options,
  value,
  onChange,
  label,
}: {
  theme: Theme
  options: ReadonlyArray<readonly [T, string]>
  value: T
  onChange: (v: T) => void
  label: string
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", gap: space.xs, padding: space.xs, borderRadius: radius.md, backgroundColor: theme.surface2 }}>
      {options.map(([key, text]) => {
        const on = key === value
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={text}
            style={({ pressed }) => [
              { flex: 1, minHeight: 44, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", paddingHorizontal: space.sm },
              on ? { backgroundColor: theme.surface, borderWidth: 1.5, borderColor: theme.ink2 } : pressed && { backgroundColor: theme.surface },
            ]}
          >
            <Text style={{ ...font.body, fontWeight: "600", color: on ? theme.ink : theme.ink2 }} maxFontSizeMultiplier={1.3}>
              {text}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** A 44×44 button around a 24 px icon. Always labelled. */
export function IconButton({
  theme,
  icon,
  label,
  onPress,
  color,
  size = 24,
  disabled,
  style,
}: {
  theme: Theme
  icon: IconName
  label: string
  onPress: () => void
  color?: string
  size?: number
  disabled?: boolean
  style?: ViewStyle
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [
        { width: 44, height: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
        pressed && { backgroundColor: theme.surface2 },
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      <Icon name={icon} color={color ?? theme.ink} size={size} />
    </Pressable>
  )
}

/** One label style for every group and field: 12/600, uppercase, tracked. */
export const labelText = (theme: Theme) => ({ ...font.caption, fontWeight: "600", letterSpacing: 0.6, color: theme.ink2, textTransform: "uppercase" }) as const

export function SectionLabel({ theme, children }: { theme: Theme; children: string }) {
  return (
    <Text style={{ ...labelText(theme), marginTop: space.xl, marginBottom: space.xs }} accessibilityRole="header">
      {children}
    </Text>
  )
}

/** The same label over a field or group ("Your name", "Appearance"), without the section's top space. */
export function FieldLabel({ theme, children }: { theme: Theme; children: string }) {
  return <Text style={{ ...labelText(theme), marginBottom: 6 }}>{children}</Text>
}

/**
 * Turns off the browser's own focus outline (RN-web needs outlineStyle "none",
 * which RN's types don't list); fields draw their own ring instead.
 */
export const noWebOutline = (Platform.OS === "web" ? { outlineWidth: 0, outlineStyle: "none" } : {}) as TextStyle

/** Text input look: 48 tall, `lineStrong` outline (3:1), ink ring when focused. */
export const inputStyle = (theme: Theme, focused = false) =>
  ({
    height: 48,
    borderRadius: radius.sm,
    borderWidth: focused ? 2 : 1,
    borderColor: focused ? theme.ink : theme.lineStrong,
    paddingHorizontal: focused ? 11 : 12,
    fontSize: font.body.fontSize,
    color: theme.ink,
    backgroundColor: theme.surface,
    ...noWebOutline,
  }) as const

/** A text field in the kit's look, with its own focus ring (`inputStyle`). */
export function TextField({ theme, style, onFocus, onBlur, ...rest }: TextInputProps & { theme: Theme }) {
  const [focused, setFocused] = useState(false)
  return (
    <TextInput
      placeholderTextColor={theme.ink3}
      {...rest}
      onFocus={(e) => (setFocused(true), onFocus?.(e))}
      onBlur={(e) => (setFocused(false), onBlur?.(e))}
      style={[inputStyle(theme, focused), rest.multiline && { height: undefined, minHeight: 96, paddingTop: focused ? 11 : 12, paddingBottom: focused ? 11 : 12, textAlignVertical: "top" }, style]}
    />
  )
}

const styles = StyleSheet.create({
  row: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: space.md, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: space.sm },
})

