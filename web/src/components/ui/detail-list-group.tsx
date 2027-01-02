import type { ReactNode } from 'react'

import { cn } from '#lib/utils'

// A kind of rows on the task detail: its name on the left, the rows beside it.
export function DetailListGroup({
  name,
  strong = false,
  children,
}: {
  name: string
  strong?: boolean
  children: ReactNode
}) {
  return (
    <section
      aria-label={name}
      className="flex items-start border-t border-surface-strong py-1 first:border-t-0"
    >
      <h3
        className={cn(
          'w-18 shrink-0 pt-2.5 pr-1.5 font-mono text-xs leading-5 wrap-anywhere md:w-19 md:pt-1.25',
          strong
            ? 'font-bold text-foreground'
            : 'font-medium text-muted-foreground-strong',
        )}
      >
        {name}
      </h3>
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  )
}
