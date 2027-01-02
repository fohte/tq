import { Hourglass, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { GithubKindIcon } from '#components/task/github-kind-icon'
import {
  useNotifyEventsMenu,
  useUnlinkMenuItem,
} from '#components/task/github-link-menu'
import {
  useWaitRowActions,
  waitMeta,
} from '#components/task/task-wait-row-parts'
import { WaitBody } from '#components/task/wait-body'
import { ActionsMenu } from '#components/ui/actions-menu'
import { DeleteConfirmDialog } from '#components/ui/delete-confirm-dialog'
import { DetailListRow } from '#components/ui/detail-list-row'
import type { GithubLink } from '#hooks/use-github-link'
import { useDeleteTaskWait } from '#hooks/use-task-waits'
import type { TaskWait } from '#hooks/use-tasks'
import { isTaskWaitBlocking, needsWaitAcknowledgement } from '#lib/task-waits'

function useDeleteWaitMenuItem(
  taskId: string,
  waitId: string,
  description: string,
) {
  const deleteWait = useDeleteTaskWait(taskId)
  const [confirming, setConfirming] = useState(false)

  return {
    item: {
      icon: <Trash2 />,
      label: 'delete…',
      destructive: true,
      disabled: deleteWait.isPending,
      onClick: () => {
        setConfirming(true)
      },
    },
    errors: deleteWait.isError ? ['Could not delete this wait.'] : [],
    dialog: (
      <DeleteConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete wait"
        description={description}
        onConfirm={() => {
          deleteWait.mutate(waitId)
        }}
      />
    ),
  }
}

export function TaskWaitingStandaloneRow({
  taskId,
  wait,
}: {
  taskId: string
  wait: TaskWait
}) {
  const actions = useWaitRowActions(taskId, wait)
  const remove = useDeleteWaitMenuItem(
    taskId,
    wait.id,
    'Are you sure you want to delete this wait? This action cannot be undone.',
  )
  const blocking = isTaskWaitBlocking(wait)

  return (
    <>
      <DetailListRow
        label={`Wait: ${wait.label}`}
        icon={<Hourglass className="size-4" aria-hidden="true" />}
        iconTone={
          needsWaitAcknowledgement(wait)
            ? 'attention'
            : blocking
              ? 'foreground'
              : 'muted'
        }
        title={wait.body != null ? <WaitBody body={wait.body} /> : wait.label}
        strong={blocking}
        struck={!blocking}
        meta={waitMeta(wait)}
        action={actions.action}
        errors={[...actions.errors, ...remove.errors]}
        menu={
          <ActionsMenu
            aria-label="More actions"
            desktopTriggerLayout="detail-row"
            mobileTriggerLayout="detail-row"
            items={[
              ...(actions.editItem == null ? [] : [actions.editItem]),
              remove.item,
            ]}
          />
        }
      />
      {actions.editDialog}
      {remove.dialog}
    </>
  )
}

/** A wait for a reply on a pull request of this task. */
export function TaskWaitingReplyRow({
  taskId,
  wait,
  link,
}: {
  taskId: string
  wait: TaskWait
  link: GithubLink
}) {
  const ref = `${link.repo}#${String(link.number)}`
  const actions = useWaitRowActions(taskId, wait)
  const remove = useDeleteWaitMenuItem(
    taskId,
    wait.id,
    `Are you sure you want to delete the wait on ${ref}? The PR stays on this task. This action cannot be undone.`,
  )
  const notify = useNotifyEventsMenu(taskId, link)
  const unlink = useUnlinkMenuItem(taskId, link)
  const blocking = isTaskWaitBlocking(wait)

  return (
    <>
      <DetailListRow
        label={`GitHub subject PR ${link.owner}/${ref}`}
        icon={<GithubKindIcon kind={link.kind} state={link.state} />}
        iconTone={link.state}
        title={link.title}
        link={{ href: link.url }}
        strong={blocking}
        struck={!blocking}
        meta={[
          <span key="ref">{ref}</span>,
          ...waitMeta(wait, { withBody: true }),
        ]}
        action={actions.action}
        errors={[
          ...actions.errors,
          ...remove.errors,
          ...notify.errors,
          ...unlink.errors,
        ]}
        menu={
          <ActionsMenu
            aria-label="More actions"
            desktopTriggerLayout="detail-row"
            mobileTriggerLayout="detail-row"
            items={[
              ...(actions.editItem == null ? [] : [actions.editItem]),
              remove.item,
              { type: 'separator' },
              ...notify.items,
              { type: 'separator' },
              unlink.item,
            ]}
          />
        }
      />
      {actions.editDialog}
      {remove.dialog}
    </>
  )
}
