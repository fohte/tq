import { Button } from '@fohte/ui/button'
import type { ComponentProps } from 'react'

import { cn } from '#lib/utils'

/**
 * The plain buttons of the task detail rows.
 * - `add`: a name in the add line
 * - `corner`: the icon at the right end of a row
 * - `done`: the ✓ there, narrower so as not to cover the × of the last tag
 * - `remove`: the × after a tag
 * - `retry`: the underlined action of a load error
 */
export function SidebarButton({
  look,
  ...props
}: Omit<ComponentProps<typeof Button>, 'className' | 'variant' | 'size'> & {
  look: 'add' | 'corner' | 'done' | 'remove' | 'retry'
}) {
  return (
    <Button
      type="button"
      variant="plain"
      className={cn(
        'h-11 md:h-8',
        look === 'add' && 'min-w-0 px-0 text-muted-foreground',
        look === 'corner' &&
          '-ml-2.5 w-9 shrink-0 justify-end pe-px text-muted-foreground',
        look === 'done' &&
          'w-6.5 shrink-0 justify-end pe-px text-muted-foreground',
        look === 'remove' &&
          'w-6 shrink-0 justify-center text-muted-foreground',
        look === 'retry' && 'px-0 text-foreground underline underline-offset-4',
      )}
      {...props}
    />
  )
}
