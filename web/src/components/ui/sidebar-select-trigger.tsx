import { SelectTrigger } from '@fohte/ui/select'
import type { ComponentProps } from 'react'

/** A select that looks like the other values of the task detail rows. */
export function SidebarSelectTrigger(
  props: Pick<ComponentProps<typeof SelectTrigger>, 'children' | 'aria-label'>,
) {
  return (
    <SelectTrigger
      size="sm"
      variant="ghost"
      className="mx-0 h-11 w-full min-w-0 justify-start px-0 py-0 text-sm data-[size=sm]:h-11 md:h-8 md:text-xs md:data-[size=sm]:h-8"
      iconClassName="hidden"
      {...props}
    />
  )
}
