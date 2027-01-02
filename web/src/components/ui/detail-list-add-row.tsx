import { Button } from '@fohte/ui/button'
import { Plus } from 'lucide-react'

export function DetailListAddRow({
  items,
  errors = [],
}: {
  items: {
    label: string
    ariaLabel: string
    onClick: () => void
    disabled?: boolean
  }[]
  /** Messages for the additions that failed. */
  errors?: string[]
}) {
  return (
    <div className="flex items-start font-mono text-xs text-muted-foreground max-md:mt-2">
      <span className="flex h-11 w-6 shrink-0 items-center md:h-9">
        <Plus className="size-3.5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap gap-x-5">
          {items.map((item) => (
            <Button
              key={item.label}
              type="button"
              variant="plain"
              aria-label={item.ariaLabel}
              disabled={item.disabled}
              onClick={item.onClick}
              className="min-h-11 md:min-h-9"
            >
              {item.label}
            </Button>
          ))}
        </div>
        {errors.map((error) => (
          <p
            key={error}
            role="alert"
            className="pb-2 leading-4 text-destructive"
          >
            {error}
          </p>
        ))}
      </div>
    </div>
  )
}
