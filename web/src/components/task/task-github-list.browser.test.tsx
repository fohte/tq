import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { makeGithubLink } from '#components/task/github-link-test-fixtures'
import {
  chooseMenuItem,
  closeMenu,
  findRow,
  openMenu,
  readAlerts,
  renderTaskLinks,
  taskId,
} from '#components/task/task-links-test-fixtures'
import { makeTaskDetail } from '#components/task/task-row-test-fixtures'

const link = makeGithubLink({
  id: 'link-example',
  owner: 'example',
  repo: 'repository',
  number: 7319,
  title: 'Describe the retry policy',
  url: 'https://github.com/example/repository/issues/7319',
  notifyEvents: [],
})
const ROW = 'GitHub link example/repository#7319'
const linkPath = `/api/tasks/${taskId}/github-link/${link.id}`

function readMenu(menu: HTMLElement) {
  return {
    checkboxes: within(menu)
      .getAllByRole('menuitemcheckbox')
      .map((item) => [item.textContent, item.getAttribute('aria-checked')]),
    items: within(menu)
      .getAllByRole('menuitem')
      .map((item) => item.textContent),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TaskGithubList', () => {
  it('links to GitHub and offers the notify events and unlink', async () => {
    await renderTaskLinks(makeTaskDetail({ githubLinks: [link] }))
    const anchor = within(findRow(ROW)).getByRole('link')
    const href = anchor.getAttribute('href')

    const menu = await openMenu(userEvent.setup(), ROW)

    const readActual = () => ({ href, menu: readMenu(menu) })
    expect(readActual()).toEqual({
      href: link.url,
      menu: {
        checkboxes: [
          ['closed / merged', 'false'],
          ['reopened', 'false'],
          ['new comments', 'false'],
          ['other activity', 'false'],
        ],
        items: ['unlink'],
      },
    })
  })

  it('saves the notify events in display order while the menu stays open', async () => {
    const server = await renderTaskLinks(
      makeTaskDetail({ githubLinks: [link] }),
    )
    const user = userEvent.setup()
    const menu = await openMenu(user, ROW)
    const toggle = async (name: string) => {
      const item = within(menu).getByRole('menuitemcheckbox', { name })
      await waitFor(() => {
        expect(item.getAttribute('aria-disabled')).not.toEqual('true')
      })
      const checked = item.getAttribute('aria-checked') === 'true'
      await user.click(item)
      await waitFor(() => {
        expect(item.getAttribute('aria-checked')).toEqual(String(!checked))
      })
    }

    await toggle('new comments')
    await toggle('closed / merged')
    await toggle('closed / merged')

    const request = (notifyEvents: string[]) => ({
      method: 'PATCH',
      path: linkPath,
      body: { notifyEvents },
    })
    expect(server.sent).toEqual([
      request(['comments']),
      request(['closed', 'comments']),
      request(['comments']),
    ])
  })

  it.each([
    {
      action: 'unlinking',
      item: { name: 'unlink' },
      request: { method: 'DELETE', path: linkPath },
      message: 'Could not unlink repository#7319.',
    },
    {
      action: 'changing notifications',
      item: { role: 'menuitemcheckbox' as const, name: 'reopened' },
      request: {
        method: 'PATCH',
        path: linkPath,
        body: { notifyEvents: ['reopened'] },
      },
      message: 'Could not change notifications.',
    },
  ])(
    'shows the failure of $action on its row until a retry',
    async ({ item, request, message }) => {
      const server = await renderTaskLinks(
        makeTaskDetail({ githubLinks: [link] }),
      )
      const user = userEvent.setup()
      const run = async () => {
        await chooseMenuItem(user, ROW, item)
        if (screen.queryByRole('menu') != null) await closeMenu(user)
      }

      server.failing = true
      await run()
      await within(findRow(ROW)).findByRole('alert')
      const failed = readAlerts(findRow(ROW))

      server.failing = false
      await run()

      const readActual = () => ({
        failed,
        retried: readAlerts(),
        sent: server.sent,
      })
      await waitFor(() => {
        expect(readActual()).toEqual({
          failed: [message],
          retried: [],
          sent: [request, request],
        })
      })
    },
  )
})
