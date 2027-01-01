import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { makeAuthorInfo } from '#components/task/task-author-test-fixtures'
import { TaskDetailDates } from '#components/task/task-detail-dates'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-03-10T12:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('TaskDetailDates', () => {
  it.each([
    ['nobody', null, 'opened Jan 5, updated 3h ago'],
    [
      'a person',
      makeAuthorInfo({ kind: 'human' }),
      'opened Jan 5, updated 3h ago',
    ],
    [
      'an agent',
      makeAuthorInfo({ kind: 'llm', agent: 'assistant-a' }),
      'opened Jan 5 by assistant-a, updated 3h ago',
    ],
    [
      'a service',
      makeAuthorInfo({ kind: 'service', agent: 'service-a' }),
      'opened Jan 5 by service: service-a, updated 3h ago',
    ],
    [
      'the system',
      makeAuthorInfo({ kind: 'system' }),
      'opened Jan 5 by system, updated 3h ago',
    ],
  ])('describes a task opened by %s', (_who, createdBy, expected) => {
    const { container } = render(
      <TaskDetailDates
        createdAt="2026-01-05T12:00:00Z"
        updatedAt="2026-03-10T09:00:00Z"
        createdBy={createdBy}
      />,
    )

    expect(container.textContent).toBe(expected)
  })
})
