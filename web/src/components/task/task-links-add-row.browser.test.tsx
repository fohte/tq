import { screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  makeGithubBlocker,
  makeResolveGithubUrlResult,
} from '#components/task/github-link-test-fixtures'
import {
  readAlerts,
  renderTaskLinks,
  taskId,
} from '#components/task/task-links-test-fixtures'
import {
  makeTaskDetail,
  makeTaskWithDescription,
} from '#components/task/task-row-test-fixtures'

const existingTask = makeTaskWithDescription({
  id: 'task-blocker-existing',
  title: 'Write the outline',
})
const pickedTask = makeTaskWithDescription({
  id: 'task-blocker-picked',
  number: 2,
  title: 'Collect the examples',
})
const existingBlocker = makeGithubBlocker()
const githubUrl = 'https://github.com/example-team/sample-project/issues/16384'
const resolution = makeResolveGithubUrlResult({
  owner: 'example-team',
  repo: 'sample-project',
  number: 16384,
  url: githubUrl,
  title: 'Document the build process',
})

const task = () =>
  makeTaskDetail({
    blockedBy: [existingTask],
    githubBlockers: [existingBlocker],
  })
const responses = {
  // The task itself and its blocker come back too, and must not be offered.
  'GET /api/tasks': [makeTaskDetail(), existingTask, pickedTask],
  'POST /api/github/resolve': resolution,
}

async function searchBlocker(user: UserEvent, query: string, option: string) {
  await user.click(screen.getByRole('button', { name: 'Add blocker' }))
  await user.type(
    screen.getByPlaceholderText(
      'Search tasks or paste a GitHub issue/PR URL...',
    ),
    query,
  )
  await user.click(await screen.findByText(option))
}

const blockedByRequest = (blockedBy: string[]) => ({
  method: 'PATCH',
  path: `/api/tasks/${taskId}`,
  body: { blockedBy },
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('TaskLinksAddRow', () => {
  it('offers neither the task itself nor a task that already blocks it', async () => {
    await renderTaskLinks(task(), { responses })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Add blocker' }))
    await user.type(
      screen.getByPlaceholderText(
        'Search tasks or paste a GitHub issue/PR URL...',
      ),
      'the',
    )
    const dialog = screen.getByRole('dialog')
    await within(dialog).findByText(pickedTask.title)

    expect(
      [makeTaskDetail(), existingTask, pickedTask]
        .map(({ title }) => title)
        .filter((title) => within(dialog).queryByText(title) != null),
    ).toEqual([pickedTask.title])
  })

  it.each([
    {
      kind: 'a task ahead of the existing blockers',
      query: 'Collect',
      option: 'Collect the examples',
      blockedBy: [pickedTask.id, existingTask.id, existingBlocker.url],
    },
    {
      kind: 'a GitHub URL after the existing blockers',
      query: githubUrl,
      option: 'Document the build process',
      blockedBy: [existingTask.id, existingBlocker.url, githubUrl],
    },
  ])('adds $kind', async ({ query, option, blockedBy }) => {
    const server = await renderTaskLinks(task(), { responses })

    await searchBlocker(userEvent.setup(), query, option)

    await waitFor(() => {
      expect(server.sent).toEqual([blockedByRequest(blockedBy)])
    })
  })

  it('shows a failure to add a blocker under the add row until a retry', async () => {
    const server = await renderTaskLinks(task(), { responses })
    const user = userEvent.setup()
    const add = () => searchBlocker(user, 'Collect', 'Collect the examples')

    server.failing = true
    await add()
    await screen.findByRole('alert')
    const failed = readAlerts()

    server.failing = false
    await add()

    const request = blockedByRequest([
      pickedTask.id,
      existingTask.id,
      existingBlocker.url,
    ])
    const readActual = () => ({
      failed,
      retried: readAlerts(),
      sent: server.sent,
    })
    await waitFor(() => {
      expect(readActual()).toEqual({
        failed: ['Could not add this blocker.'],
        retried: [],
        sent: [request, request],
      })
    })
  })

  it('adds a free-text wait, clearing the previous failure when reopened', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-10T12:00:00'))
    const server = await renderTaskLinks(makeTaskDetail(), {
      responses: { 'GET /api/tasks': [] },
    })
    const user = userEvent.setup()
    const followUpDate = '2026-03-13'
    const open = () =>
      searchBlocker(user, 'Review feedback', 'Wait for “Review feedback”')
    const readForm = () => {
      const dialog = screen.getByRole('dialog', { name: 'Wait for' })
      return {
        body: within(dialog).getByRole<HTMLTextAreaElement>('textbox', {
          name: 'Wait description',
        }).value,
        followUpDate:
          within(dialog).getByLabelText<HTMLInputElement>('Follow-up date')
            .value,
        alerts: readAlerts(dialog),
      }
    }
    const waitForNoDialog = () =>
      waitFor(() => {
        expect(screen.queryByRole('dialog')).toEqual(null)
      })

    server.failing = true
    await open()
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await screen.findByRole('alert')
    const failed = readForm()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitForNoDialog()

    server.failing = false
    await open()
    const reopened = readForm()
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await waitForNoDialog()

    const form = { body: 'Review feedback', followUpDate }
    const request = {
      method: 'POST',
      path: `/api/tasks/${taskId}/waits`,
      body: form,
    }
    const readActual = () => ({ failed, reopened, sent: server.sent })
    expect(readActual()).toEqual({
      failed: { ...form, alerts: ['API request failed: 500'] },
      reopened: { ...form, alerts: [] },
      sent: [request, request],
    })
  })

  it('links an issue or pull request to the task', async () => {
    const server = await renderTaskLinks(makeTaskDetail(), { responses })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Add issue or PR' }))
    await user.type(
      await screen.findByPlaceholderText(
        'https://github.com/owner/repo/issues/123',
      ),
      `${githubUrl}{Enter}`,
    )
    await screen.findByText('Document the build process')
    await user.click(screen.getByRole('button', { name: 'Link' }))

    await waitFor(() => {
      expect(server.sent).toEqual([
        {
          method: 'POST',
          path: `/api/tasks/${taskId}/github-link`,
          body: { url: githubUrl },
        },
      ])
    })
  })
})
