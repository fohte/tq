import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  type OperationDefinition,
  projectOperations,
  taskReadOperations,
  taskWriteOperations,
} from 'api/operations'
import { makeOperation } from 'api/operations/test-fixtures'
import { Command } from 'commander'
import { okAsync } from 'neverthrow'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { fakeStdin, spyStderr, spyStdout } from '#commands/test-support'
import { registerOperations } from '#operation-adapter'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

function createProgram(
  operations: readonly OperationDefinition[],
  fetchImpl: typeof fetch = () => Promise.resolve(new Response()),
  stdin = fakeStdin(true),
): Command {
  const program = new Command()
    .exitOverride()
    .option('--api-url <url>')
    .option('--web-url <url>')
  registerOperations(program, operations, fetchImpl, stdin)
  return program
}

function makeImageGetOperation(): OperationDefinition {
  return makeOperation({
    path: ['demo', 'image', 'get'],
    inputSchema: z.object({ id: z.string() }),
    positionalArgs: ['id'],
    cli: {
      output: {
        kind: 'json',
        fields: ['url'],
        fileOutput: {
          kind: 'binary',
          option: { name: 'output', description: 'Download to a file' },
          urlField: 'url',
          summaryFields: ['id'],
          outputPathField: 'output',
        },
      },
    },
    run: () =>
      okAsync({ id: 'image-example', url: 'https://files.example/signed' }),
  })
}

async function parse(program: Command, args: string[]): Promise<void> {
  await program.parseAsync(['node', 'tq', ...args], { from: 'node' })
}

async function taskListRequests(args: string[]) {
  const requests: URL[] = []
  const fetchImpl = vi.fn<typeof fetch>((input) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    requests.push(url)
    return Promise.resolve(
      Response.json(url.pathname.startsWith('/api/projects/') ? {} : []),
    )
  })
  spyStdout()
  spyStderr()

  await parse(
    createProgram([...taskReadOperations, ...projectOperations], fetchImpl),
    ['--api-url', 'https://api.example', ...args],
  )

  return requests
    .filter((url) => url.pathname === '/api/tasks')
    .map((url) => ({ path: url.pathname, view: url.searchParams.get('view') }))
}

async function withTemporaryDirectory<T>(
  run: (path: string) => Promise<T>,
): Promise<T> {
  const path = await mkdtemp(join(tmpdir(), 'tq-operation-adapter-'))
  try {
    return await run(path)
  } finally {
    await rm(path, { recursive: true, force: true })
  }
}

function adapterOutcome(
  stdout: unknown,
  stderr: unknown,
  details: Record<string, unknown> = {},
) {
  return { stdout, stderr, ...details }
}

function stdinOutcome(status: string, reads: unknown, stderr: string[]) {
  return { status, reads, stderr }
}

describe('registerOperations', () => {
  it('registers command groups and subcommands in operation metadata order', () => {
    const program = createProgram([
      makeOperation({
        path: ['sample', 'first'],
        description: 'First sample command',
        cli: {
          commandOrder: 0,
          output: { kind: 'json' },
        },
      }),
      makeOperation({
        path: ['other', 'run'],
        description: 'Run another command',
        cli: {
          group: { description: 'Other commands', order: 0 },
          output: { kind: 'json' },
        },
      }),
      makeOperation({
        path: ['sample', 'later'],
        description: 'Later sample command',
        cli: {
          group: { description: 'Sample commands', order: 1 },
          commandOrder: 1,
          output: { kind: 'json' },
        },
      }),
    ])

    expect(
      program.commands.map((command) => ({
        name: command.name(),
        description: command.description(),
        subcommands: command.commands.map((subcommand) => subcommand.name()),
      })),
    ).toEqual([
      {
        name: 'other',
        description: 'Other commands',
        subcommands: ['run'],
      },
      {
        name: 'sample',
        description: 'Sample commands',
        subcommands: ['first', 'later'],
      },
    ])
  })

  it('preserves the existing task subcommand order', () => {
    const program = createProgram([
      ...taskReadOperations,
      ...taskWriteOperations,
    ])

    expect(
      program.commands.map((command) => ({
        name: command.name(),
        subcommands: command.commands.map((subcommand) => subcommand.name()),
      })),
    ).toEqual([
      {
        name: 'task',
        subcommands: [
          'list',
          'get',
          'url',
          'create',
          'update',
          'delete',
          'reopen',
          'parent',
          'unlink',
          'complete',
          'search',
          'activity',
          'sessions',
          'from-github',
        ],
      },
    ])
  })

  const taskListCommands = [
    { label: 'task search', command: ['task', 'search'] },
    {
      label: 'project tasks',
      command: ['project', 'tasks', 'example-project'],
    },
  ]

  it.each(taskListCommands)(
    'requests row data by default for $label',
    async ({ command }) => {
      const requests = await taskListRequests(command)
      expect(requests).toEqual([{ path: '/api/tasks', view: 'row' }])
    },
  )

  it.each(taskListCommands)(
    'requests full data for $label when --full is set',
    async ({ command }) => {
      const requests = await taskListRequests([...command, '--full'])
      expect(requests).toEqual([{ path: '/api/tasks', view: 'full' }])
    },
  )

  it('registers positional arguments on a root operation', async () => {
    const operation = makeOperation({
      path: ['demo'],
      inputSchema: z.object({ id: z.string() }),
      positionalArgs: ['id'],
    })
    const write = spyStdout()

    await parse(createProgram([operation]), [
      '--api-url',
      'https://api.example',
      'demo',
      'item-1',
    ])

    expect(write.mock.calls).toEqual([
      [`${JSON.stringify({ id: 'item-1' }, null, 2)}\n`],
    ])
  })

  it('omits an optional positional argument from the operation input', async () => {
    const operation = makeOperation({
      path: ['demo', 'search'],
      inputSchema: z.object({ query: z.string().optional() }),
      positionalArgs: [{ name: 'query', optional: true }],
      cli: { output: { kind: 'json' } },
    })
    const write = spyStdout()

    await parse(createProgram([operation]), [
      '--api-url',
      'https://api.example',
      'demo',
      'search',
    ])

    expect(write.mock.calls).toEqual([[`${JSON.stringify({}, null, 2)}\n`]])
  })

  it.each([
    { label: 'provided values', taskIds: ['task-a', 'task-b'] },
    { label: 'no values', taskIds: [] },
  ])(
    'passes $label for an optional variadic positional argument as an array',
    async ({ taskIds }) => {
      const operation = makeOperation({
        path: ['demo', 'set'],
        inputSchema: z.object({
          key: z.string(),
          date: z.string(),
          taskIds: z.array(z.string()).optional(),
        }),
        positionalArgs: [
          'key',
          'date',
          { name: 'taskIds', optional: true, variadic: true },
        ],
        cli: { output: { kind: 'json' } },
      })
      const write = spyStdout()

      await parse(createProgram([operation]), [
        '--api-url',
        'https://api.example',
        'demo',
        'set',
        'inbox',
        '2031-04-05',
        ...taskIds,
      ])

      expect(write.mock.calls).toEqual([
        [
          `${JSON.stringify(
            { key: 'inbox', date: '2031-04-05', taskIds },
            null,
            2,
          )}\n`,
        ],
      ])
    },
  )

  it('applies the operation environment default when its flag is omitted', async () => {
    vi.stubEnv('TQ_CONTEXT', 'work')
    const operation = makeOperation({
      path: ['demo', 'list'],
      inputSchema: z.object({
        context: z.enum(['work', 'personal']).optional(),
      }),
      cli: {
        envDefaults: { context: 'TQ_CONTEXT' },
        output: { kind: 'json' },
      },
    })
    const write = spyStdout()

    await parse(createProgram([operation]), [
      '--api-url',
      'https://api.example',
      'demo',
      'list',
    ])

    expect(write.mock.calls).toEqual([
      [`${JSON.stringify({ context: 'work' }, null, 2)}\n`],
    ])
  })

  it('splits an opted-in comma-separated string option into an array', async () => {
    const operation = makeOperation({
      path: ['demo', 'list'],
      inputSchema: z.object({ labels: z.array(z.string()).optional() }),
      cli: {
        commaSeparatedOptions: ['labels'],
        output: { kind: 'json' },
      },
    })
    const write = spyStdout()

    await parse(createProgram([operation]), [
      '--api-url',
      'https://api.example',
      'demo',
      'list',
      '--labels',
      'alpha, beta,,gamma',
    ])

    expect(write.mock.calls).toEqual([
      [`${JSON.stringify({ labels: ['alpha', 'beta', 'gamma'] }, null, 2)}\n`],
    ])
  })

  it('keeps union array values for full schema validation', async () => {
    const operation = makeOperation({
      path: ['demo', 'list'],
      inputSchema: z.object({
        blockedBy: z
          .array(z.union([z.number().int(), z.string().regex(/^\d+$/)]))
          .optional(),
      }),
      cli: {
        commaSeparatedOptions: ['blockedBy'],
        output: { kind: 'json' },
      },
    })
    const write = spyStdout()

    await parse(createProgram([operation]), [
      '--api-url',
      'https://api.example',
      'demo',
      'list',
      '--blocked-by',
      '12,34',
    ])

    expect(write.mock.calls).toEqual([
      [`${JSON.stringify({ blockedBy: ['12', '34'] }, null, 2)}\n`],
    ])
  })

  it('keeps an explicitly empty comma-separated option as an empty array', async () => {
    const operation = makeOperation({
      path: ['demo', 'update'],
      inputSchema: z.object({ labels: z.array(z.string()).optional() }),
      cli: {
        commaSeparatedOptions: ['labels'],
        output: { kind: 'json' },
      },
    })
    const write = spyStdout()

    await parse(createProgram([operation]), [
      '--api-url',
      'https://api.example',
      'demo',
      'update',
      '--labels',
      '',
    ])

    expect(write.mock.calls).toEqual([
      [`${JSON.stringify({ labels: [] }, null, 2)}\n`],
    ])
  })

  it('does not register hidden fields as CLI options', () => {
    const operation = makeOperation({
      path: ['demo', 'list'],
      inputSchema: z.object({
        context: z.string().optional(),
        sessionId: z.string().optional(),
      }),
      cli: {
        hiddenFields: ['sessionId'],
        output: { kind: 'json' },
      },
    })
    const command = createProgram([operation]).commands[0]?.commands[0]

    expect(command?.options.map((option) => option.long)).toEqual(['--context'])
  })

  it('omits absent optional content input', async () => {
    const operation = makeOperation({
      path: ['demo', 'page', 'create'],
      inputSchema: z.object({ content: z.string().optional() }),
      cli: {
        contentInput: { field: 'content', required: false },
        output: { kind: 'json' },
      },
    })
    const write = spyStdout()

    await parse(createProgram([operation]), [
      '--api-url',
      'https://api.example',
      'demo',
      'page',
      'create',
    ])

    expect(write.mock.calls).toEqual([[`${JSON.stringify({}, null, 2)}\n`]])
  })

  it('resolves the API URL before reading required content', async () => {
    const operation = makeOperation({
      path: ['demo', 'comment', 'create'],
      inputSchema: z.object({ taskId: z.string(), content: z.string() }),
      positionalArgs: ['taskId'],
      cli: {
        contentInput: { field: 'content' },
        output: { kind: 'json' },
      },
    })
    const stdin = fakeStdin(false)
    const readStdin = vi.spyOn(stdin, Symbol.asyncIterator)
    const stderr = spyStderr()
    const status = await parse(createProgram([operation], undefined, stdin), [
      'demo',
      'comment',
      'create',
      'task-example',
    ]).then(
      () => 'resolved',
      () => 'rejected',
    )

    expect(
      stdinOutcome(
        status,
        readStdin.mock.calls,
        stderr.mock.calls.map(([message]) => String(message).trimEnd()),
      ),
    ).toEqual({
      status: 'rejected',
      reads: [],
      stderr: [
        'Error: API URL is not set. Pass --api-url or set the TQ_API_URL environment variable.',
      ],
    })
  })

  it('rejects a file input without its configured path field', async () => {
    const operation = makeOperation({
      path: ['demo', 'upload'],
      inputSchema: z.object({
        filePath: z.string().optional(),
        file: z.unknown().optional(),
      }),
      cli: {
        fileInput: {
          field: 'file',
          pathField: 'filePath',
          contentTypes: { '.txt': 'text/plain' },
          allowedContentTypes: ['text/plain'],
        },
        output: { kind: 'json' },
      },
    })
    const write = spyStdout()
    const stderr = spyStderr()
    const status = await parse(createProgram([operation]), [
      '--api-url',
      'https://api.example',
      'demo',
      'upload',
    ]).then(
      () => 'resolved',
      () => 'rejected',
    )

    expect(
      adapterOutcome(
        write.mock.calls,
        stderr.mock.calls.map(([message]) => String(message).trimEnd()),
        { status },
      ),
    ).toEqual({
      stdout: [],
      stderr: ['Error: File input path refers to a missing input field.'],
      status: 'rejected',
    })
  })

  it('writes text content to a file and prints the remaining response fields', async () => {
    await withTemporaryDirectory(async (tmpDir) => {
      const outputPath = join(tmpDir, 'page.md')
      const operation = makeOperation({
        path: ['demo', 'page', 'get'],
        inputSchema: z.object({ id: z.string() }),
        positionalArgs: ['id'],
        cli: {
          output: {
            kind: 'json',
            fileOutput: {
              kind: 'content',
              option: {
                name: 'output',
                description: 'Write content to a file',
              },
              field: 'content',
            },
          },
        },
        run: () =>
          okAsync({
            id: 'page-example',
            title: 'Example page',
            content: '# Body',
          }),
      })
      const write = spyStdout()
      const stderr = spyStderr()

      await parse(createProgram([operation]), [
        '--api-url',
        'https://api.example',
        'demo',
        'page',
        'get',
        'page-example',
        '--output',
        outputPath,
      ])

      expect(
        adapterOutcome(write.mock.calls, stderr.mock.calls, {
          content: await readFile(outputPath, 'utf8'),
        }),
      ).toEqual({
        stdout: [
          [
            `${JSON.stringify({ id: 'page-example', title: 'Example page' }, null, 2)}\n`,
          ],
        ],
        stderr: [],
        content: '# Body',
      })
    })
  })

  it('downloads binary output and prints the configured file summary', async () => {
    await withTemporaryDirectory(async (tmpDir) => {
      const outputPath = join(tmpDir, 'image.bin')
      const fetchImpl = vi.fn<typeof fetch>(() =>
        Promise.resolve(new Response(new Uint8Array([1, 2, 3]))),
      )
      const operation = makeImageGetOperation()
      const write = spyStdout()
      const stderr = spyStderr()

      await parse(createProgram([operation], fetchImpl), [
        '--api-url',
        'https://api.example',
        'demo',
        'image',
        'get',
        'image-example',
        '--output',
        outputPath,
      ])

      expect(
        adapterOutcome(write.mock.calls, stderr.mock.calls, {
          bytes: Array.from(await readFile(outputPath)),
          downloads: fetchImpl.mock.calls.map(([input]) =>
            input instanceof Request ? input.url : input.toString(),
          ),
        }),
      ).toEqual({
        stdout: [
          [
            `${JSON.stringify({ id: 'image-example', output: outputPath }, null, 2)}\n`,
          ],
        ],
        stderr: [],
        bytes: [1, 2, 3],
        downloads: ['https://files.example/signed'],
      })
    })
  })

  it('does not write binary output when the download request fails', async () => {
    await withTemporaryDirectory(async (tmpDir) => {
      const outputPath = join(tmpDir, 'image.bin')
      const fetchImpl = vi.fn<typeof fetch>(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: 'forbidden' }), { status: 403 }),
        ),
      )
      const write = spyStdout()
      const stderr = spyStderr()
      const status = await parse(
        createProgram([makeImageGetOperation()], fetchImpl),
        [
          '--api-url',
          'https://api.example',
          'demo',
          'image',
          'get',
          'image-example',
          '--output',
          outputPath,
        ],
      ).then(
        () => 'resolved',
        () => 'rejected',
      )

      expect(
        adapterOutcome(
          write.mock.calls,
          stderr.mock.calls.map(([message]) => String(message).trimEnd()),
          { files: await readdir(tmpDir), status },
        ),
      ).toEqual({
        stdout: [],
        stderr: ['Error: forbidden (HTTP 403)'],
        files: [],
        status: 'rejected',
      })
    })
  })

  it('prints only the configured URL field when binary output has no file option', async () => {
    const operation = makeImageGetOperation()
    const write = spyStdout()

    await parse(createProgram([operation]), [
      '--api-url',
      'https://api.example',
      'demo',
      'image',
      'get',
      'image-example',
    ])

    expect(write.mock.calls).toEqual([
      [`${JSON.stringify({ url: 'https://files.example/signed' }, null, 2)}\n`],
    ])
  })

  it('prints a web URL without requiring an API URL or making a request', async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => Promise.resolve(new Response()))
    const operation = makeOperation({
      path: ['demo', 'url'],
      inputSchema: z.object({ id: z.string() }),
      positionalArgs: ['id'],
      surface: {
        only: 'cli',
        reason: 'The URL is assembled locally for terminal use.',
      },
      cli: { output: { kind: 'web-url', path: '/tasks/{id}' } },
    })
    const write = spyStdout()
    const stderr = spyStderr()

    await parse(createProgram([operation], fetchImpl), [
      '--web-url',
      'https://web.example',
      'demo',
      'url',
      'task-example',
    ])

    expect(
      adapterOutcome(write.mock.calls, stderr.mock.calls, {
        requests: fetchImpl.mock.calls,
      }),
    ).toEqual({
      stdout: [['https://web.example/tasks/task-example\n']],
      stderr: [],
      requests: [],
    })
  })

  it('rejects an invalid web URL input without printing a URL', async () => {
    const operation = makeOperation({
      path: ['demo', 'url'],
      inputSchema: z.object({ id: z.uuid() }),
      positionalArgs: ['id'],
      cli: { output: { kind: 'web-url', path: '/tasks/{id}' } },
    })
    const write = spyStdout()
    const stderr = spyStderr()
    const status = await parse(createProgram([operation]), [
      '--web-url',
      'https://web.example',
      'demo',
      'url',
      'not-a-uuid',
    ]).then(
      () => 'resolved',
      () => 'rejected',
    )

    expect(
      adapterOutcome(
        write.mock.calls,
        stderr.mock.calls.map(([message]) => String(message).trimEnd()),
        { status },
      ),
    ).toEqual({
      stdout: [],
      stderr: ['Error: id: Invalid UUID'],
      status: 'rejected',
    })
  })

  it('rejects a web URL with a missing placeholder input without printing a URL', async () => {
    const operation = makeOperation({
      path: ['demo', 'url'],
      inputSchema: z.object({ id: z.uuid().optional() }),
      positionalArgs: [{ name: 'id', optional: true }],
      cli: { output: { kind: 'web-url', path: '/tasks/{id}' } },
    })
    const write = spyStdout()
    const stderr = spyStderr()
    const status = await parse(createProgram([operation]), [
      '--web-url',
      'https://web.example',
      'demo',
      'url',
    ]).then(
      () => 'resolved',
      () => 'rejected',
    )

    expect(
      adapterOutcome(
        write.mock.calls,
        stderr.mock.calls.map(([message]) => String(message).trimEnd()),
        { status },
      ),
    ).toEqual({
      stdout: [],
      stderr: ['Error: Web URL path refers to a missing input field.'],
      status: 'rejected',
    })
  })

  it('does not register operations that are only available to MCP', () => {
    const operations = [
      makeOperation({
        path: ['demo', 'cli'],
        cli: { output: { kind: 'json' } },
      }),
      makeOperation({
        path: ['demo', 'mcp'],
        surface: {
          only: 'mcp',
          reason: 'This operation uses the remote MCP client context.',
        },
        cli: { output: { kind: 'json' } },
      }),
    ]
    const program = createProgram(operations)

    expect(
      program.commands[0]?.commands.map((command) => command.name()),
    ).toEqual(['cli'])
  })
})
