import { DialogTrigger } from '@fohte/ui/dialog'
import { Trash2 } from 'lucide-react'

import { DeleteConfirmDialog } from '#components/ui/delete-confirm-dialog'
import { cn } from '#lib/utils'

export function DeleteConfirmButton({
  title,
  description,
  onDelete,
  disabled,
  open,
  iconClassName,
  row = false,
  'aria-label': ariaLabel,
}: {
  title: string
  description: string
  onDelete: () => void
  disabled?: boolean | undefined
  open?: boolean | undefined
  iconClassName?: string | undefined
  /** The faint, finger-sized button at the end of a task detail row. */
  row?: boolean | undefined
  'aria-label'?: string | undefined
}) {
  return (
    <DeleteConfirmDialog
      title={title}
      description={description}
      onConfirm={onDelete}
      open={open}
    >
      <DialogTrigger
        render={
          <button
            type="button"
            disabled={disabled}
            aria-label={ariaLabel}
            className={cn(
              'rounded p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:pointer-events-none disabled:opacity-50',
              row &&
                // Widened leftwards only, so nothing sticks out of the row.
                '-ml-2.5 flex h-11 w-9 shrink-0 items-center justify-end pe-px text-muted-foreground-faint md:h-8',
            )}
          />
        }
        onClick={(e) => {
          e.stopPropagation()
        }}
      >
        <Trash2 className={cn('size-3.5', iconClassName)} />
      </DialogTrigger>
    </DeleteConfirmDialog>
  )
}
