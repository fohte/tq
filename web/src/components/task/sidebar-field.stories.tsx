import type { Meta, StoryObj } from '@storybook/react-vite'

import { SidebarField } from '#components/task/sidebar-field'

const meta = {
  title: 'Task/SidebarField',
  component: SidebarField,
  parameters: {
    layout: 'centered',
  },
  decorators: [
    (Story) => (
      <div className="dark w-64 bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SidebarField>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'the field shows a label and its value',
  args: {
    label: 'status',
    children: 'todo',
  },
}

export const LongLabel: Story = {
  name: 'a long field name wraps inside the label column',
  args: {
    label: 'Release candidate slot',
    children: '12/1',
  },
}

export const Failed: Story = {
  name: 'a failed save is reported under the row',
  args: {
    label: 'due',
    children: 'Nov 28',
    failure: 'Could not change due.',
  },
}

export const AlignedTop: Story = {
  name: 'the label stays beside the first line of a value with several lines',
  args: {
    label: 'time',
    alignTop: true,
    children: (
      <>
        <span>Nov 25 09:00–10:30</span>
        <span>Nov 26 13:00–13:45</span>
        <span>Nov 27 10:00–11:00</span>
      </>
    ),
  },
}
