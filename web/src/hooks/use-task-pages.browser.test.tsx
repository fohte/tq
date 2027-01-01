import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { useCreateTaskPage } from '#hooks/use-task-pages'
import { taskKeys } from '#lib/query-keys'

vi.mock('#lib/api', () => ({
  api: {
    api: {
      tasks: {
        ':taskId': {
          pages: {
            $post: () => Promise.resolve(new Response('{}', { status: 201 })),
          },
        },
      },
    },
  },
}))

describe('useCreateTaskPage', () => {
  it('refreshes the task detail, which carries the pages', async () => {
    const queryClient = new QueryClient()
    const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useCreateTaskPage('task-1'), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    })

    await act(() => result.current.mutateAsync({ title: 'A page' }))

    expect(
      invalidateQueries.mock.calls.map(([filters]) => filters?.queryKey),
    ).toEqual([['tasks', 'detail', 'task-1', 'pages'], taskKeys.details])
  })
})
