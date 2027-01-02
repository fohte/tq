import { Circle, X } from 'lucide-react'

import { TaskStatusGlyph } from '#components/task/status-icon'
import { TaskWaitingGithubRow } from '#components/task/task-waiting-github-row'
import {
  TaskWaitingReplyRow,
  TaskWaitingStandaloneRow,
} from '#components/task/task-waiting-wait-row'
import { ActionsMenu } from '#components/ui/actions-menu'
import { DetailListGroup } from '#components/ui/detail-list-group'
import { DetailListRow } from '#components/ui/detail-list-row'
import type { LinkedTaskSummary, TaskDetail } from '#hooks/use-tasks'
import {
  useIsUpdatingTaskBlockedBy,
  useUpdateTaskBlockedBy,
} from '#hooks/use-tasks'

export function TaskWaitingList({ task }: { task: TaskDetail }) {
  if (task.waiting.length === 0) return null

  return (
    <DetailListGroup name="waiting" strong>
      {task.waiting.map(({ type, id }) => {
        if (type === 'wait') {
          const wait = task.waits?.find((wait) => wait.id === id)
          if (wait == null) return null
          const link = task.githubLinks.find(
            (link) => link.id === wait.githubLinkId,
          )
          return link == null ? (
            <TaskWaitingStandaloneRow key={id} taskId={task.id} wait={wait} />
          ) : (
            <TaskWaitingReplyRow
              key={id}
              taskId={task.id}
              wait={wait}
              link={link}
            />
          )
        }
        if (type === 'task') {
          const blocker = task.blockedBy.find((blocker) => blocker.id === id)
          return blocker == null ? null : (
            <TaskBlockerRow key={id} task={task} blocker={blocker} />
          )
        }
        const blocker = task.githubBlockers.find((blocker) => blocker.id === id)
        return blocker == null ? null : (
          <TaskWaitingGithubRow
            key={id}
            taskId={task.id}
            blocker={blocker}
            waits={task.waits ?? []}
            blockedBy={task.blockedBy}
            githubBlockers={task.githubBlockers}
          />
        )
      })}
    </DetailListGroup>
  )
}

function TaskBlockerRow({
  task,
  blocker,
}: {
  task: TaskDetail
  blocker: LinkedTaskSummary
}) {
  const updateBlockedBy = useUpdateTaskBlockedBy()
  const isUpdatingBlockedBy = useIsUpdatingTaskBlockedBy()
  const completed = blocker.status === 'completed'

  return (
    <DetailListRow
      label={`Task blocker #${String(blocker.number)}`}
      icon={
        completed ? (
          <TaskStatusGlyph
            status={blocker.status}
            statusReason={blocker.statusReason}
          />
        ) : (
          <Circle className="size-4" aria-hidden="true" />
        )
      }
      iconTone={completed ? undefined : 'strong'}
      title={blocker.title}
      link={{ taskId: blocker.id }}
      strong={!completed}
      struck={completed}
      meta={[<span key="number">#{blocker.number}</span>]}
      errors={updateBlockedBy.isError ? ['Could not remove this blocker.'] : []}
      menu={
        <ActionsMenu
          aria-label="More actions"
          desktopTriggerLayout="detail-row"
          mobileTriggerLayout="detail-row"
          items={[
            {
              icon: <X />,
              label: 'remove blocker',
              disabled: isUpdatingBlockedBy,
              onClick: () => {
                updateBlockedBy.mutate({
                  id: task.id,
                  blockedBy: task.blockedBy.filter(
                    (other) => other.id !== blocker.id,
                  ),
                  githubBlockerUrls: task.githubBlockers.map(({ url }) => url),
                })
              },
            },
          ]}
        />
      }
    />
  )
}
