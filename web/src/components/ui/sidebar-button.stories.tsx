import type { Meta, StoryObj } from '@storybook/react-vite'
import { Check, Pencil, X } from 'lucide-react'

import { SidebarButton } from '#components/ui/sidebar-button'

const meta = {
  title: 'UI/SidebarButton',
  component: SidebarButton,
  parameters: {
    layout: 'centered',
  },
  decorators: [
    (Story) => (
      <div className="dark bg-background p-4 font-mono text-xs/4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SidebarButton>

export default meta
type Story = StoryObj<typeof meta>

export const Add: Story = {
  name: 'a name in the add line',
  args: { look: 'add', children: 'start' },
}

export const Corner: Story = {
  name: 'the icon at the right end of a row',
  args: {
    look: 'corner',
    'aria-label': 'Edit tags',
    children: <Pencil className="size-3.5" />,
  },
}

export const Done: Story = {
  name: 'the ✓ that ends tag editing',
  args: {
    look: 'done',
    'aria-label': 'Finish editing tags',
    children: <Check className="size-3.5" />,
  },
}

export const Remove: Story = {
  name: 'the button that removes a tag',
  args: {
    look: 'remove',
    'aria-label': 'Remove chore',
    children: <X className="size-3" />,
  },
}

export const Retry: Story = {
  name: 'the underlined retry of a load error',
  args: { look: 'retry', children: 'retry' },
}
