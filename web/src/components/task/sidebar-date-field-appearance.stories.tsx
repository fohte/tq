import type { Meta, StoryObj } from '@storybook/react-vite'

import { SidebarDateFieldAppearance } from '#components/task/sidebar-date-field-appearance'

const meta = {
  title: 'Task/TaskDetail/SidebarDateFieldAppearance',
  component: SidebarDateFieldAppearance,
  parameters: {
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <div className="dark h-80 bg-background p-4">
        <div className="w-72">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    label: 'due',
    inputLabel: 'Due date',
    placeholder: 'next friday, 12/4',
    value: 'Nov 28',
    open: false,
    onOpenChange: () => {},
    query: '',
    onQueryChange: () => {},
    candidates: [],
    unrecognized: false,
    onClear: () => {},
  },
} satisfies Meta<typeof SidebarDateFieldAppearance>

export default meta
type Story = StoryObj<typeof meta>

export const Closed: Story = {
  name: 'the row shows the date',
}

export const Presets: Story = {
  name: 'the opened row offers preset dates with the date each one sets',
  args: {
    open: true,
    candidates: [
      { label: 'today', hint: 'Nov 25 (Wed)', onSelect: () => {} },
      { label: 'tomorrow', hint: 'Nov 26 (Thu)', onSelect: () => {} },
      { label: 'next monday', hint: 'Nov 30 (Mon)', onSelect: () => {} },
      { label: 'next friday', hint: 'Dec 4 (Fri)', onSelect: () => {} },
    ],
  },
}

export const DueTyped: Story = {
  name: 'typed text offers the date it reads as',
  args: {
    open: true,
    query: '12/4',
    candidates: [{ label: 'Dec 4 (Fri)', onSelect: () => {} }],
  },
}

export const DueNotADate: Story = {
  name: 'typed text that is not a date says so',
  args: {
    open: true,
    query: 'そのうち',
    unrecognized: true,
  },
}

export const RemindTyped: Story = {
  name: 'typed reminder text offers the date and time it reads as',
  args: {
    label: 'remind',
    inputLabel: 'Remind at',
    placeholder: 'in 1h, 明日9時',
    value: 'tomorrow 09:00',
    open: true,
    query: '12/4 10:00',
    candidates: [{ label: 'Dec 4 (Fri) 10:00', onSelect: () => {} }],
  },
}

export const RemindNotADate: Story = {
  name: 'typed reminder text that is not a date says so',
  args: {
    label: 'remind',
    inputLabel: 'Remind at',
    placeholder: 'in 1h, 明日9時',
    value: 'tomorrow 09:00',
    open: true,
    query: 'そのうち',
    unrecognized: true,
  },
}
