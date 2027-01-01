import { Button } from '@fohte/ui/button'
import { Chip } from '@fohte/ui/chip'
import { FieldTrigger } from '@fohte/ui/field-trigger'
import { Input } from '@fohte/ui/input'
import { Link, useNavigate } from '@tanstack/react-router'
import { Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { AuthorLabel } from '#components/task/author-label'
import { DeleteTaskDialog } from '#components/task/delete-task-dialog'
import { GithubLinksChipGroup } from '#components/task/github-links-chip-group'
import { ProjectChip } from '#components/task/project-chip'
import { StatusIcon } from '#components/task/status-icon'
import { TaskActivity } from '#components/task/task-activity'
import { TaskChecklistSection } from '#components/task/task-checklist-section'
import { TaskDependenciesSection } from '#components/task/task-dependencies-section'
import { TaskDuplicateOfSection } from '#components/task/task-duplicate-of-section'
import { TaskGithubLinksSection } from '#components/task/task-github-links-section'
import { TaskLinkedTasksSection } from '#components/task/task-linked-tasks-section'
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
import { ActionsMenu } from '#components/ui/actions-menu'
import { EditableMarkdownDescription } from '#components/ui/editable-markdown-description'
import type { AgentSession } from '#hooks/use-agent-sessions'
import { useDebouncedSave } from '#hooks/use-debounced-save'
import type { TaskPage } from '#hooks/use-task-pages'
import type { Task, TaskDetail } from '#hooks/use-tasks'
import { useUpdateTask, useUpdateTaskStatus } from '#hooks/use-tasks'
import { formatRelativeTime } from '#lib/format'
import { tagFilterSearch } from '#lib/tasks-query'

// --- Main Content ---

export function TaskMainContent({
  task,
  pages,
  subtasks,
  sessions,
}: {
  task: TaskDetail
  pages?: TaskPage[]
  subtasks?: Task[]
  sessions?: AgentSession[]
}) {
  const inheritedSubtaskAttributes: InheritedTaskAttributes = {
    context: task.context,
    projectId: task.projectId,
    labels: task.labels,
  }

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      {/* Breadcrumb */}
      <TaskBreadcrumb task={task} />

      {/* Status + Title */}
      <div className="flex items-start gap-3">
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

      {/* Tag / Context / GitHub chips */}
      <div className="flex flex-wrap gap-2">
        {task.labels.length > 0 && <TaskTagChips labels={task.labels} />}
        <Chip>{task.context}</Chip>
        {/* The chip expects oldest-first links; the detail API returns newest first. */}
        <GithubLinksChipGroup links={task.githubLinks.toReversed()} />
        {task.projectId != null && <ProjectChip projectId={task.projectId} />}
      </div>

      {/* Description */}
      <TaskDescription
        taskId={task.id}
        defaultValue={task.description}
        author={task.descriptionAuthor}
      />

      <TaskChecklistSection
        taskId={task.id}
        githubLinks={task.githubLinks}
        subtasks={subtasks}
      />

      {/* Pages */}
      {pages ? (
        <TaskPagesList taskId={task.id} pages={pages} />
      ) : (
        <TaskPagesSection taskId={task.id} />
      )}

      {/* Subtasks */}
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

      {/* GitHub Links */}
      <TaskGithubLinksSection taskId={task.id} githubLinks={task.githubLinks} />

      {/* Duplicate of */}
      <TaskDuplicateOfSection duplicateOfTask={task.duplicateOfTask} />

      {/* Dependencies */}
      <TaskDependenciesSection
        taskId={task.id}
        blockedBy={task.blockedBy}
        blocking={task.blocking}
        githubBlockers={task.githubBlockers}
        githubSubjects={task.githubLinks}
        waits={task.waits ?? []}
      />

      {/* Linked Tasks */}
      <TaskLinkedTasksSection
        outgoing={task.links.outgoing}
        incoming={task.links.incoming}
      />

      {/* Sessions */}
      {sessions ? (
        <TaskSessionsList sessions={sessions} />
      ) : (
        <TaskSessionsSection taskId={task.id} />
      )}

      {/* Activity */}
      <div className="border-t border-border pt-4">
        <TaskActivity taskId={task.id} />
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

// --- Breadcrumb ---

function TaskBreadcrumb({ task }: { task: TaskDetail }) {
  const navigate = useNavigate()
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)

  return (
    <nav className="flex items-center gap-2 font-mono text-2xs text-muted-foreground">
      <Link to="/tasks" className="hover:text-foreground">
        tasks
      </Link>
      <span className="text-muted-foreground-ghost">/</span>
      <span className="text-foreground">#{task.number}</span>
      <span className="ml-auto text-muted-foreground-faint">
        opened {task.createdAt.slice(0, 10)} · updated{' '}
        {formatRelativeTime(task.updatedAt)}
      </span>
      <ActionsMenu
        aria-label="Task actions"
        items={[
          {
            icon: <Trash2 className="h-4 w-4" />,
            label: 'delete…',
            onClick: () => {
              setDeleteDialogOpen(true)
            },
            destructive: true,
          },
        ]}
      />
      <DeleteTaskDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        taskId={task.id}
        taskNumber={task.number}
        taskTitle={task.title}
        taskHasParent={task.parentId != null}
        onDeleted={() => {
          void navigate({ to: '/tasks' })
        }}
      />
    </nav>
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
      className="mt-1 shrink-0"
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
