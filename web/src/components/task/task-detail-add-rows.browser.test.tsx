import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  makeTaskChecklist,
  makeTaskChecklistItem,
} from '#components/task/task-checklist-test-fixtures'
import { TaskMainContent } from '#components/task/task-detail'
import { makeTaskPage } from '#components/task/task-page-test-fixtures'
import { makeTaskDetail } from '#components/task/task-row-test-fixtures'
import type { TaskChecklist } from '#hooks/use-task-checklists'
import { type TaskDetail, useTask } from '#hooks/use-tasks'
import type { TaskDetailTab } from '#lib/task-detail-tabs'
import { createStoryRouter } from '#storybook-config/story-router'

const taskId = makeTaskDetail().id

async function renderDetail({
  task = makeTaskDetail(),
  tab = 'overview',
  checklists = [],
  checklistsRead = 'ok',
}: {
  task?: TaskDetail
  tab?: TaskDetailTab
  checklists?: TaskChecklist[]
  checklistsRead?: 'ok' | 'failing' | 'pending'
} = {}) {
  const server = { task, checklists, checklistsRead, failing: false }

  vi.spyOn(window, 'fetch').mockImplementation((input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : input,
      location.origin,
    )
    const key = `${init?.method ?? 'GET'} ${url.pathname}`
    const respond = (body: unknown, status = 200) =>
      Promise.resolve(Response.json(body, { status }))

    if (key === `GET /api/tasks/${taskId}`) return respond(server.task)
    if (key === `GET /api/tasks/${taskId}/checklists`) {
      if (server.checklistsRead === 'pending') return new Promise(() => {})
      const status = server.checklistsRead === 'failing' ? 500 : 200
      return respond(server.checklists, status)
    }
    if (key.startsWith('GET ')) return respond([])
    if (server.failing) return respond({ error: 'Example failure' }, 500)
    if (key === `POST /api/tasks/${taskId}/checklists`) {
      const checklist = makeTaskChecklist({ taskId, name: null })
      server.checklists = [checklist]
      return respond(checklist)
    }
    if (key === `POST /api/tasks/${taskId}/pages`) {
      server.task = { ...server.task, pages: [makeTaskPage({ taskId })] }
    }
    return respond({})
  })

  function Page() {
    const { data } = useTask(taskId)
    if (data == null) return null
    return (
      <TaskMainContent
        task={data}
        tab={tab}
        onTabChange={() => {}}
        subtasks={[]}
        sessions={[]}
      />
    )
  }

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createStoryRouter({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>
    ),
    paths: ['/tasks', '/tasks/$taskId', '/tasks/$taskId/pages/$pageId'],
  })
  await router.load()
  render(<RouterProvider router={router} />)
  await screen.findByRole('heading', { level: 2, name: 'details' })

  return Object.assign(server, { queryClient })
}

const addButtonName =
  /^Add (checklist|subtask|existing task|page|issue or PR|blocker)$/

/** The visible `+` rows and the headings of the sections they belong to. */
function readSections() {
  const buttons = screen.queryAllByRole('button', { name: addButtonName })
  const rows = new Set(buttons.map((button) => button.parentElement))
  return {
    headings: screen
      .queryAllByRole('heading', { level: 2, name: /^(steps|links)/ })
      .map((heading) => heading.textContent),
    rows: Array.from(rows, (row) =>
      Array.from(row?.children ?? [], (button) => button.textContent),
    ),
  }
}

const stepItems = ['checklist', 'subtask', 'existing task']
const linkItems = ['page', 'issue or PR', 'blocker']

const press = (name: string) =>
  userEvent.click(screen.getByRole('button', { name }))

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TaskMainContent `+` rows in two columns', () => {
  it.each([
    {
      when: 'neither steps nor links',
      task: makeTaskDetail(),
      checklists: [],
      expected: { headings: [], rows: [[...stepItems, ...linkItems]] },
    },
    {
      when: 'only links',
      task: makeTaskDetail({ pages: [makeTaskPage({ taskId })] }),
      checklists: [],
      expected: {
        headings: ['steps', 'links1'],
        rows: [stepItems, linkItems],
      },
    },
    {
      when: 'only a checklist without items',
      task: makeTaskDetail(),
      checklists: [makeTaskChecklist({ taskId })],
      expected: { headings: ['steps', 'links'], rows: [stepItems, linkItems] },
    },
  ])('shows for $when', async ({ task, checklists, expected }) => {
    await renderDetail({ task, checklists })

    await waitFor(() => {
      expect(readSections()).toEqual(expected)
    })
  })

  it('opens the first item field after `checklist` splits the row', async () => {
    const server = await renderDetail()
    await waitFor(() => {
      expect(readSections().rows.length).toEqual(1)
    })
    const added = makeTaskChecklist({
      taskId,
      name: null,
      items: [makeTaskChecklistItem({ content: 'First item' })],
    })

    await press('Add checklist')
    const field = await screen.findByRole('textbox', { name: 'Item title' })
    await waitFor(() => {
      expect(document.activeElement).toEqual(field)
    })
    server.checklists = [added]
    await userEvent.keyboard('First item{Enter}')

    const read = () => ({
      ...readSections(),
      typed: screen.queryByText('First item') != null,
    })
    await waitFor(() => {
      expect(read()).toEqual({
        headings: ['steps', 'links'],
        rows: [stepItems, linkItems],
        typed: true,
      })
    })
  })

  it('keeps the steps section to show that they did not load', async () => {
    await renderDetail({ checklistsRead: 'failing' })

    const alert = await screen.findByRole('alert')
    const read = () => ({ ...readSections(), alert: alert.textContent })
    expect(read()).toEqual({
      headings: ['steps', 'links'],
      rows: [stepItems, linkItems],
      alert: 'Could not load steps.retry',
    })
  })

  it.each([
    {
      counts: 'no steps',
      task: makeTaskDetail(),
      expected: { headings: [], rows: [[...stepItems, ...linkItems]] },
    },
    {
      counts: 'a step',
      task: makeTaskDetail({
        checklistCompletionCount: { completed: 0, total: 1 },
      }),
      expected: {
        headings: ['steps0/1', 'links'],
        rows: [stepItems, linkItems],
      },
    },
  ])(
    'goes by the count of $counts while the checklists first load',
    async ({ task, expected }) => {
      await renderDetail({ task, checklistsRead: 'pending' })

      await waitFor(() => {
        expect(readSections()).toEqual(expected)
      })
    },
  )

  it('keeps the steps section while it reads again after a failure', async () => {
    const server = await renderDetail({ checklistsRead: 'failing' })
    await screen.findByRole('alert')
    server.checklistsRead = 'pending'

    await press('retry')

    const read = () => ({
      ...readSections(),
      alert: screen.queryByRole('alert'),
      loading: screen.queryByText('loading…') != null,
    })
    await waitFor(() => {
      expect(read()).toEqual({
        headings: ['steps', 'links'],
        rows: [stepItems, linkItems],
        alert: null,
        loading: true,
      })
    })
  })

  it('keeps an open dialog and what is typed in it when the row splits', async () => {
    const server = await renderDetail()
    const url = 'https://github.com/example-org/sample-app/issues/14'
    await press('Add issue or PR')
    const field = within(
      await screen.findByRole('dialog'),
    ).getByRole<HTMLInputElement>('textbox')
    await userEvent.type(field, url)

    server.task = {
      ...server.task,
      pages: [makeTaskPage({ taskId, title: 'Example page' })],
    }
    await server.queryClient.invalidateQueries()
    await screen.findByText('Example page')
    const dialog = {
      sameField: field.isConnected,
      value: field.value,
    }
    await userEvent.keyboard('{Escape}')

    const read = () => ({ dialog, sections: readSections() })
    await waitFor(() => {
      expect(read()).toEqual({
        dialog: { sameField: true, value: url },
        sections: {
          headings: ['steps', 'links1'],
          rows: [stepItems, linkItems],
        },
      })
    })
  })

  it('splits the row once `page` adds a page', async () => {
    await renderDetail()

    await press('Add page')

    await waitFor(() => {
      expect(readSections()).toEqual({
        headings: ['steps', 'links1'],
        rows: [stepItems, linkItems],
      })
    })
  })

  it('shows a failure under the single row', async () => {
    const server = await renderDetail()
    server.failing = true

    await press('Add page')

    const alert = await screen.findByRole('alert')
    const read = () => ({ ...readSections(), alert: alert.textContent })
    expect(read()).toEqual({
      headings: [],
      rows: [[...stepItems, ...linkItems]],
      alert: 'Could not add a page.',
    })
  })

  it.each([{ button: 'Add subtask' }, { button: 'Add issue or PR' }])(
    'opens the dialog of `$button` from the single row',
    async ({ button }) => {
      await renderDetail()

      await press(button)

      const dialog = await screen.findByRole('dialog')
      // It fades in, and stays invisible if it mounts inside a hidden section.
      await waitFor(() => {
        expect(dialog).toBeVisible()
      })
    },
  )
})
