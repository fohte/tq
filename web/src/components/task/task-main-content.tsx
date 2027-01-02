import { Button } from '@fohte/ui/button'
import { Chip } from '@fohte/ui/chip'
import { FieldTrigger } from '@fohte/ui/field-trigger'
import { Input } from '@fohte/ui/input'
import { useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useId, useRef, useState } from 'react'

import { AuthorLabel } from '#components/task/author-label'
import { GithubLinksChipGroup } from '#components/task/github-links-chip-group'
import { ProjectChip } from '#components/task/project-chip'
import { StatusIcon } from '#components/task/status-icon'
import { TaskActivity } from '#components/task/task-activity'
import { TaskBlockingSection } from '#components/task/task-blocking-section'
import { TaskChecklistSection } from '#components/task/task-checklist-section'
import { TaskDetailDates } from '#components/task/task-detail-dates'
import { TaskDetailHeader } from '#components/task/task-detail-header'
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
import { EditableMarkdownDescription } from '#components/ui/editable-markdown-description'
import type { AgentSession } from '#hooks/use-agent-sessions'
import { useDebouncedSave } from '#hooks/use-debounced-save'
import { useScrolledOut } from '#hooks/use-scrolled-out'
import type { TaskPage } from '#hooks/use-task-pages'
import type { Task, TaskDetail } from '#hooks/use-tasks'
import { useUpdateTask, useUpdateTaskStatus } from '#hooks/use-tasks'
import {
  getTaskDetailTabCounts,
  type TaskDetailTab,
} from '#lib/task-detail-tabs'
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
}: {
  task: TaskDetail
  tab: TaskDetailTab
  onTabChange: (tab: TaskDetailTab) => void
  pages?: TaskPage[]
  subtasks?: Task[]
  sessions?: AgentSession[]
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

  const handleTabChange = (next: TaskDetailTab) => {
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
      <div className="flex flex-col pb-8 md:mt-5 md:grid md:grid-task-detail md:pb-6 @min-[920px]:grid-task-detail-columns @min-[920px]:justify-between @min-[920px]:gap-x-10">
        <TaskDetailHeader
          task={task}
          titleScrolledOut={titleScrolledOut}
          className="@min-[920px]:col-start-1"
        />

        {/* Status + Title */}
        <div
          ref={titleRef}
          className="mt-3 mb-4 flex items-start gap-1.5 max-md:m-0 max-md:px-4 max-md:pt-3 max-md:pb-3 @min-[920px]:col-start-1"
        >
          <TaskStatusToggle
            taskId={task.id}
            taskNumber={task.number}
            status={task.status}
            statusReason={task.statusReason}
          />
          <EditableTitle
            taskId={task.id}
            defaultValue={task.title}
            author={task.titleAuthor}
          />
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

          <TaskDescription
            taskId={task.id}
            defaultValue={task.description}
            author={task.descriptionAuthor}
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
      onClick={handleToggle}
      // Pulled out so the title text lines up with the body below it.
      className="mt-1 -ml-0.5 shrink-0"
    >
      <StatusIcon
        status={status}
        statusReason={statusReason}
        ignoreAncestorSvgSizing
      />
    </Button>
  )
}

// --- Editable Title ---

function EditableTitle({
  taskId,
  defaultValue,
  author,
}: {
  taskId: string
  defaultValue: string
  author?: TaskDetail['titleAuthor']
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [value, setValue] = useState(defaultValue)
  const updateTask = useUpdateTask()
  const savingRef = useRef(false)

  useEffect(() => {
    if (!isEditing) setValue(defaultValue)
  }, [defaultValue, isEditing])

  const save = useCallback(() => {
    if (savingRef.current) {
      savingRef.current = false
      return
    }
    const trimmed = value.trim()
    if (trimmed && trimmed !== defaultValue) {
      updateTask.mutate({ id: taskId, input: { title: trimmed } })
    } else {
      setValue(defaultValue)
    }
    setIsEditing(false)
  }, [value, defaultValue, taskId, updateTask])

  return (
    <>
      {isEditing ? (
        <Input
          type="text"
          variant="ghost"
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
          }}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              savingRef.current = true
              setValue(defaultValue)
              setIsEditing(false)
            }
          }}
          autoFocus
          className="flex-1"
        />
      ) : (
        <div className="min-w-0 flex-1 text-2xl font-bold text-foreground">
          <FieldTrigger
            onClick={() => {
              setIsEditing(true)
            }}
            className="w-full min-w-0 whitespace-normal cursor-text"
          >
            {value}
          </FieldTrigger>
        </div>
      )}
      <span className="mt-2 shrink-0">
        <AuthorLabel author={author} />
      </span>
    </>
  )
}

// --- Description ---

function TaskDescription({
  taskId,
  defaultValue,
  author,
}: {
  taskId: string
  defaultValue: string | null
  author?: TaskDetail['descriptionAuthor']
}) {
  const updateTask = useUpdateTask()
  const { onChange, flush } = useDebouncedSave((markdown) => {
    const desc = markdown.trim() || null
    updateTask.mutate({ id: taskId, input: { description: desc } })
  })

  return (
    <EditableMarkdownDescription
      variant="task"
      defaultValue={defaultValue}
      header={<AuthorLabel author={author} />}
      placeholder="Add description..."
      editButtonLabel="Edit task description"
      onChange={onChange}
      onExitEditMode={flush}
    />
  )
}
