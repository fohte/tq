import { FieldTrigger } from '@fohte/ui/field-trigger'
import type { ComponentProps } from 'react'

export function SidebarValueButton({
  children,
  ...props
}: Omit<ComponentProps<typeof FieldTrigger>, 'className'>) {
  return (
    <FieldTrigger
      className="mx-0 h-11 w-full min-w-0 justify-start px-0 py-0 text-sm md:h-8 md:text-xs"
      {...props}
    >
      <span className="min-w-0 truncate">{children}</span>
    </FieldTrigger>
  )
}
