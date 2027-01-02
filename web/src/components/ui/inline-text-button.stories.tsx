import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'

import { InlineTextButton } from '#components/ui/inline-text-button'

const meta = {
  title: 'UI/InlineTextButton',
  component: InlineTextButton,
  args: { onClick: fn(), children: 'Send the invites' },
} satisfies Meta<typeof InlineTextButton>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'the text looks like its surroundings',
}
