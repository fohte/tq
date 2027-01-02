import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { seedContextLabels } from '#components/label/label-test-fixtures'
import { SidebarTagsField } from '#components/task/sidebar-tags-field'
import { resetSessionOpenSettings } from '#hooks/session-open-settings-test-fixtures'
import { useUpdateTask } from '#hooks/use-tasks'
import { partialMutation } from '#lib/test-utils'

vi.mock('#hooks/use-tasks', async (importOriginal) => {
  const original = await importOriginal<typeof import('#hooks/use-tasks')>()
  return {
    ...original,
    useUpdateTask: vi.fn(),
  }
})

type UpdateTaskResult = ReturnType<typeof useUpdateTask>

function mockMutate() {
  const mutateAsync = vi.fn().mockResolvedValue(undefined)
  vi.mocked(useUpdateTask).mockReturnValue(
    partialMutation<UpdateTaskResult>({ mutateAsync }),
  )
  return mutateAsync
}

function EditingTags({ labels }: { labels: string[] }) {
  const [open, setOpen] = useState(true)
  // The view mode needs a router, so stop at the end of editing.
  if (!open) return <p>closed</p>
  return (
    <SidebarTagsField
      taskId="task-id"
      context="personal"
      labels={labels}
      open={open}
      onOpenChange={setOpen}
      save={() => {}}
    />
  )
}

function renderEditingTags(labels: string[]) {
  resetSessionOpenSettings({ localContext: 'work' })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  seedContextLabels(queryClient)
  render(
    <QueryClientProvider client={queryClient}>
      <EditingTags labels={labels} />
    </QueryClientProvider>,
  )
}

describe('SidebarTagsField', () => {
  it('suggests labels from the task context', async () => {
    mockMutate()
    renderEditingTags([])

    await waitFor(() => {
      expect(
        screen
          .getAllByRole('option', { name: /^#/ })
          .map((option) => option.innerText),
      ).toEqual(['#personal-only'])
    })
  })

  it('adds a typed tag on Enter', async () => {
    const mutate = mockMutate()
    const user = userEvent.setup()
    renderEditingTags(['chore'])

    await user.type(
      screen.getByRole('textbox', { name: 'Tag name' }),
      'new{Enter}',
    )

    expect(mutate.mock.calls).toEqual([
      [{ id: 'task-id', input: { labels: ['chore', 'new'] } }],
    ])
  })

  it('removes a tag with its button', async () => {
    const mutate = mockMutate()
    const user = userEvent.setup()
    renderEditingTags(['chore'])

    await user.click(screen.getByRole('button', { name: 'Remove chore' }))

    expect(mutate.mock.calls).toEqual([
      [{ id: 'task-id', input: { labels: [] } }],
    ])
  })

  // Safari reports the key that ends an IME composition as 229.
  it.each(['Enter', 'Escape'])(
    'keeps the typed tag on the %s that ends an IME composition',
    async (key) => {
      const mutate = mockMutate()
      const user = userEvent.setup()
      renderEditingTags([])
      const input = screen.getByRole('textbox', { name: 'Tag name' })
      await user.type(input, 'new')

      fireEvent.keyDown(input, { key, keyCode: 229 })

      expect(typedTagOutcome(mutate.mock.calls)).toEqual({
        closed: false,
        saves: [],
        typed: true,
      })
    },
  )

  it('ends editing on Escape without saving the typed text', async () => {
    const mutate = mockMutate()
    const user = userEvent.setup()
    renderEditingTags([])

    await user.type(
      screen.getByRole('textbox', { name: 'Tag name' }),
      'draft{Escape}',
    )

    expect(editingOutcome(mutate.mock.calls)).toEqual({
      closed: true,
      saves: [],
    })
  })
})

function editingOutcome(saves: unknown[]) {
  return { closed: screen.queryByText('closed') != null, saves }
}

function typedTagOutcome(saves: unknown[]) {
  return {
    ...editingOutcome(saves),
    typed: screen.queryByDisplayValue('new') != null,
  }
}
