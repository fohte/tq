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

const task = {
  id: '11111111-1111-4111-8111-111111111111',
  number: 42,
  title: 'Imaginary task',
  pages: [],
}

type Ref = (n: number) => string

async function send(args: string[]) {
  const { fetchStub, calls } = captureFetch(
    () => new Response(JSON.stringify(task), { status: 200 }),
  )
  spyStdout()
  spyStderr()
  await runCli(['--api-url', apiUrl, ...args], fetchStub, fakeStdin(true))
  return calls.map(request)
}

async function sendBoth(args: (ref: Ref) => string[]) {
  return {
    prefixed: await send(args((n) => `tq-${String(n)}`)),
    bare: await send(args(String)),
  }
}

function sent(
  method: string,
  pathname: string,
  body?: unknown,
  query: Record<string, string> = {},
) {
  return { method, pathname, query, body }
}

describe('tq- prefixed task numbers', () => {
  it.each([
    {
      name: 'task get',
      args: (ref: Ref) => ['task', 'get', ref(42)],
      requests: [
        sent('GET', '/api/tasks/42'),
        sent('GET', '/api/tasks', undefined, {
          view: 'row',
          context: 'all',
          status: 'all',
          limit: 'unlimited',
          descendantOf: task.id,
        }),
      ],
    },
    {
      name: 'task create --parent-id',
      args: (ref: Ref) => ['task', 'create', 'Example', '--parent-id', ref(42)],
      requests: [
        sent('POST', '/api/tasks', { title: 'Example', parentId: '42' }),
      ],
    },
    {
      name: 'task create --blocked-by mixed with a GitHub URL',
      args: (ref: Ref) => [
        'task',
        'create',
        'Example',
        '--blocked-by',
        `${ref(42)},https://github.com/example/repo/pull/1,${ref(43)}`,
      ],
      requests: [
        sent('POST', '/api/tasks', {
          title: 'Example',
          blockedBy: ['42', 'https://github.com/example/repo/pull/1', '43'],
        }),
      ],
    },
    {
      name: 'task delete --confirm-delete',
      args: (ref: Ref) => [
        'task',
        'delete',
        ref(42),
        '--confirm-delete',
        ref(42),
      ],
      requests: [
        sent('GET', '/api/tasks/42'),
        sent('GET', '/api/tasks/42'),
        sent('DELETE', `/api/tasks/${task.id}`),
      ],
    },
    {
      name: 'queue set with variadic task ids',
      args: (ref: Ref) => [
        'queue',
        'set',
        'day',
        '2031-01-02',
        ref(42),
        ref(43),
      ],
      requests: [
        sent('PUT', '/api/queues/day/items', {
          date: '2031-01-02',
          taskIds: ['42', '43'],
        }),
      ],
    },
  ])(
    '$name sends the same requests with and without the prefix',
    async ({ args, requests }) => {
      expect(await sendBoth(args)).toEqual({
        prefixed: requests,
        bare: requests,
      })
    },
  )

  it('task url prints the URL of the bare number', async () => {
    const write = spyStdout()

    await runCli(
      ['--api-url', apiUrl, 'task', 'url', 'tq-42'],
      vi.fn<typeof fetch>(),
      fakeStdin(true),
    )

    expect(write.mock.calls).toEqual([[`${apiUrl}/tasks/42\n`]])
  })
})
