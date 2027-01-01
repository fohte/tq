import { describe, expect, it } from 'vitest'

import { makeGithubLink } from '#components/task/github-link-test-fixtures'
import { makeTaskPage } from '#components/task/task-page-test-fixtures'
import {
  makeTaskDetail,
  makeTaskWithDescription,
} from '#components/task/task-row-test-fixtures'
import { makeTaskWait } from '#components/task/task-wait-test-fixtures'
import { getTaskDetailTabCounts } from '#lib/task-detail-tabs'

describe('getTaskDetailTabCounts', () => {
  it('omits the count of every tab with nothing in it', () => {
    expect(getTaskDetailTabCounts(makeTaskDetail())).toEqual({})
  })

  it('counts checklist items and subtasks together as steps', () => {
    const task = makeTaskDetail({
      checklistCompletionCount: { completed: 2, total: 8 },
      childCompletionCount: { completed: 1, total: 3 },
    })

    expect(getTaskDetailTabCounts(task)).toEqual({ steps: '3/11' })
  })

  it('counts every kind of link', () => {
    const task = makeTaskDetail({
      waiting: [{ type: 'task', id: 'task-blocker' }],
      githubLinks: [makeGithubLink()],
      pages: [makeTaskPage()],
      blocking: [makeTaskWithDescription({ id: 'task-blocked' })],
      mentions: ['task-mentioning'],
      duplicateOfTask: makeTaskWithDescription({ id: 'task-original' }),
    })

    expect(getTaskDetailTabCounts(task)).toEqual({ links: '6' })
  })

  it('counts a pull request waiting for a reply once', () => {
    const task = makeTaskDetail({
      githubLinks: [
        makeGithubLink({ id: 'link-waited' }),
        makeGithubLink({ id: 'link-other' }),
      ],
      waits: [makeTaskWait({ id: 'wait-reply', githubLinkId: 'link-waited' })],
      waiting: [{ type: 'wait', id: 'wait-reply' }],
    })

    expect(getTaskDetailTabCounts(task)).toEqual({ links: '2' })
  })

  it('counts a link again once its wait is resolved', () => {
    const task = makeTaskDetail({
      githubLinks: [makeGithubLink({ id: 'link-waited' })],
      waits: [
        makeTaskWait({
          id: 'wait-resolved',
          githubLinkId: 'link-waited',
          resolvedAt: '2026-03-21T00:00:00.000Z',
        }),
      ],
    })

    expect(getTaskDetailTabCounts(task)).toEqual({ links: '1' })
  })

  it('counts comments as activity', () => {
    const task = makeTaskDetail({ commentCount: 2 })

    expect(getTaskDetailTabCounts(task)).toEqual({ activity: '2' })
  })
})
