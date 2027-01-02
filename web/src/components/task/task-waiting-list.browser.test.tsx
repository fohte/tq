import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { page } from '@vitest/browser/context'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  makeGithubBlocker,
  makeGithubLink,
} from '#components/task/github-link-test-fixtures'
import {
  chooseMenuItem,
  closeMenu,
  findRow,
  openMenu,
  readAlerts,
  readGroups,
  renderTaskLinks,
  taskId,
} from '#components/task/task-links-test-fixtures'
import { makeTaskPreview } from '#components/task/task-preview-test-fixtures'
import {
  makeTaskDetail,
  makeTaskWithDescription,
} from '#components/task/task-row-test-fixtures'
import { makeTaskWait } from '#components/task/task-wait-test-fixtures'
import type { TaskDetail } from '#hooks/use-tasks'
import { clickSelectOption } from '#lib/test-utils'
import { MOBILE_VIEWPORT } from '#storybook-config/screenshot-viewports'

const pullRequest = makeGithubLink({
  id: 'link-reply',
  owner: 'example-org',
  repo: 'sample-repo',
  number: 73,
  kind: 'pull_request',
  title: 'Add request validation',
  url: 'https://github.com/example-org/sample-repo/pull/73',
  notifyEvents: ['closed'],
})
const blocker = makeGithubBlocker({
  id: 'blocker-open',
  title: 'Publish the schema',
})
const closedBlocker = makeGithubBlocker({
  id: 'blocker-merged',
  owner: 'sample-group',
  repo: 'sample-cli',
  number: 87,
  state: 'merged',
  title: 'Add the config file option',
})
const taskBlocker = makeTaskWithDescription({
  id: 'task-blocker',
  number: 12,
  title: 'Write the outline',
})

const standaloneWait = makeTaskWait({
  id: 'wait-standalone',
  body: 'Budget approval',
  label: 'Budget approval',
})
const replyWait = makeTaskWait({
  id: 'wait-reply',
  body: null,
  label: 'Reply on the pull request',
  githubLinkId: pullRequest.id,
})
const blockerWait = makeTaskWait({
  id: 'wait-blocker',
  body: null,
  label: 'Reply on the blocker',
  githubLinkId: blocker.id,
})

const STANDALONE_ROW = 'Wait: Budget approval'
const REPLY_ROW = 'GitHub subject PR example-org/sample-repo#73'
const LINK_ROW = 'GitHub link example-org/sample-repo#73'
const BLOCKER_ROW = 'GitHub blocker example-team/sample-project#2048'
const CLOSED_BLOCKER_ROW = 'GitHub blocker sample-group/sample-cli#87'
const TASK_ROW = 'Task blocker #12'
const WAIT_MODE = 'Wait mode for example-team/sample-project#2048'

const waitPath = (waitId: string) => `/api/tasks/${taskId}/waits/${waitId}`
const linkPath = (linkId: string) =>
  `/api/tasks/${taskId}/github-link/${linkId}`

const standaloneTask = (wait = standaloneWait) =>
  makeTaskDetail({ waits: [wait], waiting: [{ type: 'wait', id: wait.id }] })
const replyTask = (wait = replyWait) =>
  makeTaskDetail({
    githubLinks: [pullRequest],
    waits: [wait],
    waiting: [{ type: 'wait', id: wait.id }],
  })
const blockerTask = (waits: TaskDetail['waits'] = []) =>
  makeTaskDetail({
    githubBlockers: [blocker],
    waits,
    waiting: [{ type: 'github', id: blocker.id }],
  })
const taskBlockerTask = () =>
  makeTaskDetail({
    blockedBy: [taskBlocker],
    waiting: [{ type: 'task', id: taskBlocker.id }],
  })

const resolved = {
  resolvedAt: '2099-10-12T00:00:00.000Z',
  acknowledgedAt: null,
}
const acknowledged = {
  resolvedAt: '2099-10-12T00:00:00.000Z',
  acknowledgedAt: '2099-10-12T00:00:00.000Z',
}

function readMenu(menu: HTMLElement) {
  return Array.from(menu.children).flatMap((entry) => {
    const role = entry.getAttribute('role')
    const text = entry.textContent
    if (role === 'separator') return ['---']
    if (text === '') return []
    if (role === 'menuitemcheckbox') {
      const mark = entry.getAttribute('aria-checked') === 'true' ? '[x]' : '[ ]'
      return [`${mark} ${text}`]
    }
    return [role === 'menuitem' ? text : `# ${text}`]
  })
}

const notifyEntries = [
  '# Notify on',
  '[x] closed / merged',
  '[ ] reopened',
  '[ ] new comments',
  '[ ] other activity',
]

async function chooseWaitMode(
  user: UserEvent,
  mode: 'until closed' | 'until reply',
) {
  // A closing listbox stays in the document until its exit animation ends.
  await waitFor(() => {
    expect(screen.queryByRole('listbox')).toEqual(null)
  })
  await user.click(screen.getByRole('combobox', { name: WAIT_MODE }))
  await clickSelectOption(
    user,
    await screen.findByRole('option', { name: mode }),
  )
}

function readRow(name: string) {
  const row = within(findRow(name))
  return {
    actions: row
      .queryAllByRole('button')
      .map((button) => button.getAttribute('aria-label'))
      .filter((label) => label !== 'More actions'),
    waitMode: row.queryByRole('combobox')?.textContent.trim() ?? null,
    waitState: row.queryByText('wait resolved')?.textContent ?? null,
    resolvedOn: row.queryByText('resolved Oct 12, 2099')?.textContent ?? null,
  }
}

function readForm() {
  const dialog = screen.getByRole('dialog')
  const inside = within(dialog)
  return {
    title: inside.getByRole('heading').textContent,
    body: inside.getByRole<HTMLTextAreaElement>('textbox', {
      name: 'Wait description',
    }).value,
    followUpDate:
      inside.getByLabelText<HTMLInputElement>('Follow-up date').value,
    submitDisabled: inside.getByRole<HTMLButtonElement>('button', {
      name: /^(Save|Enable)$/,
    }).disabled,
    alerts: readAlerts(dialog),
  }
}

async function waitForNoDialog() {
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toEqual(null)
  })
}

/** The element that a press in the middle of `text` lands on. */
function hitTest(container: HTMLElement, text: string) {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node != null; node = walker.nextNode()) {
    const start = node.textContent?.indexOf(text) ?? -1
    if (start === -1) continue
    const range = document.createRange()
    range.setStart(node, start)
    range.setEnd(node, start + text.length)
    node.parentElement?.scrollIntoView({ block: 'center' })
    const { x, y, width, height } = range.getBoundingClientRect()
    return document.elementFromPoint(x + width / 2, y + height / 2)
  }
  return null
}

beforeAll(async () => {
  await import('#components/ui/markdown-editor-crepe')
}, 20_000)

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('TaskWaitingList', () => {
  it('renders no group for a task without links', async () => {
    await renderTaskLinks(makeTaskDetail())

    expect(readGroups()).toEqual([])
  })

  it('orders the rows as task.waiting and lists a waited pull request only under waiting', async () => {
    await renderTaskLinks(
      makeTaskDetail({
        githubLinks: [pullRequest],
        githubBlockers: [blocker],
        blockedBy: [taskBlocker],
        waits: [standaloneWait, replyWait],
        waiting: [
          { type: 'github', id: blocker.id },
          { type: 'wait', id: replyWait.id },
          { type: 'task', id: taskBlocker.id },
          { type: 'wait', id: standaloneWait.id },
        ],
      }),
    )

    expect(readGroups()).toEqual([
      {
        group: 'waiting',
        rows: [BLOCKER_ROW, REPLY_ROW, TASK_ROW, STANDALONE_ROW],
      },
    ])
  })

  it('moves a pull request back under github once its reply is acknowledged', async () => {
    const task = replyTask({ ...replyWait, ...resolved })
    const server = await renderTaskLinks(task)
    const before = { groups: readGroups(), row: readRow(REPLY_ROW) }

    server.task = { ...task, waiting: [] }
    await userEvent.setup().click(
      screen.getByRole('button', {
        name: 'Acknowledge wait: Reply on the pull request',
      }),
    )

    const readActual = () => ({
      before,
      after: readGroups(),
      sent: server.sent,
    })
    await waitFor(() => {
      expect(readActual()).toEqual({
        before: {
          groups: [{ group: 'waiting', rows: [REPLY_ROW] }],
          row: {
            actions: ['Acknowledge wait: Reply on the pull request'],
            waitMode: null,
            waitState: 'wait resolved',
            resolvedOn: 'resolved Oct 12, 2099',
          },
        },
        after: [{ group: 'github', rows: [LINK_ROW] }],
        sent: [
          {
            method: 'POST',
            path: `${waitPath(replyWait.id)}/acknowledge`,
          },
        ],
      })
    })
  })

  it('links a pull request wait to GitHub and a task blocker to its task', async () => {
    await renderTaskLinks(
      makeTaskDetail({
        githubLinks: [pullRequest],
        blockedBy: [taskBlocker],
        waits: [replyWait],
        waiting: [
          { type: 'wait', id: replyWait.id },
          { type: 'task', id: taskBlocker.id },
        ],
      }),
    )

    expect(
      screen.getAllByRole('link').map((link) => ({
        href: link.getAttribute('href'),
        title: link.textContent,
      })),
    ).toEqual([
      { href: pullRequest.url, title: 'Add request validation' },
      { href: `/tasks/${taskBlocker.id}`, title: 'Write the outline' },
    ])
  })

  it.each([
    { shape: 'a single paragraph', ending: '' },
    { shape: 'several paragraphs', ending: '\n\nThen tag the release' },
  ])(
    'opens the pull request from the text of a wait body in $shape, leaving its links and task references pressable',
    async ({ ending }) => {
      const fieldsUrl = 'https://example.com/fields'
      await renderTaskLinks(
        replyTask({
          ...replyWait,
          body: `Confirm the [field names](${fieldsUrl}) of tq-101${ending}`,
        }),
        {
          responses: {
            'GET /api/tasks/preview': {
              '101': makeTaskPreview({
                id: 'task-mentioned',
                number: 101,
                title: 'Collect samples',
              }),
            },
          },
        },
      )
      const row = findRow(REPLY_ROW)
      await within(row).findByText('Collect samples')

      const hrefAt = (text: string) =>
        hitTest(row, text)?.closest('a')?.getAttribute('href') ?? null
      const readActual = () => ({
        text: hrefAt('Confirm'),
        link: hrefAt('field names'),
        referenceHitsItsChip:
          hitTest(row, 'Collect samples')?.closest('.inline-reference-chip') !=
          null,
      })

      expect(readActual()).toEqual({
        text: pullRequest.url,
        link: fieldsUrl,
        referenceHitsItsChip: true,
      })
    },
  )

  it.each([
    {
      kind: 'code block',
      block: '```\nnpm run release\n```',
      text: 'release',
      selector: '.milkdown-code-block',
    },
    {
      kind: 'table',
      block: '| field |\n| --- |\n| redirect |',
      text: 'redirect',
      selector: '.milkdown-table-block',
    },
  ])(
    'leaves a $kind in a wait body on a pull request row pressable',
    async ({ block, text, selector }) => {
      await renderTaskLinks(
        replyTask({ ...replyWait, body: `Then run:\n\n${block}` }),
      )
      const row = findRow(REPLY_ROW)
      await waitFor(() => {
        expect(row.querySelector(selector) != null).toEqual(true)
      })

      expect(hitTest(row, text)?.closest(selector) != null).toEqual(true)
    },
  )

  it.each([
    {
      kind: 'a standalone wait',
      task: standaloneTask(),
      row: STANDALONE_ROW,
      entries: ['edit', 'delete…'],
    },
    {
      kind: 'a pull request reply wait',
      task: replyTask(),
      row: REPLY_ROW,
      entries: ['edit', 'delete…', '---', ...notifyEntries, '---', 'unlink'],
    },
    {
      kind: 'a GitHub blocker with a reply wait',
      task: blockerTask([blockerWait]),
      row: BLOCKER_ROW,
      entries: ['edit', '---', ...notifyEntries, '---', 'remove blocker'],
    },
    {
      kind: 'a GitHub blocker without a reply wait',
      task: blockerTask(),
      row: BLOCKER_ROW,
      entries: [...notifyEntries, '---', 'remove blocker'],
    },
    {
      kind: 'a task blocker',
      task: taskBlockerTask(),
      row: TASK_ROW,
      entries: ['remove blocker'],
    },
  ])('offers the menu entries of $kind', async ({ task, row, entries }) => {
    await renderTaskLinks(task)

    const menu = await openMenu(userEvent.setup(), row)

    expect(readMenu(menu)).toEqual(entries)
  })

  it.each([
    { statusReason: 'completed' as const, name: 'completed' },
    { statusReason: 'not_planned' as const, name: 'not planned' },
    { statusReason: 'duplicate' as const, name: 'duplicate' },
  ])(
    'draws the $name glyph of a task blocker as large as the other row icons',
    async ({ statusReason, name }) => {
      const closed = { ...taskBlocker, status: 'completed' as const }
      await renderTaskLinks(
        makeTaskDetail({
          blockedBy: [{ ...closed, statusReason }],
          waiting: [{ type: 'task', id: closed.id }],
        }),
      )

      const glyph = within(findRow(TASK_ROW)).getByRole('img', { name })
      const readActual = () => {
        const rect = glyph.querySelector('svg')?.getBoundingClientRect()
        return { width: rect?.width, height: rect?.height }
      }

      expect(readActual()).toEqual({ width: 16, height: 16 })
    },
  )

  it('shows the wait mode select only on an open GitHub blocker', async () => {
    const closed = makeGithubBlocker({
      id: 'blocker-closed',
      owner: 'sample-group',
      repo: 'sample-docs',
      number: 5,
      kind: 'issue',
      state: 'closed',
    })
    await renderTaskLinks(
      makeTaskDetail({
        githubBlockers: [blocker, closedBlocker, closed],
        waiting: [
          { type: 'github', id: blocker.id },
          { type: 'github', id: closedBlocker.id },
          { type: 'github', id: closed.id },
        ],
      }),
    )

    expect(
      screen
        .queryAllByRole('combobox')
        .map((select) => select.getAttribute('aria-label')),
    ).toEqual([WAIT_MODE])
  })

  it.each([
    {
      state: 'a resolved reply on an open blocker',
      blocker,
      row: BLOCKER_ROW,
      wait: { ...blockerWait, ...resolved },
      expected: {
        actions: ['Acknowledge wait: Reply on the blocker'],
        waitMode: null,
        waitState: 'wait resolved',
        resolvedOn: 'resolved Oct 12, 2099',
      },
    },
    {
      state: 'an acknowledged reply on an open blocker',
      blocker,
      row: BLOCKER_ROW,
      wait: { ...blockerWait, ...acknowledged },
      expected: {
        actions: [],
        waitMode: 'until closed',
        waitState: null,
        resolvedOn: null,
      },
    },
    {
      state: 'an acknowledged reply on a closed blocker',
      blocker: closedBlocker,
      row: CLOSED_BLOCKER_ROW,
      wait: {
        ...blockerWait,
        githubLinkId: closedBlocker.id,
        ...acknowledged,
      },
      expected: {
        actions: [],
        waitMode: null,
        waitState: null,
        resolvedOn: 'resolved Oct 12, 2099',
      },
    },
  ])('shows $state', async ({ blocker, row, wait, expected }) => {
    await renderTaskLinks(
      makeTaskDetail({
        githubBlockers: [blocker],
        waits: [wait],
        waiting: [{ type: 'github', id: blocker.id }],
      }),
    )

    expect(readRow(row)).toEqual(expected)
  })

  it('acts on the active reply wait when an earlier one was acknowledged', async () => {
    const earlier = {
      ...blockerWait,
      id: 'wait-earlier',
      label: 'Earlier reply',
      ...acknowledged,
    }
    const server = await renderTaskLinks(blockerTask([earlier, blockerWait]))
    const user = userEvent.setup()
    const row = readRow(BLOCKER_ROW)

    await chooseWaitMode(user, 'until closed')

    const readActual = () => ({ row, sent: server.sent })
    await waitFor(() => {
      expect(readActual()).toEqual({
        row: {
          actions: ['Resolve wait: Reply on the blocker'],
          waitMode: 'until reply',
          waitState: null,
          resolvedOn: null,
        },
        sent: [{ method: 'DELETE', path: waitPath(blockerWait.id) }],
      })
    })
  })

  it.each([
    { input: '', extra: {} },
    {
      input: 'Confirm the field names',
      extra: { body: 'Confirm the field names' },
    },
  ])(
    'enables a reply wait on a blocker with the body "$input"',
    async ({ input, extra }) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-03-10T12:00:00'))
      const server = await renderTaskLinks(blockerTask())
      const user = userEvent.setup()
      const followUpDate = '2026-03-13'

      await chooseWaitMode(user, 'until reply')
      const form = readForm()
      if (input !== '') {
        await user.type(
          screen.getByRole('textbox', { name: 'Wait description' }),
          input,
        )
      }
      await user.click(screen.getByRole('button', { name: 'Enable' }))
      await waitForNoDialog()

      const readActual = () => ({ form, sent: server.sent })
      expect(readActual()).toEqual({
        form: {
          title: 'Wait for GitHub reply',
          body: '',
          followUpDate,
          submitDisabled: false,
          alerts: [],
        },
        sent: [
          {
            method: 'POST',
            path: `/api/tasks/${taskId}/waits`,
            body: { followUpDate, githubUrl: blocker.url, ...extra },
          },
        ],
      })
    },
  )

  it('keeps the reply wait dialog open on failure and clears the error when reopened', async () => {
    const server = await renderTaskLinks(blockerTask())
    server.failing = true
    const user = userEvent.setup()
    const enable = () => chooseWaitMode(user, 'until reply')

    await enable()
    await user.click(screen.getByRole('button', { name: 'Enable' }))
    await screen.findByRole('alert')
    const failed = readForm().alerts
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitForNoDialog()
    await enable()

    const readActual = () => ({ failed, reopened: readForm().alerts })
    expect(readActual()).toEqual({
      failed: ['API request failed: 500'],
      reopened: [],
    })
  })

  it('edits a wait, keeping the dialog open until the change is saved', async () => {
    const server = await renderTaskLinks(standaloneTask())
    const user = userEvent.setup()
    const edit = () => chooseMenuItem(user, STANDALONE_ROW, { name: 'edit' })

    await edit()
    const opened = readForm()
    const body = screen.getByRole('textbox', { name: 'Wait description' })
    await user.clear(body)
    const emptied = readForm().submitDisabled
    await user.type(body, 'Budget sign-off')

    server.failing = true
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('alert')
    const failed = readForm().alerts

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitForNoDialog()
    await edit()
    const reopened = readForm().alerts

    server.failing = false
    await user.clear(screen.getByRole('textbox', { name: 'Wait description' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Wait description' }),
      'Budget sign-off',
    )
    fireEvent.change(screen.getByLabelText('Follow-up date'), {
      target: { value: '2099-11-02' },
    })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitForNoDialog()

    const request = (followUpDate: string) => ({
      method: 'PATCH',
      path: waitPath(standaloneWait.id),
      body: { body: 'Budget sign-off', followUpDate },
    })
    const readActual = () => ({
      opened,
      emptied,
      failed,
      reopened,
      sent: server.sent,
    })
    expect(readActual()).toEqual({
      opened: {
        title: 'Edit wait',
        body: 'Budget approval',
        followUpDate: '2099-10-13',
        submitDisabled: false,
        alerts: [],
      },
      emptied: true,
      failed: ['API request failed: 500'],
      reopened: [],
      sent: [request('2099-10-13'), request('2099-11-02')],
    })
  })

  it.each([
    {
      kind: 'a pull request',
      task: replyTask(),
      row: REPLY_ROW,
      wait: replyWait,
    },
    {
      kind: 'a blocker',
      task: blockerTask([blockerWait]),
      row: BLOCKER_ROW,
      wait: blockerWait,
    },
  ])(
    'saves only the follow-up date of a wait without a body on $kind',
    async ({ task, row, wait }) => {
      const server = await renderTaskLinks(task)
      const user = userEvent.setup()

      await chooseMenuItem(user, row, { name: 'edit' })
      const form = readForm()
      await user.click(screen.getByRole('button', { name: 'Save' }))
      await waitForNoDialog()

      const readActual = () => ({ form, sent: server.sent })
      expect(readActual()).toEqual({
        form: {
          title: 'Edit wait',
          body: '',
          followUpDate: '2099-10-13',
          submitDisabled: false,
          alerts: [],
        },
        sent: [
          {
            method: 'PATCH',
            path: waitPath(wait.id),
            body: { followUpDate: '2099-10-13' },
          },
        ],
      })
    },
  )

  it.each([
    {
      kind: 'a standalone wait',
      task: standaloneTask(),
      row: STANDALONE_ROW,
      wait: standaloneWait,
      description:
        'Are you sure you want to delete this wait? This action cannot be undone.',
    },
    {
      kind: 'a wait on a pull request',
      task: replyTask(),
      row: REPLY_ROW,
      wait: replyWait,
      description:
        'Are you sure you want to delete the wait on sample-repo#73? The PR stays on this task. This action cannot be undone.',
    },
  ])(
    'deletes $kind after confirmation',
    async ({ task, row, wait, description }) => {
      const server = await renderTaskLinks(task)
      const user = userEvent.setup()

      await chooseMenuItem(user, row, { name: 'delete…' })
      const dialog = await screen.findByRole('dialog', { name: 'Delete wait' })
      const confirmation = {
        description: within(dialog).getByText(/^Are you sure/).textContent,
        sentBeforeConfirm: [...server.sent],
      }
      await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

      const readActual = () => ({ confirmation, sent: server.sent })
      await waitFor(() => {
        expect(readActual()).toEqual({
          confirmation: { description, sentBeforeConfirm: [] },
          sent: [{ method: 'DELETE', path: waitPath(wait.id) }],
        })
      })
    },
  )

  const click = (name: string) => async () => {
    await userEvent.setup().click(screen.getByRole('button', { name }))
  }
  const deleteFrom = (row: string) => async () => {
    const user = userEvent.setup()
    await chooseMenuItem(user, row, { name: 'delete…' })
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    await waitForNoDialog()
  }
  const choose = (row: string, name: string) => async () => {
    await chooseMenuItem(userEvent.setup(), row, { name })
  }
  const toggleReopened = (row: string) => async () => {
    const user = userEvent.setup()
    await chooseMenuItem(user, row, {
      role: 'menuitemcheckbox',
      name: 'reopened',
    })
    await closeMenu(user)
  }
  const untilClosed = () => chooseWaitMode(userEvent.setup(), 'until closed')
  const notifyRequest = (linkId: string) => ({
    method: 'PATCH',
    path: linkPath(linkId),
    body: { notifyEvents: ['closed', 'reopened'] },
  })
  const removeBlockerRequest = {
    method: 'PATCH',
    path: `/api/tasks/${taskId}`,
    body: { blockedBy: [] },
  }

  it.each([
    {
      action: 'resolving a wait',
      task: standaloneTask(),
      row: STANDALONE_ROW,
      run: click('Resolve wait: Budget approval'),
      request: {
        method: 'POST',
        path: `${waitPath(standaloneWait.id)}/resolve`,
      },
      message: 'Could not resolve this wait.',
    },
    {
      action: 'acknowledging a wait',
      task: standaloneTask({ ...standaloneWait, ...resolved }),
      row: STANDALONE_ROW,
      run: click('Acknowledge wait: Budget approval'),
      request: {
        method: 'POST',
        path: `${waitPath(standaloneWait.id)}/acknowledge`,
      },
      message: 'Could not acknowledge this wait.',
    },
    {
      action: 'acknowledging a reply on a blocker',
      task: blockerTask([{ ...blockerWait, ...resolved }]),
      row: BLOCKER_ROW,
      run: click('Acknowledge wait: Reply on the blocker'),
      request: {
        method: 'POST',
        path: `${waitPath(blockerWait.id)}/acknowledge`,
      },
      message: 'Could not acknowledge this wait.',
    },
    {
      action: 'deleting a standalone wait',
      task: standaloneTask(),
      row: STANDALONE_ROW,
      run: deleteFrom(STANDALONE_ROW),
      request: { method: 'DELETE', path: waitPath(standaloneWait.id) },
      message: 'Could not delete this wait.',
    },
    {
      action: 'deleting a reply wait',
      task: replyTask(),
      row: REPLY_ROW,
      run: deleteFrom(REPLY_ROW),
      request: { method: 'DELETE', path: waitPath(replyWait.id) },
      message: 'Could not delete this wait.',
    },
    {
      action: 'changing the wait mode to until closed',
      task: blockerTask([blockerWait]),
      row: BLOCKER_ROW,
      run: untilClosed,
      request: { method: 'DELETE', path: waitPath(blockerWait.id) },
      message: 'Could not change this wait.',
    },
    {
      action: 'removing a task blocker',
      task: taskBlockerTask(),
      row: TASK_ROW,
      run: choose(TASK_ROW, 'remove blocker'),
      request: removeBlockerRequest,
      message: 'Could not remove this blocker.',
    },
    {
      action: 'removing a GitHub blocker',
      task: blockerTask(),
      row: BLOCKER_ROW,
      run: choose(BLOCKER_ROW, 'remove blocker'),
      request: removeBlockerRequest,
      message: 'Could not remove this blocker.',
    },
    {
      action: 'unlinking a pull request',
      task: replyTask(),
      row: REPLY_ROW,
      run: choose(REPLY_ROW, 'unlink'),
      request: { method: 'DELETE', path: linkPath(pullRequest.id) },
      message: 'Could not unlink sample-repo#73.',
    },
    {
      action: 'changing notifications of a reply wait',
      task: replyTask(),
      row: REPLY_ROW,
      run: toggleReopened(REPLY_ROW),
      request: notifyRequest(pullRequest.id),
      message: 'Could not change notifications.',
    },
    {
      action: 'changing notifications of a blocker',
      task: blockerTask(),
      row: BLOCKER_ROW,
      run: toggleReopened(BLOCKER_ROW),
      request: notifyRequest(blocker.id),
      message: 'Could not change notifications.',
    },
  ])(
    'shows the failure of $action on its row until a retry',
    async ({ task, row, run, request, message }) => {
      const server = await renderTaskLinks(task)

      server.failing = true
      await run()
      await within(findRow(row)).findByRole('alert')
      const failed = readAlerts(findRow(row))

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

  it('removes only the selected blocker', async () => {
    const server = await renderTaskLinks(
      makeTaskDetail({
        blockedBy: [taskBlocker],
        githubBlockers: [blocker, closedBlocker],
        waiting: [{ type: 'github', id: blocker.id }],
      }),
    )

    await chooseMenuItem(userEvent.setup(), BLOCKER_ROW, {
      name: 'remove blocker',
    })

    await waitFor(() => {
      expect(server.sent).toEqual([
        {
          method: 'PATCH',
          path: `/api/tasks/${taskId}`,
          body: { blockedBy: [taskBlocker.id, closedBlocker.url] },
        },
      ])
    })
  })

  it('blocks other blocker changes while one is being saved', async () => {
    const server = await renderTaskLinks(
      makeTaskDetail({
        blockedBy: [taskBlocker],
        githubBlockers: [blocker],
        waiting: [
          { type: 'task', id: taskBlocker.id },
          { type: 'github', id: blocker.id },
        ],
      }),
    )
    const user = userEvent.setup()
    let release = () => {}
    server.gate = new Promise((resolve) => {
      release = resolve
    })

    await chooseMenuItem(user, TASK_ROW, { name: 'remove blocker' })
    const addDisabled = () =>
      screen.getByRole<HTMLButtonElement>('button', { name: 'Add blocker' })
        .disabled
    await waitFor(() => {
      expect(addDisabled()).toEqual(true)
    })
    const menu = await openMenu(user, BLOCKER_ROW)
    const removeDisabled = within(menu)
      .getByRole('menuitem', { name: 'remove blocker' })
      .getAttribute('aria-disabled')
    await closeMenu(user)
    release()

    const readActual = () => ({
      removeDisabled,
      addDisabled: addDisabled(),
    })
    await waitFor(() => {
      expect(readActual()).toEqual({
        removeDisabled: 'true',
        addDisabled: false,
      })
    })
  })

  it('keeps the phone sheet open while notification events are toggled', async () => {
    await page.viewport(MOBILE_VIEWPORT.width, MOBILE_VIEWPORT.height)
    const server = await renderTaskLinks(blockerTask())
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'More actions' }))
    const sheet = await screen.findByRole('dialog')
    await user.click(within(sheet).getByRole('checkbox', { name: 'reopened' }))

    const readSheet = () => ({
      checked: within(sheet)
        .queryAllByRole('checkbox', { checked: true })
        .map((checkbox) => checkbox.textContent),
      open: screen.queryByRole('dialog') === sheet,
      sent: server.sent,
    })
    await waitFor(() => {
      expect(readSheet()).toEqual({
        checked: ['closed / merged', 'reopened'],
        open: true,
        sent: [notifyRequest(blocker.id)],
      })
    })
  })
})
