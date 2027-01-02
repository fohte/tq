import type { ReactNode } from 'react'

// A pressable run of text that takes the look of the text around it. Not a
// `<button>`, which is laid out as one box: it drops the spaces at its edges and
// wraps as a whole.
export function InlineTextButton({
  onClick,
  children,
}: {
  onClick: () => void
  children: ReactNode
}) {
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        onClick()
      }}
      className="cursor-text focus-visible:ring-1 focus-visible:ring-ring/50"
    >
      {children}
    </span>
  )
}
