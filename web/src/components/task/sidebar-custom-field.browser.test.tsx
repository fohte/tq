import { render, screen } from '@testing-library/react'
import userEvent, { PointerEventsCheckLevel } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  makeProjectField,
  makeProjectFieldOption,
} from '#components/project/project-test-fixtures'
import { SidebarCustomField } from '#components/task/sidebar-custom-field'
import { SidebarRowHarness } from '#components/task/sidebar-row-test-fixtures'
import { useUpdateTask } from '#hooks/use-tasks'
import { clickSelectOption, partialMutation } from '#lib/test-utils'

vi.mock('#hooks/use-tasks', async (importOriginal) => {
  const original = await importOriginal<typeof import('#hooks/use-tasks')>()
  return { ...original, useUpdateTask: vi.fn() }
})

const mockUseUpdateTask = vi.mocked(useUpdateTask)
const taskId = '00000000-0000-0000-0000-000000000001'
const field = makeProjectField({
  id: 'field-stage',
  name: 'DeliveryStage',
  options: [
    makeProjectFieldOption({ id: 'option-triage', name: 'Triage' }),
    makeProjectFieldOption({ id: 'option-review', name: 'Review' }),
  ],
})

async function pickOption(name: string) {
  const mutateAsync = vi.fn().mockResolvedValue(undefined)
  mockUseUpdateTask.mockReturnValue(
    partialMutation<ReturnType<typeof useUpdateTask>>({ mutateAsync }),
  )
  const user = userEvent.setup({
    pointerEventsCheck: PointerEventsCheckLevel.Never,
  })
  render(
    <SidebarRowHarness>
      {(row) => (
        <SidebarCustomField
          taskId={taskId}
          field={field}
          optionId="option-triage"
          {...row}
        />
      )}
    </SidebarRowHarness>,
  )

  await user.click(screen.getByRole('combobox', { name: field.name }))
  await clickSelectOption(user, await screen.findByRole('option', { name }))

  return mutateAsync.mock.calls
}

describe('SidebarCustomField', () => {
  it('saves the selected option by field and option IDs', async () => {
    expect(await pickOption('Review')).toEqual([
      [{ id: taskId, input: { fieldValues: { [field.id]: 'option-review' } } }],
    ])
  })

  it('clears the field when the dash option is selected', async () => {
    expect(await pickOption('—')).toEqual([
      [{ id: taskId, input: { fieldValues: { [field.id]: null } } }],
    ])
  })

  it('saves nothing when the current option is selected again', async () => {
    expect(await pickOption('Triage')).toEqual([])
  })
})
