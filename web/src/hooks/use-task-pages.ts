import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferResponseType } from 'hono/client'

import { api } from '#lib/api'
import { assertOk, assertOkOrThrow, unwrapOrThrow } from '#lib/assert-response'
import { taskKeys } from '#lib/query-keys'

export type TaskPageBody = InferResponseType<
  (typeof api.api.tasks)[':taskId']['pages'][':pageId']['$get'],
  200
>

const taskPageKey = (taskId: string, pageId: string) =>
  ['tasks', 'detail', taskId, 'pages', pageId] as const

export function useTaskPage(taskId: string, pageId: string) {
  return useQuery({
    queryKey: taskPageKey(taskId, pageId),
    queryFn: async () => {
      const res = await api.api.tasks[':taskId'].pages[':pageId'].$get({
        param: { taskId, pageId },
      })
      return unwrapOrThrow(assertOk(res)).json()
    },
  })
}

export function useCreateTaskPage(taskId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: { title: string; content?: string }) => {
      const res = await api.api.tasks[':taskId'].pages.$post({
        param: { taskId },
        json: input,
      })
      return unwrapOrThrow(assertOk(res)).json()
    },
    // Pending until the task lists the page, so it cannot be added twice.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: taskKeys.details,
      }),
  })
}

export function useUpdateTaskPage(taskId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      pageId,
      input,
    }: {
      pageId: string
      input: { title?: string; content?: string }
    }) => {
      const res = await api.api.tasks[':taskId'].pages[':pageId'].$patch({
        param: { taskId, pageId },
        json: input,
      })
      return unwrapOrThrow(assertOk(res)).json()
    },
    onMutate: async ({ pageId, input }) => {
      await queryClient.cancelQueries({
        queryKey: taskPageKey(taskId, pageId),
      })

      const previousPage = queryClient.getQueryData<TaskPageBody>(
        taskPageKey(taskId, pageId),
      )

      if (previousPage) {
        queryClient.setQueryData<TaskPageBody>(taskPageKey(taskId, pageId), {
          ...previousPage,
          ...input,
          updatedAt: new Date().toISOString(),
        })
      }

      return { previousPage }
    },
    onError: (_err, { pageId }, context) => {
      if (context?.previousPage) {
        queryClient.setQueryData(
          taskPageKey(taskId, pageId),
          context.previousPage,
        )
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: taskKeys.details,
      })
    },
  })
}

export function useDeleteTaskPage(taskId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (pageId: string) => {
      const res = await api.api.tasks[':taskId'].pages[':pageId'].$delete({
        param: { taskId, pageId },
      })
      assertOkOrThrow(res)
    },
    // Pending until the task drops the page, so it cannot be deleted twice.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: taskKeys.details,
      }),
  })
}
