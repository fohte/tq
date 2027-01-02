import type { ReactNode } from 'react'

// A pressable run of text that takes the look of the text around it.
export function InlineTextButton({
  onClick,
  children,
}: {
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline cursor-text text-left focus-visible:ring-1 focus-visible:ring-ring/50"
    >
      {children}
    </button>
  )
}
