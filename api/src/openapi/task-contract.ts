import { z } from 'zod'

import {
  githubLinkLookupQuerySchema,
  githubLinkLookupResponseSchema,
} from '#schemas/github-link'
import {
  prioritySettingsSchema,
  updatePrioritySettingsSchema,
} from '#schemas/priority-settings'
import { completeTaskSchema, createTaskSchema } from '#schemas/task'
import { createCommentSchema } from '#schemas/task-comment'
import {
  createTaskCommentResponseSchema,
  createTaskResponseSchema,
  errorResponseSchema,
  taskResponseSchema,
} from '#schemas/task-response'
import { taskStatusChangedWebhookEventSchema } from '#schemas/webhook'

const createTaskRequestSchema = z.toJSONSchema(createTaskSchema, {
  target: 'openapi-3.0',
  io: 'input',
})

const createTaskResponseJsonSchema = z.toJSONSchema(createTaskResponseSchema, {
  target: 'openapi-3.0',
  io: 'input',
})
const completeTaskRequestJsonSchema = z.toJSONSchema(completeTaskSchema, {
  target: 'openapi-3.0',
  io: 'input',
})
const completeTaskResponseJsonSchema = z.toJSONSchema(taskResponseSchema, {
  target: 'openapi-3.0',
  io: 'input',
})
const createTaskCommentRequestJsonSchema = z.toJSONSchema(createCommentSchema, {
  target: 'openapi-3.0',
  io: 'input',
})
const createTaskCommentResponseJsonSchema = z.toJSONSchema(
  createTaskCommentResponseSchema,
  { target: 'openapi-3.0', io: 'input' },
)
const errorResponseJsonSchema = z.toJSONSchema(errorResponseSchema, {
  target: 'openapi-3.0',
  io: 'input',
})
const prioritySettingsResponseJsonSchema = z.toJSONSchema(
  prioritySettingsSchema,
  { target: 'openapi-3.0', io: 'input' },
)
const updatePrioritySettingsRequestJsonSchema = z.toJSONSchema(
  updatePrioritySettingsSchema,
  { target: 'openapi-3.0', io: 'input' },
)
const githubLinkLookupQueryUrlSchema = z.toJSONSchema(
  githubLinkLookupQuerySchema.shape.url,
  {
    target: 'openapi-3.0',
    io: 'input',
  },
)
const githubLinkLookupTaskResponseJsonSchema = z.toJSONSchema(
  taskResponseSchema,
  {
    target: 'openapi-3.0',
    io: 'input',
  },
)
const githubLinkLookupResponseJsonSchema = {
  ...z.toJSONSchema(githubLinkLookupResponseSchema, {
    target: 'openapi-3.0',
    io: 'input',
  }),
  properties: {
    task: {
      type: 'object',
      nullable: true,
      allOf: [{ $ref: '#/components/schemas/GithubLinkLookupTaskResponse' }],
    },
  },
}
const taskStatusChangedWebhookEventJsonSchema = z.toJSONSchema(
  taskStatusChangedWebhookEventSchema,
  { target: 'openapi-3.0', io: 'input' },
)

export const openApiDocument = {
  openapi: '3.0.0',
  info: {
    title: 'tq API',
    version: '1.0.0',
  },
  paths: {
    '/api/tasks': {
      post: {
        tags: ['Tasks'],
        operationId: 'createTask',
        summary: 'Create a task',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateTaskRequest' },
            },
          },
        },
        responses: {
          '201': {
            description: 'The created task',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CreateTaskResponse' },
              },
            },
          },
        },
      },
    },
    '/api/tasks/{id}/complete': {
      post: {
        tags: ['Tasks'],
        operationId: 'completeTask',
        summary: 'Complete a task',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Task UUID or number.',
            schema: { type: 'string' },
          },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CompleteTaskRequest' },
            },
          },
        },
        responses: {
          '200': {
            description: 'The completed task',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CompleteTaskResponse' },
              },
            },
          },
          '409': {
            description:
              'The task is already completed or has unresolved blockers',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/tasks/{taskId}/comments': {
      post: {
        tags: ['Task comments'],
        operationId: 'createTaskComment',
        summary: 'Add a comment to a task',
        parameters: [
          {
            name: 'taskId',
            in: 'path',
            required: true,
            description: 'Task UUID or number.',
            schema: { type: 'string' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/CreateTaskCommentRequest',
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'The created comment',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/CreateTaskCommentResponse',
                },
              },
            },
          },
        },
      },
    },
    '/api/github/link': {
      get: {
        tags: ['GitHub'],
        operationId: 'getGithubLink',
        summary: 'Get the task linked to a GitHub URL',
        parameters: [
          {
            name: 'url',
            in: 'query',
            required: true,
            description: 'GitHub issue or pull request URL.',
            schema: githubLinkLookupQueryUrlSchema,
          },
        ],
        responses: {
          '200': {
            description: 'The linked task, or null if no task is linked',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/GithubLinkLookupResponse',
                },
              },
            },
          },
        },
      },
    },
    '/api/priority-settings': {
      get: {
        tags: ['Priority settings'],
        operationId: 'getPrioritySettings',
        summary: 'Get priority names, descriptions, and order',
        responses: {
          '200': {
            description: 'The configured priorities in display order',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PrioritySettings' },
              },
            },
          },
        },
      },
      put: {
        tags: ['Priority settings'],
        operationId: 'updatePrioritySettings',
        summary: 'Replace priority names, descriptions, and order',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/UpdatePrioritySettingsRequest',
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'The updated priorities in display order',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PrioritySettings' },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      CreateTaskRequest: createTaskRequestSchema,
      CreateTaskResponse: createTaskResponseJsonSchema,
      CompleteTaskRequest: completeTaskRequestJsonSchema,
      CompleteTaskResponse: completeTaskResponseJsonSchema,
      CreateTaskCommentRequest: createTaskCommentRequestJsonSchema,
      CreateTaskCommentResponse: createTaskCommentResponseJsonSchema,
      ErrorResponse: errorResponseJsonSchema,
      PrioritySettings: prioritySettingsResponseJsonSchema,
      UpdatePrioritySettingsRequest: updatePrioritySettingsRequestJsonSchema,
      GithubLinkLookupTaskResponse: githubLinkLookupTaskResponseJsonSchema,
      GithubLinkLookupResponse: githubLinkLookupResponseJsonSchema,
      TaskStatusChangedWebhookEvent: taskStatusChangedWebhookEventJsonSchema,
    },
  },
} as const
