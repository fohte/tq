import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'

import { DetailListAddRow } from '#components/ui/detail-list-add-row'

const meta = {
  title: 'UI/DetailListAddRow',
  component: DetailListAddRow,
  parameters: { layout: 'padded' },
  args: {
    items: [
      { label: 'issue or PR', ariaLabel: 'Add issue or PR', onClick: fn() },
      { label: 'blocker', ariaLabel: 'Add blocker', onClick: fn() },
    ],
  },
} satisfies Meta<typeof DetailListAddRow>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'offers what can be added to the list',
}

export const Failed: Story = {
  name: 'shows under the row that a blocker could not be added',
  args: { errors: ['Could not add this blocker.'] },
}
