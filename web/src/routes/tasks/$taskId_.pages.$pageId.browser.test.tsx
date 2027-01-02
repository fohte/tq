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
  TaskPageEditor: ({
    defaultContentEditing = false,
  }: {
    defaultContentEditing?: boolean | undefined
  }) => <p data-testid="editor">{String(defaultContentEditing)}</p>,
}))

const rootRoute = createRootRoute()
// eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-type-assertion -- mirrors routeTree.gen.ts's own `as any` for wiring a file route into a route tree
TaskPageRoute.update({
  id: '/tasks/$taskId_/pages/$pageId',
  path: '/tasks/$taskId/pages/$pageId',
  getParentRoute: () => rootRoute,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mirrors routeTree.gen.ts's own `as any` for wiring a file route into a route tree
} as any)
rootRoute.addChildren([TaskPageRoute])

async function renderRoute(url: string) {
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  await router.load()

  render(<RouterProvider router={router} />)
}

describe('TaskPageView', () => {
  it('links back to the links tab of the task', async () => {
    await renderRoute('/tasks/42/pages/page-001')

    const back = await screen.findByRole('link', { name: 'Back' })
    expect(back.getAttribute('href')).toBe('/tasks/42?tab=links')
  })

  it.each([
    { search: '', editing: 'false' },
    { search: '?edit=true', editing: 'true' },
  ])(
    'opens the content for editing only with `edit` ("$search")',
    async ({ search, editing }) => {
      await renderRoute(`/tasks/42/pages/page-001${search}`)

      const editor = await screen.findByTestId('editor')
      expect(editor.textContent).toEqual(editing)
    },
  )
})
