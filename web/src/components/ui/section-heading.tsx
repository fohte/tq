import type { ReactNode } from 'react'

import { cn } from '#lib/utils'

export function SectionHeading({
  level,
  children,
  className,
}: {
  level: 2 | 3
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex font-mono text-xs font-medium',
        level === 3 && 'leading-5 text-muted-foreground-strong',
        className,
      )}
    >
      {children}
    </span>
  )
}
