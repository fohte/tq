import { Button } from '@fohte/ui/button'

import { SaveStateLabel } from '#components/ui/save-state'
import type { SaveState } from '#hooks/use-autosave'
import { taskTextEditingProps } from '#lib/task-text-editing'

export interface TextEditingControls {
  saveState: SaveState
  onRetry: () => void
  onDone: () => void
}

export function EditControls({
  saveState,
  onRetry,
  onDone,
}: TextEditingControls) {
  return (
    <div
      {...taskTextEditingProps}
      className="flex shrink-0 items-center md:gap-1"
    >
      <div className="md:pr-2">
        <SaveStateLabel state={saveState} onRetry={onRetry} />
      </div>
      <Button
        type="button"
        size="sm"
        onClick={onDone}
        className="max-md:mx-3 max-md:h-9 max-md:px-3.5"
      >
        done
      </Button>
    </div>
  )
}
