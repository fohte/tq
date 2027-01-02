import { Button } from '@fohte/ui/button'
import type { ReactNode } from 'react'

import { SaveStateLabel } from '#components/ui/save-state'
import type { SaveState } from '#hooks/use-autosave'

/** A text edited in place, saved as typed until `done` closes it. */
export function FramedEditor({
  children,
  saveState,
  onRetry,
  onDone,
}: {
  children: ReactNode
  saveState: SaveState
  onRetry: () => void
  onDone: () => void
}) {
  return (
    <div>
      <div className="mt-1.5 min-h-18 border border-primary px-3 py-2.5 wrap-anywhere">
        {children}
      </div>
      <div className="flex items-center justify-end gap-3 pt-2 pb-1.5">
        <SaveStateLabel state={saveState} onRetry={onRetry} />
        <Button
          type="button"
          size="sm"
          onClick={onDone}
          className="max-md:h-9 max-md:px-3.5"
        >
          done
        </Button>
      </div>
    </div>
  )
}
