import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cdp, userEvent as browserUserEvent } from 'vitest/browser'

import { TaskCompletionFailurePanel } from '#components/layout/task-completion-failure-panel'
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
import { assertDefined, partialMutation } from '#lib/test-utils'

afterEach(() => {
  vi.restoreAllMocks()
})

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

function layoutAndAlerts() {
  return { alerts: alerts(), ...layout() }
}

function alerts() {
  return screen.queryAllByRole('alert').map((alert) => alert.textContent)
}

function centerOf(target: Element) {
  const rect = target.getBoundingClientRect()
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

/** A finger tap: the browser sends mousedown only after the finger lifts. */
async function tap(target: Element, at = centerOf(target)) {
  const frame = window.frameElement?.getBoundingClientRect()
  const scale = (frame?.width ?? window.innerWidth) / window.innerWidth
  const point = {
    x: (frame?.left ?? 0) + at.x * scale,
    y: (frame?.top ?? 0) + at.y * scale,
  }
  await cdp().send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [point],
  })
  await cdp().send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  })
}

function rowNames() {
  return layout().rows
}

function focusedAndRows() {
  return {
    focused: document.activeElement?.getAttribute('aria-label'),
    rows: rowNames(),
  }
}

function savedInputs() {
  return mutateAsync.mock.calls.map(([variables]) => variables.input)
}

/** Each alert with the label of the row it is in; the add line has none. */
function alertsByRow() {
  return screen.queryAllByRole('alert').map((alert) => {
    const labelId = alert
      .closest('[role="group"]')
      ?.getAttribute('aria-labelledby')
    return [
      labelId == null
        ? undefined
        : document.getElementById(labelId)?.textContent,
      alert.textContent,
    ]
  })
}

function tagPressOutcome(link: Element, overlapped: boolean) {
  return {
    overlapped,
    current: link.getAttribute('aria-current'),
    editing: screen.queryByRole('textbox', { name: 'Tag name' }) != null,
  }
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

  // Safari reports the key that ends an IME composition as 229.
  it.each(['Enter', 'Escape'])(
    'leaves a date input as it is on the %s that ends an IME composition',
    async (key) => {
      const user = userEvent.setup()
      await renderSidebar(emptyTask)
      await user.click(screen.getByRole('button', { name: 'Set due' }))
      // "None" closes the row at once when Enter gets through.
      await user.keyboard('{ArrowUp}')

      fireEvent.keyDown(screen.getByRole('textbox', { name: 'Due date' }), {
        key,
        keyCode: 229,
      })

      expect(layoutAndSaves()).toEqual({
        rows: ['status', 'plan', 'due', 'priority', 'context'],
        addable: emptyLayout.addable.filter((name) => name !== 'due'),
        saves: [],
      })
    },
  )

  it('opens the tag list where the pencil button overlaps a tag', async () => {
    // Long enough to wrap, so the link reaches the end of the line.
    const tag = 'long'.repeat(100)
    await renderSidebar({ ...emptyTask, labels: [tag] })
    const link = screen.getByRole('link', { name: `# ${tag}` })
    const pencil = screen.getByRole('button', { name: 'Edit tags' })
    // A point of the link inside the box of the pencil button.
    const at = {
      x: pencil.getBoundingClientRect().left + 2,
      y: centerOf(pencil).y,
    }
    const box = link.getBoundingClientRect()
    const overlapped = at.x < box.right && at.y > box.top && at.y < box.bottom

    await tap(link, at)

    await waitFor(() => {
      expect(tagPressOutcome(link, overlapped)).toEqual({
        overlapped: true,
        current: 'page',
        editing: false,
      })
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

  // Real pointer input, so a row closing mid-press moves the target away.
  describe.each([
    ['a mouse click', (target: Element) => browserUserEvent.click(target)],
    ['a touch tap', tap],
  ])('with %s while an added row is blank', (_, press) => {
    const task = { ...emptyTask, parentNumber: 5, parentTitle: 'Old parent' }

    it.each([
      ['start', 'due'],
      ['repeat', 'start'],
      ['project', 'start'],
      ['tags', 'start'],
    ])('swaps the blank %s row for the %s row', async (blank, next) => {
      await renderSidebar(task)
      await press(screen.getByRole('button', { name: `Set ${blank}` }))

      await press(screen.getByRole('button', { name: `Set ${next}` }))

      await waitFor(() => {
        expect(rowNames()).toEqual([
          'status',
          'plan',
          next,
          'priority',
          'context',
          'parent',
        ])
      })
    })

    // Dropping the typed text on blur would grow the candidates over the
    // target before the click.
    it.each([
      ['start', 'textbox', 'Start date', '12/4'],
      ['tags', 'textbox', 'Tag name', 'zzz'],
    ])(
      'presses the add line below a %s row with typed text',
      async (blank, role, input, text) => {
        await renderSidebar(emptyTask)
        await press(screen.getByRole('button', { name: `Set ${blank}` }))
        await userEvent.type(screen.getByRole(role, { name: input }), text)

        await press(screen.getByRole('button', { name: 'Set repeat' }))

        await waitFor(() => {
          expect(rowNames()).toEqual([
            'status',
            'plan',
            'repeat',
            'priority',
            'context',
          ])
        })
      },
    )

    it('drops a blank custom field row', async () => {
      await renderSidebar(
        { ...task, projectId: project.id },
        { project, projectFields: [unsetField] },
      )
      await press(screen.getByRole('button', { name: 'Set UnsetField' }))

      await press(screen.getByRole('button', { name: 'Set start' }))

      await waitFor(() => {
        expect(rowNames()).toEqual([
          'status',
          'plan',
          'start',
          'priority',
          'project',
          'context',
          'parent',
        ])
      })
    })

    it('opens the value below the blank tags row', async () => {
      await renderSidebar(task)
      await press(screen.getByRole('button', { name: 'Set tags' }))

      await press(
        within(screen.getByRole('group', { name: 'parent' })).getByRole(
          'button',
        ),
      )

      await waitFor(() => {
        expect(focusedAndRows()).toEqual({
          focused: 'Parent task',
          rows: ['status', 'plan', 'priority', 'context', 'parent'],
        })
      })
    })
  })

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

  describe('a failed status change', () => {
    const statusAlerts = () =>
      within(screen.getByRole('group', { name: 'status' }))
        .queryAllByRole('alert')
        .map((alert) => alert.textContent)

    const respond = (status: number) => () =>
      Promise.resolve(Response.json(emptyTask, { status }))

    async function failStatusChange(
      from: 'todo' | 'completed',
      to: string,
      failure = respond(500),
    ) {
      const fetch = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation((_, init) =>
          init?.method === 'GET' ? respond(200)() : failure(),
        )
      const user = userEvent.setup()
      render(
        <TaskSidebarStoryProviders>
          <TaskSidebar task={{ ...emptyTask, status: from }} />
          <TaskCompletionFailurePanel />
        </TaskSidebarStoryProviders>,
      )
      await user.click(
        within(await screen.findByRole('group', { name: 'status' })).getByRole(
          'combobox',
        ),
      )
      await user.click(await screen.findByRole('option', { name: to }))
      await waitFor(() => {
        expect(statusAlerts()).toEqual(['Could not change status.'])
      })
      return { fetch, user }
    }

    it.each([
      ['todo', 'completed'],
      ['completed', 'todo'],
    ] as const)('from %s to %s is reported under the row', async (from, to) => {
      await failStatusChange(from, to)

      expect(statusAlerts()).toEqual(['Could not change status.'])
    })

    it('is reported only by the task it belongs to', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(respond(500))
      const user = userEvent.setup()
      render(
        <TaskSidebarStoryProviders>
          <TaskSidebar task={emptyTask} />
          <TaskSidebar task={{ ...emptyTask, id: 'another-task' }} />
        </TaskSidebarStoryProviders>,
      )
      const [status] = await screen.findAllByRole('group', { name: 'status' })
      await user.click(
        within(assertDefined(status, 'two sidebars')).getByRole('combobox'),
      )
      await user.click(await screen.findByRole('option', { name: 'completed' }))

      await waitFor(() => {
        expect(alertsByRow()).toEqual([['status', 'Could not change status.']])
      })
    })

    it('is cleared once the completion panel saves the status', async () => {
      const blocked = {
        blockedByNumbers: [2],
        blockedByGithubRefs: [],
        blockedByWaits: [],
      }
      const { fetch, user } = await failStatusChange('todo', 'completed', () =>
        Promise.resolve(Response.json(blocked, { status: 409 })),
      )
      fetch.mockImplementation(respond(200))

      // The blocker is gone from the refetched task, which enables the button.
      await user.click(await screen.findByRole('button', { name: 'Complete' }))

      await waitFor(() => {
        expect(statusAlerts()).toEqual([])
      })
    })
  })

  it('saves the context chosen in its row', async () => {
    mutateAsync.mockResolvedValue(emptyTask)
    const user = userEvent.setup()
    await renderSidebar(emptyTask)

    await user.click(
      within(screen.getByRole('group', { name: 'context' })).getByRole(
        'combobox',
      ),
    )
    await user.click(await screen.findByRole('option', { name: 'work' }))

    expect(mutateAsync.mock.calls).toEqual([
      [{ id: emptyTask.id, input: { context: 'work' } }],
    ])
  })

  it.each([
    ['changes', '{Enter}', () => formatLocalDate(new Date())],
    ['clears', '{ArrowUp}{Enter}', () => null],
  ])('%s the start date from its row', async (_, keys, startDate) => {
    mutateAsync.mockResolvedValue(emptyTask)
    const user = userEvent.setup()
    await renderSidebar({ ...emptyTask, startDate: '2026-03-25' })

    await user.click(
      within(screen.getByRole('group', { name: 'start' })).getByRole('button'),
    )
    await user.keyboard(keys)

    expect(savedInputs()).toEqual([{ startDate: startDate() }])
  })

  it('ignores the failure of a save that a later save replaced', async () => {
    let failFirst: (error: Error) => void = () => {}
    mutateAsync
      .mockReturnValueOnce(
        new Promise((_, reject) => {
          failFirst = reject
        }),
      )
      .mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    await renderSidebar(emptyTask)
    await user.click(screen.getByRole('button', { name: 'Set due' }))
    await pickDue(user, 'today')
    await user.click(
      within(screen.getByRole('group', { name: 'due' })).getByRole('button'),
    )
    await pickDue(user, 'tomorrow')

    await act(async () => {
      failFirst(new Error('offline'))
      await Promise.resolve()
    })

    expect(layoutAndAlerts()).toEqual({
      alerts: [],
      rows: ['status', 'plan', 'due', 'priority', 'context'],
      addable: emptyLayout.addable.filter((name) => name !== 'due'),
    })
  })

  it('reports a failed first tag under the add line while the row is open', async () => {
    mutateAsync.mockRejectedValue(new Error('offline'))
    const user = userEvent.setup()
    await renderSidebar(emptyTask)

    await user.click(screen.getByRole('button', { name: 'Set tags' }))
    await user.keyboard('chore{Enter}')

    await waitFor(() => {
      expect(alertsByRow()).toEqual([[undefined, 'Could not set tags.']])
    })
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
