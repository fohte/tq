import { Button } from '@fohte/ui/button'
import { Chip } from '@fohte/ui/chip'
import { useNavigate } from '@tanstack/react-router'
import { useId, useRef } from 'react'

import { GithubLinksChipGroup } from '#components/task/github-links-chip-group'
import { ProjectChip } from '#components/task/project-chip'
import { StatusIcon } from '#components/task/status-icon'
import { TaskActivity } from '#components/task/task-activity'
import { TaskBlockingSection } from '#components/task/task-blocking-section'
import { TaskChecklistSection } from '#components/task/task-checklist-section'
import { TaskDetailDates } from '#components/task/task-detail-dates'
import { TaskDetailHeader } from '#components/task/task-detail-header'
import { TaskDetailPinnedBar } from '#components/task/task-detail-pinned-bar'
import { TaskSidebar } from '#components/task/task-detail-sidebar'
import { TaskDetailTabList } from '#components/task/task-detail-tab-list'
import { TaskDuplicateOfSection } from '#components/task/task-duplicate-of-section'
import { TaskGithubList } from '#components/task/task-github-list'
import { TaskLinkedTasksSection } from '#components/task/task-linked-tasks-section'
import { TaskLinksAddRow } from '#components/task/task-links-add-row'
import {
  TaskPagesList,
  TaskPagesSection,
} from '#components/task/task-pages-section'
import {
  TaskSessionsList,
  TaskSessionsSection,
} from '#components/task/task-sessions-section'
import type { InheritedTaskAttributes } from '#components/task/task-subtasks-section'
import {
  TaskSubtasksList,
  TaskSubtasksSection,
} from '#components/task/task-subtasks-section'
import { TaskWaitingList } from '#components/task/task-waiting-list'
import { DescriptionField } from '#components/ui/description-field'
import { EditableTitle } from '#components/ui/editable-title'
import type { AgentSession } from '#hooks/use-agent-sessions'
import { useScrolledOut } from '#hooks/use-scrolled-out'
import type { TaskPage } from '#hooks/use-task-pages'
import {
  type TaskTextField,
  useTaskTextEditing,
} from '#hooks/use-task-text-editing'
import type { Task, TaskDetail } from '#hooks/use-tasks'
import { useUpdateTaskStatus } from '#hooks/use-tasks'
import {
  getTaskDetailTabCounts,
  type TaskDetailTab,
} from '#lib/task-detail-tabs'
import { taskTextEditingProps } from '#lib/task-text-editing'
import { tagFilterSearch } from '#lib/tasks-query'
import { cn } from '#lib/utils'

// --- Main Content ---

// Height of the bar pinned to the top on a phone.
const PHONE_BAR_HEIGHT = 48

const twoColumnSection =
  '@min-[920px]:mt-5 @min-[920px]:border-t @min-[920px]:border-surface-strong @min-[920px]:pt-2'

export function TaskMainContent({
  task,
  tab,
  onTabChange,
  pages,
  subtasks,
  sessions,
  initiallyEditing,
}: {
  task: TaskDetail
  tab: TaskDetailTab
  onTabChange: (tab: TaskDetailTab) => void
  pages?: TaskPage[]
  subtasks?: Task[]
  sessions?: AgentSession[]
  initiallyEditing?: boolean
}) {
  const inheritedSubtaskAttributes: InheritedTaskAttributes = {
    context: task.context,
    projectId: task.projectId,
    labels: task.labels,
  }
  const counts = getTaskDetailTabCounts(task)
  const titleRef = useRef<HTMLDivElement>(null)
  const tabsAnchorRef = useRef<HTMLDivElement>(null)
  const titleScrolledOut = useScrolledOut(titleRef, PHONE_BAR_HEIGHT)
  const headerRef = useRef<HTMLElement>(null)
  const headerScrolledOut = useScrolledOut(headerRef, 0)
  const descriptionRef = useRef<HTMLDivElement>(null)

  const text = useTaskTextEditing(task, initiallyEditing)
  const editing = text.focusField != null
  const editingControls = editing
    ? {
        saveState: text.saveState,
        onRetry: text.retry,
        onDone: () => void text.finish(),
      }
    : undefined

  const startEditing = (field: TaskTextField) => {
    if (tab !== 'overview') onTabChange('overview')
    text.start(field)
  }

  const handleTabChange = (next: TaskDetailTab) => {
    // A failed save keeps the editing open, with `not saved` in the bar.
    if (editing && next !== 'overview') void text.finish()
    // Once the tabs are pinned, the new panel starts right below them.
    const anchor = tabsAnchorRef.current
    if (
      anchor != null &&
      anchor.getBoundingClientRect().top < PHONE_BAR_HEIGHT
    ) {
      anchor.scrollIntoView()
    }
    onTabChange(next)
  }

  // The overview tab controls two elements: the attributes come last in the DOM,
  // where the right column is read.
  const id = useId()
  const tabId = (name: TaskDetailTab) => `${id}-${name}-tab`
  const detailsId = `${id}-details`
  // The panels keep the tabpanel role in two columns, where no tab shows.
  const panelProps = (name: TaskDetailTab, panelId = `${id}-${name}`) => ({
    id: panelId,
    role: 'tabpanel',
    'aria-labelledby': tabId(name),
  })
  const getTabProps = (name: TaskDetailTab) => ({
    id: tabId(name),
    'aria-controls':
      name === 'overview' ? `${id}-${name} ${detailsId}` : `${id}-${name}`,
  })

  // Unselected panels are hidden rather than unmounted so typed text survives a
  // tab switch or a resize.
  const panelClassName = (name: TaskDetailTab) =>
    cn(
      'flex-col gap-5 max-md:px-4 @min-[920px]:col-start-1',
      tab === name ? 'flex' : 'hidden @min-[920px]:flex',
    )

  return (
    <div className="@container md:px-10">
      {editingControls != null && headerScrolledOut && (
        <div className="sticky top-0 z-30 h-0 max-md:hidden">
          <div className="md:grid md:grid-task-detail @min-[920px]:grid-task-detail-columns @min-[920px]:justify-between @min-[920px]:gap-x-10">
            <TaskDetailPinnedBar
              number={task.number}
              title={titleScrolledOut ? task.title : undefined}
              editing={editingControls}
            />
          </div>
        </div>
      )}
      <div className="flex flex-col pb-8 md:mt-5 md:grid md:grid-task-detail md:pb-6 @min-[920px]:grid-task-detail-columns @min-[920px]:justify-between @min-[920px]:gap-x-10">
        <TaskDetailHeader
          ref={headerRef}
          task={task}
          titleScrolledOut={titleScrolledOut}
          editing={editingControls}
          onEdit={() => {
            startEditing('title')
          }}
          className="@min-[920px]:col-start-1"
        />

        {/* Status + Title */}
        <div
          ref={titleRef}
          className="mt-3 mb-4 -ml-2 flex items-start max-md:m-0 max-md:px-4 max-md:pt-3 max-md:pb-3 @min-[920px]:col-start-1"
        >
          <TaskStatusToggle
            taskId={task.id}
            taskNumber={task.number}
            status={task.status}
            statusReason={task.statusReason}
          />
          <div
            {...(editing ? taskTextEditingProps : {})}
            className="flex min-w-0 flex-1"
          >
            <EditableTitle
              savedTitle={task.title}
              editing={editing}
              autoFocus={text.focusField === 'title'}
              onChange={text.changeTitle}
              onEnter={() => {
                descriptionRef.current
                  ?.querySelector<HTMLElement>('.ProseMirror')
                  ?.focus()
              }}
            />
          </div>
        </div>

        {/* Marks where the tabs sit before they get pinned */}
        <div ref={tabsAnchorRef} className="scroll-mt-12 md:hidden" />
        <TaskDetailTabList
          tab={tab}
          counts={counts}
          onTabChange={handleTabChange}
          getTabProps={getTabProps}
          className="max-md:sticky max-md:top-12 max-md:z-20 md:mb-4 @min-[920px]:hidden"
        />

        <div
          {...panelProps('overview')}
          className={cn(
            panelClassName('overview'),
            'pl-6 max-md:py-4 max-md:pl-10',
          )}
        >
          {/* Tag / Context / GitHub chips */}
          <div className="flex flex-wrap gap-2">
            {task.labels.length > 0 && <TaskTagChips labels={task.labels} />}
            <Chip>{task.context}</Chip>
            {/* The chip expects oldest-first links; the detail API returns newest first. */}
            <GithubLinksChipGroup links={task.githubLinks.toReversed()} />
            {task.projectId != null && (
              <ProjectChip projectId={task.projectId} />
            )}
          </div>

          <DescriptionField
            ref={descriptionRef}
            description={task.description}
            editing={editing}
            autoFocus={text.focusField === 'description'}
            onChange={text.changeDescription}
            onEndKey={() => void text.finish()}
            onAdd={() => {
              startEditing('description')
            }}
          />
        </div>

        <div
          {...panelProps('steps')}
          className={cn(
            panelClassName('steps'),
            'max-md:pt-4',
            twoColumnSection,
          )}
        >
          <TaskChecklistSection
            taskId={task.id}
            githubLinks={task.githubLinks}
            subtasks={subtasks}
          />

          {subtasks ? (
            <TaskSubtasksList
              taskId={task.id}
              parentTaskNumber={task.number}
              parentTaskTitle={task.title}
              subtasks={subtasks}
              inherited={inheritedSubtaskAttributes}
            />
          ) : (
            <TaskSubtasksSection
              taskId={task.id}
              parentTaskNumber={task.number}
              parentTaskTitle={task.title}
              inherited={inheritedSubtaskAttributes}
            />
          )}
        </div>

        <div
          {...panelProps('activity')}
          className={cn(
            panelClassName('activity'),
            'max-md:pt-4',
            twoColumnSection,
          )}
        >
          {sessions ? (
            <TaskSessionsList sessions={sessions} />
          ) : (
            <TaskSessionsSection taskId={task.id} />
          )}

          <TaskActivity taskId={task.id} />
        </div>

        {/* The right column in two columns; elsewhere each is its own tab panel. */}
        <div className="contents @min-[920px]:col-start-2 @min-[920px]:row-span-full @min-[920px]:block">
          <div
            {...panelProps('overview', detailsId)}
            className={cn(
              tab === 'overview' ? 'block' : 'hidden @min-[920px]:block',
              'mt-5 border-t border-surface-strong pt-2 pl-6 max-md:mt-0 max-md:pr-4 max-md:pl-10',
              '@min-[920px]:mt-0 @min-[920px]:border-t-0 @min-[920px]:p-0 @min-[920px]:pt-7',
            )}
          >
            <h2 className="hidden min-h-11 items-center font-mono text-xs font-medium text-muted-foreground-strong @min-[920px]:flex">
              details
            </h2>
            <div className="md:max-w-100">
              <TaskSidebar task={task} />
              <TaskDetailDates
                createdAt={task.createdAt}
                updatedAt={task.updatedAt}
                createdBy={task.createdBy}
              />
            </div>
          </div>

          <div
            {...panelProps('links')}
            className={cn(
              panelClassName('links'),
              'max-md:pt-4',
              twoColumnSection,
            )}
          >
            <h2 className="-mb-5 hidden min-h-11 items-center gap-2.5 font-mono text-xs font-medium text-muted-foreground-strong @min-[920px]:flex">
              links
              <span className="font-normal text-muted-foreground">
                {counts.links}
              </span>
            </h2>

            <TaskDuplicateOfSection duplicateOfTask={task.duplicateOfTask} />

            {/* Grouped so that only a rule separates the two. */}
            <div className="empty:hidden">
              <TaskWaitingList task={task} />
              <TaskGithubList task={task} />
            </div>

            {pages ? (
              <TaskPagesList taskId={task.id} pages={pages} />
            ) : (
              <TaskPagesSection taskId={task.id} />
            )}

            <TaskBlockingSection blocking={task.blocking} />

            <TaskLinkedTasksSection
              outgoing={task.links.outgoing}
              incoming={task.links.incoming}
            />

            <TaskLinksAddRow task={task} />
          </div>
        </div>
      </div>
    </div>
  )
}

// --- Tag Chips ---

function TaskTagChips({ labels }: { labels: string[] }) {
  const navigate = useNavigate()

  return (
    <>
      {labels.map((label) => (
        <Chip
          key={label}
          as="button"
          size="sm"
          onClick={() => {
            void navigate({ to: '/tasks', search: tagFilterSearch(label) })
          }}
        >
          <span className="text-primary font-bold">#</span>
          {label}
        </Chip>
      ))}
    </>
  )
}

// --- Status Toggle ---

function TaskStatusToggle({
  taskId,
  taskNumber,
  status,
  statusReason,
}: {
  taskId: string
  taskNumber: number
  status: TaskDetail['status']
  statusReason: TaskDetail['statusReason']
}) {
  const updateStatus = useUpdateTaskStatus()

  const handleToggle = () => {
    const nextStatus = status === 'completed' ? 'todo' : 'completed'
    updateStatus.mutate({
      id: taskId,
      status: nextStatus,
      taskNumber,
      previousStatus: status,
    })
  }

  return (
    <Button
      type="button"
      variant="plain"
      aria-label={status === 'completed' ? 'Mark as todo' : 'Mark as completed'}
      onClick={handleToggle}
      // A 44px target that does not add to the height of the title row.
      className="-my-1.5 -mr-1.5 -ml-1.5 size-11 max-md:-my-2 max-md:-ml-3.5"
    >
      <StatusIcon
        status={status}
        statusReason={statusReason}
        ignoreAncestorSvgSizing
        large
      />
    </Button>
  )
}
