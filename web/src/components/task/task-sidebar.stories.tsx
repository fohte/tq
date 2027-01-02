import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'

import {
  makeProjectDetail,
  makeProjectField,
  makeProjectFieldOption,
} from '#components/project/project-test-fixtures'
import { TaskSidebar } from '#components/task/task-detail-sidebar'
import {
  makeTaskDetail,
  makeTaskFieldValue,
} from '#components/task/task-row-test-fixtures'
import { TaskSidebarStoryProviders } from '#components/task/task-sidebar-story-test-fixtures'
import { makeTimeBlock } from '#components/task/time-block-test-fixtures'
import type { ProjectField } from '#hooks/use-project-fields'
import type { ProjectDetail } from '#hooks/use-projects'
import type { TaskDetail } from '#hooks/use-tasks'
import { formatLocalDate } from '#lib/date-range'

// Dates follow the current date, so the rows never gain a year and the
// reminder keeps reading "tomorrow".
const year = String(new Date().getFullYear())
const tomorrow = new Date()
tomorrow.setDate(tomorrow.getDate() + 1)
const remindAt = new Date(`${formatLocalDate(tomorrow)}T09:00:00`).toISOString()
const localTime = (value: string) =>
  new Date(`${year}-${value}:00`).toISOString()

const sampleProject: ProjectDetail = makeProjectDetail({
  id: 'aaaa0000-0000-0000-0000-000000000000',
})

const stageOption = makeProjectFieldOption({
  id: 'option-design',
  name: 'design',
})
const stageField = makeProjectField({
  id: 'field-stage',
  projectId: sampleProject.id,
  name: 'Stage',
  options: [stageOption],
})
const slotOption = makeProjectFieldOption({
  id: 'option-slot',
  name: '12/1',
})
const slotField = makeProjectField({
  id: 'field-slot',
  projectId: sampleProject.id,
  name: 'Release slot',
  options: [slotOption],
})
const stageValue = makeTaskFieldValue({
  fieldId: stageField.id,
  fieldName: stageField.name,
  optionId: stageOption.id,
  optionName: stageOption.name,
})
const slotValue = makeTaskFieldValue({
  fieldId: slotField.id,
  fieldName: slotField.name,
  optionId: slotOption.id,
  optionName: slotOption.name,
})

const weeklyRule: NonNullable<TaskDetail['recurrenceRule']> = {
  id: 'rule-weekly',
  type: 'weekly',
  interval: 1,
  daysOfWeek: [1, 3],
  dayOfMonth: null,
}
const monthlyRule: NonNullable<TaskDetail['recurrenceRule']> = {
  id: 'rule-monthly',
  type: 'monthly',
  interval: 1,
  daysOfWeek: null,
  dayOfMonth: 15,
}

const emptyTask = makeTaskDetail({
  startDate: null,
  dueDate: null,
  remindAt: null,
  projectId: null,
  fieldValues: [],
  labels: [],
  parentId: null,
  parentNumber: null,
  parentTitle: null,
  recurrenceRule: null,
  templateId: null,
  timeBlocks: [],
  context: 'personal',
})

const fullTask: TaskDetail = {
  ...emptyTask,
  priority: 1,
  startDate: `${year}-11-27`,
  dueDate: `${year}-11-28`,
  remindAt,
  projectId: sampleProject.id,
  fieldValues: [stageValue, slotValue],
  labels: ['backend', 'auth'],
  parentNumber: 112,
  parentTitle: 'Rework sign-in',
  timeBlocks: [
    makeTimeBlock({
      id: 'block-1',
      taskId: emptyTask.id,
      startTime: localTime('11-25T09:00'),
      endTime: localTime('11-25T10:30'),
      isAutoScheduled: true,
    }),
    makeTimeBlock({
      id: 'block-2',
      taskId: emptyTask.id,
      startTime: localTime('11-26T14:00'),
      endTime: localTime('11-26T14:45'),
      isAutoScheduled: false,
    }),
  ],
}

function SidebarStory({
  task,
  project,
  projectFields,
  defaultOpenField,
  defaultFailedFields,
}: {
  task: TaskDetail
  project?: ProjectDetail | undefined
  projectFields?: ProjectField[] | undefined
  defaultOpenField?: ComponentProps<typeof TaskSidebar>['defaultOpenField']
  defaultFailedFields?: ComponentProps<
    typeof TaskSidebar
  >['defaultFailedFields']
}) {
  return (
    <TaskSidebarStoryProviders project={project} projectFields={projectFields}>
      <TaskSidebar
        task={task}
        defaultOpenField={defaultOpenField}
        defaultFailedFields={defaultFailedFields}
      />
    </TaskSidebarStoryProviders>
  )
}

const meta = {
  title: 'Task/TaskDetail/Sidebar',
  component: SidebarStory,
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof SidebarStory>

export default meta
type Story = StoryObj<typeof meta>

const withProject = {
  project: sampleProject,
  projectFields: [stageField, slotField],
}

export const Sidebar: Story = {
  name: 'every attribute with a value has its own row',
  args: { task: fullTask, ...withProject },
}

export const SidebarMinimal: Story = {
  name: 'a task with nothing set offers the rest in the add line',
  args: { task: emptyTask },
}

export const Repeating: Story = {
  name: 'the repeat row sits under the due row',
  args: {
    task: {
      ...emptyTask,
      dueDate: `${year}-11-28`,
      recurrenceRule: weeklyRule,
    },
  },
}

export const FromTemplate: Story = {
  name: 'a task from a template links to it from the repeat row',
  args: {
    task: {
      ...emptyTask,
      templateId: 'template-1',
      recurrenceRule: weeklyRule,
    },
  },
}

export const RepeatOpen: Story = {
  name: 'the repeat settings are open for a weekly task',
  args: {
    task: {
      ...emptyTask,
      dueDate: `${year}-11-28`,
      recurrenceRule: weeklyRule,
    },
    defaultOpenField: 'repeat',
  },
}

export const RepeatMonthlyOpen: Story = {
  name: 'the repeat settings are open for a monthly task',
  args: {
    task: {
      ...emptyTask,
      dueDate: `${year}-11-15`,
      recurrenceRule: monthlyRule,
    },
    defaultOpenField: 'repeat',
  },
}

export const AddStart: Story = {
  name: 'adding a start date opens its row with the candidates',
  args: { task: emptyTask, defaultOpenField: 'start' },
}

export const AddRepeat: Story = {
  name: 'adding a repeat opens its settings with no type',
  args: { task: emptyTask, defaultOpenField: 'repeat' },
}

export const AddRemind: Story = {
  name: 'adding a reminder opens its row with the presets',
  args: { task: emptyTask, defaultOpenField: 'remind' },
}

export const AddProject: Story = {
  name: 'adding a project opens the project list',
  args: {
    task: emptyTask,
    project: sampleProject,
    defaultOpenField: 'project',
  },
}

export const AddTags: Story = {
  name: 'adding tags opens the tag input',
  args: { task: emptyTask, defaultOpenField: 'tags' },
}

export const AddParent: Story = {
  name: 'adding a parent opens the task search',
  args: { task: emptyTask, defaultOpenField: 'parent' },
}

export const AddCustomField: Story = {
  name: 'adding a project field opens its options between project and tags',
  args: {
    task: { ...fullTask, fieldValues: [stageValue] },
    ...withProject,
    defaultOpenField: `field:${slotField.id}`,
  },
}

export const SaveFailed: Story = {
  name: 'a failed change is reported under its row',
  args: {
    task: {
      ...emptyTask,
      startDate: `${year}-11-27`,
      dueDate: `${year}-11-28`,
      remindAt,
    },
    defaultFailedFields: ['due'],
  },
}

export const AddFailed: Story = {
  name: 'a failed addition is reported under the add line',
  args: { task: emptyTask, defaultFailedFields: ['start'] },
}

// These three stories render the status select already open to exercise the
// "Close as" group (completed / not planned / duplicate), which the closed
// trigger alone never renders.
export const SidebarCompletedOpen: Story = {
  name: 'the status menu is open for a completed task',
  args: {
    task: { ...emptyTask, status: 'completed', statusReason: 'completed' },
    defaultOpenField: 'status',
  },
}

export const SidebarNotPlannedOpen: Story = {
  name: 'the status menu is open for a task marked not planned',
  args: {
    task: { ...emptyTask, status: 'completed', statusReason: 'not_planned' },
    defaultOpenField: 'status',
  },
}

export const SidebarDuplicateOpen: Story = {
  name: 'the status menu is open for a duplicate task',
  args: {
    task: { ...emptyTask, status: 'completed', statusReason: 'duplicate' },
    defaultOpenField: 'status',
  },
}
