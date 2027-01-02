import { Popover, PopoverContent } from '@fohte/ui/popover'
import { type ReactNode, useRef, useState } from 'react'

import { SidebarInput } from '#components/ui/sidebar-input'
import { isImeKeyEvent } from '#lib/keybindings'
import { cn } from '#lib/utils'

/**
 * A text input with candidates under it, picked with ↑/↓ and Enter. Mounted
 * only while the field is being edited. Index 0 is the row that clears the
 * value, so the first real candidate (index 1) starts highlighted.
 */
export function SidebarSearchInput({
  inputLabel,
  placeholder,
  query,
  onQueryChange,
  count,
  onSelect,
  onClose,
  popoverClassName,
  children,
}: {
  inputLabel: string
  placeholder: string
  query: string
  onQueryChange: (query: string) => void
  count: number
  onSelect: (index: number) => void
  onClose: () => void
  popoverClassName?: string
  children: (highlighted: number) => ReactNode
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  // A move made on an older set of candidates is dropped.
  const candidatesKey = `${String(count)}:${query}`
  const [moved, setMoved] = useState<{ key: string; index: number }>()
  const highlighted =
    moved?.key === candidatesKey ? moved.index : count > 1 ? 1 : -1

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Escape closes only this input, never the screen around it.
    if (e.key === 'Escape') e.stopPropagation()
    if (isImeKeyEvent(e.nativeEvent)) return

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setMoved({ key: candidatesKey, index: (highlighted + 1) % count })
        break
      case 'ArrowUp':
        e.preventDefault()
        setMoved({
          key: candidatesKey,
          index: highlighted <= 0 ? count - 1 : highlighted - 1,
        })
        break
      case 'Enter':
        e.preventDefault()
        if (highlighted >= 0) onSelect(highlighted)
        break
      case 'Escape':
        e.preventDefault()
        onClose()
        break
    }
  }

  return (
    <>
      <SidebarInput
        ref={inputRef}
        type="text"
        aria-label={inputLabel}
        placeholder={placeholder}
        value={query}
        onChange={(e) => {
          onQueryChange(e.target.value)
        }}
        onBlur={onClose}
        onKeyDown={handleKeyDown}
        autoFocus
      />
      <Popover
        open
        onOpenChange={(open) => {
          if (!open) onClose()
        }}
        anchor={inputRef}
      >
        <PopoverContent
          // The input keeps the focus so the user can go on typing.
          initialFocus={false}
          padding="none"
          align="end"
          className={cn('w-(--anchor-width) min-w-56', popoverClassName)}
          onMouseDown={(event) => {
            event.preventDefault()
          }}
        >
          <div className="text-popover-foreground">{children(highlighted)}</div>
        </PopoverContent>
      </Popover>
    </>
  )
}
