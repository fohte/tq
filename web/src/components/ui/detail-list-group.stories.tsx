import type { Meta, StoryObj } from '@storybook/react-vite'

import { DetailListGroup } from '#components/ui/detail-list-group'

const meta = {
  title: 'UI/DetailListGroup',
  component: DetailListGroup,
  parameters: { layout: 'padded' },
  args: {
    name: 'github',
    children: <p className="py-2.5 text-sm md:py-1.25">A row</p>,
  },
} satisfies Meta<typeof DetailListGroup>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'shows the name of the group beside its rows',
}

export const Strong: Story = {
  name: 'emphasizes the name of the group the task waits on',
  args: { name: 'waiting', strong: true },
}
