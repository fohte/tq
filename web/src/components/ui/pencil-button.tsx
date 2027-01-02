import { Button } from '@fohte/ui/button'
import { Pencil } from 'lucide-react'

export function PencilButton({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <Button
      type="button"
      variant="plain"
      aria-label={label}
      onClick={onClick}
      className="h-11.75 w-11 shrink-0 text-muted-foreground-strong hover:text-foreground md:h-7 md:w-7"
    >
      <Pencil className="size-4 md:size-3.5" />
    </Button>
  )
}
