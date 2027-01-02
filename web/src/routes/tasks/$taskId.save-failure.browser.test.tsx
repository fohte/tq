import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { makeTaskDetail } from '#components/task/task-row-test-fixtures'
import { taskKeys } from '#hooks/use-tasks'
import { Route as TaskDetailRoute } from '#routes/tasks/$taskId'

const task = makeTaskDetail({
  title: 'Sample title',
  description: 'Sample body',
})

// Real hooks and a seeded cache, so that only `fetch` decides what fails.
async function renderTaskPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  queryClient.setQueryData(taskKeys.detail(task.id), task)
  const rootRoute = createRootRoute()
  // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-type-assertion -- mirrors routeTree.gen.ts's own `as any` for wiring a file route into a route tree
  TaskDetailRoute.update({
    id: '/tasks/$taskId',
    path: '/tasks/$taskId',
    getParentRoute: () => rootRoute,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mirrors routeTree.gen.ts's own `as any` for wiring a file route into a route tree
  } as any)
  rootRoute.addChildren([TaskDetailRoute])
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: [`/tasks/${task.id}`] }),
  })
  await router.load()
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { queryClient, user: userEvent.setup() }
}

afterEach(() => {
  vi.restoreAllMocks()
  onlineManager.setOnline(true)
})

describe('TaskPage when the server does not answer', () => {
  it.each([
    ['the server cannot be reached', true, 'error'],
    // The refetch waits for the connection instead of failing.
    ['the browser is offline', false, 'success'],
  ])(
    'keeps the typed text and shows the failed save while %s',
    async (_, online, refetched) => {
      vi.spyOn(window, 'fetch').mockRejectedValue(new TypeError('offline'))
      const { queryClient, user } = await renderTaskPage()
      onlineManager.setOnline(online)
      await user.click(
        await screen.findByRole('button', {
          name: 'Edit title and description',
        }),
      )

      await user.type(screen.getByRole('textbox', { name: 'Title' }), ' edited')
      await user.click(screen.getByRole('button', { name: 'done' }))
      await screen.findByRole('alert')
      await waitFor(() => {
        expect(
          queryClient.getQueryState(taskKeys.detail(task.id))?.status,
        ).toBe(refetched)
      })

      const read = () => ({
        saveState: screen.queryByRole('alert')?.textContent,
        title: screen.queryByRole<HTMLTextAreaElement>('textbox', {
          name: 'Title',
        })?.value,
      })
      expect(read()).toEqual({
        saveState: 'not saved',
        title: 'Sample title edited',
      })
    },
    30_000,
  )

  it('says the task is not found once the server says it is gone', async () => {
    vi.spyOn(window, 'fetch').mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: 'Task not found' }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    )
    const { queryClient } = await renderTaskPage()
    await screen.findByRole('button', { name: 'Edit title and description' })

    await queryClient.invalidateQueries({
      queryKey: taskKeys.detail(task.id),
    })

    expect(await screen.findByText('Task not found')).toBeInTheDocument()
  }, 30_000)
})
