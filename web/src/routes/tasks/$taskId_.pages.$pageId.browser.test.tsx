import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { Route as TaskPageRoute } from '#routes/tasks/$taskId_.pages.$pageId'

vi.mock('#hooks/use-tasks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#hooks/use-tasks')>()),
  useTask: () => ({ data: undefined }),
}))

vi.mock('#hooks/use-task-pages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#hooks/use-task-pages')>()),
  useTaskPage: () => ({ data: undefined, isLoading: true }),
}))

vi.mock('#components/task/task-page-editor', () => ({
  TaskPageEditor: () => null,
}))

describe('TaskPageView', () => {
  it('links back to the links tab of the task', async () => {
    const rootRoute = createRootRoute()
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-type-assertion -- mirrors routeTree.gen.ts's own `as any` for wiring a file route into a route tree
    TaskPageRoute.update({
      id: '/tasks/$taskId_/pages/$pageId',
      path: '/tasks/$taskId/pages/$pageId',
      getParentRoute: () => rootRoute,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mirrors routeTree.gen.ts's own `as any` for wiring a file route into a route tree
    } as any)
    rootRoute.addChildren([TaskPageRoute])
    const router = createRouter({
      routeTree: rootRoute,
      history: createMemoryHistory({
        initialEntries: ['/tasks/42/pages/page-001'],
      }),
    })
    await router.load()

    render(<RouterProvider router={router} />)

    const back = await screen.findByRole('link', { name: 'Back' })
    expect(back.getAttribute('href')).toBe('/tasks/42?tab=links')
  })
})
