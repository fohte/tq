import type { Meta, StoryObj } from '@storybook/react-vite'
import { Circle } from 'lucide-react'
import { fn } from 'storybook/test'

import { TaskStepRow } from '#components/task/task-step-row'
import { InlineNameInput } from '#components/ui/inline-name-input'

const meta = {
  title: 'Task/TaskStepRow',
  component: TaskStepRow,
  parameters: { layout: 'padded' },
  args: {
    label: 'Announce the release',
    leading: <Circle aria-hidden="true" />,
    children: <p className="text-sm leading-5">Announce the release</p>,
  },
} satisfies Meta<typeof TaskStepRow>

export default meta
type Story = StoryObj<typeof meta>

export const NotSaved: Story = {
  name: 'says under the row that the item could not be saved',
  args: { errors: ['Could not save this item.'] },
}

export const NotDeleted: Story = {
  name: 'says under the row that the item could not be deleted',
  args: { errors: ['Could not delete this item.'] },
}

export const NotPromoted: Story = {
  name: 'says under the row that the item could not be promoted',
  args: { errors: ['Could not promote this item.'] },
}

export const NewItemNotSaved: Story = {
  name: 'keeps a new item that could not be saved in its field',
  args: {
    label: 'New checklist item',
    children: (
      <InlineNameInput
        label="Item title"
        defaultValue="Order the cake"
        defaultFailed
        variant="strong"
        onSave={fn(() => Promise.resolve(false))}
        onClose={fn()}
      />
    ),
  },
}
