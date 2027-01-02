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
import { page } from '@vitest/browser/context'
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
import { usesMetaKey } from '#lib/keybindings'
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

const modifier = usesMetaKey(navigator.platform) ? 'Meta' : 'Control'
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

  it('closes only the code block language list with Escape', async () => {
    const { user, container } = await renderDetail({
      shownTask: { ...task, description: '```\nsample code\n```' },
    })
    await editor(container)
    await user.click(pencil())
    const button = await waitFor(
      () =>
        assertDefined(
          container.querySelector<HTMLElement>('.language-button'),
          'the code block renders its language button',
        ),
      { timeout: 10_000 },
    )
    const search = () =>
      container.querySelector<HTMLElement>('.language-picker input')
    await user.click(button)
    await waitFor(() => {
      expect(search()).toHaveFocus()
    })

    await user.keyboard('{Escape}')
    await act(async () => {})

    const read = () => ({
      expanded: button.getAttribute('data-expanded'),
      editing: isEditing(),
    })
    await waitFor(() => {
      expect(read()).toEqual({ expanded: 'false', editing: true })
    })
  }, 30_000)

  it('closes only the editor menu with the first Escape', async () => {
    const { user, container } = await renderDetail({
      shownTask: { ...task, description: null },
    })
    await user.click(screen.getByRole('button', { name: 'Add description...' }))
    await waitForEditorFocus(await editor(container))
    const menu = () =>
      container.querySelector('.milkdown-slash-menu[data-show="true"]')

    await user.keyboard('/')
    await waitFor(() => {
      expect(menu()).not.toBeNull()
    })
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(menu()).toBeNull()
    })

    expect(isEditing()).toBe(true)
  }, 30_000)

  it('leaves the modifier and Enter to a code block', async () => {
    const { user, container } = await renderDetail({
      shownTask: { ...task, description: '```\nsample code\n```' },
    })
    await editor(container)
    await user.click(pencil())
    const code = await waitFor(
      () =>
        assertDefined(
          container.querySelector<HTMLElement>('.cm-content'),
          'the code block renders',
        ),
      { timeout: 10_000 },
    )
    await user.click(code)
    await waitFor(() => {
      expect(code).toHaveFocus()
    })

    await user.keyboard(modEnter)

    expect(isEditing()).toBe(true)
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
