import type { TaskDetail } from '#hooks/use-tasks'

export const TASK_DETAIL_TABS = [
  'overview',
  'steps',
  'links',
  'activity',
] as const

export type TaskDetailTab = (typeof TASK_DETAIL_TABS)[number]

export function parseTaskDetailTab(value: unknown): TaskDetailTab {
  return TASK_DETAIL_TABS.find((tab) => tab === value) ?? 'overview'
}

export type TaskDetailTabCounts = Partial<Record<TaskDetailTab, string>>

export function getTaskDetailTabCounts(task: TaskDetail): TaskDetailTabCounts {
  const { checklistCompletionCount, childCompletionCount } = task
  const steps = checklistCompletionCount.total + childCompletionCount.total
  const completedSteps =
    checklistCompletionCount.completed + childCompletionCount.completed

  // A GitHub link that a shown wait points at is one item, not two.
  const waitingIds = new Set(task.waiting.map((item) => item.id))
  const waitedLinkIds = new Set(
    (task.waits ?? [])
      .filter((wait) => waitingIds.has(wait.id))
      .map((wait) => wait.githubLinkId),
  )
  const links =
    task.waiting.length +
    task.githubLinks.filter((link) => !waitedLinkIds.has(link.id)).length +
    task.pages.length +
    task.blocking.length +
    task.mentions.length +
    (task.duplicateOfTask == null ? 0 : 1)

  return {
    ...(steps > 0 && { steps: `${String(completedSteps)}/${String(steps)}` }),
    ...(links > 0 && { links: String(links) }),
    ...(task.commentCount > 0 && { activity: String(task.commentCount) }),
  }
}
