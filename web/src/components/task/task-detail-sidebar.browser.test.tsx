import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  makeProjectDetail,
  makeProjectField,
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
import { type TaskDetail, useUpdateTask } from '#hooks/use-tasks'
import { formatLocalDate } from '#lib/date-range'
import { partialMutation } from '#lib/test-utils'

vi.mock('#hooks/use-tasks', async (importOriginal) => {
  const original = await importOriginal<typeof import('#hooks/use-tasks')>()
  return {
    ...original,
    useUpdateTask: vi.fn(),
  }
})

type UpdateTaskResult = ReturnType<typeof useUpdateTask>

const mutateAsync = vi.fn<UpdateTaskResult['mutateAsync']>()

beforeEach(() => {
  mutateAsync.mockReset()
  vi.mocked(useUpdateTask).mockReturnValue(
    partialMutation<UpdateTaskResult>({ mutateAsync }),
  )
})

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
})

const project = makeProjectDetail()
const setField = makeProjectField({
  id: 'field-set',
  projectId: project.id,
  name: 'SetField',
})
const unsetField = makeProjectField({
  id: 'field-unset',
  projectId: project.id,
  name: 'UnsetField',
})

async function renderSidebar(
  task: TaskDetail,
  options: { project?: ProjectDetail; projectFields?: ProjectField[] } = {},
) {
  render(
    <TaskSidebarStoryProviders {...options}>
      <TaskSidebar task={task} />
    </TaskSidebarStoryProviders>,
  )
  await screen.findByRole('group', { name: 'status' })
}

function layout() {
  return {
    rows: screen
      .getAllByRole('group')
      .map((row) => row.getAttribute('aria-labelledby'))
      .flatMap((id) =>
        id == null ? [] : [document.getElementById(id)?.textContent],
      ),
    addable: screen
      .queryAllByRole('button', { name: /^Set / })
      .map((button) => button.textContent),
  }
}

function layoutAndSaves() {
  return { ...layout(), saves: mutateAsync.mock.calls }
}

function alerts() {
  return screen.queryAllByRole('alert').map((alert) => alert.textContent)
}

async function pickDue(
  user: ReturnType<typeof userEvent.setup>,
  candidate: string,
) {
  await user.click(
    within(screen.getByRole('listbox', { name: 'due' })).getByText(candidate),
  )
}

const emptyLayout = {
  rows: ['status', 'plan', 'priority', 'context'],
  addable: ['start', 'due', 'remind', 'project', 'tags', 'parent', 'repeat'],
}

describe('TaskSidebar', () => {
  it('offers every attribute without a value in the add line', async () => {
    await renderSidebar(emptyTask)

    expect(layout()).toEqual(emptyLayout)
  })

  it('orders the rows of the attributes that have a value', async () => {
    await renderSidebar(
      {
        ...emptyTask,
        startDate: '2026-03-25',
        dueDate: '2026-03-26',
        remindAt: '2026-03-25T09:00:00.000Z',
        recurrenceRule: {
          id: 'rule-daily',
          type: 'daily',
          interval: 1,
          daysOfWeek: null,
          dayOfMonth: null,
        },
        projectId: project.id,
        fieldValues: [
          makeTaskFieldValue({ fieldId: setField.id, optionId: 'option-a' }),
        ],
        labels: ['chore'],
        parentNumber: 5,
        parentTitle: 'Existing parent',
        timeBlocks: [makeTimeBlock()],
      },
      { project, projectFields: [setField, unsetField] },
    )

    expect(layout()).toEqual({
      rows: [
        'status',
        'plan',
        'start',
        'due',
        'repeat',
        'remind',
        'priority',
        'project',
        'SetField',
        'context',
        'tags',
        'parent',
        'time',
      ],
      addable: ['UnsetField'],
    })
  })

  it('saves the value chosen in a row added from the add line', async () => {
    mutateAsync.mockResolvedValue(emptyTask)
    const user = userEvent.setup()
    await renderSidebar(emptyTask)

    await user.click(screen.getByRole('button', { name: 'Set due' }))
    await pickDue(user, 'today')

    await waitFor(() => {
      expect(mutateAsync.mock.calls).toEqual([
        [{ id: emptyTask.id, input: { dueDate: formatLocalDate(new Date()) } }],
      ])
    })
  })

  it.each([
    ['Escape is pressed', '{Escape}'],
    ['"None" is chosen', '{ArrowUp}{Enter}'],
  ])('drops an added row when %s', async (_, keys) => {
    const user = userEvent.setup()
    await renderSidebar(emptyTask)

    await user.click(screen.getByRole('button', { name: 'Set due' }))
    await user.keyboard(keys)

    expect(layoutAndSaves()).toEqual({ ...emptyLayout, saves: [] })
  })

  it('reports a failed addition under the add line until it is retried', async () => {
    mutateAsync.mockRejectedValueOnce(new Error('offline'))
    mutateAsync.mockResolvedValue(emptyTask)
    const user = userEvent.setup()
    await renderSidebar(emptyTask)

    await user.click(screen.getByRole('button', { name: 'Set due' }))
    await pickDue(user, 'today')
    await waitFor(() => {
      expect(alerts()).toEqual(['Could not set due.'])
    })
    expect(layout()).toEqual(emptyLayout)

    await user.click(screen.getByRole('button', { name: 'Set due' }))

    expect(alerts()).toEqual([])
  })

  it('reports a failed change under its row', async () => {
    mutateAsync.mockRejectedValue(new Error('offline'))
    const user = userEvent.setup()
    await renderSidebar({ ...emptyTask, dueDate: '2026-03-26' })

    await user.click(
      within(screen.getByRole('group', { name: 'due' })).getByRole('button'),
    )
    await pickDue(user, 'tomorrow')

    await waitFor(() => {
      expect(
        within(screen.getByRole('group', { name: 'due' })).getByRole('alert')
          .textContent,
      ).toBe('Could not change due.')
    })
  })
})
