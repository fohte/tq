import { Button } from '@fohte/ui/button'

import type { SaveState } from '#hooks/use-autosave'

const CALM_TEXT = {
  idle: 'saves as you type',
  saving: 'saving…',
  saved: 'saved',
}

// Whether the text being edited has been saved, shown beside `done`.
export function SaveStateLabel({
  state,
  onRetry,
}: {
  state: SaveState
  onRetry: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 font-mono text-xs leading-4 font-normal whitespace-nowrap">
      {state === 'failed' ? (
        <>
          <span role="alert" className="text-destructive">
            not saved
          </span>
          <Button
            type="button"
            variant="plain"
            onClick={onRetry}
            className="min-h-7 text-foreground underline underline-offset-4 max-md:min-h-9"
          >
            retry
          </Button>
        </>
      ) : (
        <span role="status" className="text-muted-foreground">
          {CALM_TEXT[state]}
        </span>
      )}
    </div>
  )
}
