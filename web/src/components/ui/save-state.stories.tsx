import type { Meta, StoryObj } from '@storybook/react-vite'

import { SaveStateLabel } from '#components/ui/save-state'

const meta = {
  title: 'UI/SaveStateLabel',
  component: SaveStateLabel,
  args: { onRetry: () => {} },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof SaveStateLabel>

export default meta
type Story = StoryObj<typeof meta>

export const Idle: Story = {
  name: 'says the text saves as you type before any input',
  args: { state: 'idle' },
}

export const Saving: Story = {
  name: 'says the text is being saved',
  args: { state: 'saving' },
}

export const Saved: Story = {
  name: 'says the text has been saved',
  args: { state: 'saved' },
}

export const Failed: Story = {
  name: 'says the text was not saved and offers a retry',
  args: { state: 'failed' },
}
