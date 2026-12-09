/**
 * Small shared UI pieces in the paper-and-ink style: buttons, list rows,
 * toggles, section labels. Destructive rows use the two-step "Tap again"
 * pattern (design/ux-audit §5: no confirmation dialogs).
 */
import { type ReactNode, useEffect, useRef, useState } from "react"
import { Pressable, StyleSheet, Switch, Text, View, type ViewStyle } from "react-native"
import type { Theme } from "../theme"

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
  kind?: "primary" | "secondary" | "text" | "danger"
  disabled?: boolean
  style?: ViewStyle
  height?: number
  accessibilityLabel?: string
}) {
  const bg = kind === "primary" ? theme.ink : kind === "secondary" ? theme.surface : "transparent"
  const fg = kind === "primary" ? theme.bg : kind === "danger" ? theme.partner : kind === "text" ? theme.ink2 : theme.ink
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        { height, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, backgroundColor: bg },
        kind === "secondary" && { borderWidth: 1, borderColor: theme.line },
        pressed && { opacity: 0.8 },
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      <Text style={{ color: fg, fontSize: kind === "text" ? 14 : 15, fontWeight: "600" }}>{label}</Text>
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
        <Text style={{ fontSize: 16, fontWeight: "500", color: armed || danger ? theme.partner : theme.ink }}>{armed ? confirm : label}</Text>
        {sub && !armed && <Text style={{ fontSize: 13, color: theme.ink2, marginTop: 2 }}>{sub}</Text>}
      </View>
      {right}
    </Pressable>
  )
}

export function ToggleRow({ theme, label, value, onChange }: { theme: Theme; label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={[styles.row, { borderColor: theme.line }]}>
      <Text style={{ flex: 1, fontSize: 16, fontWeight: "500", color: theme.ink }}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: theme.ink, false: theme.line }} thumbColor={theme.surface} accessibilityLabel={label} />
    </View>
  )
}

/**
 * A segmented control (the mode bar's look, design/share 1C): one choice of a
 * few, announced as radio buttons.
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
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: 12, backgroundColor: theme.surface2 }}>
      {options.map(([key, text]) => {
        const on = key === value
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={text}
            style={[
              { flex: 1, minHeight: 44, borderRadius: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
              on && { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line },
            ]}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: on ? theme.ink : theme.ink2 }}>{text}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export function SectionLabel({ theme, children }: { theme: Theme; children: string }) {
  return <Text style={{ fontSize: 12, fontWeight: "600", letterSpacing: 0.6, color: theme.ink2, marginTop: 20, marginBottom: 4, textTransform: "uppercase" }}>{children}</Text>
}

const styles = StyleSheet.create({
  row: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
})
