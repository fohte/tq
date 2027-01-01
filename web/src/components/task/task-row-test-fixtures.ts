import type {
  Task,
  TaskDetail,
  TaskWithDescription,
  TreeNode,
} from '#hooks/use-tasks'
import type { QueueCandidate } from '#lib/queue-candidates'

type TaskFieldValue = Task['fieldValues'][number]

export function makeTaskFieldValue(
  overrides: Partial<TaskFieldValue> = {},
): TaskFieldValue {
  return {
    fieldId: 'field-example',
    fieldName: 'ExampleCategory',
    optionId: 'option-example',
    optionName: 'ExampleChoice',
    ...overrides,
  }
}

export function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    number: 1,
    title: 'Task title',
    status: 'todo',
    statusReason: null,
    duplicateOfNumber: null,
    blockedByNumbers: [],
    blockedByGithubRefs: [],
    hasUnresolvedWait: false,
    context: 'personal',
    priority: 0,
    labels: [],
    fieldValues: [],
    startDate: null,
    dueDate: null,
    remindAt: null,
    parentId: null,
    parentNumber: null,
    projectId: null,
    recurrenceRuleId: null,
    recurrenceRule: null,
    templateId: null,
    occurrenceDate: null,
    githubLinks: [],
    createdAt: '2026-03-20T00:00:00.000Z',
    updatedAt: '2026-03-20T00:00:00.000Z',
    childCompletionCount: { completed: 0, total: 0 },
    checklistCompletionCount: { completed: 0, total: 0 },
    ...overrides,
  }
}

export function makeTaskWithDescription(
  overrides: Partial<TaskWithDescription> = {},
): TaskWithDescription {
  return {
    ...makeTask(overrides),
    description: null,
    ...overrides,
  }
}

export function makeTaskDetail(
  overrides: Partial<TaskDetail> = {},
): TaskDetail {
  return {
    id: '550e8400-e29b-41d4-a716-446655440000',
    number: 1,
    title: 'Implement task detail page',
    description:
      '## Why\n\nThe task detail page is needed.\n\n## What\n\n- Add inline editing\n- Add sidebar fields',
    status: 'todo',
    statusReason: null,
    duplicateOfNumber: null,
    duplicateOfTask: null,
    context: 'personal',
    priority: 0,
    labels: [],
    fieldValues: [],
    startDate: '2026-03-20',
    dueDate: '2026-03-25',
    remindAt: null,
    parentId: null,
    parentNumber: null,
    parentTitle: null,
    projectId: null,
    recurrenceRuleId: null,
    recurrenceRule: null,
    templateId: null,
    occurrenceDate: null,
    githubLinks: [],
    githubBlockers: [],
    createdAt: '2026-03-20T00:00:00.000Z',
    updatedAt: '2026-03-20T00:00:00.000Z',
    titleAuthor: null,
    descriptionAuthor: null,
    createdBy: null,
    commentCount: 0,
    waiting: [],
    mentions: [],
    childCompletionCount: { completed: 0, total: 0 },
    checklistCompletionCount: { completed: 0, total: 0 },
    checklists: [],
    pages: [],
    timeBlocks: [],
    links: { outgoing: [], incoming: [] },
    blockedBy: [],
    blocking: [],
    ...overrides,
    blockedByGithubRefs: overrides.blockedByGithubRefs ?? [],
  }
}

export function makeQueueCandidate(
  overrides: Partial<QueueCandidate<Task>> = {},
): QueueCandidate<Task> {
  return {
    task: makeTask(),
    reason: { kind: 'due-today' },
    ...overrides,
  }
}

export function makeNode(overrides: Partial<TreeNode> = {}): TreeNode {
  return {
    id: 'parent-1',
    number: 1,
    title: 'Parent Task',
    status: 'todo',
    statusReason: null,
    duplicateOfNumber: null,
    blockedByNumbers: [],
    blockedByGithubRefs: [],
    hasUnresolvedWait: false,
    context: 'personal',
    priority: 0,
    labels: [],
    fieldValues: [],
    startDate: null,
    dueDate: null,
    remindAt: null,
    parentId: null,
    parentNumber: null,
    projectId: null,
    recurrenceRuleId: null,
    recurrenceRule: null,
    templateId: null,
    occurrenceDate: null,
    githubLinks: [],
    createdAt: '2026-03-20T00:00:00.000Z',
    updatedAt: '2026-03-20T00:00:00.000Z',
    children: [],
    childCompletionCount: { completed: 0, total: 0 },
    checklistCompletionCount: { completed: 0, total: 0 },
    ...overrides,
  }
}
