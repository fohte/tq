import type { Meta, StoryObj } from '@storybook/react-vite'

import { SidebarAddLine } from '#components/task/sidebar-add-line'

const meta = {
  title: 'Task/SidebarAddLine',
  component: SidebarAddLine,
  parameters: {
    layout: 'centered',
  },
  decorators: [
    (Story) => (
      <div className="dark w-72 bg-background p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    items: [
      'start',
      'due',
      'remind',
      'project',
      'tags',
      'parent',
      'repeat',
    ].map((label) => ({ key: label, label })),
    failures: [],
    onAdd: () => {},
  },
} satisfies Meta<typeof SidebarAddLine>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'the line offers each attribute without a value',
}

export const Failed: Story = {
  name: 'a failed addition is reported under the line',
  args: {
    failures: ['Could not set start.'],
  },
}
