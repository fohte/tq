import { X } from 'lucide-react'

import {
  useIsUpdatingTaskBlockedBy,
  useUpdateTaskBlockedBy,
} from '#hooks/use-tasks'

export function useRemoveBlockerMenuItem(
  taskId: string,
  remaining: { blockedByIds: string[]; githubBlockerUrls: string[] },
) {
  const update = useUpdateTaskBlockedBy()
  const disabled = useIsUpdatingTaskBlockedBy()

  return {
    item: {
      icon: <X />,
      label: 'remove blocker',
      disabled,
      onClick: () => {
        update.mutate({ id: taskId, ...remaining })
      },
    },
    errors: update.isError ? ['Could not remove this blocker.'] : [],
  }
}
