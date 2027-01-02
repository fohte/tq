import { Button } from '@fohte/ui/button'
import { useNavigate } from '@tanstack/react-router'
import { Circle, CodeXml, FileText, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { TaskStatusGlyph } from '#components/task/status-icon'
import { TaskGithubList } from '#components/task/task-github-list'
import { TaskWaitingList } from '#components/task/task-waiting-list'
import { ActionsMenu } from '#components/ui/actions-menu'
import { DeleteConfirmDialog } from '#components/ui/delete-confirm-dialog'
import { DetailListGroup } from '#components/ui/detail-list-group'
import { DetailListRow } from '#components/ui/detail-list-row'
import { useDeleteTaskPage } from '#hooks/use-task-pages'
import type { LinkedTaskSummary, TaskDetail } from '#hooks/use-tasks'
import { formatRelativeTime } from '#lib/format'

// Pages, and blocks and mentions together, each show this many until opened.
const SHOWN_LIMIT = 3

export function TaskLinksList({
  task,
  defaultPagesExpanded = false,
  defaultRelatedExpanded = false,
}: {
  task: TaskDetail
  defaultPagesExpanded?: boolean
  defaultRelatedExpanded?: boolean
}) {
  const [pagesExpanded, setPagesExpanded] = useState(defaultPagesExpanded)
  const [relatedExpanded, setRelatedExpanded] = useState(defaultRelatedExpanded)

  const pages = pagesExpanded ? task.pages : task.pages.slice(0, SHOWN_LIMIT)

  const linked = new Map(
    [...task.links.outgoing, ...task.links.incoming].map((t) => [t.id, t]),
  )
  const mentioned = task.mentions.flatMap((id) => linked.get(id) ?? [])
  const limit = relatedExpanded ? Infinity : SHOWN_LIMIT
  const blocks = task.blocking.slice(0, limit)
  const mentions = mentioned.slice(0, Math.max(limit - blocks.length, 0))
  const relatedTotal = task.blocking.length + mentioned.length
  const relatedToggle = (
    <ShowMoreToggle
      total={relatedTotal}
      expanded={relatedExpanded}
      onExpandedChange={setRelatedExpanded}
    />
  )

  return (
    <div className="empty:hidden">
      {task.duplicateOfTask != null && (
        <DetailListGroup name="duplicate of">
          <RelatedTaskRow task={task.duplicateOfTask} />
        </DetailListGroup>
      )}
      <TaskWaitingList task={task} />
      <TaskGithubList task={task} />
      {pages.length > 0 && (
        <DetailListGroup name="pages">
          {pages.map((page) => (
            <PageRow key={page.id} taskId={task.id} page={page} />
          ))}
          <ShowMoreToggle
            total={task.pages.length}
            expanded={pagesExpanded}
            onExpandedChange={setPagesExpanded}
          />
        </DetailListGroup>
      )}
      {blocks.length > 0 && (
        <DetailListGroup name="blocks">
          {blocks.map((blocked) => (
            <RelatedTaskRow key={blocked.id} task={blocked} />
          ))}
          {mentions.length === 0 && relatedToggle}
        </DetailListGroup>
      )}
      {mentions.length > 0 && (
        <DetailListGroup name="mentions">
          {mentions.map((mention) => (
            <RelatedTaskRow key={mention.id} task={mention} />
          ))}
          {relatedToggle}
        </DetailListGroup>
      )}
    </div>
  )
}

/** `show n more` and `show less`, for a list that is longer than the limit. */
function ShowMoreToggle({
  total,
  expanded,
  onExpandedChange,
}: {
  total: number
  expanded: boolean
  onExpandedChange: (expanded: boolean) => void
}) {
  if (total <= SHOWN_LIMIT) return null

  return (
    // The padding lines the label up with the titles, past the icon column.
    <div className="pl-6 font-mono text-xs text-muted-foreground">
      <Button
        type="button"
        variant="plain"
        onClick={() => {
          onExpandedChange(!expanded)
        }}
        className="min-h-10 w-full justify-start md:min-h-7.5"
      >
        {expanded ? 'show less' : `show ${String(total - SHOWN_LIMIT)} more`}
      </Button>
    </div>
  )
}

function RelatedTaskRow({ task }: { task: LinkedTaskSummary }) {
  const completed = task.status === 'completed'

  return (
    <DetailListRow
      label={`Task #${String(task.number)}`}
      icon={
        completed ? (
          <TaskStatusGlyph
            status={task.status}
            statusReason={task.statusReason}
          />
        ) : (
          <Circle className="size-4" aria-hidden="true" />
        )
      }
      iconTone={completed ? undefined : 'strong'}
      title={task.title}
      link={{ taskId: task.id }}
      struck={completed}
    />
  )
}

function PageRow({
  taskId,
  page,
}: {
  taskId: string
  page: TaskDetail['pages'][number]
}) {
  const navigate = useNavigate()
  const deletePage = useDeleteTaskPage(taskId)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const Icon = page.format === 'html' ? CodeXml : FileText

  return (
    <>
      <DetailListRow
        label={`Page ${page.title}`}
        icon={<Icon className="size-4" aria-hidden="true" />}
        iconTone="strong"
        title={page.title}
        link={{ taskId, pageId: page.id }}
        side={formatRelativeTime(page.updatedAt)}
        errors={deletePage.isError ? ['Could not delete this page.'] : []}
        menu={
          <ActionsMenu
            aria-label="More actions"
            desktopTriggerLayout="detail-row"
            mobileTriggerLayout="detail-row"
            items={[
              {
                icon: <Pencil className="size-4" />,
                label: 'edit',
                onClick: () => {
                  void navigate({
                    to: '/tasks/$taskId/pages/$pageId',
                    params: { taskId, pageId: page.id },
                    search: { edit: true },
                  })
                },
              },
              {
                icon: <Trash2 className="size-4" />,
                label: 'delete…',
                destructive: true,
                disabled: deletePage.isPending,
                onClick: () => {
                  setConfirmOpen(true)
                },
              },
            ]}
          />
        }
      />
      <DeleteConfirmDialog
        title="Delete page"
        description={`Are you sure you want to delete "${page.title}"? This action cannot be undone.`}
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        onConfirm={() => {
          deletePage.mutate(page.id)
        }}
      />
    </>
  )
}
