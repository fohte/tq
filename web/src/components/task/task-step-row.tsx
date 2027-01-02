import type { ReactNode } from 'react'

import { cn } from '#lib/utils'

/** One line of the steps list: guides, a state, the content and a short fact. */
export function TaskStepRow({
  label,
  depth = 0,
  leading,
  iconClassName,
  children,
  errors = [],
  side,
  trailing,
}: {
  /** Accessible name of the row. */
  label: string
  depth?: number
  leading: ReactNode
  iconClassName?: string | undefined
  children: ReactNode
  /** Messages for the actions on this row that failed. */
  errors?: string[]
  side?: ReactNode
  trailing?: ReactNode
}) {
  return (
    // `isolate` keeps the row's z-indexes from rising over a sticky bar of the page.
    <div
      role="group"
      aria-label={label}
      className="relative isolate flex items-start"
    >
      {Array.from({ length: depth }, (_, level) => (
        <span
          key={level}
          aria-hidden="true"
          className="ml-2 w-3.75 shrink-0 self-stretch border-l border-border"
        />
      ))}
      {/* An icon that comes in its own smaller box is sized with the box. */}
      <span
        className={cn(
          'flex h-10 w-6 shrink-0 items-center md:h-7.5 [&>[role=img]]:size-4 [&>[role=img]>svg]:size-4 [&>svg]:size-4',
          iconClassName,
        )}
      >
        {leading}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-2.5 md:py-1.25">
        {children}
        {errors.map((message) => (
          <p
            key={message}
            role="alert"
            className="py-0.5 font-mono text-xs leading-4.5 text-destructive"
          >
            {message}
          </p>
        ))}
      </div>
      {side != null && (
        <div className="ml-3 flex h-10 shrink-0 items-center gap-2 font-mono text-xs leading-4 text-muted-foreground md:h-7.5">
          {side}
        </div>
      )}
      {trailing}
    </div>
  )
}
