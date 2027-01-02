import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
// Real key presses: a synthetic one has no keyCode, which ProseMirror reads.
import { page, userEvent as keys } from '@vitest/browser/context'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { makePrioritySettings } from '#components/task/priority-settings-test-fixtures'
import { TaskMainContent } from '#components/task/task-detail'
import { makeTaskDetail } from '#components/task/task-row-test-fixtures'
import { ALL_PROJECTS_FILTER, projectKeys } from '#hooks/use-projects'
import { DAY_QUEUE_KEY, queueKeys, WEEK_QUEUE_KEY } from '#hooks/use-queues'
import type { TaskDetail } from '#hooks/use-tasks'
import { allTasksFilter, taskKeys } from '#hooks/use-tasks'
import { formatLocalDate } from '#lib/date-range'
import { getSearchKeybinding } from '#lib/keybindings'
import {
  activityKeys,
  commentKeys,
  labelKeys,
  prioritySettingsKeys,
  taskChecklistKeys,
} from '#lib/query-keys'
import type { TaskDetailTab } from '#lib/task-detail-tabs'
import { assertDefined, atIndex, waitForEditorFocus } from '#lib/test-utils'
import { StoryRouter } from '#storybook-config/story-router'

const mutateAsync = vi.fn()

vi.mock('#hooks/use-tasks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#hooks/use-tasks')>()),
  useUpdateTask: () => ({ mutate: vi.fn(), mutateAsync }),
}))

const task = makeTaskDetail({
  title: 'Sample title',
  description: 'Sample body',
})

function Page({
  shownTask,
  initialTab,
}: {
  shownTask: TaskDetail
  initialTab: TaskDetailTab
}) {
  const [tab, setTab] = useState(initialTab)
  return (
    <TaskMainContent
      task={shownTask}
      tab={tab}
      onTabChange={setTab}
      pages={[]}
      subtasks={[]}
      sessions={[]}
    />
  )
}

async function renderDetail({
  shownTask = task,
  tab = 'overview',
}: { shownTask?: TaskDetail; tab?: TaskDetailTab } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  const today = formatLocalDate(new Date())
  queryClient.setQueryData(commentKeys.all(shownTask.id), [])
  queryClient.setQueryData(activityKeys.all(shownTask.id), [])
  queryClient.setQueryData(taskChecklistKeys.all(shownTask.id), [])
  queryClient.setQueryData(taskKeys.list(allTasksFilter), [])
  queryClient.setQueryData(labelKeys.list({ context: 'personal' }), [])
  queryClient.setQueryData(prioritySettingsKeys.all, makePrioritySettings())
  queryClient.setQueryData(projectKeys.list(ALL_PROJECTS_FILTER), [])
  queryClient.setQueryData(queueKeys.items(DAY_QUEUE_KEY, today), [])
  queryClient.setQueryData(queueKeys.items(WEEK_QUEUE_KEY, today), [])

  const utils = render(
    <QueryClientProvider client={queryClient}>
      <StoryRouter
        component={() => <Page shownTask={shownTask} initialTab={tab} />}
        paths={['/tasks', '/tasks/$taskId']}
      />
    </QueryClientProvider>,
  )
  await screen.findByRole('button', { name: 'Edit title and description' })
  return { ...utils, user: userEvent.setup() }
}

function editor(container: HTMLElement) {
  return waitFor(
    () =>
      assertDefined(
        container.querySelector<HTMLElement>('.milkdown .ProseMirror'),
        'the description renders its Markdown editor',
      ),
    { timeout: 20_000 },
  )
}

function pencil() {
  return screen.getByRole('button', { name: 'Edit title and description' })
}

function titleInput() {
  return screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Title' })
}

function isEditing() {
  return screen.queryByRole('textbox', { name: 'Title' }) != null
}

function done() {
  return screen.getByRole('button', { name: 'done' })
}

function shown() {
  return {
    editing: isEditing(),
    saveState:
      screen.queryByRole('status')?.textContent ??
      screen.queryByRole('alert')?.textContent ??
      null,
  }
}

const modifier =
  getSearchKeybinding(navigator.platform).modifier === 'meta'
    ? 'Meta'
    : 'Control'
const modEnter = `{${modifier}>}{Enter}{/${modifier}}`

beforeEach(() => {
  mutateAsync.mockReset()
  mutateAsync.mockResolvedValue(undefined)
})

describe('editing the title and description', () => {
  it('starts on the title from the pencil', async () => {
    const { user } = await renderDetail()

    await user.click(pencil())

    expect(titleInput()).toHaveFocus()
    expect(shown()).toEqual({ editing: true, saveState: 'saves as you type' })
  }, 30_000)

  it('starts on the description from the add button', async () => {
    const { user, container } = await renderDetail({
      shownTask: { ...task, description: null },
    })

    await user.click(screen.getByRole('button', { name: 'Add description...' }))

    await waitForEditorFocus(await editor(container))
    expect(isEditing()).toBe(true)
  }, 30_000)

  it('moves to the overview tab when started from another one', async () => {
    await page.viewport(900, 800)
    const { user } = await renderDetail({ tab: 'steps' })

    await user.click(pencil())

    const read = () => ({
      tab: screen.getByRole('tab', { selected: true }).textContent,
      editing: isEditing(),
    })
    expect(read()).toEqual({ tab: 'overview', editing: true })
  })

  it('saves only the changed field once typing pauses', async () => {
    const { user } = await renderDetail()
    await user.click(pencil())

    await user.type(titleInput(), ' edited')
    const whileTyping = shown()
    await waitFor(
      () => {
        expect(shown().saveState).toBe('saved')
      },
      { timeout: 3000 },
    )

    const read = () => ({ whileTyping, calls: mutateAsync.mock.calls })
    expect(read()).toEqual({
      whileTyping: { editing: true, saveState: 'saving…' },
      calls: [[{ id: task.id, input: { title: 'Sample title edited' } }]],
    })
  })

  it('saves the last keystrokes of the description before closing', async () => {
    const { user, container } = await renderDetail()
    const body = await editor(container)
    await user.click(pencil())
    await user.click(body)
    await waitForEditorFocus(body)

    await user.keyboard('!')
    await user.click(done())

    await waitFor(() => {
      expect(isEditing()).toBe(false)
    })
    expect(mutateAsync.mock.calls).toEqual([
      [{ id: task.id, input: { description: body.textContent } }],
    ])
  }, 30_000)

  it.each([
    ['Escape', '{Escape}'],
    ['the modifier and Enter', modEnter],
  ])('ends with %s from the title', async (_, keys) => {
    const { user } = await renderDetail()
    await user.click(pencil())

    await user.keyboard(keys)

    await waitFor(() => {
      expect(isEditing()).toBe(false)
    })
  })

  it('stays open on a click outside the fields', async () => {
    const { user } = await renderDetail()
    await user.click(pencil())

    await user.click(document.body)

    expect(isEditing()).toBe(true)
  })

  it('leaves Escape typed in the comment box alone', async () => {
    const { user, container } = await renderDetail()
    const comment = await waitFor(
      () =>
        atIndex(
          Array.from(
            container.querySelectorAll<HTMLElement>('.milkdown .ProseMirror'),
          ),
          1,
        ),
      { timeout: 20_000 },
    )
    await user.click(pencil())

    await user.click(comment)
    await waitForEditorFocus(comment)
    await user.keyboard('{Escape}')

    expect(isEditing()).toBe(true)
  }, 30_000)

  it('moves from the title to the description with Enter', async () => {
    const { user, container } = await renderDetail()
    const body = await editor(container)
    await user.click(pencil())

    await user.keyboard('{Enter}')

    await waitForEditorFocus(body)
    expect(titleInput().value).toBe('Sample title')
  }, 30_000)

  it('ignores the Enter and Escape of an IME composition', async () => {
    const { user, container } = await renderDetail()
    await editor(container)
    await user.click(pencil())

    fireEvent.keyDown(titleInput(), { key: 'Enter', isComposing: true })
    fireEvent.keyDown(titleInput(), { key: 'Escape', isComposing: true })
    // Lets a finish that should not have started run to its end.
    await act(async () => {})

    const read = () => ({
      editing: isEditing(),
      focused: document.activeElement === titleInput(),
    })
    expect(read()).toEqual({ editing: true, focused: true })
  }, 30_000)

  it('keeps the text open after a failed save, and saves it on retry', async () => {
    mutateAsync.mockRejectedValue(new Error('offline'))
    const { user } = await renderDetail()
    await user.click(pencil())

    await user.type(titleInput(), ' edited')
    await user.click(done())
    await screen.findByRole('alert')
    const afterDone = { ...shown(), title: titleInput().value }

    mutateAsync.mockResolvedValue(undefined)
    await user.click(screen.getByRole('button', { name: 'retry' }))
    await waitFor(() => {
      expect(shown().saveState).toBe('saved')
    })

    const call = [{ id: task.id, input: { title: 'Sample title edited' } }]
    const read = () => ({ afterDone, calls: mutateAsync.mock.calls })
    expect(read()).toEqual({
      afterDone: {
        editing: true,
        saveState: 'not saved',
        title: 'Sample title edited',
      },
      calls: [call, call],
    })
  })

  it('saves again on the next input after a failure', async () => {
    mutateAsync.mockRejectedValueOnce(new Error('offline'))
    const { user } = await renderDetail()
    await user.click(pencil())
    await user.type(titleInput(), ' a')
    await screen.findByRole('alert', {}, { timeout: 3000 })

    await user.type(titleInput(), 'b')
    await waitFor(
      () => {
        expect(shown().saveState).toBe('saved')
      },
      { timeout: 3000 },
    )

    expect(mutateAsync.mock.calls).toEqual([
      [{ id: task.id, input: { title: 'Sample title a' } }],
      [{ id: task.id, input: { title: 'Sample title ab' } }],
    ])
  })

  it('goes back to the previous title when closed while blank', async () => {
    const { user } = await renderDetail()
    await user.click(pencil())

    await user.clear(titleInput())
    await user.click(done())
    await waitFor(() => {
      expect(isEditing()).toBe(false)
    })

    const read = () => ({
      title: screen.getByRole('heading', { level: 1 }).textContent,
      calls: mutateAsync.mock.calls,
    })
    expect(read()).toEqual({ title: 'Sample title', calls: [] })
  })

  it('saves an emptied description', async () => {
    const { user, container } = await renderDetail()
    const body = await editor(container)
    await user.click(pencil())
    await user.click(body)
    await waitForEditorFocus(body)

    await user.keyboard(`{${modifier}>}a{/${modifier}}{Backspace}`)
    await user.click(done())

    await waitFor(() => {
      expect(isEditing()).toBe(false)
    })
    expect(mutateAsync.mock.calls).toEqual([
      [{ id: task.id, input: { description: null } }],
    ])
  }, 30_000)

  it.each([
    ['closes', true, { editing: false, saveState: null }],
    ['stays open', false, { editing: true, saveState: 'not saved' }],
  ])(
    '%s on a tab switch depending on the save',
    async (_, succeeds, expected) => {
      if (!succeeds) mutateAsync.mockRejectedValue(new Error('offline'))
      await page.viewport(900, 800)
      const { user } = await renderDetail()
      await user.click(pencil())
      await user.type(titleInput(), ' edited')

      await user.click(
        within(screen.getByRole('tablist')).getByRole('tab', {
          name: /^steps/,
        }),
      )

      await waitFor(() => {
        expect(shown()).toEqual(expected)
      })
      expect(mutateAsync.mock.calls).toEqual([
        [{ id: task.id, input: { title: 'Sample title edited' } }],
      ])
    },
  )

  it('saves what is left when the screen is left', async () => {
    const { user, unmount } = await renderDetail()
    await user.click(pencil())
    await user.type(titleInput(), ' edited')

    unmount()

    // Shorter than the debounce, so only the save on leaving can pass.
    await waitFor(
      () => {
        expect(mutateAsync.mock.calls).toEqual([
          [{ id: task.id, input: { title: 'Sample title edited' } }],
        ])
      },
      { timeout: 300 },
    )
  })
})

async function startOnDescription(description: string | null) {
  const utils = await renderDetail({ shownTask: { ...task, description } })
  // The comment box has an editor too, and an empty description has none until
  // the editing starts.
  if (description == null) {
    await keys.click(screen.getByRole('button', { name: 'Add description...' }))
  } else {
    await editor(utils.container)
    await keys.click(pencil())
  }
  const body = await find(
    utils.container,
    '[data-task-text-editing] .ProseMirror',
  )
  return { ...utils, body }
}

function find(root: ParentNode, selector: string) {
  return waitFor(
    () =>
      assertDefined(
        root.querySelector<HTMLElement>(selector),
        `${selector} renders`,
      ),
    { timeout: 10_000 },
  )
}

const codeBlock = '```\nsample code\n```'
const table = '| a | b |\n| - | - |\n| c | d |'

describe('keys typed in the description', () => {
  it.each([
    ['Escape', '{Escape}'],
    ['the modifier and Enter', modEnter],
  ])(
    'saves and ends with %s from a paragraph',
    async (_, key) => {
      const { body } = await startOnDescription('Sample body')
      await keys.click(body)
      await waitForEditorFocus(body)

      await keys.keyboard('!')
      await keys.keyboard(key)

      await waitFor(() => {
        expect(isEditing()).toBe(false)
      })
      expect(mutateAsync.mock.calls).toEqual([
        [{ id: task.id, input: { description: body.textContent } }],
      ])
    },
    30_000,
  )

  it.each([
    {
      popup: 'slash menu',
      description: null,
      open: async (_: HTMLElement, body: HTMLElement) => {
        await waitForEditorFocus(body)
        await keys.keyboard('/')
      },
      selector: '.milkdown-slash-menu[data-show="true"]',
    },
    {
      popup: 'task candidates',
      description: null,
      open: async (_: HTMLElement, body: HTMLElement) => {
        await waitForEditorFocus(body)
        await keys.keyboard('#')
      },
      // The popup stays in place, emptied, once it closes.
      selector: '.task-mention-autocomplete[data-show="true"] > div',
    },
    {
      popup: 'link input',
      description: 'Sample',
      open: async (container: HTMLElement, body: HTMLElement) => {
        await keys.dblClick(await find(body, 'p'))
        const toolbar = await find(
          container,
          '.milkdown-toolbar[data-show="true"]',
        )
        await keys.click(
          assertDefined(
            Array.from(toolbar.querySelectorAll('button')).at(-1),
            'the toolbar ends with the link button',
          ),
        )
      },
      selector: '.milkdown-link-edit[data-show="true"]',
    },
    {
      popup: 'code block language list',
      description: codeBlock,
      open: async (container: HTMLElement) => {
        await keys.click(await find(container, '.language-button'))
      },
      selector: '.language-picker input',
    },
  ])(
    'closes only the $popup with the first Escape',
    async ({ description, open, selector }) => {
      const { container, body } = await startOnDescription(description)
      await open(container, body)
      await find(document, selector)

      await keys.keyboard('{Escape}')
      await waitFor(() => {
        expect(document.querySelector(selector)).toBeNull()
      })
      const editingAfterFirst = isEditing()
      await keys.keyboard('{Escape}')

      await waitFor(() => {
        expect(isEditing()).toBe(false)
      })
      expect(editingAfterFirst).toBe(true)
    },
    30_000,
  )

  it.each([
    ['a code block', codeBlock, '.cm-content'],
    ['a table', table, 'td'],
  ])(
    'leaves the modifier and Enter to %s',
    async (_, description, selector) => {
      const { body } = await startOnDescription(description)
      const target = await find(body, selector)
      await keys.click(target)
      const before = body.innerHTML

      await keys.keyboard(modEnter)
      await act(async () => {})

      const read = () => ({
        editing: isEditing(),
        changed: body.innerHTML !== before,
      })
      await waitFor(() => {
        expect(read()).toEqual({ editing: true, changed: true })
      })
    },
    30_000,
  )

  it.each([
    ['Escape', '{Escape}'],
    ['the modifier and Enter', modEnter],
  ])(
    'keeps the typed formula when the math input is left with %s',
    async (_, key) => {
      const { body, container } = await startOnDescription('Sample $x+1$')
      await keys.click(await find(body, 'span[data-type="math_inline"]'))
      const popup = '.milkdown-latex-inline-edit[data-show="true"]'
      await keys.click(await find(container, `${popup} .ProseMirror`))

      await keys.keyboard('{End}2')
      await keys.keyboard(key)
      await waitFor(() => {
        expect(container.querySelector(popup)).toBeNull()
      })
      const afterFirst = isEditing()
      await keys.keyboard(key)

      await waitFor(() => {
        expect(isEditing()).toBe(false)
      })
      const read = () => ({ afterFirst, calls: mutateAsync.mock.calls })
      expect(read()).toEqual({
        afterFirst: true,
        calls: [[{ id: task.id, input: { description: 'Sample $x+12$' } }]],
      })
    },
    30_000,
  )

  it('saves the formula being typed and closes its input with done', async () => {
    const { body, container } = await startOnDescription('Sample $x+1$')
    await keys.click(await find(body, 'span[data-type="math_inline"]'))
    const popup = '.milkdown-latex-inline-edit[data-show="true"]'
    await keys.click(await find(container, `${popup} .ProseMirror`))

    await keys.keyboard('{End}2')
    await keys.click(done())

    await waitFor(() => {
      expect(isEditing()).toBe(false)
    })
    const read = () => ({
      popup: container.querySelector(popup),
      calls: mutateAsync.mock.calls,
    })
    await waitFor(() => {
      expect(read()).toEqual({
        popup: null,
        calls: [[{ id: task.id, input: { description: 'Sample $x+12$' } }]],
      })
    })
  }, 30_000)
})

describe('a blank title with a description that fails to save', () => {
  it('shows the state of the description save', async () => {
    let fail = () => {}
    mutateAsync.mockImplementation(
      () =>
        new Promise((_, reject) => {
          fail = () => {
            reject(new Error('offline'))
          }
        }),
    )
    const { body } = await startOnDescription('Sample body')
    await keys.clear(titleInput())
    await keys.click(body)
    await waitForEditorFocus(body)

    await keys.keyboard('!')
    await waitFor(
      () => {
        expect(mutateAsync).toHaveBeenCalled()
      },
      { timeout: 3000 },
    )
    const whileSaving = shown().saveState
    act(() => {
      fail()
    })
    await screen.findByRole('alert')

    const read = () => ({
      whileSaving,
      afterFailure: shown().saveState,
      retry: screen.queryByRole('button', { name: 'retry' }) != null,
      calls: mutateAsync.mock.calls,
    })
    expect(read()).toEqual({
      whileSaving: 'saving…',
      afterFailure: 'not saved',
      retry: true,
      calls: [[{ id: task.id, input: { description: body.textContent } }]],
    })
  }, 30_000)
})
