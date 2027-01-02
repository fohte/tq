import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'

import { InlineSelect } from '#components/ui/inline-select'

const meta = {
  title: 'UI/InlineSelect',
  component: InlineSelect,
  args: {
    'aria-label': 'Wait mode',
    options: [
      { value: 'until-closed', label: 'until closed' },
      { value: 'until-reply', label: 'until reply' },
    ],
    value: 'until-closed',
    disabled: false,
    onChange: fn(),
  },
} satisfies Meta<typeof InlineSelect>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'shows the chosen value as a word with a chevron',
}
