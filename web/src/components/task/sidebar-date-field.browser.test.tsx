import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarDateField } from '#components/task/sidebar-date-field'
import { SidebarRowHarness } from '#components/task/sidebar-row-test-fixtures'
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

const mutateAsync = vi.fn().mockResolvedValue(undefined)

beforeEach(() => {
  mutateAsync.mockClear()
  vi.mocked(useUpdateTask).mockReturnValue(
    partialMutation<UpdateTaskResult>({ mutateAsync }),
  )
})

async function openDue(user: ReturnType<typeof userEvent.setup>) {
  render(
    <SidebarRowHarness>
      {(row) => (
        <SidebarDateField
          {...row}
          taskId="task-id"
          field="dueDate"
          value="2030-03-26"
        />
      )}
    </SidebarRowHarness>,
  )
  await user.click(screen.getByRole('button'))
}

describe('SidebarDateField', () => {
  it('saves the typed date on Enter', async () => {
    const user = userEvent.setup()
    await openDue(user)

    await user.keyboard('2030-12-04')
    await screen.findByRole('option', { name: /Dec 4, 2030/ })
    await user.keyboard('{Enter}')

    expect(mutateAsync.mock.calls).toEqual([
      [{ id: 'task-id', input: { dueDate: '2030-12-04' } }],
    ])
  })

  it('removes the date when "None" is chosen', async () => {
    const user = userEvent.setup()
    await openDue(user)

    await user.click(screen.getByRole('option', { name: 'None' }))

    expect(mutateAsync.mock.calls).toEqual([
      [{ id: 'task-id', input: { dueDate: null } }],
    ])
  })

  it('saves nothing on Enter when the text is not a date', async () => {
    const user = userEvent.setup()
    await openDue(user)

    await user.keyboard('zzz')
    await screen.findByText('Unrecognized date')
    await user.keyboard('{Enter}')

    expect(mutateAsync.mock.calls).toEqual([])
  })
})
