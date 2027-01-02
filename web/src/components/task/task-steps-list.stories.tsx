import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps } from 'react'

import {
  CHECKLIST_ITEM_GITHUB_URL,
  seedChecklistItemMarkdownReferences,
} from '#components/task/checklist-item-markdown-test-fixtures'
import { makeGithubLink } from '#components/task/github-link-test-fixtures'
import {
  makeTaskChecklist,
  makeTaskChecklistItem,
} from '#components/task/task-checklist-test-fixtures'
import { makeTask } from '#components/task/task-row-test-fixtures'
import { TaskStepsList } from '#components/task/task-steps-list'
import { makeTaskWaitSummary } from '#components/task/task-wait-test-fixtures'

const noop = () => {}

const pullRequest = makeGithubLink({
  id: 'link-pr',
  repo: 'web',
  number: 212,
  kind: 'pull_request',
  state: 'open',
  url: 'https://github.com/fohte/web/pull/212',
})
const linkedSubtask = makeTask({
  id: 'subtask-linked',
  number: 131,
  title: 'Write the migration guide',
})

const item = (
  id: string,
  content: string,
  overrides: Parameters<typeof makeTaskChecklistItem>[0] = {},
) => makeTaskChecklistItem({ id, content, ...overrides })

const checkedAt = '2026-01-02T00:00:00.000Z'

const release = makeTaskChecklist({
  id: 'checklist-release',
  name: 'Release',
  items: [
    item('item-notes', 'Write the release notes', {
      checkedAt,
    }),
    item('item-announce', 'Announce the release', {
      note: '## Where\n\nThe team channel and the mailing list.\n\n- link the notes\n- link the guide\n- mention the breaking change\n- thank the reviewers',
      children: [
        item('item-draft', 'Draft the message', {
          parentItemId: 'item-announce',
          checkedAt,
        }),
        item('item-review', 'Ask for a **review**', {
          parentItemId: 'item-announce',
        }),
      ],
    }),
    item('item-pr', 'Bump the version in every package that ships it', {
      githubLinkId: pullRequest.id,
    }),
    item('item-subtask', 'Write the migration guide', {
      subtaskId: linkedSubtask.id,
    }),
  ],
})

const errands = makeTaskChecklist({
  id: 'checklist-errands',
  name: null,
  sortOrder: 1,
  items: [
    item('item-cake', 'Order the cake'),
    item('item-room', 'Book the room', { checkedAt }),
  ],
})

const subtasks = [
  linkedSubtask,
  makeTask({
    id: 'subtask-overdue',
    number: 128,
    title: 'Fix the flaky test',
    dueDate: '2001-11-20',
  }),
  makeTask({
    id: 'subtask-waiting',
    number: 129,
    title: 'Get the security review',
    hasUnresolvedWait: true,
    waits: [makeTaskWaitSummary({ followUpDate: '2099-03-03' })],
  }),
  makeTask({
    id: 'subtask-done',
    number: 130,
    title: 'Collect the changes',
    status: 'completed',
  }),
  makeTask({
    id: 'subtask-dropped',
    number: 132,
    title: 'Record a demo video',
    status: 'completed',
    statusReason: 'not_planned',
  }),
]

type Args = ComponentProps<typeof TaskStepsList>

const baseList: Args['list'] = {
  taskId: 'task-1',
  githubLinks: [pullRequest],
  subtasks,
  adding: [],
  onStartAdding: noop,
  onCloseAdding: noop,
}

const meta = {
  title: 'Task/TaskStepsList',
  component: TaskStepsList,
  decorators: [
    (Story) => {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: Infinity } },
      })
      seedChecklistItemMarkdownReferences(queryClient)
      return (
        <QueryClientProvider client={queryClient}>
          <div className="max-w-180 p-4">
            <Story />
          </div>
        </QueryClientProvider>
      )
    },
  ],
  args: {
    load: 'ready',
    checklists: [release, errands],
    list: baseList,
    onRetry: noop,
  },
} satisfies Meta<typeof TaskStepsList>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'lists the checklists and then the subtasks with their states',
}

export const LongTitleWithReferences: Story = {
  name: 'wraps a long title as one sentence around its link and chip',
  args: {
    checklists: [
      makeTaskChecklist({
        items: [
          item(
            'item-long',
            `see **the plan** and [the doc](https://example.org/doc) then continue with ${CHECKLIST_ITEM_GITHUB_URL} before the rest of the team starts on the next step of the rollout`,
          ),
        ],
      }),
    ],
    list: { ...baseList, subtasks: [] },
  },
}

export const AddingItem: Story = {
  name: 'types a new item at the end of a checklist',
  args: {
    list: {
      ...baseList,
      adding: [
        {
          checklistId: errands.id,
          parentItemId: null,
          request: 1,
          generation: 0,
        },
      ],
    },
  },
}

export const AddingSubitem: Story = {
  name: 'types a new subitem after the subitems of its parent',
  args: {
    list: {
      ...baseList,
      adding: [
        {
          checklistId: release.id,
          parentItemId: 'item-announce',
          request: 1,
          generation: 0,
        },
      ],
    },
  },
}

export const EditingItem: Story = {
  name: 'edits an item title in place',
  args: { list: { ...baseList, initial: { editingItemId: 'item-review' } } },
}

export const CollapsedSubitems: Story = {
  name: 'hides the subitems of a closed item',
  args: {
    list: { ...baseList, initial: { collapsedItemIds: ['item-announce'] } },
  },
}

export const ExpandedNote: Story = {
  name: 'shows the whole details after "show more"',
  args: {
    list: { ...baseList, initial: { expandedNoteItemIds: ['item-announce'] } },
  },
}

export const EditingNote: Story = {
  name: 'edits the details of an item in a red frame',
  args: {
    list: { ...baseList, initial: { editingNoteItemId: 'item-announce' } },
  },
}

export const NewChecklist: Story = {
  name: 'types the first item of a new unnamed checklist',
  args: {
    checklists: [makeTaskChecklist({ name: null, items: [] })],
    list: {
      ...baseList,
      subtasks: [],
      adding: [
        {
          checklistId: makeTaskChecklist().id,
          parentItemId: null,
          request: 1,
          generation: 0,
        },
      ],
    },
  },
}

export const Loading: Story = {
  name: 'shows "loading…" while the steps load',
  args: { load: 'loading' },
}

export const Failed: Story = {
  name: 'offers a retry when the steps cannot be loaded',
  args: { load: 'failed' },
}
