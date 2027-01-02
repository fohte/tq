import { Input } from '@fohte/ui/input'
import type { ComponentProps } from 'react'

/** A text input inside a task detail row. `narrow` sits after the tags. */
export function SidebarInput({
  narrow = false,
  ...props
}: Omit<ComponentProps<typeof Input>, 'className' | 'variant'> & {
  narrow?: boolean
}) {
  return (
    <Input
      variant="ghost"
      className={
        narrow
          ? 'mx-0 h-11 w-22 border-b-border-strong px-0 text-base md:h-8 md:text-xs'
          : 'mx-0 h-11 w-full border-b-border-strong px-0 text-base md:h-8 md:text-xs'
      }
      {...props}
    />
  )
}
