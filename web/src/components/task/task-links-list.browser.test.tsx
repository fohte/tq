import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { makeGithubLink } from '#components/task/github-link-test-fixtures'
import {
  chooseMenuItem,
  findRow,
  readAlerts,
  readGroups,
  renderTaskLinks,
  taskId,
} from '#components/task/task-links-test-fixtures'
import { makeTaskPage } from '#components/task/task-page-test-fixtures'
import {
  makeTaskDetail,
  makeTaskWithDescription,
} from '#components/task/task-row-test-fixtures'
import { makeTaskWait } from '#components/task/task-wait-test-fixtures'
import type { TaskDetail } from '#hooks/use-tasks'

const linked = (number: number) =>
  makeTaskWithDescription({
    id: `task-${String(number)}`,
    number,
    title: `Example task ${String(number)}`,
  })

const page = (number: number) =>
  makeTaskPage({
    id: `page-${String(number)}`,
    taskId,
    title: `Example page ${String(number)}`,
  })

function makeRelations({
  blocks = [],
  mentions = [],
}: {
  blocks?: number[]
  mentions?: number[]
}): Partial<TaskDetail> {
  const mentioned = mentions.map(linked)
  // Only `mentions` carries the order; the linked tasks come split by direction.
  return {
    blocking: blocks.map(linked),
    mentions: mentioned.map(({ id }) => id),
    links: {
      outgoing: mentioned.filter((_, i) => i % 2 === 1),
      incoming: mentioned.filter((_, i) => i % 2 === 0),
    },
  }
}

const pageRows = (...numbers: number[]) =>
  numbers.map((number) => `Page Example page ${String(number)}`)
const taskRows = (...numbers: number[]) =>
  numbers.map((number) => `Task #${String(number)}`)

const readToggles = () =>
  screen
    .queryAllByRole('button', { name: /^show / })
    .map((button) => button.textContent)

const readList = () => ({ groups: readGroups(), toggles: readToggles() })

const press = (group: string, name: string) =>
  userEvent.click(
    within(screen.getByRole('region', { name: group })).getByRole('button', {
      name,
    }),
  )

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TaskLinksList', () => {
  it('lists each kind in one order, with the duplicated task first', async () => {
    const wait = makeTaskWait({ taskId })
    const githubLink = makeGithubLink({ number: 7 })
    await renderTaskLinks(
      makeTaskDetail({
        duplicateOfTask: linked(9),
        waits: [wait],
        waiting: [{ type: 'wait', id: wait.id }],
        githubLinks: [githubLink],
        pages: [page(2), page(1)],
        ...makeRelations({ blocks: [20], mentions: [31, 30] }),
      }),
    )

    const read = () => ({
      groups: readGroups(),
      related: taskRows(9, 20, 31, 30).map((name) => {
        const row = findRow(name)
        return {
          text: row.textContent,
          href: within(row).getByRole('link').getAttribute('href'),
        }
      }),
    })
    expect(read()).toEqual({
      groups: [
        { group: 'duplicate of', rows: taskRows(9) },
        { group: 'waiting', rows: [`Wait: ${wait.label}`] },
        { group: 'github', rows: ['GitHub link fohte/tq#7'] },
        { group: 'pages', rows: pageRows(2, 1) },
        { group: 'blocks', rows: taskRows(20) },
        { group: 'mentions', rows: taskRows(31, 30) },
      ],
      related: [9, 20, 31, 30].map((number) => ({
        text: `Example task ${String(number)}`,
        href: `/tasks/task-${String(number)}`,
      })),
    })
  })

  it('offers no `show more` for what just fits the limit', async () => {
    await renderTaskLinks(
      makeTaskDetail({
        pages: [1, 2, 3].map(page),
        ...makeRelations({ blocks: [20], mentions: [30, 31] }),
      }),
    )

    expect(readList()).toEqual({
      groups: [
        { group: 'pages', rows: pageRows(1, 2, 3) },
        { group: 'blocks', rows: taskRows(20) },
        { group: 'mentions', rows: taskRows(30, 31) },
      ],
      toggles: [],
    })
  })

  it('opens and folds the pages and the related tasks apart', async () => {
    await renderTaskLinks(
      makeTaskDetail({
        pages: [1, 2, 3, 4, 5].map(page),
        ...makeRelations({ blocks: [20], mentions: [30, 31, 32, 33] }),
      }),
    )
    const folded = readList()
    await press('pages', 'show 2 more')
    const pagesOpen = readList()
    await press('mentions', 'show 2 more')
    const bothOpen = readList()
    await press('pages', 'show less')

    const blocks = { group: 'blocks', rows: taskRows(20) }
    const foldedList = {
      groups: [
        { group: 'pages', rows: pageRows(1, 2, 3) },
        blocks,
        { group: 'mentions', rows: taskRows(30, 31) },
      ],
      toggles: ['show 2 more', 'show 2 more'],
    }
    const allPages = { group: 'pages', rows: pageRows(1, 2, 3, 4, 5) }
    const allMentions = { group: 'mentions', rows: taskRows(30, 31, 32, 33) }
    const read = () => ({
      folded,
      pagesOpen,
      bothOpen,
      pagesFolded: readList(),
    })
    expect(read()).toEqual({
      folded: foldedList,
      pagesOpen: {
        groups: [
          allPages,
          blocks,
          { group: 'mentions', rows: taskRows(30, 31) },
        ],
        toggles: ['show less', 'show 2 more'],
      },
      bothOpen: {
        groups: [allPages, blocks, allMentions],
        toggles: ['show less', 'show less'],
      },
      pagesFolded: {
        groups: [
          { group: 'pages', rows: pageRows(1, 2, 3) },
          blocks,
          allMentions,
        ],
        toggles: ['show 2 more', 'show less'],
      },
    })
  })

  it('leaves mentions out and folds under blocks when blocks take the limit', async () => {
    await renderTaskLinks(
      makeTaskDetail(
        makeRelations({ blocks: [20, 21, 22, 23], mentions: [30] }),
      ),
    )
    const folded = readList()
    await press('blocks', 'show 2 more')

    const read = () => ({ folded, opened: readList() })
    expect(read()).toEqual({
      folded: {
        groups: [{ group: 'blocks', rows: taskRows(20, 21, 22) }],
        toggles: ['show 2 more'],
      },
      opened: {
        groups: [
          { group: 'blocks', rows: taskRows(20, 21, 22, 23) },
          { group: 'mentions', rows: taskRows(30) },
        ],
        toggles: ['show less'],
      },
    })
  })

  it('links a page and opens it for editing from its menu', async () => {
    const server = await renderTaskLinks(makeTaskDetail({ pages: [page(1)] }))
    const href = within(findRow('Page Example page 1'))
      .getByRole('link')
      .getAttribute('href')

    await chooseMenuItem(userEvent.setup(), 'Page Example page 1', {
      name: 'edit',
    })

    const path = `/tasks/${taskId}/pages/page-1`
    const read = () => {
      const { pathname, search } = server.router.state.location
      return { href, pathname, search }
    }
    await waitFor(() => {
      expect(read()).toEqual({
        href: path,
        pathname: path,
        search: { edit: true },
      })
    })
  })

  it('keeps a page it could not delete, and drops it after a retry', async () => {
    const server = await renderTaskLinks(
      makeTaskDetail({ pages: [page(1), page(2)] }),
    )
    const user = userEvent.setup()
    const remove = async () => {
      await chooseMenuItem(user, 'Page Example page 1', { name: 'delete…' })
      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name: 'Delete',
        }),
      )
    }
    const read = () => ({ groups: readGroups(), alerts: readAlerts() })

    server.failing = true
    await remove()
    await screen.findByRole('alert')
    const failed = read()

    server.failing = false
    server.task = { ...server.task, pages: [page(2)] }
    await remove()

    const request = {
      method: 'DELETE',
      path: `/api/tasks/${taskId}/pages/page-1`,
    }
    const readAll = () => ({ failed, retried: read(), sent: server.sent })
    await waitFor(() => {
      expect(readAll()).toEqual({
        failed: {
          groups: [{ group: 'pages', rows: pageRows(1, 2) }],
          alerts: ['Could not delete this page.'],
        },
        retried: {
          groups: [{ group: 'pages', rows: pageRows(2) }],
          alerts: [],
        },
        sent: [request, request],
      })
    })
  })

  it('adds an untitled page once, and shows a failure under the add row', async () => {
    const server = await renderTaskLinks(makeTaskDetail({ pages: [page(1)] }))
    const user = userEvent.setup()
    const button = () =>
      screen.getByRole<HTMLButtonElement>('button', { name: 'Add page' })

    server.failing = true
    await user.click(button())
    await screen.findByRole('alert')
    const failed = readAlerts()

    server.failing = false
    server.task = { ...server.task, pages: [page(2), page(1)] }
    let release = () => {}
    server.gate = new Promise<void>((resolve) => {
      release = resolve
    })
    await user.click(button())
    await waitFor(() => {
      expect(button().disabled).toEqual(true)
    })
    release()

    const request = {
      method: 'POST',
      path: `/api/tasks/${taskId}/pages`,
      body: { title: 'Untitled' },
    }
    const read = () => ({
      failed,
      alerts: readAlerts(),
      groups: readGroups(),
      disabled: button().disabled,
      sent: server.sent,
    })
    await waitFor(() => {
      expect(read()).toEqual({
        failed: ['Could not add a page.'],
        alerts: [],
        groups: [{ group: 'pages', rows: pageRows(2, 1) }],
        disabled: false,
        sent: [request, request],
      })
    })
  })
})
