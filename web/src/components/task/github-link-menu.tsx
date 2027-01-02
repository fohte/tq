import { X } from 'lucide-react'

import type { ActionsMenuEntry } from '#components/ui/actions-menu'
import type { GithubLink } from '#hooks/use-github-link'
import {
  useUnlinkTaskFromGithub,
  useUpdateGithubLinkNotifyEvents,
} from '#hooks/use-github-link'

const NOTIFY_EVENT_OPTIONS: ReadonlyArray<{
  value: GithubLink['notifyEvents'][number]
  label: string
}> = [
  { value: 'closed', label: 'closed / merged' },
  { value: 'reopened', label: 'reopened' },
  { value: 'comments', label: 'new comments' },
  { value: 'other', label: 'other activity' },
]

export function useNotifyEventsMenu(
  taskId: string,
  link: Pick<GithubLink, 'id' | 'notifyEvents'>,
) {
  const update = useUpdateGithubLinkNotifyEvents(taskId)
  const selected = new Set(link.notifyEvents)
  const items: ActionsMenuEntry[] = [
    { type: 'heading', label: 'Notify on' },
    ...NOTIFY_EVENT_OPTIONS.map(({ value, label }) => ({
      label,
      checked: selected.has(value),
      disabled: update.isPending,
      onClick: () => {
        update.mutate({
          linkId: link.id,
          notifyEvents: NOTIFY_EVENT_OPTIONS.map(
            (option) => option.value,
          ).filter((event) =>
            event === value ? !selected.has(event) : selected.has(event),
          ),
        })
      },
    })),
  ]

  return {
    items,
    errors: update.isError ? ['Could not change notifications.'] : [],
  }
}

export function useUnlinkMenuItem(
  taskId: string,
  link: Pick<GithubLink, 'id' | 'repo' | 'number'> | undefined,
) {
  const unlink = useUnlinkTaskFromGithub(taskId)
  if (link == null) return { item: null, errors: [] }

  return {
    item: {
      icon: <X />,
      label: 'unlink',
      disabled: unlink.isPending,
      onClick: () => {
        unlink.mutate(link.id)
      },
    },
    errors: unlink.isError
      ? [`Could not unlink ${link.repo}#${String(link.number)}.`]
      : [],
  }
}
