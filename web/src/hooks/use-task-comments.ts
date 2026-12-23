import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferResponseType } from 'hono/client'

import { api } from '#lib/api'
import { assertOk, assertOkOrThrow, unwrapOrThrow } from '#lib/assert-response'
import { commentKeys } from '#lib/query-keys'

type Comment = InferResponseType<
  (typeof api.api.tasks)[':taskId']['comments']['$get'],
  200
>[number] & { content: string }

export type { Comment }

export function useTaskComments(taskId: string) {
  return useQuery({
    queryKey: commentKeys.all(taskId),
    queryFn: async () => {
      const res = await api.api.tasks[':taskId'].comments.$get({
        param: { taskId },
        query: {},
      })
      return (
        unwrapOrThrow(assertOk(res))
          .json()
          // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- Without view=row the API returns content, which the Hono response type does not express.
          .then((response) => response as Comment[])
      )
    },
  })
}

export function useCreateComment(taskId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (content: string) => {
      const res = await api.api.tasks[':taskId'].comments.$post({
        param: { taskId },
        json: { content },
      })
      return unwrapOrThrow(assertOk(res)).json()
    },
    onMutate: async (content) => {
      await queryClient.cancelQueries({
        queryKey: commentKeys.all(taskId),
      })

      const previous = queryClient.getQueryData<Comment[]>(
        commentKeys.all(taskId),
      )

      const now = new Date().toISOString()
      const optimistic: Comment = {
        id: `optimistic-${crypto.randomUUID()}`,
        taskId,
        content,
        createdAt: now,
        updatedAt: now,
        author: null,
      }

      queryClient.setQueryData<Comment[]>(commentKeys.all(taskId), (old) => [
        ...(old ?? []),
        optimistic,
      ])

      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(commentKeys.all(taskId), context.previous)
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: commentKeys.all(taskId) })
      void queryClient.invalidateQueries({
        queryKey: ['tasks', 'detail', taskId],
      })
    },
  })
}

export function useUpdateComment(taskId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      commentId,
      content,
    }: {
      commentId: string
      content: string
    }) => {
      const res = await api.api.tasks[':taskId'].comments[':commentId'].$patch({
        param: { taskId, commentId },
        json: { content },
      })
      return unwrapOrThrow(assertOk(res)).json()
    },
    onMutate: async ({ commentId, content }) => {
      await queryClient.cancelQueries({
        queryKey: commentKeys.all(taskId),
      })

      const previous = queryClient.getQueryData<Comment[]>(
        commentKeys.all(taskId),
      )

      queryClient.setQueryData<Comment[]>(
        commentKeys.all(taskId),
        (old) =>
          old?.map((c) =>
            c.id === commentId
              ? { ...c, content, updatedAt: new Date().toISOString() }
              : c,
          ) ?? [],
      )

      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(commentKeys.all(taskId), context.previous)
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: commentKeys.all(taskId) })
      void queryClient.invalidateQueries({
        queryKey: ['tasks', 'detail', taskId],
      })
    },
  })
}

export function useDeleteComment(taskId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (commentId: string) => {
      const res = await api.api.tasks[':taskId'].comments[':commentId'].$delete(
        {
          param: { taskId, commentId },
        },
      )
      assertOkOrThrow(res)
    },
    onMutate: async (commentId) => {
      await queryClient.cancelQueries({
        queryKey: commentKeys.all(taskId),
      })

      const previous = queryClient.getQueryData<Comment[]>(
        commentKeys.all(taskId),
      )

      queryClient.setQueryData<Comment[]>(
        commentKeys.all(taskId),
        (old) => old?.filter((c) => c.id !== commentId) ?? [],
      )

      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(commentKeys.all(taskId), context.previous)
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: commentKeys.all(taskId) })
      void queryClient.invalidateQueries({
        queryKey: ['tasks', 'detail', taskId],
      })
    },
  })
}
