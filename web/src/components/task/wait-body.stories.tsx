import type { Meta, StoryObj } from '@storybook/react-vite'

import { WaitBody } from '#components/task/wait-body'

const meta = {
  title: 'Task/WaitBody',
  component: WaitBody,
} satisfies Meta<typeof WaitBody>

export default meta
type Story = StoryObj<typeof meta>

export const Inline: Story = {
  name: 'runs a single paragraph into the text after it',
  args: {
    body: 'Confirm the [field names](https://example.com)',
    inline: true,
  },
  render: (args) => (
    <p className="font-mono text-xs text-muted-foreground-strong">
      <WaitBody {...args} />
      、follow up Oct 13
    </p>
  ),
}

export const Block: Story = {
  name: 'stacks a list under its paragraph',
  args: { body: 'Confirm before release:\n\n- field names\n- defaults' },
}
