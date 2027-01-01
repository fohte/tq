import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { useCreateComment } from '#hooks/use-task-comments'
import { commentKeys, taskKeys } from '#lib/query-keys'

vi.mock('#lib/api', () => ({
  api: {
    api: {
      tasks: {
        ':taskId': {
          comments: {
            $post: () => Promise.resolve(new Response('{}', { status: 201 })),
          },
        },
      },
    },
  },
}))

describe('useCreateComment', () => {
  it('refreshes the task detail, which carries the comment count', async () => {
    const queryClient = new QueryClient()
    const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useCreateComment('task-1'), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    })

    await act(() => result.current.mutateAsync('A comment'))

    expect(
      invalidateQueries.mock.calls.map(([filters]) => filters?.queryKey),
    ).toEqual([commentKeys.all('task-1'), taskKeys.details])
  })
})
