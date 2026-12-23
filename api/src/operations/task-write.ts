import { err, errAsync, ok, okAsync, type Result } from 'neverthrow'
import { z } from 'zod'

import { taskIdOrNumber } from '#lib/numeric-id'
import { optionString } from '#operations/cli-options'
import { encodePathSegment } from '#operations/path-segment'
import {
  recurrenceCliOptions,
  recurrenceRuleFromCli,
} from '#operations/recurrence-cli'
import {
  defineOperation,
  type OperationClient,
  requestJson,
  requestNoContent,
} from '#operations/types'
import {
  createTaskSchema,
  taskStatusReason,
  updateTaskSchema,
} from '#schemas/task'

const taskIdSchema = z.object({ taskId: taskIdOrNumber })
const updateTaskInputSchema = updateTaskSchema.extend({
  taskId: taskIdOrNumber,
})
const taskStatusToolInputSchema = taskIdSchema.extend({
  status: z.literal('todo'),
})
const taskDeleteCliInputSchema = taskIdSchema.extend({
  confirmDelete: taskIdOrNumber
    .describe('Id or number of the task to confirm deleting')
    .optional(),
})
const taskDeleteSummarySchema = z.object({
  id: z.uuid(),
  number: z.number(),
  title: z.string(),
})
const taskParentInputSchema = taskIdSchema.extend({
  parentId: taskIdOrNumber.optional(),
})
const taskUnlinkInputSchema = taskIdSchema.extend({
  linkedTaskId: taskIdOrNumber,
})
const taskCompleteInputSchema = taskIdSchema.extend({
  statusReason: taskStatusReason.optional(),
  duplicateOfTaskId: taskIdOrNumber
    .describe('Task id or task number this task duplicates.')
    .optional(),
})
const fromGithubInputSchema = z.object({ url: z.string() })
const fromGithubToolInputSchema = z.object({ url: z.string().min(1) })
const taskDeleteWarnings = [
  "Permanent deletion removes this task, its pages, and its comments. Child tasks are reparented to this task's parent.",
  'To cancel work while keeping its task number and comments, use task complete <id> --reason not_planned.',
]

function mapCreateCliInput(
  input: Record<string, unknown>,
  options: Record<string, unknown>,
) {
  return recurrenceRuleFromCli(options).andThen((recurrenceRule) =>
    fieldValuesFromCli(options).map(
      (fieldValues: Record<string, string | null> | undefined) => ({
        ...input,
        ...(optionString(options, 'parentId') === undefined
          ? {}
          : { parentId: optionString(options, 'parentId') }),
        ...(recurrenceRule === undefined ? {} : { recurrenceRule }),
        ...(fieldValues === undefined ? {} : { fieldValues }),
      }),
    ),
  )
}

function fieldValuesFromCli(
  options: Record<string, unknown>,
): Result<Record<string, string | null> | undefined, Error> {
  const raw = options['field']
  if (raw === undefined) return ok(undefined)
  if (!Array.isArray(raw)) return err(new Error('Invalid --field value'))
  if (raw.length === 0) return ok(undefined)
  const fieldEntries: Array<[string, string | null]> = []
  for (const value of raw) {
    if (typeof value !== 'string') {
      return err(new Error('Invalid --field value'))
    }
    const separator = value.indexOf('=')
    if (separator < 0 || separator === 0) {
      return err(new Error('--field must use <field>=<option>'))
    }
    fieldEntries.push([
      value.slice(0, separator),
      value.slice(separator + 1) === '' ? null : value.slice(separator + 1),
    ])
  }
  return ok(Object.fromEntries(fieldEntries))
}

function mapUpdateCliInput(
  input: Record<string, unknown>,
  options: Record<string, unknown>,
) {
  return recurrenceRuleFromCli(options).andThen((recurrenceRule) =>
    fieldValuesFromCli(options).andThen(
      (fieldValues: Record<string, string | null> | undefined) => {
        const mappedInput = { ...input }
        if (recurrenceRule !== undefined) {
          mappedInput['recurrenceRule'] = recurrenceRule
        } else if (options['recurrence'] === false) {
          mappedInput['recurrenceRule'] = null
        }
        if (fieldValues !== undefined) mappedInput['fieldValues'] = fieldValues

        if (Object.keys(mappedInput).every((key) => key === 'taskId')) {
          return err(new Error('Pass at least one flag to update'))
        }
        return ok(mappedInput)
      },
    ),
  )
}

function getTaskDeleteSummary(
  client: OperationClient,
  taskId: string | number,
) {
  return requestJson(
    client.api.tasks[':id'].$get({
      param: { id: encodePathSegment(String(taskId)) },
    }),
  ).andThen((response) => {
    const parsed = taskDeleteSummarySchema.safeParse(response)
    return parsed.success
      ? okAsync(parsed.data)
      : errAsync({ kind: 'request' as const, error: parsed.error })
  })
}

function taskDeletePreview(task: z.infer<typeof taskDeleteSummarySchema>) {
  return {
    deleted: false,
    task,
    warnings: taskDeleteWarnings,
    confirmWith: `tq task delete ${String(task.number)} --confirm-delete ${String(task.number)}`,
  }
}

export const taskWriteOperations = [
  defineOperation(createTaskSchema, {
    path: ['task', 'create'],
    description:
      'Create a task. `labels` that do not match an existing label are ' +
      "created automatically, inheriting this task's context; an existing " +
      "label's context is unchanged. `recurrenceRule` makes the task recur: " +
      '`type` is daily/weekly/monthly/custom, `interval` is the repeat ' +
      'count (for example, 2 with weekly means every 2 weeks), `daysOfWeek` ' +
      'uses 0=Sunday through 6=Saturday for weekly rules, and `dayOfMonth` ' +
      'uses 1-31 for monthly rules. `blockedBy` lists task ids/numbers or ' +
      'GitHub issue/pull request URLs that must resolve first; unknown tasks ' +
      'return 404. `template` selects ' +
      'a description template by name; for LLM-authored tasks, omit it to ' +
      'use the default template when one is configured. The description must ' +
      'include content under every `##` section.',
    positionalArgs: ['title'],
    kind: 'write',
    attribution: 'agent',
    routes: ['POST /api/tasks'],
    cli: {
      commandOrder: 3,
      description: 'Create a task',
      excludeFields: ['parentId', 'recurrenceRule', 'fieldValues'],
      envDefaults: { context: 'TQ_CONTEXT' },
      commaSeparatedOptions: ['labels', 'blockedBy'],
      optionDescriptions: {
        labels:
          'Comma-separated label names to attach (unknown names are created)',
        blockedBy:
          'Comma-separated task ids/numbers or GitHub issue/pull request URLs blocking this task',
        template:
          'Description template name to validate for LLM-authored tasks',
      },
      optionMetavars: { labels: 'names', blockedBy: 'items', template: 'name' },
      customOptions: [
        {
          flags: '--field <field=option>',
          description:
            'Set or clear a project field; the first = separates the field name from the option, and all remaining characters belong to the option; backslashes are literal; repeat for multiple fields',
          repeatable: true,
        },
        {
          flags: '--parent-id <id>',
          description: 'Id or number of the parent task',
        },
        ...recurrenceCliOptions(),
      ],
      mapInput: mapCreateCliInput,
      output: { kind: 'json-with-link-sync' },
    },
    run: (client, json) => requestJson(client.api.tasks.$post({ json })),
  }),
  defineOperation(updateTaskInputSchema, {
    path: ['task', 'update'],
    description:
      'Partially update a task by id or number. Only provided fields change; ' +
      'omit a field to leave it as-is. Nullable fields can be cleared with ' +
      'null. LLM description updates on template-bound tasks must preserve ' +
      'every required section; clearing the description is rejected. ' +
      '`labels` replaces the full set; an empty array clears it, and ' +
      "new labels inherit the task's possibly updated context while existing " +
      'label contexts stay unchanged. `blockedBy` also replaces the full ' +
      'set (task ids/numbers or GitHub issue/pull request URLs); an empty ' +
      'array clears every blocker. `recurrenceRule` has the ' +
      'same shape as task_create, or null to remove recurrence.',
    positionalArgs: [{ name: 'id', field: 'taskId' }],
    kind: 'write',
    attribution: 'agent',
    routes: ['PATCH /api/tasks/:id'],
    cli: {
      commandOrder: 4,
      description: 'Update a task',
      excludeFields: ['recurrenceRule', 'fieldValues'],
      commaSeparatedOptions: ['labels', 'blockedBy'],
      optionDescriptions: {
        blockedBy:
          'Comma-separated task ids/numbers or GitHub issue/pull request URLs blocking this task (replaces the full set; pass an empty string to clear)',
        labels:
          'Comma-separated label names to set (replaces the full set; unknown names are created; pass an empty string to clear)',
      },
      optionMetavars: { labels: 'names', blockedBy: 'items' },
      customOptions: [
        {
          flags: '--field <field=option>',
          description:
            'Set or clear a project field; the first = separates the field name from the option, and all remaining characters belong to the option; backslashes are literal; repeat for multiple fields',
          repeatable: true,
        },
        ...recurrenceCliOptions(),
        {
          flags: '--no-recurrence',
          description: "Clear the task's recurrence rule",
        },
      ],
      mapInput: mapUpdateCliInput,
      output: { kind: 'json-with-link-sync' },
    },
    run: (client, { taskId, ...json }) =>
      requestJson(
        client.api.tasks[':id'].$patch({
          param: { id: encodePathSegment(String(taskId)) },
          json,
        }),
      ),
  }),
  defineOperation(taskIdSchema, {
    path: ['task', 'delete'],
    description: 'Delete a task.',
    positionalArgs: [{ name: 'id', field: 'taskId' }],
    kind: 'delete',
    attribution: 'agent',
    routes: ['DELETE /api/tasks/:id'],
    surface: {
      only: 'mcp',
      reason:
        'CLI deletion requires a confirmation lookup before the DELETE request.',
    },
    cli: {
      commandOrder: 5,
      description: 'Delete a task',
      output: { kind: 'json' },
    },
    run: (client, { taskId }) =>
      requestNoContent(
        client.api.tasks[':id'].$delete({
          param: { id: encodePathSegment(String(taskId)) },
        }),
      ).map(() => ({ deleted: true, id: String(taskId) })),
  }),
  defineOperation(taskDeleteCliInputSchema, {
    path: ['task', 'delete'],
    description: 'Delete a task after showing its impact.',
    positionalArgs: [{ name: 'id', field: 'taskId' }],
    kind: 'delete',
    routes: ['GET /api/tasks/:id', 'DELETE /api/tasks/:id'],
    surface: {
      only: 'cli',
      reason: 'MCP keeps the direct task_delete operation.',
    },
    cli: {
      commandOrder: 5,
      description:
        'Show the task and deletion impact; use --confirm-delete <id> to proceed only for that task',
      optionDescriptions: {
        confirmDelete:
          'Delete only when this id or number resolves to the same task',
      },
      optionMetavars: { confirmDelete: 'id' },
      output: { kind: 'json' },
    },
    run: (client, { taskId, confirmDelete }, context) =>
      getTaskDeleteSummary(client, taskId).andThen((task) => {
        if (confirmDelete === undefined) return okAsync(taskDeletePreview(task))

        return getTaskDeleteSummary(client, confirmDelete).andThen(
          (confirmedTask) => {
            if (confirmedTask.id !== task.id) {
              return errAsync({
                kind: 'input' as const,
                message: [
                  `--confirm-delete resolved to task #${String(confirmedTask.number)} "${confirmedTask.title}", not task #${String(task.number)} "${task.title}". No task was deleted.`,
                  ...taskDeleteWarnings,
                ].join('\n'),
              })
            }

            context?.reportPreflight?.({
              kind: 'task-delete',
              task: {
                number: confirmedTask.number,
                title: confirmedTask.title,
              },
              warnings: taskDeleteWarnings,
            })

            return requestNoContent(
              client.api.tasks[':id'].$delete({
                param: { id: encodePathSegment(confirmedTask.id) },
              }),
            ).map(() => ({ deleted: true, id: confirmedTask.id }))
          },
        )
      }),
  }),
  defineOperation(taskStatusToolInputSchema, {
    path: ['task', 'status'],
    description:
      'Reopen a task by setting its status to todo. To complete a task, use ' +
      'task_complete.',
    positionalArgs: [{ name: 'id', field: 'taskId' }, 'status'],
    kind: 'write',
    attribution: 'agent',
    routes: ['PATCH /api/tasks/:id/status'],
    surface: {
      only: 'mcp',
      reason: 'CLI uses task_reopen to return tasks to todo.',
    },
    cli: {
      commandOrder: 6,
      description: 'Update task status',
      output: { kind: 'json' },
    },
    run: (client, { taskId, status }) =>
      requestJson(
        client.api.tasks[':id'].status.$patch({
          param: { id: encodePathSegment(String(taskId)) },
          json: { status },
        }),
      ),
  }),
  defineOperation(taskIdSchema, {
    path: ['task', 'reopen'],
    description: 'Reopen a task and set its status to todo.',
    positionalArgs: [{ name: 'id', field: 'taskId' }],
    kind: 'write',
    attribution: 'agent',
    routes: ['PATCH /api/tasks/:id/status'],
    surface: {
      only: 'cli',
      reason: 'MCP keeps task_status with its todo-only schema.',
    },
    cli: {
      commandOrder: 6,
      description: 'Return a completed task to todo',
      output: { kind: 'json' },
    },
    run: (client, { taskId }) =>
      requestJson(
        client.api.tasks[':id'].status.$patch({
          param: { id: encodePathSegment(String(taskId)) },
          json: { status: 'todo' },
        }),
      ),
  }),
  defineOperation(taskParentInputSchema, {
    path: ['task', 'parent'],
    description:
      "Set a task's parent. Omit parentId to clear the current parent.",
    positionalArgs: [
      { name: 'id', field: 'taskId' },
      { name: 'parentId', optional: true },
    ],
    kind: 'write',
    routes: ['PATCH /api/tasks/:id/parent'],
    cli: {
      commandOrder: 7,
      description: "Set or clear a task's parent (omit parentId to clear it)",
      output: { kind: 'json' },
    },
    run: (client, { taskId, parentId }) =>
      requestJson(
        client.api.tasks[':id'].parent.$patch({
          param: { id: encodePathSegment(String(taskId)) },
          json: { parentId: parentId ?? null },
        }),
      ),
  }),
  defineOperation(taskUnlinkInputSchema, {
    path: ['task', 'unlink'],
    description:
      'Remove the related-task link between two tasks, in both directions. ' +
      'Such links are added automatically when body text mentions a task, ' +
      'and a removed one stays removed while the mention remains. Removing ' +
      'every mention and writing it again restores the link. This does not ' +
      'detach agent sessions from a task.',
    positionalArgs: [{ name: 'id', field: 'taskId' }, 'linkedTaskId'],
    kind: 'delete',
    routes: ['DELETE /api/tasks/:id/links/:linkedTaskId'],
    cli: {
      commandOrder: 7,
      description:
        'Remove the related-task link between two tasks (to detach the agent session from a task, use tq unlink)',
      output: { kind: 'json' },
    },
    run: (client, { taskId, linkedTaskId }) =>
      requestNoContent(
        client.api.tasks[':id'].links[':linkedTaskId'].$delete({
          param: {
            id: encodePathSegment(String(taskId)),
            linkedTaskId: encodePathSegment(String(linkedTaskId)),
          },
        }),
      ).map(() => ({ unlinked: true, taskId, linkedTaskId })),
  }),
  defineOperation(taskCompleteInputSchema, {
    path: ['task', 'complete'],
    description:
      'Complete a task. LLM-authored completions require a statusReason: ' +
      'completed for work that is done, not_planned when work will not be ' +
      'done, or duplicate when another task tracks the same work. ' +
      '`duplicateOfTaskId` is used only when `statusReason` is duplicate. ' +
      'LLM authors cannot close a task labeled `user-request` as ' +
      'not_planned, and can close it as duplicate only when ' +
      '`duplicateOfTaskId` is a todo task that also has that label.',
    positionalArgs: [{ name: 'id', field: 'taskId' }],
    kind: 'write',
    attribution: 'agent',
    routes: ['POST /api/tasks/:id/complete'],
    cli: {
      commandOrder: 8,
      description:
        'Complete a task. LLM authors must choose --reason explicitly.',
      optionNames: {
        statusReason: 'reason',
        duplicateOfTaskId: 'duplicate-of',
      },
      optionDescriptions: {
        statusReason:
          'Reason for closing: completed for work that is done, not_planned when work will not be done, or duplicate when another task tracks the same work. Required for LLM authors. For tasks labeled user-request, LLM authors cannot use not_planned, and can use duplicate only with --duplicate-of pointing to a todo task that also has that label.',
        duplicateOfTaskId:
          'Task id or number this task is a duplicate of (only used when --reason duplicate)',
      },
      optionMetavars: {
        statusReason: 'reason',
        duplicateOfTaskId: 'taskId',
      },
      output: { kind: 'json' },
    },
    run: (client, { taskId, statusReason, duplicateOfTaskId }) =>
      requestJson(
        client.api.tasks[':id'].complete.$post({
          param: { id: encodePathSegment(String(taskId)) },
          json: { statusReason, duplicateOfTaskId },
        }),
      ),
  }),
  defineOperation(fromGithubInputSchema, {
    path: ['task', 'from-github'],
    description:
      'Create or find a task from a GitHub issue or pull request URL.',
    positionalArgs: ['url'],
    kind: 'write',
    routes: ['POST /api/tasks/from-github'],
    mcpInputSchema: fromGithubToolInputSchema,
    cli: {
      commandOrder: 12,
      description: 'Create a task from a GitHub issue or pull request URL',
      output: { kind: 'json' },
    },
    run: (client, json) =>
      requestJson(client.api.tasks['from-github'].$post({ json })),
  }),
] as const
