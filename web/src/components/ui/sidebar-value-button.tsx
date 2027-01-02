import { FieldTrigger } from '@fohte/ui/field-trigger'
import type { ComponentProps } from 'react'

import { cn } from '#lib/utils'

export function SidebarValueButton({
  children,
  expanded = false,
  ...props
}: Omit<ComponentProps<typeof FieldTrigger>, 'className'> & {
  /** Keeps the underline while a popup opened from this value is shown. */
  expanded?: boolean
}) {
  return (
    <FieldTrigger
      className={cn(
        'mx-0 h-11 w-full min-w-0 justify-start px-0 py-0 text-sm md:h-8 md:text-xs',
        expanded && 'after:border-b-border-strong',
      )}
      {...props}
    >
      <span className="min-w-0 truncate">{children}</span>
    </FieldTrigger>
  )
}
