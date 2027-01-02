import { List, ListItem } from '@fohte/ui/list'
import type { Meta, StoryObj } from '@storybook/react-vite'

import { SidebarSearchInput } from '#components/task/sidebar-search-input'

const meta = {
  title: 'Task/SidebarSearchInput',
  component: SidebarSearchInput,
  parameters: {
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <div className="dark h-48 bg-background p-4">
        <div className="w-56">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    inputLabel: 'Due date',
    placeholder: 'next friday, 12/4',
    query: '',
    onQueryChange: () => {},
    count: 3,
    onSelect: () => {},
    onClose: () => {},
    children: (highlighted: number) => (
      <List>
        {['None', 'today', 'tomorrow'].map((label, index) => (
          <ListItem
            key={label}
            highlighted={highlighted === index}
            onSelect={() => {}}
          >
            {label}
          </ListItem>
        ))}
      </List>
    ),
  },
} satisfies Meta<typeof SidebarSearchInput>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'the candidates under the input start at the one after None',
}
