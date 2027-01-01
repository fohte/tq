import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  makeGithubBlocker,
  makeGithubLink,
  makeResolveGithubUrlResult,
} from '#components/task/github-link-test-fixtures'
import { TaskDependenciesSection } from '#components/task/task-dependencies-section'
import { makeTaskWithDescription } from '#components/task/task-row-test-fixtures'
import { makeTaskWait } from '#components/task/task-wait-test-fixtures'
import {
  useResolveGithubUrlQuery,
  useUpdateGithubLinkNotifyEvents,
} from '#hooks/use-github-link'
import { useSearchTaskByIdOrNumber, useSearchTasks } from '#hooks/use-search'
import {
  useAcknowledgeTaskWait,
  useCreateTaskWait,
  useDeleteTaskWait,
  useResolveTaskWait,
  useUpdateTaskWait,
} from '#hooks/use-task-waits'
import { useUpdateTaskBlockedBy } from '#hooks/use-tasks'
import { addLocalDays, formatLocalDate } from '#lib/date-range'
import {
  assertDefined,
  partialMutation,
  waitForEditorFocus,
} from '#lib/test-utils'
import { createStoryRouter } from '#storybook-config/story-router'

vi.mock('#hooks/use-github-link', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('#hooks/use-github-link')>()
  return {
    ...original,
    useResolveGithubUrlQuery: vi.fn(),
    useUpdateGithubLinkNotifyEvents: vi.fn(),
  }
})

vi.mock('#hooks/use-search', async (importOriginal) => {
  const original = await importOriginal<typeof import('#hooks/use-search')>()
  return {
    ...original,
    useSearchTaskByIdOrNumber: vi.fn(),
    useSearchTasks: vi.fn(),
  }
})

vi.mock('#hooks/use-tasks', async (importOriginal) => {
  const original = await importOriginal<typeof import('#hooks/use-tasks')>()
  return { ...original, useUpdateTaskBlockedBy: vi.fn() }
})

vi.mock('#hooks/use-task-waits', () => ({
  useAcknowledgeTaskWait: vi.fn(),
  useCreateTaskWait: vi.fn(),
  useDeleteTaskWait: vi.fn(),
  useResolveTaskWait: vi.fn(),
  useUpdateTaskWait: vi.fn(),
}))

const taskId = '00000000-0000-0000-0000-000000000001'
const mockUseResolveGithubUrlQuery = vi.mocked(useResolveGithubUrlQuery)
const mockUseUpdateGithubLinkNotifyEvents = vi.mocked(
  useUpdateGithubLinkNotifyEvents,
)
const mockUseSearchTaskByIdOrNumber = vi.mocked(useSearchTaskByIdOrNumber)
const mockUseSearchTasks = vi.mocked(useSearchTasks)
const mockUseUpdateTaskBlockedBy = vi.mocked(useUpdateTaskBlockedBy)
const mockUseCreateTaskWait = vi.mocked(useCreateTaskWait)
const mockUseAcknowledgeTaskWait = vi.mocked(useAcknowledgeTaskWait)
const mockUseDeleteTaskWait = vi.mocked(useDeleteTaskWait)
const mockUseResolveTaskWait = vi.mocked(useResolveTaskWait)
const mockUseUpdateTaskWait = vi.mocked(useUpdateTaskWait)
const updateBlockedBy = vi.fn()
const updateNotifyEvents = vi.fn()
const createWait = vi.fn<ReturnType<typeof useCreateTaskWait>['mutate']>()
const acknowledgeWait =
  vi.fn<ReturnType<typeof useAcknowledgeTaskWait>['mutate']>()
let createWaitError: Error | null = null
const resetCreateWait = vi.fn(() => {
  createWaitError = null
})
const updateWait = vi.fn<ReturnType<typeof useUpdateTaskWait>['mutate']>()
const resolveWait = vi.fn<ReturnType<typeof useResolveTaskWait>['mutate']>()
const deleteWait = vi.fn<ReturnType<typeof useDeleteTaskWait>['mutate']>()

function subjectWaitGroupOutcome(group: HTMLElement) {
  const link = within(group).getByRole('link')
  return {
    groupLabel: group.getAttribute('aria-label'),
    subjectLink: {
      href: link.getAttribute('href'),
      title: link.textContent,
    },
    resolvedLabel: within(group).getByText('wait resolved').textContent,
    acknowledgeCalls: acknowledgeWait.mock.calls,
  }
}

beforeAll(async () => {
  await import('#components/ui/markdown-editor-crepe')
}, 20_000)

beforeEach(() => {
  updateBlockedBy.mockReset()
  updateNotifyEvents.mockReset()
  createWait.mockReset()
  acknowledgeWait.mockReset()
  createWaitError = null
  resetCreateWait.mockClear()
  updateWait.mockReset()
  resolveWait.mockReset()
  deleteWait.mockReset()
  mockUseResolveGithubUrlQuery.mockReturnValue(
    partialMutation<ReturnType<typeof useResolveGithubUrlQuery>>({
      data: undefined,
      error: null,
      isFetching: false,
    }),
  )
  mockUseUpdateGithubLinkNotifyEvents.mockReturnValue(
    partialMutation<ReturnType<typeof useUpdateGithubLinkNotifyEvents>>({
      mutate: updateNotifyEvents,
      isPending: false,
    }),
  )
  mockUseSearchTaskByIdOrNumber.mockReturnValue(
    partialMutation<ReturnType<typeof useSearchTaskByIdOrNumber>>({
      data: undefined,
      isFetching: false,
      isDebouncing: false,
    }),
  )
  mockUseSearchTasks.mockReturnValue(
    partialMutation<ReturnType<typeof useSearchTasks>>({
      data: [],
      isFetching: false,
    }),
  )
  mockUseUpdateTaskBlockedBy.mockReturnValue(
    partialMutation<ReturnType<typeof useUpdateTaskBlockedBy>>({
      mutate: updateBlockedBy,
      isPending: false,
    }),
  )
  mockUseCreateTaskWait.mockImplementation(() =>
    partialMutation<ReturnType<typeof useCreateTaskWait>>({
      mutate: createWait,
      isPending: false,
      error: createWaitError,
      reset: resetCreateWait,
    }),
  )
  mockUseAcknowledgeTaskWait.mockReturnValue(
    partialMutation<ReturnType<typeof useAcknowledgeTaskWait>>({
      mutate: acknowledgeWait,
      isPending: false,
    }),
  )
  mockUseUpdateTaskWait.mockReturnValue(
    partialMutation<ReturnType<typeof useUpdateTaskWait>>({
      mutate: updateWait,
      isPending: false,
    }),
  )
  mockUseResolveTaskWait.mockReturnValue(
    partialMutation<ReturnType<typeof useResolveTaskWait>>({
      mutate: resolveWait,
      isPending: false,
    }),
  )
  mockUseDeleteTaskWait.mockReturnValue(
    partialMutation<ReturnType<typeof useDeleteTaskWait>>({
      mutate: deleteWait,
      isPending: false,
    }),
  )
})

describe('TaskDependenciesSection', () => {
  it('shows and acknowledges a review wait on a subject pull request', async () => {
    const pullRequest = makeGithubLink({
      id: 'github-subject-pr',
      owner: 'example-org',
      repo: 'sample-repo',
      number: 73,
      kind: 'pull_request',
      role: 'subject',
      title: 'Add request validation',
      url: 'https://github.com/example-org/sample-repo/pull/73',
    })
    const wait = makeTaskWait({
      id: 'wait-subject-review',
      label: 'Review feedback',
      body: 'Review the validation changes.',
      githubLinkId: pullRequest.id,
      resolvedAt: '2099-10-12T00:00:00.000Z',
      acknowledgedAt: null,
    })
    const user = userEvent.setup()
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[]}
        githubSubjects={[pullRequest]}
        waits={[wait]}
      />,
    )

    const subjectGroup = screen.getByRole('group', {
      name: 'GitHub subject PR example-org/sample-repo#73',
    })
    const acknowledgeButton = within(subjectGroup).getByRole('button', {
      name: 'Acknowledge wait: Review feedback',
    })
    await user.click(acknowledgeButton)

    expect(subjectWaitGroupOutcome(subjectGroup)).toEqual({
      groupLabel: 'GitHub subject PR example-org/sample-repo#73',
      subjectLink: {
        href: 'https://github.com/example-org/sample-repo/pull/73',
        title: 'example-org/sample-repo#73Add request validation',
      },
      resolvedLabel: 'wait resolved',
      acknowledgeCalls: [[wait.id]],
    })
  })

  it('updates notification events for a GitHub blocker', async () => {
    const githubBlockers = [makeGithubBlocker({ id: 'github-blocker-open' })]
    const user = userEvent.setup()
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={githubBlockers}
        waits={[]}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Notify on: closed' }))
    await user.click(
      await screen.findByRole('menuitemcheckbox', { name: 'new comments' }),
    )

    expect(updateNotifyEvents.mock.calls).toEqual([
      [
        {
          linkId: 'github-blocker-open',
          notifyEvents: ['closed', 'comments'],
        },
      ],
    ])
  })

  it('removes only the selected GitHub blocker', async () => {
    const githubBlockers = [
      makeGithubBlocker({ id: 'github-blocker-open' }),
      makeGithubBlocker({
        id: 'github-blocker-merged',
        owner: 'sample-group',
        repo: 'sample-cli',
        number: 87,
        state: 'merged',
        title: 'Add the config file option',
        notifyEvents: [],
        url: 'https://github.com/sample-group/sample-cli/pull/87',
      }),
    ]
    const user = userEvent.setup()
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={githubBlockers}
        waits={[]}
      />,
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Remove example-team/sample-project#2048 as blocker',
      }),
    )

    expect(updateBlockedBy.mock.calls).toEqual([
      [
        {
          id: taskId,
          blockedBy: [],
          githubBlockerUrls: [
            'https://github.com/sample-group/sample-cli/pull/87',
          ],
        },
      ],
    ])
  })

  it('adds a resolved GitHub URL while retaining existing blockers', async () => {
    const existingBlocker = makeGithubBlocker({
      id: 'github-blocker-existing',
    })
    const githubUrl =
      'https://github.com/example-team/sample-project/issues/16384'
    const resolution = makeResolveGithubUrlResult({
      owner: 'example-team',
      repo: 'sample-project',
      number: 16384,
      kind: 'issue',
      url: githubUrl,
      title: 'Document the build process',
    })
    mockUseResolveGithubUrlQuery.mockImplementation((url, enabled) =>
      partialMutation<ReturnType<typeof useResolveGithubUrlQuery>>({
        data: enabled && url === githubUrl ? resolution : undefined,
        error: null,
        isFetching: false,
      }),
    )
    const user = userEvent.setup()
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[existingBlocker]}
        waits={[]}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'add blocker' }))
    await user.type(
      screen.getByPlaceholderText(
        'Search tasks or paste a GitHub issue/PR URL...',
      ),
      githubUrl,
    )
    await user.click(await screen.findByText('Document the build process'))

    expect(updateBlockedBy.mock.calls).toEqual([
      [
        {
          id: taskId,
          blockedBy: [],
          githubBlockerUrls: [existingBlocker.url, githubUrl],
        },
      ],
    ])
  })

  it('puts a picked task ahead of the existing blockers', async () => {
    const existingBlocker = makeTaskWithDescription({
      id: 'task-blocker-existing',
      title: 'Write the outline',
    })
    const picked = makeTaskWithDescription({
      id: 'task-blocker-picked',
      number: 2,
      title: 'Collect the examples',
    })
    mockUseSearchTasks.mockReturnValue(
      partialMutation<ReturnType<typeof useSearchTasks>>({
        data: [picked],
        isFetching: false,
      }),
    )
    const user = userEvent.setup()
    const router = createStoryRouter({
      component: () => (
        <QueryClientProvider client={new QueryClient()}>
          <TaskDependenciesSection
            taskId={taskId}
            blockedBy={[existingBlocker]}
            blocking={[]}
            githubBlockers={[]}
            waits={[]}
          />
        </QueryClientProvider>
      ),
    })
    await router.load()
    render(<RouterProvider router={router} />)

    await user.click(screen.getByRole('button', { name: 'add blocker' }))
    await user.type(
      screen.getByPlaceholderText(
        'Search tasks or paste a GitHub issue/PR URL...',
      ),
      'Collect',
    )
    await user.click(await screen.findByText('Collect the examples'))

    expect(updateBlockedBy.mock.calls).toEqual([
      [
        {
          id: taskId,
          blockedBy: [picked, existingBlocker],
          githubBlockerUrls: [],
        },
      ],
    ])
  })

  it('shows an error when updating blockers fails', () => {
    const error = new Error('Example failure')
    mockUseUpdateTaskBlockedBy.mockReturnValue(
      partialMutation<ReturnType<typeof useUpdateTaskBlockedBy>>({
        mutate: updateBlockedBy,
        isPending: false,
        isError: true,
        error,
      }),
    )

    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[]}
        waits={[]}
      />,
    )

    expect(screen.getByRole('alert').textContent).toBe('Example failure')
  })

  it('adds a reply wait from the final candidate and submits its follow-up date', async () => {
    mockUseSearchTasks.mockReturnValue(
      partialMutation<ReturnType<typeof useSearchTasks>>({
        data: [],
        isFetching: false,
      }),
    )
    const user = userEvent.setup()
    const followUpDate = addLocalDays(formatLocalDate(new Date()), 3)
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[]}
        waits={[]}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'add blocker' }))
    await user.type(
      screen.getByPlaceholderText(
        'Search tasks or paste a GitHub issue/PR URL...',
      ),
      'Review feedback',
    )
    await user.click(screen.getByText('Wait for “Review feedback”'))

    const bodyInput = screen.getByRole('textbox', { name: 'Wait description' })
    const followUpInput = screen.getByLabelText('Follow-up date')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    const readActual = () => ({
      body: bodyInput instanceof HTMLTextAreaElement ? bodyInput.value : null,
      followUpDate:
        followUpInput instanceof HTMLInputElement ? followUpInput.value : null,
      createCalls: createWait.mock.calls.map(([input]) => input),
    })

    expect(readActual()).toEqual({
      body: 'Review feedback',
      followUpDate,
      createCalls: [{ taskId, body: 'Review feedback', followUpDate }],
    })
  })

  it('enables a GitHub reply wait with an optional body and a default follow-up date', async () => {
    const blocker = makeGithubBlocker({ id: 'github-blocker-open' })
    const user = userEvent.setup()
    const followUpDate = addLocalDays(formatLocalDate(new Date()), 3)
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[blocker]}
        waits={[]}
      />,
    )

    await user.click(
      screen.getByRole('combobox', {
        name: 'Wait mode for example-team/sample-project#2048',
      }),
    )
    await user.click(await screen.findByRole('option', { name: 'until reply' }))
    const bodyInput = screen.getByRole('textbox', { name: 'Wait description' })
    const followUpInput = screen.getByLabelText('Follow-up date')
    await user.click(screen.getByRole('button', { name: 'Enable' }))

    const readActual = () => ({
      title: screen.getByRole('heading', { name: 'Wait for GitHub reply' })
        .textContent,
      body: bodyInput instanceof HTMLTextAreaElement ? bodyInput.value : null,
      followUpDate:
        followUpInput instanceof HTMLInputElement ? followUpInput.value : null,
      createCalls: createWait.mock.calls.map(([input]) => input),
    })

    expect(readActual()).toEqual({
      title: 'Wait for GitHub reply',
      body: '',
      followUpDate,
      createCalls: [{ taskId, followUpDate, githubUrl: blocker.url }],
    })
  })

  it('returns a GitHub blocker to until closed by removing its reply wait', async () => {
    const blocker = makeGithubBlocker({ id: 'github-blocker-open' })
    const wait = makeTaskWait({
      githubLinkId: blocker.id,
      body: null,
      label: 'Waiting for GitHub activity',
    })
    const user = userEvent.setup()
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[blocker]}
        waits={[wait]}
      />,
    )

    await user.click(
      screen.getByRole('combobox', {
        name: 'Wait mode for example-team/sample-project#2048',
      }),
    )
    await user.click(
      await screen.findByRole('option', { name: 'until closed' }),
    )

    expect(deleteWait.mock.calls).toEqual([[wait.id]])
  })

  it('does not show a wait mode selector for a closed GitHub blocker', () => {
    const blocker = makeGithubBlocker({
      id: 'github-blocker-merged',
      kind: 'pull_request',
      state: 'merged',
    })
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[blocker]}
        waits={[]}
      />,
    )

    const blockerGroup = screen.getByRole('group', {
      name: `GitHub blocker ${blocker.owner}/${blocker.repo}#${String(blocker.number)}`,
    })

    expect(
      within(blockerGroup)
        .queryAllByRole('combobox')
        .map((element) => element.getAttribute('aria-label')),
    ).toEqual([])
  })

  it('shows and acknowledges a resolved GitHub reply on its blocker row', async () => {
    const blocker = makeGithubBlocker({ id: 'github-blocker-open' })
    const wait = makeTaskWait({
      label: 'Review feedback',
      githubLinkId: blocker.id,
      body: 'Review feedback',
      resolvedAt: '2099-10-12T00:00:00.000Z',
      acknowledgedAt: null,
    })
    const user = userEvent.setup()
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[blocker]}
        waits={[wait]}
      />,
    )

    const blockerGroup = screen.getByRole('group', {
      name: `GitHub blocker ${blocker.owner}/${blocker.repo}#${String(blocker.number)}`,
    })
    const acknowledgeButton = within(blockerGroup).getByRole('button', {
      name: 'Acknowledge wait: Review feedback',
    })

    const readInitialState = () => ({
      waitResolvedLabel:
        within(blockerGroup).getByText('wait resolved').textContent,
      waitMode: within(blockerGroup).getByRole('combobox').textContent.trim(),
      actionLabel: acknowledgeButton.getAttribute('aria-label'),
      highlighted: blockerGroup.classList.contains('text-primary'),
    })

    const initial = readInitialState()
    await user.click(acknowledgeButton)

    const readActual = () => ({
      initial,
      acknowledgeCalls: acknowledgeWait.mock.calls,
    })
    expect(readActual()).toEqual({
      initial: {
        waitResolvedLabel: 'wait resolved',
        waitMode: 'until reply',
        actionLabel: 'Acknowledge wait: Review feedback',
        highlighted: true,
      },
      acknowledgeCalls: [[wait.id]],
    })
  })

  it('uses the active GitHub reply wait when an earlier one was acknowledged', async () => {
    const blocker = makeGithubBlocker({ id: 'github-blocker-open' })
    const acknowledgedWait = makeTaskWait({
      id: 'wait-example-old',
      label: 'Earlier review',
      body: 'Earlier review was received',
      githubLinkId: blocker.id,
      resolvedAt: '2099-10-11T00:00:00.000Z',
      acknowledgedAt: '2099-10-11T00:00:00.000Z',
    })
    const activeWait = makeTaskWait({
      id: 'wait-example-current',
      label: 'Current review',
      body: 'Please review the latest change',
      githubLinkId: blocker.id,
      followUpDate: '2099-10-14',
    })
    const user = userEvent.setup()
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[blocker]}
        waits={[acknowledgedWait, activeWait]}
      />,
    )

    const blockerGroup = screen.getByRole('group', {
      name: `GitHub blocker ${blocker.owner}/${blocker.repo}#${String(blocker.number)}`,
    })
    const followUpDate = within(blockerGroup).getByLabelText<HTMLInputElement>(
      'Follow-up date for Current review',
    )
    const waitMode = within(blockerGroup).getByRole('combobox')
    const currentAction = within(blockerGroup).getByRole('button', {
      name: 'Resolve wait: Current review',
    })

    const initial = () => ({
      waitMode: waitMode.textContent.trim(),
      currentAction: currentAction.getAttribute('aria-label'),
      earlierAction:
        within(blockerGroup)
          .queryByRole('button', { name: 'Resolve wait: Earlier review' })
          ?.getAttribute('aria-label') ?? null,
      followUpDate: followUpDate.value,
    })
    const beforeChange = initial()
    await user.click(waitMode)
    await user.click(
      await screen.findByRole('option', { name: 'until closed' }),
    )

    const readActual = () => ({
      beforeChange,
      deleteCalls: deleteWait.mock.calls,
    })
    expect(readActual()).toEqual({
      beforeChange: {
        waitMode: 'until reply',
        currentAction: 'Resolve wait: Current review',
        earlierAction: null,
        followUpDate: '2099-10-14',
      },
      deleteCalls: [[activeWait.id]],
    })
  })

  it('shows an acknowledged GitHub reply as resolved', () => {
    const blocker = makeGithubBlocker({ id: 'github-blocker-open' })
    const wait = makeTaskWait({
      label: 'Review feedback',
      body: 'Review received',
      githubLinkId: blocker.id,
      resolvedAt: '2099-10-12T00:00:00.000Z',
      acknowledgedAt: '2099-10-12T00:00:00.000Z',
    })
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[blocker]}
        waits={[wait]}
      />,
    )

    const blockerGroup = screen.getByRole('group', {
      name: `GitHub blocker ${blocker.owner}/${blocker.repo}#${String(blocker.number)}`,
    })
    const waitMode = within(blockerGroup).getByRole('combobox')

    const readActual = () => ({
      waitMode: waitMode.textContent.trim(),
      resolvedLabel: within(blockerGroup).getByText('resolved Oct 12, 2099')
        .textContent,
      acknowledgeAction:
        within(blockerGroup)
          .queryByRole('button', {
            name: 'Acknowledge wait: Review feedback',
          })
          ?.getAttribute('aria-label') ?? null,
      resolveAction:
        within(blockerGroup)
          .queryByRole('button', { name: 'Resolve wait: Review feedback' })
          ?.getAttribute('aria-label') ?? null,
      dimmed: blockerGroup.classList.contains('opacity-55'),
    })
    expect(readActual()).toEqual({
      waitMode: 'until closed',
      resolvedLabel: 'resolved Oct 12, 2099',
      acknowledgeAction: null,
      resolveAction: null,
      dimmed: true,
    })
  })

  it('acknowledges a standalone wait', async () => {
    const wait = makeTaskWait({
      label: 'Review received',
      body: 'Review received',
      resolvedAt: '2099-10-12T00:00:00.000Z',
      acknowledgedAt: null,
    })
    const user = userEvent.setup()
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[]}
        waits={[wait]}
      />,
    )

    const acknowledgeButton = screen.getByRole('button', {
      name: 'Acknowledge wait: Review received',
    })
    await user.click(acknowledgeButton)

    const readActual = () => ({
      status: screen.getByText('wait resolved').textContent,
      acknowledgeAction: acknowledgeButton.getAttribute('aria-label'),
      acknowledgeCalls: acknowledgeWait.mock.calls,
    })
    expect(readActual()).toEqual({
      status: 'wait resolved',
      acknowledgeAction: 'Acknowledge wait: Review received',
      acknowledgeCalls: [[wait.id]],
    })
  })

  it('saves a complete follow-up date after keyboard edits finish', () => {
    const wait = makeTaskWait({
      id: 'wait-example-007',
      body: 'Review feedback',
      label: 'Review feedback',
      followUpDate: '2099-10-13',
    })
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[]}
        waits={[wait]}
      />,
    )

    const input = screen.getByLabelText('Follow-up date for Review feedback')
    fireEvent.change(input, { target: { value: '0002-10-13' } })
    fireEvent.change(input, { target: { value: '0020-10-13' } })
    fireEvent.change(input, { target: { value: '0202-10-13' } })
    fireEvent.change(input, { target: { value: '2027-10-13' } })
    fireEvent.blur(input)

    const readActual = () => ({
      updateCalls: updateWait.mock.calls.map(([input]) => input),
      dateValue: input instanceof HTMLInputElement ? input.value : null,
    })

    expect(readActual()).toEqual({
      updateCalls: [{ waitId: wait.id, followUpDate: '2027-10-13' }],
      dateValue: '2027-10-13',
    })
  })

  it('resolves the selected reply wait', async () => {
    const wait = makeTaskWait({ label: 'Review feedback' })
    const user = userEvent.setup()
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[]}
        waits={[wait]}
      />,
    )

    await user.click(
      screen.getByRole('button', { name: 'Resolve wait: Review feedback' }),
    )

    expect(resolveWait.mock.calls).toEqual([[wait.id]])
  })

  it('removes the selected reply wait', async () => {
    const wait = makeTaskWait({ label: 'Review feedback' })
    const user = userEvent.setup()
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[]}
        waits={[wait]}
      />,
    )

    await user.click(
      screen.getByRole('button', { name: 'Remove wait: Review feedback' }),
    )

    expect(deleteWait.mock.calls).toEqual([[wait.id]])
  })

  it('saves edited wait details when leaving the inline editor', async () => {
    const wait = makeTaskWait({
      body: 'Review feedback details',
      label: 'Review feedback',
    })
    const user = userEvent.setup()
    const { container } = render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[]}
        waits={[wait]}
      />,
    )

    await user.click(
      await screen.findByText(
        'Review feedback details',
        {},
        { timeout: 20_000 },
      ),
    )
    const editor = assertDefined(
      container.querySelector('.milkdown .ProseMirror'),
      'the wait details render a Markdown editor',
    )
    await waitForEditorFocus(editor)
    await user.keyboard('!')
    await waitFor(() => {
      expect(editor.textContent).toEqual('!Review feedback details')
    })
    await new Promise((resolve) => setTimeout(resolve, 300))
    await user.click(
      screen.getByRole('button', { name: 'Resolve wait: Review feedback' }),
    )

    const readActual = () => ({
      updateCalls: updateWait.mock.calls.map(([input]) => input),
      resolveCalls: resolveWait.mock.calls,
    })
    expect(readActual()).toEqual({
      updateCalls: [{ waitId: wait.id, body: '!Review feedback details\n' }],
      resolveCalls: [[wait.id]],
    })
  }, 45_000)

  it('clears the previous create error when opening another wait dialog', async () => {
    createWaitError = new Error('Previous failure')
    const user = userEvent.setup()
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[]}
        waits={[]}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'add blocker' }))
    await user.type(
      screen.getByPlaceholderText(
        'Search tasks or paste a GitHub issue/PR URL...',
      ),
      'Another request',
    )
    await user.click(screen.getByText('Wait for “Another request”'))

    const readActual = () => ({
      resetCalls: resetCreateWait.mock.calls,
      alerts: screen.queryAllByRole('alert').map((alert) => alert.textContent),
    })
    expect(readActual()).toEqual({ resetCalls: [[]], alerts: [] })
  })

  it('shows a resolve failure next to the reply wait', () => {
    mockUseResolveTaskWait.mockReturnValue(
      partialMutation<ReturnType<typeof useResolveTaskWait>>({
        mutate: resolveWait,
        isPending: false,
        isError: true,
        error: new Error('Resolve failed'),
      }),
    )
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[]}
        waits={[makeTaskWait()]}
      />,
    )

    const readActual = () =>
      screen.getAllByRole('alert').map((alert) => alert.textContent)
    expect(readActual()).toEqual(['Resolve failed'])
  })

  it('shows a delete failure next to the reply wait', () => {
    mockUseDeleteTaskWait.mockReturnValue(
      partialMutation<ReturnType<typeof useDeleteTaskWait>>({
        mutate: deleteWait,
        isPending: false,
        isError: true,
        error: new Error('Delete failed'),
      }),
    )
    render(
      <TaskDependenciesSection
        taskId={taskId}
        blockedBy={[]}
        blocking={[]}
        githubBlockers={[]}
        waits={[makeTaskWait()]}
      />,
    )

    const readActual = () =>
      screen.getAllByRole('alert').map((alert) => alert.textContent)
    expect(readActual()).toEqual(['Delete failed', 'Delete failed'])
  })
})
