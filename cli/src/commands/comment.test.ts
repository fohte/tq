import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { runCli } from '#cli'
import {
  apiUrl,
  captureFetch,
  fakeStdin,
  request,
  spyStderr,
  spyStdout,
} from '#commands/test-support'

afterEach(() => {
  vi.restoreAllMocks()
})

function cliOutcome(
  exitCode: number,
  stderr: ReturnType<typeof spyStderr>,
  stdout: ReturnType<typeof spyStdout>,
  details: Record<string, unknown> = {},
) {
  return {
    exitCode,
    stderr: stderr.mock.calls,
    stdout: stdout.mock.calls,
    ...details,
  }
}

describe('comment list', () => {
  it.each([
    { args: [], query: { view: 'row' } },
    { args: ['--full'], query: { view: 'full' } },
    {
      args: ['--order', 'desc', '--limit', '10', '--offset', '10'],
      query: { view: 'row', order: 'desc', limit: '10', offset: '10' },
    },
  ])(
    'requests $query for $args and prints the response as is',
    async ({ args, query }) => {
      const comments = [{ id: 'c1', content: 'Hello' }]
      const { fetchStub, calls } = captureFetch(
        () => new Response(JSON.stringify(comments), { status: 200 }),
      )
      const stderr = spyStderr()
      const stdout = spyStdout()

      const exitCode = await runCli(
        ['--api-url', apiUrl, 'comment', 'list', '42', ...args],
        fetchStub,
        fakeStdin(true),
      )

      expect(
        cliOutcome(exitCode, stderr, stdout, {
          requests: calls.map(request),
        }),
      ).toEqual({
        exitCode: 0,
        stderr: [],
        stdout: [[`${JSON.stringify(comments, null, 2)}\n`]],
        requests: [
          {
            method: 'GET',
            pathname: '/api/tasks/42/comments',
            query,
            body: undefined,
          },
        ],
      })
    },
  )

  it('reports the invalid positional field before sending a request', async () => {
    const { fetchStub, calls } = captureFetch(
      () => new Response(JSON.stringify([]), { status: 200 }),
    )
    const stderr = spyStderr()
    const stdout = spyStdout()

    const exitCode = await runCli(
      ['--api-url', apiUrl, 'comment', 'list', 'not-a-task-id'],
      fetchStub,
      fakeStdin(true),
    )

    const expected = {
      exitCode: 1,
      stderr: [['Error: taskId: Invalid input\n']],
      stdout: [],
      requests: [],
    }

    expect(
      cliOutcome(exitCode, stderr, stdout, { requests: calls.map(request) }),
    ).toEqual(expected)
  })

  it('formats HTTP failures from the comment route', async () => {
    const { fetchStub, calls } = captureFetch(
      () =>
        new Response(JSON.stringify({ error: 'Task not found' }), {
          status: 404,
        }),
    )
    const stderr = spyStderr()
    const stdout = spyStdout()

    const exitCode = await runCli(
      ['--api-url', apiUrl, 'comment', 'list', '123456789'],
      fetchStub,
      fakeStdin(true),
    )

    const expected = {
      exitCode: 1,
      stderr: [['Error: Task not found (HTTP 404)\n']],
      stdout: [],
      requests: [
        {
          method: 'GET',
          pathname: '/api/tasks/123456789/comments',
          query: { view: 'row' },
          body: undefined,
        },
      ],
    }

    expect(
      cliOutcome(exitCode, stderr, stdout, { requests: calls.map(request) }),
    ).toEqual(expected)
  })

  it('formats request failures from the comment route', async () => {
    const fetchStub = vi.fn(() => Promise.reject(new Error('socket closed')))
    const stderr = spyStderr()
    const stdout = spyStdout()

    const exitCode = await runCli(
      ['--api-url', apiUrl, 'comment', 'list', '123456789'],
      fetchStub,
      fakeStdin(true),
    )

    const expected = {
      exitCode: 1,
      stderr: [['Error: Failed to reach http://api.test\n']],
      stdout: [],
      requestCount: 1,
    }

    expect(
      cliOutcome(exitCode, stderr, stdout, {
        requestCount: fetchStub.mock.calls.length,
      }),
    ).toEqual(expected)
  })
})

describe('comment get', () => {
  let tmpDir: string | undefined

  afterEach(async () => {
    if (tmpDir != null) {
      await rm(tmpDir, { recursive: true, force: true })
      tmpDir = undefined
    }
  })

  it('prints one comment with its full content', async () => {
    const comment = {
      id: 'comment-id',
      taskId: 'task-id',
      content: 'The full comment body',
      createdAt: '2026-01-02T03:04:05.000Z',
      updatedAt: '2026-01-02T03:04:05.000Z',
      author: { kind: 'human', agent: null },
    }
    const { fetchStub, calls } = captureFetch(
      () => new Response(JSON.stringify(comment), { status: 200 }),
    )
    const stderr = spyStderr()
    const stdout = spyStdout()

    const exitCode = await runCli(
      ['--api-url', apiUrl, 'comment', 'get', '42', 'comment-id'],
      fetchStub,
      fakeStdin(true),
    )

    expect(
      cliOutcome(exitCode, stderr, stdout, {
        requests: calls.map(request),
      }),
    ).toEqual({
      exitCode: 0,
      stderr: [],
      stdout: [[`${JSON.stringify(comment, null, 2)}\n`]],
      requests: [
        {
          method: 'GET',
          pathname: '/api/tasks/42/comments/comment-id',
          query: {},
          body: undefined,
        },
      ],
    })
  })

  it('writes the comment content to --output', async () => {
    const comment = {
      id: 'comment-id',
      taskId: 'task-id',
      content: 'The full comment body',
      createdAt: '2026-01-02T03:04:05.000Z',
      updatedAt: '2026-01-02T03:04:05.000Z',
      author: { kind: 'human', agent: null },
    }
    const { fetchStub, calls } = captureFetch(
      () => new Response(JSON.stringify(comment), { status: 200 }),
    )
    const stderr = spyStderr()
    const stdout = spyStdout()

    tmpDir = await mkdtemp(join(tmpdir(), 'tq-cli-comment-get-'))
    const outputPath = join(tmpDir, 'content.md')

    const exitCode = await runCli(
      [
        '--api-url',
        apiUrl,
        'comment',
        'get',
        '42',
        'comment-id',
        '--output',
        outputPath,
      ],
      fetchStub,
      fakeStdin(true),
    )

    expect(
      cliOutcome(exitCode, stderr, stdout, {
        requests: calls.map(request),
        content: await readFile(outputPath, 'utf8'),
      }),
    ).toEqual({
      exitCode: 0,
      stderr: [],
      stdout: [
        [
          `${JSON.stringify(
            {
              id: 'comment-id',
              taskId: 'task-id',
              createdAt: '2026-01-02T03:04:05.000Z',
              updatedAt: '2026-01-02T03:04:05.000Z',
              author: { kind: 'human', agent: null },
            },
            null,
            2,
          )}\n`,
        ],
      ],
      requests: [
        {
          method: 'GET',
          pathname: '/api/tasks/42/comments/comment-id',
          query: {},
          body: undefined,
        },
      ],
      content: 'The full comment body',
    })
  })
})

describe('comment create', () => {
  let tmpDir: string | undefined

  afterEach(async () => {
    if (tmpDir != null) {
      await rm(tmpDir, { recursive: true, force: true })
      tmpDir = undefined
    }
  })

  it('sends the content of --file as the request body content and prints the response', async () => {
    const created = { id: 'c1', content: '# From file' }
    const { fetchStub, calls } = captureFetch(
      () => new Response(JSON.stringify(created), { status: 201 }),
    )
    const write = spyStdout()

    tmpDir = await mkdtemp(join(tmpdir(), 'tq-cli-comment-create-'))
    const filePath = join(tmpDir, 'content.md')
    await writeFile(filePath, '# From file', 'utf8')

    const exitCode = await runCli(
      ['--api-url', apiUrl, 'comment', 'create', '42', '--file', filePath],
      fetchStub,
      fakeStdin(true),
    )

    expect(exitCode).toBe(0)
    expect(calls[0]?.body).toEqual({ content: '# From file' })
    expect(write.mock.calls).toEqual([
      [`${JSON.stringify(created, null, 2)}\n`],
    ])
  })

  it('prints the linkSync summary to stderr when the response includes one', async () => {
    const created = {
      id: 'c1',
      content: '# From file',
      linkSync: {
        added: [{ number: 76, title: 'Fix bug' }],
        unresolvedRefs: [
          {
            kind: 'id',
            value: 'abc123',
            sources: [{ kind: 'comment', id: 'c1' }],
          },
        ],
      },
    }
    const { fetchStub } = captureFetch(
      () => new Response(JSON.stringify(created), { status: 201 }),
    )
    const stderr = spyStderr()

    tmpDir = await mkdtemp(join(tmpdir(), 'tq-cli-comment-create-'))
    const filePath = join(tmpDir, 'content.md')
    await writeFile(filePath, '# From file', 'utf8')

    const exitCode = await runCli(
      ['--api-url', apiUrl, 'comment', 'create', '42', '--file', filePath],
      fetchStub,
      fakeStdin(true),
    )

    expect(exitCode).toBe(0)
    expect(stderr.mock.calls).toEqual([
      [
        'Linked tasks:\n' +
          '  tq-76 Fix bug\n' +
          'Task references with no matching task:\n' +
          '  abc123 in comment c1\n' +
          "If these aren't tq task numbers, write them as a link or in backticks.\n",
      ],
    ])
  })

  it('reports a malformed linkSync response instead of ignoring it', async () => {
    const { fetchStub } = captureFetch(
      () =>
        new Response(
          JSON.stringify({
            id: 'example-comment',
            linkSync: {
              added: [{ number: 'invalid', title: 'Example' }],
              unresolvedRefs: [],
            },
          }),
          { status: 201 },
        ),
    )
    const stderr = spyStderr()
    const stdout = spyStdout()

    const exitCode = await runCli(
      ['--api-url', apiUrl, 'comment', 'create', '123456789', '--file', '-'],
      fetchStub,
      Object.assign(Readable.from(['example content']), { isTTY: false }),
    )

    const expected = {
      exitCode: 1,
      stderr: [
        [
          'Error: Invalid API response: linkSync.added.0.number: Invalid input: expected number, received string\n',
        ],
      ],
      stdout: [],
    }

    expect(cliOutcome(exitCode, stderr, stdout)).toEqual(expected)
  })

  it('reads piped stdin content when --file - is given', async () => {
    const created = { id: 'c1', content: 'some piped content' }
    const { fetchStub, calls } = captureFetch(
      () => new Response(JSON.stringify(created), { status: 201 }),
    )
    const stderr = spyStderr()
    const stdout = spyStdout()

    const exitCode = await runCli(
      ['--api-url', apiUrl, 'comment', 'create', '42', '--file', '-'],
      fetchStub,
      Object.assign(Readable.from(['some piped content']), { isTTY: false }),
    )

    expect(
      cliOutcome(exitCode, stderr, stdout, {
        requests: calls.map(request),
      }),
    ).toEqual({
      exitCode: 0,
      stderr: [],
      stdout: [[`${JSON.stringify(created, null, 2)}\n`]],
      requests: [
        {
          method: 'POST',
          pathname: '/api/tasks/42/comments',
          query: {},
          body: { content: 'some piped content' },
        },
      ],
    })
  })

  it('does not read stdin when required content is missing', async () => {
    const { fetchStub, calls } = captureFetch(
      () => new Response(null, { status: 500 }),
    )
    const stdin = Object.assign(Readable.from(['unused input']), {
      isTTY: false,
    })
    const readStdin = vi.spyOn(stdin, Symbol.asyncIterator)
    const stderr = spyStderr()
    const stdout = spyStdout()

    const exitCode = await runCli(
      ['--api-url', apiUrl, 'comment', 'create', '42'],
      fetchStub,
      stdin,
    )

    expect(
      cliOutcome(exitCode, stderr, stdout, {
        requests: calls.map(request),
        stdinReads: readStdin.mock.calls,
      }),
    ).toEqual({
      exitCode: 1,
      stderr: [
        [
          'Error: Content is required. Provide --file <path> or --file - to read from stdin.\n',
        ],
      ],
      stdout: [],
      requests: [],
      stdinReads: [],
    })
  })
})

describe('comment update', () => {
  let tmpDir: string | undefined

  afterEach(async () => {
    if (tmpDir != null) {
      await rm(tmpDir, { recursive: true, force: true })
      tmpDir = undefined
    }
  })

  it('sends the content of --file as the request body content and prints the response', async () => {
    const updated = { id: 'c1', content: '# Updated' }
    const { fetchStub, calls } = captureFetch(
      () => new Response(JSON.stringify(updated), { status: 200 }),
    )
    const write = spyStdout()

    tmpDir = await mkdtemp(join(tmpdir(), 'tq-cli-comment-update-'))
    const filePath = join(tmpDir, 'content.md')
    await writeFile(filePath, '# Updated', 'utf8')

    const exitCode = await runCli(
      [
        '--api-url',
        apiUrl,
        'comment',
        'update',
        '42',
        'c1',
        '--file',
        filePath,
      ],
      fetchStub,
      fakeStdin(true),
    )

    expect(exitCode).toBe(0)
    expect(calls[0]?.body).toEqual({ content: '# Updated' })
    expect(write.mock.calls).toEqual([
      [`${JSON.stringify(updated, null, 2)}\n`],
    ])
  })

  it('prints the linkSync summary to stderr when the response includes one', async () => {
    const updated = {
      id: 'c1',
      content: '# Updated',
      linkSync: {
        added: [{ number: 76, title: 'Fix bug' }],
        unresolvedRefs: [
          {
            kind: 'id',
            value: 'abc123',
            sources: [{ kind: 'comment', id: 'c1' }],
          },
        ],
      },
    }
    const { fetchStub } = captureFetch(
      () => new Response(JSON.stringify(updated), { status: 200 }),
    )
    const stderr = spyStderr()

    tmpDir = await mkdtemp(join(tmpdir(), 'tq-cli-comment-update-'))
    const filePath = join(tmpDir, 'content.md')
    await writeFile(filePath, '# Updated', 'utf8')

    const exitCode = await runCli(
      [
        '--api-url',
        apiUrl,
        'comment',
        'update',
        '42',
        'c1',
        '--file',
        filePath,
      ],
      fetchStub,
      fakeStdin(true),
    )

    expect(exitCode).toBe(0)
    expect(stderr.mock.calls).toEqual([
      [
        'Linked tasks:\n' +
          '  tq-76 Fix bug\n' +
          'Task references with no matching task:\n' +
          '  abc123 in comment c1\n' +
          "If these aren't tq task numbers, write them as a link or in backticks.\n",
      ],
    ])
  })

  it('reads piped stdin content when --file - is given', async () => {
    const updated = { id: 'c1', content: 'some piped content' }
    const { fetchStub, calls } = captureFetch(
      () => new Response(JSON.stringify(updated), { status: 200 }),
    )
    const stderr = spyStderr()
    const stdout = spyStdout()

    const exitCode = await runCli(
      ['--api-url', apiUrl, 'comment', 'update', '42', 'c1', '--file', '-'],
      fetchStub,
      Object.assign(Readable.from(['some piped content']), { isTTY: false }),
    )

    expect(
      cliOutcome(exitCode, stderr, stdout, {
        requests: calls.map(request),
      }),
    ).toEqual({
      exitCode: 0,
      stderr: [],
      stdout: [[`${JSON.stringify(updated, null, 2)}\n`]],
      requests: [
        {
          method: 'PATCH',
          pathname: '/api/tasks/42/comments/c1',
          query: {},
          body: { content: 'some piped content' },
        },
      ],
    })
  })

  it('does not read stdin when required content is missing', async () => {
    const { fetchStub, calls } = captureFetch(
      () => new Response(null, { status: 500 }),
    )
    const stdin = Object.assign(Readable.from(['unused input']), {
      isTTY: false,
    })
    const readStdin = vi.spyOn(stdin, Symbol.asyncIterator)
    const stderr = spyStderr()
    const stdout = spyStdout()

    const exitCode = await runCli(
      ['--api-url', apiUrl, 'comment', 'update', '42', 'c1'],
      fetchStub,
      stdin,
    )

    expect(
      cliOutcome(exitCode, stderr, stdout, {
        requests: calls.map(request),
        stdinReads: readStdin.mock.calls,
      }),
    ).toEqual({
      exitCode: 1,
      stderr: [
        [
          'Error: Content is required. Provide --file <path> or --file - to read from stdin.\n',
        ],
      ],
      stdout: [],
      requests: [],
      stdinReads: [],
    })
  })
})

describe('comment delete', () => {
  it('prints a deletion confirmation', async () => {
    const { fetchStub } = captureFetch(
      () => new Response(null, { status: 204 }),
    )
    const write = spyStdout()

    const exitCode = await runCli(
      ['--api-url', apiUrl, 'comment', 'delete', '42', 'c1'],
      fetchStub,
      fakeStdin(true),
    )

    expect(exitCode).toBe(0)
    expect(write.mock.calls).toEqual([
      [
        `${JSON.stringify({ deleted: true, taskId: '42', commentId: 'c1' }, null, 2)}\n`,
      ],
    ])
  })
})
