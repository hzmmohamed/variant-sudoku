/** The `⋯` menu (design/ux-audit §3): a list of 52 px rows in a sheet. */
import type { Theme } from "../theme"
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
        .map((i) => (
          <Row
            key={i.label}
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
        ))}
    </Sheet>
  )
}
