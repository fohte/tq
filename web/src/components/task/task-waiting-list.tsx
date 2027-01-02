import { linkedTaskRowState } from '#components/task/linked-task-row-state'
import { useRemoveBlockerMenuItem } from '#components/task/task-blocker-menu'
import { TaskWaitingGithubRow } from '#components/task/task-waiting-github-row'
import {
  TaskWaitingReplyRow,
  TaskWaitingStandaloneRow,
} from '#components/task/task-waiting-wait-row'
import { ActionsMenu } from '#components/ui/actions-menu'
import { DetailListGroup } from '#components/ui/detail-list-group'
import { DetailListRow } from '#components/ui/detail-list-row'
import type { LinkedTaskSummary, TaskDetail } from '#hooks/use-tasks'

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
  const remove = useRemoveBlockerMenuItem(task.id, {
    blockedByIds: task.blockedBy
      .map(({ id }) => id)
      .filter((id) => id !== blocker.id),
    githubBlockerUrls: task.githubBlockers.map(({ url }) => url),
  })
  return (
    <DetailListRow
      {...linkedTaskRowState(blocker)}
      label={`Task blocker #${String(blocker.number)}`}
      title={blocker.title}
      link={{ taskId: blocker.id }}
      strong={blocker.status !== 'completed'}
      meta={[<span key="number">#{blocker.number}</span>]}
      errors={remove.errors}
      menu={
        <ActionsMenu
          aria-label="More actions"
          desktopTriggerLayout="detail-row"
          mobileTriggerLayout="detail-row"
          items={[remove.item]}
        />
      }
    />
  )
}
