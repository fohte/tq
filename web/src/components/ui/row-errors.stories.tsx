import type { Meta, StoryObj } from '@storybook/react-vite'

import { RowErrors } from '#components/ui/row-errors'

const meta = {
  title: 'UI/RowErrors',
  component: RowErrors,
  parameters: { layout: 'padded' },
  args: { messages: ['Could not save this item.'] },
} satisfies Meta<typeof RowErrors>

export default meta
type Story = StoryObj<typeof meta>

export const One: Story = {
  name: 'shows a failure under its row',
}

export const Several: Story = {
  name: 'stacks several failures',
  args: {
    messages: ['Could not save this item.', 'Could not delete this item.'],
  },
}
