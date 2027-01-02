import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  CHECKLIST_ITEM_TASK_NUMBER,
  CHECKLIST_ITEM_TASK_TITLE,
  seedChecklistItemMarkdownReferences,
} from '#components/task/checklist-item-markdown-test-fixtures'
import { makeGithubLink } from '#components/task/github-link-test-fixtures'
import {
  makeTaskChecklist,
  makeTaskChecklistItem,
} from '#components/task/task-checklist-test-fixtures'
import {
  makeTask,
  makeTaskDetail,
} from '#components/task/task-row-test-fixtures'
import { TaskStepsSection } from '#components/task/task-steps-section'
import { makeTaskWaitSummary } from '#components/task/task-wait-test-fixtures'
import { useSearchTasks } from '#hooks/use-search'
import type { TaskChecklist } from '#hooks/use-task-checklists'
import type { Task } from '#hooks/use-tasks'
import { focusDescriptionEditor, partialMutation } from '#lib/test-utils'
import { StoryRouter } from '#storybook-config/story-router'

const mocks = vi.hoisted(() => ({
  getTasks: vi.fn(),
  previewTasks: vi.fn(),
  setParent: vi.fn(),
  getChecklists: vi.fn(),
  postChecklist: vi.fn(),
  patchChecklist: vi.fn(),
  deleteChecklist: vi.fn(),
  postItem: vi.fn(),
  patchItem: vi.fn(),
  deleteItem: vi.fn(),
  moveItem: vi.fn(),
  check: vi.fn(),
  uncheck: vi.fn(),
  promote: vi.fn(),
}))

vi.mock('#lib/api', () => ({
  api: {
    api: {
      tasks: {
        $get: mocks.getTasks,
        preview: { $get: mocks.previewTasks },
        ':id': { parent: { $patch: mocks.setParent } },
        ':taskId': {
          checklists: {
            $get: mocks.getChecklists,
            $post: mocks.postChecklist,
          },
        },
      },
      checklists: {
        ':checklistId': {
          $patch: mocks.patchChecklist,
          $delete: mocks.deleteChecklist,
          items: { $post: mocks.postItem },
        },
      },
      'checklist-items': {
        ':itemId': {
          $patch: mocks.patchItem,
          $delete: mocks.deleteItem,
          move: { $patch: mocks.moveItem },
          check: { $post: mocks.check },
          uncheck: { $post: mocks.uncheck },
          promote: { $post: mocks.promote },
        },
      },
    },
  },
}))

vi.mock('#hooks/use-search', async (importOriginal) => {
  const original = await importOriginal<typeof import('#hooks/use-search')>()
  return { ...original, useSearchTasks: vi.fn() }
})

const task = makeTaskDetail({ githubLinks: [] })
const listId = '20000000-0000-4000-8000-000000000001'
const firstId = '30000000-0000-4000-8000-000000000001'
const secondId = '30000000-0000-4000-8000-000000000002'

const first = makeTaskChecklistItem({ id: firstId, content: 'Book a room' })
const second = makeTaskChecklistItem({ id: secondId, content: 'Send invites' })

function checklist(overrides: Partial<TaskChecklist> = {}) {
  return makeTaskChecklist({ id: listId, items: [first, second], ...overrides })
}

const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
const failure = () => json({ error: 'Unavailable' }, 500)

let checklists: TaskChecklist[]

beforeEach(() => {
  checklists = [checklist()]
  for (const mock of Object.values(mocks)) {
    mock.mockReset().mockImplementation(() => json({}))
  }
  mocks.getTasks.mockImplementation(() => json([]))
  mocks.previewTasks.mockImplementation(() => json([]))
  mocks.getChecklists.mockImplementation(() => json(checklists))
  vi.mocked(useSearchTasks).mockReturnValue(
    partialMutation<ReturnType<typeof useSearchTasks>>({
      data: [makeTask({ id: 'task-9', number: 9, title: 'Order snacks' })],
      isFetching: false,
    }),
  )
})

function renderSteps({
  subtasks = [],
  githubLinks = [],
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
}: {
  subtasks?: Task[] | null
  githubLinks?: ReturnType<typeof makeGithubLink>[]
  queryClient?: QueryClient
} = {}) {
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={queryClient}>
      <StoryRouter
        component={() => (
          <>
            <TaskStepsSection
              task={{ ...task, githubLinks }}
              subtasks={subtasks ?? undefined}
            />
            <button type="button">elsewhere</button>
          </>
        )}
        paths={['/tasks/$taskId']}
      />
    </QueryClientProvider>,
  )
  return user
}

const row = (name: string) => screen.findByRole('group', { name })

async function chooseAction(
  user: ReturnType<typeof userEvent.setup>,
  menu: string,
  action: string,
) {
  await user.click(await screen.findByRole('button', { name: menu }))
  await user.click(await screen.findByRole('menuitem', { name: action }))
}

const alerts = () =>
  screen.queryAllByRole('alert').map((alert) => alert.textContent)
const textboxes = () =>
  screen
    .queryAllByRole('textbox')
    .map((box) => (box instanceof HTMLInputElement ? box.value : ''))

describe('TaskStepsSection loading', () => {
  it('shows one failure for the list and reads the failed part again', async () => {
    mocks.getChecklists.mockImplementationOnce(failure)
    const user = renderSteps()

    const alert = await screen.findByRole('alert')
    const message = alert.textContent
    const addRow =
      screen.queryByRole('button', { name: 'Add checklist' }) != null
    await user.click(screen.getByRole('button', { name: 'retry' }))
    await row('Book a room')

    expect(message).toEqual('Could not load steps.retry')
    expect(addRow).toEqual(true)
    expect(mocks.getChecklists.mock.calls.length).toEqual(2)
  })
})

describe('TaskStepsSection subtasks', () => {
  it('reads the subtasks again after they fail to load', async () => {
    checklists = []
    mocks.getTasks.mockImplementation(() =>
      json([makeTask({ number: 27, title: 'Draft agenda' })]),
    )
    mocks.getTasks.mockImplementationOnce(failure)
    const user = renderSteps({ subtasks: null })

    await user.click(await screen.findByRole('button', { name: 'retry' }))

    expect((await row('Subtask #27')).textContent).toEqual('Draft agenda#27')
  })

  it('shows the most urgent fact of each subtask at its right edge', async () => {
    checklists = []
    const wait = (followUpDate: string, resolvedAt: string | null = null) =>
      makeTaskWaitSummary({ followUpDate, resolvedAt })
    const subtasks = [
      makeTask({
        id: 'a',
        number: 11,
        title: 'Overdue',
        dueDate: '2001-02-03',
        waits: [wait('2001-01-01')],
      }),
      makeTask({
        id: 'b',
        number: 12,
        title: 'Follow up',
        dueDate: '2099-01-01',
        waits: [
          wait('2099-05-05'),
          wait('2099-03-03'),
          wait('2001-01-01', '2001-01-02T00:00:00.000Z'),
        ],
      }),
      makeTask({
        id: 'c',
        number: 13,
        title: 'Due later',
        dueDate: '2099-11-20',
      }),
      makeTask({
        id: 'd',
        number: 14,
        title: 'Done late',
        status: 'completed',
        dueDate: '2001-02-03',
      }),
      makeTask({ id: 'e', number: 15, title: 'Undated' }),
    ]
    renderSteps({ subtasks })

    await screen.findByRole('region', { name: 'subtasks' })
    const rows = screen
      .getAllByRole('group', { name: /^Subtask/ })
      .map((element) => ({
        text: element.textContent,
        red: element.querySelector('.text-primary')?.textContent ?? null,
      }))

    expect(rows).toEqual([
      { text: 'OverdueFeb 3, 2001', red: 'Feb 3, 2001' },
      { text: 'Follow upfollow up Mar 3, 2099', red: null },
      { text: 'Due laterNov 20, 2099', red: null },
      { text: 'Done lateFeb 3, 2001', red: null },
      { text: 'Undated#15', red: null },
    ])
  })
})

describe('TaskStepsSection items', () => {
  it('counts only leaf items and locks a parent checkbox', async () => {
    checklists = [
      checklist({
        items: [
          makeTaskChecklistItem({
            id: firstId,
            content: 'Book a room',
            children: [
              makeTaskChecklistItem({
                id: secondId,
                parentItemId: firstId,
                content: 'Compare prices',
                checkedAt: '2026-01-02T00:00:00.000Z',
              }),
            ],
          }),
        ],
      }),
    ]
    const user = renderSteps()
    const parent = await row('Book a room')
    const read = () => ({
      count: within(parent).getByRole('button', {
        name: /^(Collapse|Expand) Book a room$/,
      }).textContent,
      locked: within(parent)
        .getByRole('checkbox')
        .getAttribute('aria-disabled'),
      childShown:
        screen.queryByRole('group', { name: 'Compare prices' }) != null,
    })

    const open = read()
    await user.click(
      screen.getByRole('button', { name: 'Collapse Book a room' }),
    )

    expect(open).toEqual({ count: '1/1 ▾', locked: 'true', childShown: true })
    expect(read()).toEqual({
      count: '1/1 ▸',
      locked: 'true',
      childShown: false,
    })
  })

  it('keeps a failed check under its row until the check is tried again', async () => {
    mocks.check.mockImplementationOnce(failure)
    const user = renderSteps()
    const checkbox = await screen.findByRole('checkbox', {
      name: 'Check Book a room',
    })

    await user.click(checkbox)
    await within(await row('Book a room')).findByRole('alert')
    const failedAlerts = alerts()
    const checked = checkbox.getAttribute('aria-checked')
    await user.click(checkbox)

    await vi.waitFor(() => {
      expect(failedAlerts).toEqual(['Could not save this item.'])
      expect(checked).toEqual('false')
      expect(alerts()).toEqual([])
    })
  })

  it.each([
    {
      action: 'promote to subtask',
      mock: mocks.promote,
      message: 'Could not promote this item.',
    },
    {
      action: 'move down',
      mock: mocks.moveItem,
      message: 'Could not save this item.',
    },
  ])(
    'reports a failed "$action" under the row',
    async ({ action, mock, message }) => {
      mock.mockImplementation(failure)
      const user = renderSteps()

      await chooseAction(user, 'Actions for Book a room', action)
      const alert = await within(await row('Book a room')).findByRole('alert')

      expect(alert.textContent).toEqual(message)
    },
  )

  it.each([
    {
      title: 'Send invites',
      action: 'move up',
      itemId: secondId,
      afterItemId: null,
    },
    {
      title: 'Book a room',
      action: 'move down',
      itemId: firstId,
      afterItemId: secondId,
    },
  ])('sends "$action" of an item', async (move) => {
    const user = renderSteps()

    await chooseAction(user, `Actions for ${move.title}`, move.action)

    await vi.waitFor(() => {
      expect(mocks.moveItem.mock.calls).toEqual([
        [
          {
            param: { itemId: move.itemId },
            json: { parentItemId: null, afterItemId: move.afterItemId },
          },
        ],
      ])
    })
  })

  it('deletes an item after confirming, and reports a failure', async () => {
    mocks.deleteItem.mockImplementationOnce(failure)
    const user = renderSteps()

    await chooseAction(user, 'Actions for Book a room', 'delete…')
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    const alert = await within(await row('Book a room')).findByRole('alert')

    expect(alert.textContent).toEqual('Could not delete this item.')
    expect(mocks.deleteItem.mock.calls).toEqual([
      [{ param: { itemId: firstId } }],
    ])
  })

  it('links a pull request, keeping a failure in the dialog', async () => {
    mocks.patchItem.mockImplementationOnce(() =>
      json({ error: 'This URL must point to a pull request.' }, 400),
    )
    const user = renderSteps()
    const url = 'https://github.com/example-org/sample-app/issues/14'

    await chooseAction(user, 'Actions for Book a room', 'link pull request')
    await user.type(
      await screen.findByRole('textbox', { name: 'Pull request URL' }),
      url,
    )
    await user.click(screen.getByRole('button', { name: 'Link' }))
    await screen.findByText('This URL must point to a pull request.')

    expect(screen.queryByRole('dialog') != null).toEqual(true)
    expect(mocks.patchItem.mock.calls).toEqual([
      [{ param: { itemId: firstId }, json: { github: url } }],
    ])
  })

  it('shows the linked pull request or subtask and hides what it rules out', async () => {
    const subtask = makeTask({ id: 'sub-1', number: 27, title: 'Draft agenda' })
    const link = makeGithubLink({
      repo: 'web',
      number: 212,
      kind: 'pull_request',
      url: 'https://github.com/fohte/web/pull/212',
    })
    checklists = [
      checklist({
        items: [
          { ...first, githubLinkId: link.id },
          { ...second, subtaskId: subtask.id },
        ],
      }),
    ]
    const user = renderSteps({ subtasks: [subtask], githubLinks: [link] })
    await row('Book a room')

    const links = ['web#212', '#27 Draft agenda'].map((name) =>
      screen.getByRole('link', { name }).getAttribute('href'),
    )
    const checkboxes = screen.queryAllByRole('checkbox').length
    await user.click(
      screen.getByRole('button', { name: 'Actions for Send invites' }),
    )
    const menu = (await screen.findAllByRole('menuitem')).map(
      (element) => element.textContent,
    )

    expect(links).toEqual([
      'https://github.com/fohte/web/pull/212',
      '/tasks/sub-1',
    ])
    expect(checkboxes).toEqual(0)
    expect(menu).toEqual(['edit', 'add details', 'move up', 'delete…'])
  })
})

describe('TaskStepsSection item titles', () => {
  const editTitle = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      await screen.findByRole('button', { name: 'Send invites' }),
    )
    return screen.getByRole('textbox', { name: 'Item title' })
  }

  it('saves on Enter and closes the field', async () => {
    const user = renderSteps()

    await user.type(await editTitle(user), ' early{Enter}')

    await vi.waitFor(() => {
      expect(mocks.patchItem.mock.calls).toEqual([
        [
          {
            param: { itemId: secondId },
            json: { content: 'Send invites early' },
          },
        ],
      ])
      expect(textboxes()).toEqual([])
    })
  })

  it.each([
    { name: 'Escape', keys: ' early{Escape}' },
    {
      name: 'an emptied title',
      keys: '{Control>}a{/Control}{Backspace}{Enter}',
    },
  ])('closes without saving on $name', async ({ keys }) => {
    const user = renderSteps()

    await user.type(await editTitle(user), keys)

    await vi.waitFor(() => {
      expect(mocks.patchItem.mock.calls).toEqual([])
      expect(textboxes()).toEqual([])
    })
  })

  it('ignores the Enter and Escape that an IME composition takes', async () => {
    const user = renderSteps()
    const field = await editTitle(user)

    fireEvent.keyDown(field, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(field, { key: 'Escape', isComposing: true })

    expect(mocks.patchItem.mock.calls).toEqual([])
    expect(textboxes()).toEqual(['Send invites'])
  })

  it('keeps the text after a failed save, without indenting, until retry', async () => {
    mocks.patchItem.mockImplementationOnce(failure)
    const user = renderSteps()

    await user.type(await editTitle(user), ' early{Tab}')
    await screen.findByRole('alert')
    const failedAlerts = alerts()
    const failedFields = textboxes()
    const moves = mocks.moveItem.mock.calls.length
    await user.click(screen.getByRole('button', { name: 'retry' }))

    await vi.waitFor(() => {
      expect(failedAlerts).toEqual(['not saved'])
      expect(failedFields).toEqual(['Send invites early'])
      expect(moves).toEqual(0)
      expect(mocks.patchItem.mock.calls.length).toEqual(2)
      expect(textboxes()).toEqual([])
    })
  })

  it('indents on Tab under the previous item', async () => {
    const user = renderSteps()

    await editTitle(user)
    await user.tab()

    await vi.waitFor(() => {
      expect(mocks.moveItem.mock.calls).toEqual([
        [{ param: { itemId: secondId }, json: { parentItemId: firstId } }],
      ])
    })
  })

  it('outdents a nested item on Shift+Tab', async () => {
    const child = makeTaskChecklistItem({
      id: secondId,
      parentItemId: firstId,
      content: 'Send invites',
    })
    checklists = [checklist({ items: [{ ...first, children: [child] }] })]
    const user = renderSteps()

    await editTitle(user)
    await user.tab({ shift: true })

    await vi.waitFor(() => {
      expect(mocks.moveItem.mock.calls).toEqual([
        [
          {
            param: { itemId: secondId },
            json: { parentItemId: null, afterItemId: firstId },
          },
        ],
      ])
    })
  })

  it.each([{ keys: '[MouseLeft]' }, { keys: '[TouchA]' }])(
    'closes on leaving without taking the first press ($keys) from a button',
    async ({ keys }) => {
      const user = renderSteps()
      const field = await editTitle(user)
      await user.clear(field)

      await user.pointer({
        keys,
        target: screen.getByRole('button', { name: 'Add existing task' }),
      })

      await vi.waitFor(() => {
        expect(screen.queryByRole('dialog') != null).toEqual(true)
        expect(screen.queryByRole('textbox', { name: 'Item title' })).toEqual(
          null,
        )
      })
    },
  )

  it('wraps a title with its Markdown and reference chips, struck once checked', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    })
    seedChecklistItemMarkdownReferences(queryClient)
    const content = `keep **the plan**, then tq-${String(CHECKLIST_ITEM_TASK_NUMBER)}`
    checklists = [
      checklist({
        items: [
          makeTaskChecklistItem({
            id: firstId,
            content,
            checkedAt: '2026-01-02T00:00:00.000Z',
          }),
        ],
      }),
    ]
    renderSteps({ queryClient })

    const item = await row(content)
    const chip = await vi.waitFor(() => {
      const found = item.querySelector('.inline-reference-chip')
      if (found?.textContent.includes(CHECKLIST_ITEM_TASK_TITLE) !== true) {
        throw new Error('the chip is not resolved yet')
      }
      return found
    })
    const title = chip.closest('.line-through')

    expect(title?.textContent).toEqual(
      `keep the plan, then #${String(CHECKLIST_ITEM_TASK_NUMBER)}${CHECKLIST_ITEM_TASK_TITLE}`,
    )
    expect(title?.querySelector('strong')?.textContent).toEqual('the plan')
  })

  it('edits an item that has no text to click', async () => {
    const content = `tq-${String(CHECKLIST_ITEM_TASK_NUMBER)}`
    checklists = [
      checklist({
        items: [makeTaskChecklistItem({ id: firstId, content })],
      }),
    ]
    const user = renderSteps()

    await user.click(
      await screen.findByRole('button', { name: `Edit ${content}` }),
    )

    expect(textboxes()).toEqual([content])
  })
})

describe('TaskStepsSection adding', () => {
  it('adds an item to the end of a checklist', async () => {
    const user = renderSteps()

    await user.click(await screen.findByRole('button', { name: 'add item' }))
    await user.keyboard('Print badges{Enter}')

    await vi.waitFor(() => {
      expect(mocks.postItem.mock.calls).toEqual([
        [{ param: { checklistId: listId }, json: { content: 'Print badges' } }],
      ])
      expect(textboxes()).toEqual([])
    })
  })

  it('adds a subitem, keeping the text after a failure until retry', async () => {
    mocks.postItem.mockImplementationOnce(failure)
    const user = renderSteps()

    await chooseAction(user, 'Actions for Book a room', 'add subitem')
    await user.keyboard('Compare prices{Enter}')
    await screen.findByRole('alert')
    const failedAlerts = alerts()
    const failedFields = textboxes()
    await user.click(screen.getByRole('button', { name: 'retry' }))

    const call = [
      {
        param: { checklistId: listId },
        json: { content: 'Compare prices', parentItemId: firstId },
      },
    ]
    await vi.waitFor(() => {
      expect(failedAlerts).toEqual(['not saved'])
      expect(failedFields).toEqual(['Compare prices'])
      expect(mocks.postItem.mock.calls).toEqual([call, call])
      expect(textboxes()).toEqual([])
    })
  })

  it('keeps a failed field while another one is typed in', async () => {
    checklists = [
      checklist({ name: 'Venue' }),
      checklist({
        id: '20000000-0000-4000-8000-000000000002',
        name: 'Food',
        items: [],
      }),
    ]
    mocks.postItem.mockImplementation(failure)
    const user = renderSteps()
    const addTo = async (name: string) => {
      const list = await screen.findByRole('region', { name })
      await user.click(within(list).getByRole('button', { name: 'add item' }))
    }

    await addTo('Venue')
    await user.keyboard('Print badges{Enter}')
    await screen.findByRole('alert')
    await addTo('Food')

    expect(textboxes()).toEqual(['Print badges', ''])
  })

  it('opens an empty field when asked again while the item saves', async () => {
    let saved: (response: Response) => void = () => {}
    mocks.postItem.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          saved = resolve
        }),
    )
    const user = renderSteps()
    const addItem = await screen.findByRole('button', { name: 'add item' })

    await user.click(addItem)
    await user.keyboard('Print badges{Enter}')
    await user.click(addItem)
    saved(await json({}))

    await vi.waitFor(() => {
      expect(textboxes()).toEqual([''])
    })
    expect(mocks.postItem.mock.calls.length).toEqual(1)
  })

  it('creates an unnamed checklist and opens its first item', async () => {
    checklists = []
    mocks.postChecklist.mockImplementation(() => {
      checklists = [checklist({ name: null, items: [] })]
      return json({ id: listId })
    })
    const user = renderSteps()

    await user.click(
      await screen.findByRole('button', { name: 'Add checklist' }),
    )
    await screen.findByRole('textbox', { name: 'Item title' })

    expect(mocks.postChecklist.mock.calls).toEqual([
      [{ param: { taskId: task.id }, json: { name: null } }],
    ])
  })

  it('reports a checklist that cannot be added under the add row', async () => {
    mocks.postChecklist.mockImplementation(failure)
    const user = renderSteps()

    await user.click(
      await screen.findByRole('button', { name: 'Add checklist' }),
    )

    expect((await screen.findByRole('alert')).textContent).toEqual(
      'Could not add a checklist.',
    )
  })

  it('closes the task picker and reports a task that cannot be added', async () => {
    mocks.setParent.mockImplementation(failure)
    const user = renderSteps()

    await user.click(
      await screen.findByRole('button', { name: 'Add existing task' }),
    )
    await user.type(screen.getByPlaceholderText('Search tasks...'), 'Order')
    await user.click(screen.getByText('Order snacks'))
    const alert = await screen.findByRole('alert')

    // The picker stays mounted until its closing animation ends.
    await vi.waitFor(() => {
      expect(alert.textContent).toEqual('Could not add this task.')
      expect(screen.queryByPlaceholderText('Search tasks...')).toEqual(null)
    })
  })

  it('opens the create-task dialog under this task', async () => {
    const user = renderSteps()

    await user.click(await screen.findByRole('button', { name: 'Add subtask' }))

    const line = `subtask of #${String(task.number)} ${task.title}`
    const shown = await screen.findAllByText(line)

    // The dialog says it in its header and beside the parent field.
    expect(shown.map((element) => element.textContent)).toEqual([line, line])
  })
})

describe('TaskStepsSection checklists', () => {
  const foodId = '20000000-0000-4000-8000-000000000002'
  const twoLists = () => [
    checklist({ name: 'Venue' }),
    checklist({ id: foodId, name: 'Food', items: [] }),
  ]

  it('renames a checklist', async () => {
    checklists = [checklist({ name: 'Venue' })]
    const user = renderSteps()

    await chooseAction(user, 'Checklist actions', 'rename')
    await user.keyboard(' and date{Enter}')

    await vi.waitFor(() => {
      expect(mocks.patchChecklist.mock.calls).toEqual([
        [{ param: { checklistId: listId }, json: { name: 'Venue and date' } }],
      ])
    })
  })

  it.each([
    {
      action: 'move down',
      mock: mocks.patchChecklist,
      message: 'Could not save this checklist.',
    },
    {
      action: 'delete…',
      mock: mocks.deleteChecklist,
      message: 'Could not delete this checklist.',
    },
  ])(
    'reports a failed "$action" under the checklist',
    async ({ action, mock, message }) => {
      checklists = twoLists()
      mock.mockImplementation(failure)
      const user = renderSteps()
      const venue = await screen.findByRole('region', { name: 'Venue' })

      await user.click(
        within(venue).getByRole('button', { name: 'Checklist actions' }),
      )
      await user.click(await screen.findByRole('menuitem', { name: action }))
      if (action === 'delete…') {
        await user.click(await screen.findByRole('button', { name: 'Delete' }))
      }

      expect((await within(venue).findByRole('alert')).textContent).toEqual(
        message,
      )
    },
  )
})

describe('TaskStepsSection item details', () => {
  const editDetails = async (user: ReturnType<typeof userEvent.setup>) => {
    await chooseAction(user, 'Actions for Book a room', 'add details')
    await focusDescriptionEditor(user, document.body, { timeout: 5000 })
    await user.keyboard('Near the station')
  }

  it('saves what is typed and closes with "done"', async () => {
    const user = renderSteps()

    await editDetails(user)
    await user.click(screen.getByRole('button', { name: 'done' }))

    await vi.waitFor(() => {
      expect(mocks.patchItem.mock.calls).toEqual([
        [{ param: { itemId: firstId }, json: { note: 'Near the station\n' } }],
      ])
      expect(screen.queryByRole('button', { name: 'done' })).toEqual(null)
    })
  })

  it('saves what was typed once back online after the screen is left', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    // Stays subscribed to the connection once the screen is gone, as the app is.
    queryClient.mount()
    const user = renderSteps({ queryClient })

    await editDetails(user)
    onlineManager.setOnline(false)
    cleanup()
    onlineManager.setOnline(true)

    await vi.waitFor(() => {
      expect(mocks.patchItem.mock.calls).toEqual([
        [{ param: { itemId: firstId }, json: { note: 'Near the station\n' } }],
      ])
    })
  })

  it('stays open on a failed save', async () => {
    mocks.patchItem.mockImplementation(failure)
    const user = renderSteps()

    await editDetails(user)
    await user.click(screen.getByRole('button', { name: 'done' }))
    await screen.findByRole('button', { name: 'retry' })

    expect(alerts()).toEqual(['not saved'])
    expect(screen.queryByRole('button', { name: 'done' }) != null).toEqual(true)
  })
})
