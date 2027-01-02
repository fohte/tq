import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { userEvent as browserUserEvent } from 'vitest/browser'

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
import {
  type TaskDetail,
  useCompleteTask,
  useUpdateTask,
  useUpdateTaskStatus,
} from '#hooks/use-tasks'
import { formatLocalDate } from '#lib/date-range'
import { partialMutation } from '#lib/test-utils'

vi.mock('#hooks/use-tasks', async (importOriginal) => {
  const original = await importOriginal<typeof import('#hooks/use-tasks')>()
  return {
    ...original,
    useUpdateTask: vi.fn(),
    useUpdateTaskStatus: vi.fn(),
    useCompleteTask: vi.fn(),
  }
})

type UpdateTaskResult = ReturnType<typeof useUpdateTask>

const mutateAsync = vi.fn<UpdateTaskResult['mutateAsync']>()

function isCallback(value: unknown): value is () => void {
  return typeof value === 'function'
}

/** A `mutate` that reports its failure to the caller at once. */
function failingMutate(_input: unknown, options?: object) {
  if (options != null && 'onError' in options && isCallback(options.onError)) {
    options.onError()
  }
}

beforeEach(() => {
  mutateAsync.mockReset()
  vi.mocked(useUpdateTask).mockReturnValue(
    partialMutation<UpdateTaskResult>({ mutateAsync }),
  )
  vi.mocked(useUpdateTaskStatus).mockReturnValue(
    partialMutation<ReturnType<typeof useUpdateTaskStatus>>({
      mutate: failingMutate,
    }),
  )
  vi.mocked(useCompleteTask).mockReturnValue(
    partialMutation<ReturnType<typeof useCompleteTask>>({
      mutate: failingMutate,
    }),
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

function layoutAndAlerts() {
  return { alerts: alerts(), ...layout() }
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

  // Real clicks, so a button that moves on mousedown misses its click.
  it.each(['due', 'repeat'])(
    'adds another row on the first click while an added %s row is blank',
    async (blank) => {
      await renderSidebar(emptyTask)

      await browserUserEvent.click(
        screen.getByRole('button', { name: `Set ${blank}` }),
      )
      await browserUserEvent.click(
        screen.getByRole('button', { name: 'Set start' }),
      )

      await waitFor(() => {
        expect(layout()).toEqual({
          rows: ['status', 'plan', 'start', 'priority', 'context'],
          addable: emptyLayout.addable.filter((name) => name !== 'start'),
        })
      })
    },
  )

  it('reports a failed addition under the add line and drops the row', async () => {
    mutateAsync.mockRejectedValue(new Error('offline'))
    const user = userEvent.setup()
    await renderSidebar(emptyTask)

    await user.click(screen.getByRole('button', { name: 'Set due' }))
    await pickDue(user, 'today')

    await waitFor(() => {
      expect(layoutAndAlerts()).toEqual({
        alerts: ['Could not set due.'],
        ...emptyLayout,
      })
    })
  })

  it('clears a failed addition when it is retried', async () => {
    mutateAsync.mockRejectedValue(new Error('offline'))
    const user = userEvent.setup()
    await renderSidebar(emptyTask)
    await user.click(screen.getByRole('button', { name: 'Set due' }))
    await pickDue(user, 'today')
    await screen.findByRole('alert')

    await user.click(screen.getByRole('button', { name: 'Set due' }))

    expect(alerts()).toEqual([])
  })

  it.each([
    ['todo', 'completed'],
    ['completed', 'todo'],
  ] as const)(
    'reports a failed change from %s to %s under the status row',
    async (from, to) => {
      const user = userEvent.setup()
      await renderSidebar({ ...emptyTask, status: from })

      await user.click(
        within(screen.getByRole('group', { name: 'status' })).getByRole(
          'combobox',
        ),
      )
      await user.click(await screen.findByRole('option', { name: to }))

      await waitFor(() => {
        expect(alerts()).toEqual(['Could not change status.'])
      })
    },
  )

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
