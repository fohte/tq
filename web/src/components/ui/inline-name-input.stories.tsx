import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'

import { InlineNameInput } from '#components/ui/inline-name-input'

const meta = {
  title: 'UI/InlineNameInput',
  component: InlineNameInput,
  parameters: { layout: 'padded' },
  args: {
    label: 'Name',
    defaultValue: 'Release',
    variant: 'body',
    onSave: fn(() => Promise.resolve(true)),
    onClose: fn(),
  },
} satisfies Meta<typeof InlineNameInput>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'edits a name on a red underline',
}

export const Placeholder: Story = {
  name: 'shows a placeholder while empty',
  args: { defaultValue: '', placeholder: 'Item title' },
}

export const Failed: Story = {
  name: 'keeps the text with "not saved" and a retry after a failed save',
  args: { defaultValue: 'After the release', defaultFailed: true },
}
