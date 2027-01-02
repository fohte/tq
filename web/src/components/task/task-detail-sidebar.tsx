import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectValue,
} from '@fohte/ui/select'
import { Fragment, useState } from 'react'

import { SidebarAddLine } from '#components/task/sidebar-add-line'
import { SidebarCustomField } from '#components/task/sidebar-custom-field'
import { SidebarDateField } from '#components/task/sidebar-date-field'
import { SidebarField } from '#components/task/sidebar-field'
import { SidebarParentField } from '#components/task/sidebar-parent-field'
import { SidebarPlanField } from '#components/task/sidebar-plan-field'
import { SidebarPriorityField } from '#components/task/sidebar-priority-field'
import { SidebarProjectField } from '#components/task/sidebar-project-field'
import { SidebarProjectFieldsError } from '#components/task/sidebar-project-fields-error'
import { SidebarRecurrenceField } from '#components/task/sidebar-recurrence-field'
import { SidebarRemindField } from '#components/task/sidebar-remind-field'
import type { SidebarRowProps } from '#components/task/sidebar-row-props'
import { SidebarTagsField } from '#components/task/sidebar-tags-field'
import { SidebarTimeBlocks } from '#components/task/sidebar-time-blocks'
import { StatusIcon } from '#components/task/status-icon'
import { useHandleStatusChange } from '#components/task/task-row-shared'
import { SidebarSelectTrigger } from '#components/ui/sidebar-select-trigger'
import { useAfterPress } from '#hooks/use-after-press'
import { useFieldSaves } from '#hooks/use-field-saves'
import { useProjectFields } from '#hooks/use-project-fields'
import { useStatusSaveFailed } from '#hooks/use-task-completion-mutations'
import type { TaskDetail } from '#hooks/use-tasks'
import { useUpdateTask } from '#hooks/use-tasks'
import { selectValueHandler } from '#lib/form-utils'

type RowKey =
  | 'status'
  | 'plan'
  | 'priority'
  | 'context'
  | 'start'
  | 'due'
  | 'remind'
  | 'project'
  | 'tags'
  | 'parent'
  | 'repeat'
  | `field:${string}`

export function TaskSidebar({
  task,
  defaultOpenField = null,
  defaultFailedFields,
}: {
  task: TaskDetail
  /** Lets a story open a field without a play function. */
  defaultOpenField?: RowKey | null | undefined
  /** Lets a story render failed saves without a play function. */
  defaultFailedFields?: RowKey[] | undefined
}) {
  const [openField, setOpenField] = useState(defaultOpenField)
  const saves = useFieldSaves(defaultFailedFields)
  const afterPress = useAfterPress()
  const statusFailed = useStatusSaveFailed(task.id)
  const projectFields = useProjectFields(task.projectId ?? '', {
    enabled: task.projectId != null,
  })
  const customFields = task.projectId == null ? [] : (projectFields.data ?? [])
  const optionIdOf = (fieldId: string) =>
    task.fieldValues.find((value) => value.fieldId === fieldId)?.optionId

  // The attributes that only show when they have a value, in the order the
  // add line offers them.
  const addable: Array<{ key: RowKey; label: string; present: boolean }> = [
    { key: 'start', label: 'start', present: task.startDate != null },
    { key: 'due', label: 'due', present: task.dueDate != null },
    { key: 'remind', label: 'remind', present: task.remindAt != null },
    { key: 'project', label: 'project', present: task.projectId != null },
    ...customFields.map((field) => ({
      key: `field:${field.id}` as const,
      label: field.name,
      present: optionIdOf(field.id) != null,
    })),
    { key: 'tags', label: 'tags', present: task.labels.length > 0 },
    { key: 'parent', label: 'parent', present: task.parentNumber != null },
    {
      key: 'repeat',
      label: 'repeat',
      // A task from a template always shows which template it repeats by.
      present: task.templateId != null || task.recurrenceRule != null,
    },
  ]
  const present = (key: RowKey) =>
    addable.find((field) => field.key === key)?.present ?? true
  const visible = (key: RowKey) =>
    present(key) || openField === key || saves.adding.has(key)

  // A failed add is reported by the add line, even while its row is still open.
  const failureOf = (key: RowKey, label: string) =>
    saves.failed.has(key) && present(key)
      ? `Could not change ${label}.`
      : undefined

  const save = (key: RowKey) => (saving: Promise<unknown>) => {
    saves.save(key, saving, !present(key))
  }

  const setOpen = (key: RowKey, open: boolean) => {
    if (open) {
      // A failed add was reported by the add line. Adding again starts clean.
      if (!present(key)) saves.clear(key)
      setOpenField(key)
      return
    }
    // Closing removes a still blank row, which moves what is below it.
    afterPress(() => {
      setOpenField((current) => (current === key ? null : current))
    })
  }

  const row = (key: RowKey, label: string = key): SidebarRowProps => ({
    open: openField === key,
    onOpenChange: (open) => {
      setOpen(key, open)
    },
    save: save(key),
    failure: failureOf(key, label),
  })

  return (
    <div className="flex flex-col">
      <SidebarStatusField
        taskId={task.id}
        taskNumber={task.number}
        status={task.status}
        statusReason={task.statusReason}
        defaultOpen={defaultOpenField === 'status'}
        failure={
          statusFailed || saves.failed.has('status')
            ? 'Could not change status.'
            : undefined
        }
      />
      <SidebarPlanField
        taskId={task.id}
        priority={task.priority}
        save={save('plan')}
        savePriority={save('priority')}
        failure={failureOf('plan', 'plan')}
      />
      {visible('start') && (
        <SidebarDateField
          taskId={task.id}
          field="startDate"
          value={task.startDate}
          {...row('start')}
        />
      )}
      {visible('due') && (
        <SidebarDateField
          taskId={task.id}
          field="dueDate"
          value={task.dueDate}
          {...row('due')}
        />
      )}
      {visible('repeat') && (
        <SidebarRecurrenceField
          taskId={task.id}
          dueDate={task.dueDate}
          recurrenceRule={task.recurrenceRule}
          templateId={task.templateId}
          {...row('repeat')}
        />
      )}
      {visible('remind') && (
        <SidebarRemindField
          taskId={task.id}
          remindAt={task.remindAt}
          {...row('remind')}
        />
      )}
      <SidebarPriorityField
        taskId={task.id}
        priority={task.priority}
        save={save('priority')}
        failure={failureOf('priority', 'priority')}
      />
      {visible('project') && (
        <SidebarProjectField
          taskId={task.id}
          projectId={task.projectId}
          {...row('project')}
        />
      )}
      {task.projectId != null && projectFields.isError && (
        <SidebarProjectFieldsError
          onRetry={() => {
            void projectFields.refetch()
          }}
        />
      )}
      {customFields.map((field) => {
        const key = `field:${field.id}` as const
        return (
          <Fragment key={field.id}>
            {visible(key) && (
              <SidebarCustomField
                taskId={task.id}
                field={field}
                optionId={optionIdOf(field.id)}
                {...row(key, field.name)}
              />
            )}
          </Fragment>
        )
      })}
      <SidebarContextField
        taskId={task.id}
        context={task.context}
        save={save('context')}
        failure={failureOf('context', 'context')}
      />
      {visible('tags') && (
        <SidebarTagsField
          taskId={task.id}
          context={task.context}
          labels={task.labels}
          {...row('tags')}
        />
      )}
      {visible('parent') && (
        <SidebarParentField
          taskId={task.id}
          parentNumber={task.parentNumber}
          parentTitle={task.parentTitle}
          {...row('parent')}
        />
      )}
      <SidebarTimeBlocks taskId={task.id} timeBlocks={task.timeBlocks} />
      <SidebarAddLine
        items={addable.filter((field) => !visible(field.key))}
        failures={addable
          .filter((field) => !field.present && saves.failed.has(field.key))
          .map((field) => `Could not set ${field.label}.`)}
        onAdd={(key) => {
          setOpen(key, true)
        }}
      />
    </div>
  )
}

function SidebarStatusField({
  taskId,
  taskNumber,
  status,
  statusReason,
  defaultOpen,
  failure,
}: {
  taskId: string
  taskNumber: number
  status: TaskDetail['status']
  statusReason: TaskDetail['statusReason']
  defaultOpen: boolean
  failure: string | undefined
}) {
  const { handleValueChange, duplicatePicker } = useHandleStatusChange(
    taskId,
    taskNumber,
    status,
    statusReason,
  )
  const value = status === 'completed' ? (statusReason ?? 'completed') : 'todo'

  return (
    <SidebarField label="status" failure={failure}>
      <Select
        value={value}
        onValueChange={selectValueHandler(handleValueChange, [
          'todo',
          'completed',
          'not_planned',
          'duplicate',
        ])}
        defaultOpen={defaultOpen}
      >
        <SidebarSelectTrigger>
          <SelectValue>
            {value === 'not_planned' ? 'not planned' : value}
          </SelectValue>
        </SidebarSelectTrigger>
        <SelectContent>
          <SelectItem value="todo">
            <StatusIcon status="todo" statusReason={null} />
            todo
          </SelectItem>
          <SelectSeparator />
          <SelectGroup>
            <SelectLabel>Close as</SelectLabel>
            <SelectItem value="completed">
              <StatusIcon status="completed" statusReason="completed" />
              completed
            </SelectItem>
            <SelectItem value="not_planned">
              <StatusIcon status="completed" statusReason="not_planned" />
              not planned
            </SelectItem>
            <SelectItem value="duplicate">
              <StatusIcon status="completed" statusReason="duplicate" />
              duplicate
            </SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
      {duplicatePicker}
    </SidebarField>
  )
}

function SidebarContextField({
  taskId,
  context,
  save,
  failure,
}: {
  taskId: string
  context: TaskDetail['context']
  save: (saving: Promise<unknown>) => void
  failure: string | undefined
}) {
  const updateTask = useUpdateTask()

  return (
    <SidebarField label="context" failure={failure}>
      <Select
        value={context}
        onValueChange={selectValueHandler(
          (value: TaskDetail['context']) => {
            save(
              updateTask.mutateAsync({
                id: taskId,
                input: { context: value },
              }),
            )
          },
          ['work', 'personal'],
        )}
      >
        <SidebarSelectTrigger>
          <SelectValue />
        </SidebarSelectTrigger>
        <SelectContent>
          <SelectItem value="work">work</SelectItem>
          <SelectItem value="personal">personal</SelectItem>
        </SelectContent>
      </Select>
    </SidebarField>
  )
}
