import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { expect, vi } from 'vitest'

import {
  TaskLinksAddRow,
  useTaskLinksAdd,
} from '#components/task/task-links-add-row'
import { TaskLinksList } from '#components/task/task-links-list'
import { makeTaskDetail } from '#components/task/task-row-test-fixtures'
import { type TaskDetail, useTask } from '#hooks/use-tasks'
import { clickSelectOption } from '#lib/test-utils'
import { createStoryRouter } from '#storybook-config/story-router'

export const taskId = makeTaskDetail().id

interface SentRequest {
  method: string
  path: string
  body?: unknown
}

function AddRow({ task }: { task: TaskDetail }) {
  return <TaskLinksAddRow links={useTaskLinksAdd(task)} />
}

function TaskLinks() {
  const { data: task } = useTask(taskId)
  if (task == null) return null

  return (
    <>
      <TaskLinksList task={task} />
      <AddRow task={task} />
    </>
  )
}

/**
 * Renders the link rows of a task on top of the real hooks, with only `fetch`
 * faked.
 */
export async function renderTaskLinks(
  task: TaskDetail,
  {
    responses = {},
  }: {
    /** Bodies of the `"<method> <path>"` requests that read data. */
    responses?: Record<string, unknown>
  } = {},
) {
  const server = {
    task,
    failing: false,
    /** Holds back the responses to writes until it settles. */
    gate: Promise.resolve(),
    /** Every request that writes. */
    sent: [] as SentRequest[],
  }

  vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : input,
      location.origin,
    )
    const method = init?.method ?? 'GET'
    const key = `${method} ${url.pathname}`

    if (key === `GET /api/tasks/${taskId}`) return Response.json(server.task)
    if (key in responses) return Response.json(responses[key])
    if (method === 'GET') return Response.json(null, { status: 404 })

    server.sent.push({
      method,
      path: url.pathname,
      ...(typeof init?.body === 'string'
        ? { body: JSON.parse(init.body) as unknown }
        : {}),
    })
    await server.gate
    if (server.failing) {
      return Response.json({ error: 'Example failure' }, { status: 500 })
    }
    // The refetch after this write has to return it, or a checkbox flips back.
    const linkId = /\/github-link\/([^/]+)$/.exec(url.pathname)?.[1]
    if (method === 'PATCH' && linkId != null) {
      const body = server.sent.at(-1)?.body
      const save = <T extends { id: string }>(links: T[]) =>
        links.map((link) =>
          link.id === linkId ? Object.assign({}, link, body) : link,
        )
      server.task = {
        ...server.task,
        githubLinks: save(server.task.githubLinks),
        githubBlockers: save(server.task.githubBlockers),
      }
    }
    return Response.json({})
  })

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createStoryRouter({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <TaskLinks />
      </QueryClientProvider>
    ),
    paths: ['/tasks/$taskId', '/tasks/$taskId/pages/$pageId'],
  })
  await router.load()
  render(<RouterProvider router={router} />)
  await screen.findByRole('button', { name: 'Add blocker' })

  return Object.assign(server, { router })
}

export function findRow(name: string) {
  return screen.getByRole('group', { name })
}

export function readGroups() {
  return screen.queryAllByRole('region').map((section) => ({
    group: section.getAttribute('aria-label'),
    rows: within(section)
      .queryAllByRole('group')
      .map((row) => row.getAttribute('aria-label')),
  }))
}

export function readAlerts(container: HTMLElement = document.body) {
  return within(container)
    .queryAllByRole('alert')
    .map((alert) => alert.textContent)
}

// A closing menu stays in the document until its exit animation ends.
async function waitForNoMenu() {
  await waitFor(() => {
    expect(screen.queryByRole('menu')).toEqual(null)
  })
}

export async function openMenu(user: UserEvent, row: string) {
  await waitForNoMenu()
  await user.click(
    within(findRow(row)).getByRole('button', { name: 'More actions' }),
  )
  return screen.findByRole('menu')
}

export async function closeMenu(user: UserEvent) {
  await user.keyboard('{Escape}')
  await waitForNoMenu()
}

export async function chooseMenuItem(
  user: UserEvent,
  row: string,
  item: { role?: 'menuitemcheckbox'; name: string },
) {
  const menu = await openMenu(user, row)
  await clickSelectOption(
    user,
    within(menu).getByRole(item.role ?? 'menuitem', { name: item.name }),
  )
}
