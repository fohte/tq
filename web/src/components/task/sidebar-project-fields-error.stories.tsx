import type { Meta, StoryObj } from '@storybook/react-vite'

import { SidebarProjectFieldsError } from '#components/task/sidebar-project-fields-error'

const meta = {
  title: 'Task/SidebarProjectFieldsError',
  component: SidebarProjectFieldsError,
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
} satisfies Meta<typeof SidebarProjectFieldsError>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'the project fields could not load and can be retried',
  args: {
    onRetry: () => {},
  },
}
