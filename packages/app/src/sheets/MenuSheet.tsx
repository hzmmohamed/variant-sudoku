/** The `⋯` menu (design/ux-audit §3): a list of 52 px rows in a sheet. */
import { Fragment } from "react"
import { View } from "react-native"
import { space, type Theme } from "../theme"
import { Sheet } from "../ui/Sheet"
import { Row } from "../ui/kit"

export interface MenuItem {
  readonly label: string
  readonly onPress: () => void
  /** Two-step confirmation text ("Tap again to …"). */
  readonly confirm?: string
  readonly disabled?: boolean
  readonly hidden?: boolean
}

export function MenuSheet({ open, onClose, theme, title, items }: { open: boolean; onClose: () => void; theme: Theme; title?: string; items: ReadonlyArray<MenuItem> }) {
  return (
    <Sheet open={open} onClose={onClose} theme={theme} {...(title ? { title } : {})}>
      {items
        .filter((i) => !i.hidden)
        .map((i, k, shown) => (
          <Fragment key={i.label}>
            {/* destructive (two-step) items form a group of their own */}
            {k > 0 && !i.confirm !== !shown[k - 1]!.confirm && <View style={{ height: space.lg }} />}
            <Row
              theme={theme}
              label={i.label}
              {...(i.confirm ? { confirm: i.confirm } : {})}
              {...(i.disabled ? { disabled: true } : {})}
              onPress={() => {
                onClose()
                // Let the menu start closing before the next sheet opens.
                setTimeout(i.onPress, 160)
              }}
            />
          </Fragment>
        ))}
    </Sheet>
  )
}
