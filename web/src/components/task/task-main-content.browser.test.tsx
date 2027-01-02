import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { page } from '@vitest/browser/context'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AppLayout } from '#components/layout/app-layout'
import { makePrioritySettings } from '#components/task/priority-settings-test-fixtures'
import { TaskMainContent } from '#components/task/task-detail'
import { makeTaskDetail } from '#components/task/task-row-test-fixtures'
import { ALL_PROJECTS_FILTER, projectKeys } from '#hooks/use-projects'
import { DAY_QUEUE_KEY, queueKeys, WEEK_QUEUE_KEY } from '#hooks/use-queues'
import type { TaskDetail } from '#hooks/use-tasks'
import { allTasksFilter, taskKeys } from '#hooks/use-tasks'
import { formatLocalDate } from '#lib/date-range'
import {
  activityKeys,
  commentKeys,
  labelKeys,
  prioritySettingsKeys,
  savedViewKeys,
} from '#lib/query-keys'
import { assertDefined, waitForEditorFocus } from '#lib/test-utils'
import { MOBILE_VIEWPORT } from '#storybook-config/screenshot-viewports'

// AppLayout mounts Sidebar/StatusLine, which read queries beyond
// TaskMainContent's own.
function seedAppLayoutQueries(queryClient: QueryClient, task: TaskDetail) {
  // Matches useCurrentContext's default (no session-open-settings written yet).
  const context = 'personal'
  const todayStr = formatLocalDate(new Date())

  queryClient.setQueryData(commentKeys.all(task.id), [])
  queryClient.setQueryData(activityKeys.all(task.id), [])
  queryClient.setQueryData(taskKeys.list(allTasksFilter), [])
  queryClient.setQueryData(
    taskKeys.list({
      view: 'row',
      context,
      status: 'all',
      limit: 'unlimited',
    }),
    [],
  )
  queryClient.setQueryData(
    taskKeys.list({
      view: 'row',
      context,
      status: 'todo',
      limit: 'unlimited',
    }),
    [],
  )
  queryClient.setQueryData(labelKeys.list({ context }), [])
  queryClient.setQueryData(prioritySettingsKeys.all, makePrioritySettings())
  queryClient.setQueryData(projectKeys.list(ALL_PROJECTS_FILTER), [])
  queryClient.setQueryData(projectKeys.list({ context, status: 'all' }), [])
  queryClient.setQueryData(savedViewKeys.list({ context }), [])
  // SidebarPlanField reads both via useTaskPlan.
  queryClient.setQueryData(queueKeys.items(DAY_QUEUE_KEY, todayStr), [])
  queryClient.setQueryData(queueKeys.items(WEEK_QUEUE_KEY, todayStr), [])
}

// The router's first route match resolves asynchronously even with no
// loaders, so router.load() is awaited before render() to avoid an initial
// blank paint (see https://tanstack.com/router/latest/docs/framework/react/guide/testing).
async function renderMobileTaskDetail(task: TaskDetail, nextTask?: TaskDetail) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  seedAppLayoutQueries(queryClient, task)

  // Swaps the task without a remount, as the route does for a cached task.
  function Page() {
    const [shown, setShown] = useState(task)
    return (
      <AppLayout>
        <div className="flex h-full flex-col overflow-y-auto">
          {nextTask != null && (
            <button
              type="button"
              onClick={() => {
                setShown(nextTask)
              }}
            >
              show the next task
            </button>
          )}
          <TaskMainContent
            task={shown}
            tab="overview"
            onTabChange={() => {}}
            pages={[]}
            subtasks={[]}
            sessions={[]}
          />
        </div>
      </AppLayout>
    )
  }

  const rootRoute = createRootRoute({
    validateSearch: (search: Record<string, unknown>) => search,
    component: Page,
  })
  // Registered so Sidebar/BottomTabBar Links to these paths resolve, mirroring
  // task-main-content.stories.tsx's Providers.
  const childPaths = [
    '/tasks',
    '/tasks/$taskId',
    '/tasks/$taskId/pages/$pageId',
  ]
  rootRoute.addChildren(
    childPaths.map((path) =>
      createRoute({
        getParentRoute: () => rootRoute,
        path,
        component: () => null,
      }),
    ),
  )
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()

  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

function shrinkVisualViewportForKeyboard(height: number) {
  const visualViewport = assertDefined(
    window.visualViewport,
    'browsers used for these tests always provide visualViewport',
  )
  vi.spyOn(visualViewport, 'height', 'get').mockReturnValue(height)
  visualViewport.dispatchEvent(new Event('resize'))
  return visualViewport
}

async function focusTaskDescriptionEditor(
  user: ReturnType<typeof userEvent.setup>,
  root: ParentNode,
) {
  const editor = await waitFor(
    () =>
      assertDefined(
        root.querySelector('.milkdown .ProseMirror'),
        'the task description renders its Markdown editor',
      ),
    { timeout: 10_000 },
  )
  await user.click(
    screen.getByRole('button', { name: 'Edit title and description' }),
  )
  // The pencil focuses the title, so the description takes a click.
  await user.click(editor)
  await waitForEditorFocus(editor)
}

afterEach(() => {
  vi.restoreAllMocks()
})

// Regression checks: the fix lives in AppLayout's own root element, which is
// why these render through the real AppLayout rather than a standalone mimic.
describe('TaskMainContent on mobile with the on-screen keyboard open', () => {
  it('does not scroll the window while typing', async () => {
    await page.viewport(MOBILE_VIEWPORT.width, MOBILE_VIEWPORT.height)
    const user = userEvent.setup()
    const { container } = await renderMobileTaskDetail(makeTaskDetail())

    await focusTaskDescriptionEditor(user, container)
    shrinkVisualViewportForKeyboard(200)
    const scrollBySpy = vi
      .spyOn(window, 'scrollBy')
      .mockImplementation(() => {})

    await user.keyboard('!')

    expect(scrollBySpy).not.toHaveBeenCalled()
  })

  it('keeps the caret above the shrunk viewport while typing many lines', async () => {
    await page.viewport(MOBILE_VIEWPORT.width, MOBILE_VIEWPORT.height)
    const user = userEvent.setup()
    const { container } = await renderMobileTaskDetail(makeTaskDetail())

    await focusTaskDescriptionEditor(user, container)
    const visualViewport = shrinkVisualViewportForKeyboard(200)

    // A character follows each newline: a collapsed range at an empty line
    // reports an empty (all-zero) bounding rect in Chromium.
    await user.keyboard('{Enter}x'.repeat(30))

    const selection = assertDefined(
      window.getSelection(),
      'a focused contenteditable always has an active selection',
    )
    const caretRect = selection.getRangeAt(0).getBoundingClientRect()

    expect(caretRect.bottom).toBeLessThanOrEqual(visualViewport.height)
  })
})

describe('TaskMainContent when the task changes', () => {
  it('does not carry a failed save over to the next task', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(new Response('{}', { status: 500 })),
    )
    const user = userEvent.setup()
    const first = makeTaskDetail({ dueDate: null })
    await renderMobileTaskDetail(first, { ...first, id: 'next-task' })
    await user.click(await screen.findByRole('button', { name: 'Set due' }))
    await user.click(
      within(screen.getByRole('listbox', { name: 'due' })).getByText('today'),
    )
    await screen.findByText('Could not set due.')

    await user.click(screen.getByRole('button', { name: 'show the next task' }))

    expect(screen.queryByText('Could not set due.')).toBeNull()
  })
})
