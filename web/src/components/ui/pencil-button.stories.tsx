import type { Meta, StoryObj } from '@storybook/react-vite'

import { PencilButton } from '#components/ui/pencil-button'

const meta = {
  title: 'UI/PencilButton',
  component: PencilButton,
  args: { label: 'Edit title and description', onClick: () => {} },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof PencilButton>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'shows a pencil without a frame',
}
