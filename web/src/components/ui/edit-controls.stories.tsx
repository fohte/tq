import type { Meta, StoryObj } from '@storybook/react-vite'

import { EditControls } from '#components/ui/edit-controls'

const meta = {
  title: 'UI/EditControls',
  component: EditControls,
  args: { onRetry: () => {}, onDone: () => {} },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof EditControls>

export default meta
type Story = StoryObj<typeof meta>

export const Idle: Story = {
  name: 'shows done beside the note that the text saves as you type',
  args: { saveState: 'idle' },
}

export const Failed: Story = {
  name: 'shows done beside the failed save and its retry',
  args: { saveState: 'failed' },
}
