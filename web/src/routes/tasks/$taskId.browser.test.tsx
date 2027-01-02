import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { page } from '@vitest/browser/context'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { makeGithubLink } from '#components/task/github-link-test-fixtures'
import { makeTaskDetail } from '#components/task/task-row-test-fixtures'
import { makeTimeBlock } from '#components/task/time-block-test-fixtures'
import { allTasksFilter, type TaskDetail } from '#hooks/use-tasks'
import { atIndex } from '#lib/test-utils'
// Import after mocks
import { Route as TaskDetailRoute } from '#routes/tasks/$taskId'
import { MOBILE_VIEWPORT } from '#storybook-config/screenshot-viewports'

const mockTask = makeTaskDetail({
  number: 42,
  title: 'Test task title',
  description: 'Some **markdown** description',
})

const otherMockTask = {
  ...mockTask,
  id: '660e8400-e29b-41d4-a716-446655440001',
  number: 99,
  title: 'Other task title',
  description: 'A completely different description',
}

const mockUseTask = vi.fn()
const mockUseTaskList = vi.fn()
const mockUpdateMutate = vi.fn()
const mockStatusMutate = vi.fn()
const mockCompleteMutate = vi.fn()

const mockParentMutate = vi.fn()
const mockUpdateBlockedByMutate = vi.fn()

vi.mock('#hooks/use-tasks', async (importOriginal) => ({
  // `taskKeys` must stay real — `use-task-mentions.ts` (pulled in by
  // TaskTitleInput) reads it at module load time.
  ...(await importOriginal<typeof import('#hooks/use-tasks')>()),
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- mock delegation
  useTask: (...args: unknown[]) => mockUseTask(...args),
  useUpdateTask: () => ({ mutate: mockUpdateMutate }),
  useUpdateTaskStatus: () => ({ mutate: mockStatusMutate }),
  useCompleteTask: () => ({ mutate: mockCompleteMutate }),
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- mock delegation
  useTaskList: (...args: unknown[]) => mockUseTaskList(...args),
  useUpdateTaskParent: () => ({ mutate: mockParentMutate }),
  useUpdateTaskBlockedBy: () => ({
    mutate: mockUpdateBlockedByMutate,
    isPending: false,
  }),
  useDeleteTask: () => ({ mutate: vi.fn() }),
  useCreateTask: () => ({ mutate: vi.fn(), isPending: false }),
}))

vi.mock('#components/ui/markdown-editor', () => ({
  MarkdownEditor: ({
    placeholder,
    onChange,
    defaultValue,
  }: {
    placeholder?: string
    onChange?: (md: string) => void
    defaultValue?: string
  }) => (
    <textarea
      data-testid="mock-markdown-editor"
      placeholder={placeholder}
      defaultValue={defaultValue}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
}))

// Builds against the real TaskDetailRoute (not a stubbed router) so a test
// can call router.navigate()/router.history.back() on one router instance —
// see routes/projects/$projectId.test.tsx for the same pattern.
async function buildTaskDetailTree(
  queryClient: QueryClient,
  initialEntry: string,
) {
  const rootRoute = createRootRoute()
  // Wires TaskDetailRoute into this local tree the same way the generated
  // routeTree.gen.ts does.
  // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-type-assertion -- mirrors routeTree.gen.ts's own `as any` for wiring a file route into a route tree
  TaskDetailRoute.update({
    id: '/tasks/$taskId',
    path: '/tasks/$taskId',
    getParentRoute: () => rootRoute,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mirrors routeTree.gen.ts's own `as any` for wiring a file route into a route tree
  } as any)
  const tasksIndexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/tasks',
    component: () => null,
  })
  rootRoute.addChildren([TaskDetailRoute, tasksIndexRoute])
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
    // Mirrors index.tsx's router config, since this test relies on the same
    // remount behavior.
    defaultRemountDeps: ({ params }) => params,
  })
  // The router's first route match resolves asynchronously even with no
  // loaders, so router.load() is awaited before render() to avoid an initial
  // blank paint.
  await router.load()
  return {
    router,
    element: (
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    ),
  }
}

async function renderTaskPage(initialEntry = `/tasks/${mockTask.id}`) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const { router, element } = await buildTaskDetailTree(
    queryClient,
    initialEntry,
  )
  const utils = render(element)
  return { ...utils, router }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockUseTaskList.mockReturnValue({ categorized: { all: [] } })
})

describe('TaskPage', () => {
  it('shows loading state', async () => {
    mockUseTask.mockReturnValue({
      data: undefined,
      isLoading: true,
      error: null,
    })
    await renderTaskPage()
    expect(document.querySelector('.animate-spin')).toBeTruthy()
  })

  it('shows error state when task not found', async () => {
    mockUseTask.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: new Error('Not found'),
    })
    await renderTaskPage()
    expect(screen.getByText('Task not found')).toBeInTheDocument()
  })

  it('renders task title', async () => {
    mockUseTask.mockReturnValue({
      data: mockTask,
      isLoading: false,
      error: null,
    })
    await renderTaskPage()
    expect(screen.getAllByText('Test task title').length).toBeGreaterThan(0)
  })

  it('renders breadcrumb with task number', async () => {
    mockUseTask.mockReturnValue({
      data: mockTask,
      isLoading: false,
      error: null,
    })
    await renderTaskPage()
    expect(screen.getAllByText('tasks').length).toBeGreaterThan(0)
    expect(screen.getAllByText('#42').length).toBeGreaterThan(0)
  })

  it('renders description editor with task description', async () => {
    mockUseTask.mockReturnValue({
      data: mockTask,
      isLoading: false,
      error: null,
    })
    await renderTaskPage()
    const editors = screen.getAllByTestId('mock-markdown-editor')
    const editorWithDescription = editors.find(
      (e) =>
        e instanceof HTMLTextAreaElement &&
        e.defaultValue === mockTask.description,
    )
    expect(editorWithDescription).toBeTruthy()
  })

  it('renders status and context fields in the sidebar', async () => {
    mockUseTask.mockReturnValue({
      data: mockTask,
      isLoading: false,
      error: null,
    })
    await renderTaskPage()
    const getActual = () => ({
      statusFields: screen.getAllByText('status').length,
      contextFields: screen.getAllByText('context').length,
    })
    const expected = {
      statusFields: 1,
      contextFields: 1,
    }

    expect(getActual()).toEqual(expected)
  })

  it('allows inline title editing', async () => {
    mockUseTask.mockReturnValue({
      data: mockTask,
      isLoading: false,
      error: null,
    })
    await renderTaskPage()
    const user = userEvent.setup()

    const titleButtons = screen.getAllByText('Test task title')
    await user.click(atIndex(titleButtons, 0))

    const input = screen.getByDisplayValue('Test task title')
    expect(input).toBeInTheDocument()

    await user.clear(input)
    await user.type(input, 'Updated title')
    await user.keyboard('{Enter}')

    expect(mockUpdateMutate).toHaveBeenCalledWith({
      id: mockTask.id,
      input: { title: 'Updated title' },
    })
  })

  it('renders subtasks and links to their detail pages', async () => {
    const baseSubtask = {
      id: 'subtask-001',
      number: 43,
      title: 'Subtask',
      description: null,
      status: 'todo' as const,
      statusReason: null,
      duplicateOfNumber: null,
      blockedByNumbers: [],
      blockedByGithubRefs: [],
      context: 'personal' as const,
      labels: [],
      fieldValues: [],
      startDate: null,
      dueDate: null,
      parentId: mockTask.id,
      parentNumber: mockTask.number,
      projectId: null,
      recurrenceRuleId: null,
      recurrenceRule: null,
      githubLinks: [],
      createdAt: '2026-03-20T00:00:00.000Z',
      updatedAt: '2026-03-20T00:00:00.000Z',
      childCompletionCount: { completed: 0, total: 0 },
      checklistCompletionCount: { completed: 0, total: 0 },
    }
    const subtasks = [
      {
        ...baseSubtask,
        id: 'subtask-001',
        title: 'Finished subtask',
        status: 'completed' as const,
      },
      {
        ...baseSubtask,
        id: 'subtask-002',
        number: 44,
        title: 'Pending subtask',
      },
    ]

    mockUseTask.mockReturnValue({
      data: { ...mockTask, childCompletionCount: { completed: 1, total: 2 } },
      isLoading: false,
      error: null,
    })
    mockUseTaskList.mockImplementation((filter?: { parentId?: string }) =>
      filter?.parentId === mockTask.id
        ? { categorized: { all: subtasks } }
        : { categorized: { all: [] } },
    )

    await renderTaskPage()

    expect(mockUseTaskList).toHaveBeenCalledWith({
      ...allTasksFilter,
      parentId: mockTask.id,
    })

    // The row's title sits inside a larger `<Link>` alongside the status picker
    // and metadata, so match by text and walk up to the anchor.
    const finishedTitles = screen.getAllByText('Finished subtask')
    expect(
      finishedTitles.map((el) => el.closest('a')?.getAttribute('href')),
    ).toEqual(['/tasks/subtask-001'])
    expect(atIndex(finishedTitles, 0)).toHaveClass('line-through')

    const pendingTitles = screen.getAllByText('Pending subtask')
    expect(
      pendingTitles.map((el) => el.closest('a')?.getAttribute('href')),
    ).toEqual(['/tasks/subtask-002'])
    expect(atIndex(pendingTitles, 0)).not.toHaveClass('line-through')

    expect(screen.getAllByText('1/2').length).toBeGreaterThan(0)
  })

  it('remounts the description editor after navigating to a different task while both are cached', async () => {
    mockUseTask.mockImplementation((taskId: string) =>
      taskId === otherMockTask.id
        ? { data: otherMockTask, isLoading: false, error: null }
        : { data: mockTask, isLoading: false, error: null },
    )

    const { router } = await renderTaskPage(`/tasks/${mockTask.id}`)
    const editorsBefore = screen.getAllByTestId('mock-markdown-editor')

    // isLoading stays false for both tasks, matching a real navigation where
    // both are already cached by React Query.
    await act(async () => {
      await router.navigate({
        to: '/tasks/$taskId',
        params: { taskId: otherMockTask.id },
      })
    })

    expect(screen.getAllByText('Other task title').length).toBeGreaterThan(0)
    // The mock editor only reads its initial content once per mount (like
    // the real Crepe editor), so identity change is proof of a remount.
    const editorsAfter = screen.getAllByTestId('mock-markdown-editor')
    editorsAfter.forEach((editor, i) => {
      expect(editor).not.toBe(editorsBefore[i])
    })
  })

  it("shows the original task's description again after navigating back", async () => {
    mockUseTask.mockImplementation((taskId: string) =>
      taskId === otherMockTask.id
        ? { data: otherMockTask, isLoading: false, error: null }
        : { data: mockTask, isLoading: false, error: null },
    )

    const { router } = await renderTaskPage(`/tasks/${mockTask.id}`)
    await act(async () => {
      await router.navigate({
        to: '/tasks/$taskId',
        params: { taskId: otherMockTask.id },
      })
    })
    const editorsAtOther = screen.getAllByTestId('mock-markdown-editor')

    // router.history.back(), not router.navigate() again — TanStack Router
    // reuses the previous match when traversing history this way.
    act(() => {
      router.history.back()
    })

    expect(
      (await screen.findAllByText('Test task title')).length,
    ).toBeGreaterThan(0)
    const editorsAfter = screen.getAllByTestId('mock-markdown-editor')
    editorsAfter.forEach((editor, i) => {
      expect(editor).not.toBe(editorsAtOther[i])
    })
  })
})

// A 900px window leaves a content area too narrow for two columns.
const NARROW_VIEWPORT = { width: 900, height: 800 }

/** Enough rows for the overview to scroll past the title on a phone. */
const manyTimeBlocks = Array.from({ length: 20 }, (_, i) =>
  makeTimeBlock({ id: `block-${String(i)}` }),
)

function showTask(overrides: Partial<TaskDetail> = {}) {
  mockUseTask.mockReturnValue({
    data: { ...mockTask, ...overrides },
    isLoading: false,
    error: null,
  })
}

function selectedTab() {
  return screen.getByRole('tab', { selected: true }).textContent
}

describe('TaskPage tabs', () => {
  afterEach(() => {
    window.scrollTo(0, 0)
  })

  it.each([
    ['', 'overview'],
    ['?tab=steps', 'steps'],
    ['?tab=links', 'links'],
    ['?tab=activity', 'activity'],
    ['?tab=unknown', 'overview'],
  ])('opens the tab named by "%s"', async (search, expected) => {
    await page.viewport(NARROW_VIEWPORT.width, NARROW_VIEWPORT.height)
    showTask()

    await renderTaskPage(`/tasks/${mockTask.id}${search}`)

    expect(selectedTab()).toBe(expected)
  })

  it('returns to the previous screen with one back after switching tabs', async () => {
    await page.viewport(NARROW_VIEWPORT.width, NARROW_VIEWPORT.height)
    showTask()
    const user = userEvent.setup()
    const { router } = await renderTaskPage('/tasks')
    await act(() =>
      router.navigate({
        to: '/tasks/$taskId',
        params: { taskId: mockTask.id },
      }),
    )
    const visited: string[] = []

    for (const name of ['steps', 'links']) {
      await user.click(screen.getByRole('tab', { name }))
      visited.push(router.state.location.href)
    }
    act(() => {
      router.history.back()
    })
    await waitFor(() => {
      expect(router.state.location.pathname).not.toContain(mockTask.id)
    })
    visited.push(router.state.location.href)

    expect(visited).toEqual([
      `/tasks/${mockTask.id}?tab=steps`,
      `/tasks/${mockTask.id}?tab=links`,
      '/tasks',
    ])
  })

  it('shows tabs only while the content area is narrower than 920px', async () => {
    showTask()
    await renderTaskPage()
    const tabsShown: boolean[] = []

    // The content area is the window minus 40px of padding on each side.
    for (const width of [999, 1000]) {
      await page.viewport(width, 800)
      tabsShown.push(screen.queryByRole('tablist') != null)
    }

    expect(tabsShown).toEqual([true, false])
  })

  it('keeps typed text when the window becomes narrow', async () => {
    showTask()
    const user = userEvent.setup()
    await renderTaskPage()
    const comment =
      screen.getByPlaceholderText<HTMLTextAreaElement>('Add a comment...')
    await user.type(comment, 'draft')

    await page.viewport(NARROW_VIEWPORT.width, NARROW_VIEWPORT.height)

    const readComment = () => ({
      connected: comment.isConnected,
      value: comment.value,
    })
    expect(readComment()).toEqual({ connected: true, value: 'draft' })
  })

  it('starts the new panel right below the pinned tabs on a phone', async () => {
    await page.viewport(MOBILE_VIEWPORT.width, MOBILE_VIEWPORT.height)
    showTask({
      timeBlocks: manyTimeBlocks,
      githubLinks: Array.from({ length: 20 }, (_, i) =>
        makeGithubLink({ id: `link-${String(i)}`, number: i + 1 }),
      ),
    })
    const user = userEvent.setup()
    await renderTaskPage()
    window.scrollTo(0, document.documentElement.scrollHeight)

    await user.click(screen.getByRole('tab', { name: /^links/ }))

    const measure = () => {
      const tabs = screen.getByRole('tablist').getBoundingClientRect()
      const panel = screen.getByRole('tabpanel').getBoundingClientRect()
      return { tabsTop: tabs.top, gap: panel.top - tabs.bottom }
    }
    expect(measure()).toEqual({
      tabsTop: 48,
      gap: 0,
    })
  })

  it('shows the title in the phone bar only while the title is scrolled out', async () => {
    await page.viewport(MOBILE_VIEWPORT.width, MOBILE_VIEWPORT.height)
    showTask({ timeBlocks: manyTimeBlocks })
    await renderTaskPage()
    const bar = screen.getByRole('banner')

    window.scrollTo(0, document.documentElement.scrollHeight)
    await waitFor(() => {
      expect(bar.textContent).toBe('tasks/#42Test task title')
    })
    window.scrollTo(0, 0)
    await waitFor(() => {
      expect(bar.textContent).toBe('tasks/#42')
    })
  })

  it('controls the panels shown by each tab', async () => {
    await page.viewport(NARROW_VIEWPORT.width, NARROW_VIEWPORT.height)
    showTask()
    const user = userEvent.setup()
    await renderTaskPage()
    const mismatches: string[] = []

    for (const name of ['steps', 'links', 'activity', 'overview']) {
      const tab = screen.getByRole('tab', { name })
      await user.click(tab)
      const panels = screen.getAllByRole('tabpanel')
      const shown = panels.map((panel) => panel.id).join(' ')
      const controlled = tab.getAttribute('aria-controls')
      const labelled = panels.every(
        (panel) => panel.getAttribute('aria-labelledby') === tab.id,
      )
      if (shown !== controlled || !labelled) mismatches.push(name)
    }

    expect(mismatches).toEqual([])
  })

  it('orders the attribute column after the whole content column', async () => {
    showTask()
    await renderTaskPage()

    const order = screen
      .getAllByRole('tabpanel', { hidden: true })
      .map(
        (panel) =>
          document.getElementById(panel.getAttribute('aria-labelledby') ?? '')
            ?.textContent,
      )

    expect(order).toEqual([
      'overview',
      'steps',
      'links',
      'activity',
      'overview',
    ])
  })

  it.each([
    ['a wide window', { width: 1280, height: 800 }],
    ['a phone', MOBILE_VIEWPORT],
  ])('lines the title up with the body below it on %s', async (_, size) => {
    await page.viewport(size.width, size.height)
    showTask()
    await renderTaskPage()

    // The text itself, since the title button hangs its padding outside.
    const title = document.createRange()
    title.selectNodeContents(screen.getByText('Test task title'))
    const chips = atIndex(screen.getAllByRole('tabpanel'), 0).firstElementChild

    expect(title.getBoundingClientRect().left).toBe(
      chips?.getBoundingClientRect().left,
    )
  })
})
