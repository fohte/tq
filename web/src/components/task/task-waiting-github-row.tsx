import { X } from 'lucide-react'
import { useState } from 'react'

import { GithubKindIcon } from '#components/task/github-kind-icon'
import { useNotifyEventsMenu } from '#components/task/github-link-menu'
import { GithubWaitModeSelect } from '#components/task/github-wait-mode-select'
import { TaskWaitFormDialog } from '#components/task/task-wait-form-dialog'
import {
  useWaitRowActions,
  waitMeta,
} from '#components/task/task-wait-row-parts'
import { ActionsMenu } from '#components/ui/actions-menu'
import { DetailListRow } from '#components/ui/detail-list-row'
import type { GithubBlocker } from '#hooks/use-github-link'
import { useCreateTaskWait, useDeleteTaskWait } from '#hooks/use-task-waits'
import type { LinkedTaskSummary, TaskWait } from '#hooks/use-tasks'
import {
  useIsUpdatingTaskBlockedBy,
  useUpdateTaskBlockedBy,
} from '#hooks/use-tasks'
import { addLocalDays, formatLocalDate } from '#lib/date-range'
import { isTaskWaitBlocking } from '#lib/task-waits'

export function TaskWaitingGithubRow({
  taskId,
  blocker,
  waits,
  blockedBy,
  githubBlockers,
}: {
  taskId: string
  blocker: GithubBlocker
  waits: TaskWait[]
  blockedBy: LinkedTaskSummary[]
  githubBlockers: GithubBlocker[]
}) {
  const linkedWaits = waits.filter((wait) => wait.githubLinkId === blocker.id)
  const activeWait = linkedWaits.find(isTaskWaitBlocking)
  // An open blocker whose reply was acknowledged is back to waiting for the
  // close, so only a closed one still shows that wait.
  const shownWait =
    activeWait ?? (blocker.state === 'open' ? undefined : linkedWaits.at(-1))
  const ref = `${blocker.repo}#${String(blocker.number)}`
  // A closed blocker stops the task only while a reply wait is left.
  const struck = blocker.state !== 'open' && activeWait == null

  const actions = useWaitRowActions(taskId, activeWait)
  const notify = useNotifyEventsMenu(taskId, blocker)
  const updateBlockedBy = useUpdateTaskBlockedBy()
  const isUpdatingBlockedBy = useIsUpdatingTaskBlockedBy()
  const createWait = useCreateTaskWait()
  const deleteWait = useDeleteTaskWait(taskId)
  const [waitDialogOpen, setWaitDialogOpen] = useState(false)
  const [body, setBody] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')

  const meta = [
    <span key="ref">{ref}</span>,
    ...(blocker.state === 'open'
      ? [
          <GithubWaitModeSelect
            key="mode"
            blocker={blocker}
            value={activeWait == null ? 'until-closed' : 'until-reply'}
            disabled={createWait.isPending || deleteWait.isPending}
            onChange={(mode) => {
              if (mode === 'until-closed') {
                if (activeWait != null) deleteWait.mutate(activeWait.id)
                return
              }
              createWait.reset()
              setBody('')
              setFollowUpDate(addLocalDays(formatLocalDate(new Date()), 3))
              setWaitDialogOpen(true)
            }}
          />,
        ]
      : []),
    ...(shownWait == null ? [] : waitMeta(shownWait, { withBody: true })),
  ]

  return (
    <>
      <DetailListRow
        label={`GitHub blocker ${blocker.owner}/${ref}`}
        icon={<GithubKindIcon kind={blocker.kind} state={blocker.state} />}
        iconTone={blocker.state}
        title={blocker.title}
        link={{ href: blocker.url }}
        strong={!struck}
        struck={struck}
        meta={meta}
        action={actions.action}
        errors={[
          ...actions.errors,
          ...(deleteWait.isError ? ['Could not change this wait.'] : []),
          ...(updateBlockedBy.isError
            ? ['Could not remove this blocker.']
            : []),
          ...notify.errors,
        ]}
        menu={
          <ActionsMenu
            aria-label="More actions"
            desktopTriggerLayout="detail-row"
            mobileTriggerLayout="detail-row"
            items={[
              ...(actions.editItem == null
                ? []
                : [actions.editItem, { type: 'separator' as const }]),
              ...notify.items,
              { type: 'separator' },
              {
                icon: <X />,
                label: 'remove blocker',
                disabled: isUpdatingBlockedBy,
                onClick: () => {
                  updateBlockedBy.mutate({
                    id: taskId,
                    blockedBy,
                    githubBlockerUrls: githubBlockers
                      .map(({ url }) => url)
                      .filter((url) => url !== blocker.url),
                  })
                },
              },
            ]}
          />
        }
      />
      {actions.editDialog}
      <TaskWaitFormDialog
        open={waitDialogOpen}
        onOpenChange={setWaitDialogOpen}
        title="Wait for GitHub reply"
        submitLabel="Enable"
        bodyRequired={false}
        body={body}
        followUpDate={followUpDate}
        onBodyChange={setBody}
        onFollowUpDateChange={setFollowUpDate}
        isPending={createWait.isPending}
        errorMessage={createWait.error?.message}
        onSubmit={() => {
          createWait.mutate(
            {
              taskId,
              followUpDate,
              githubUrl: blocker.url,
              ...(body.trim() === '' ? {} : { body }),
            },
            {
              onSuccess: () => {
                setWaitDialogOpen(false)
              },
            },
          )
        }}
      />
    </>
  )
}
