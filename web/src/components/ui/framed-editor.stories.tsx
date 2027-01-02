import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'

import { FramedEditor } from '#components/ui/framed-editor'

const meta = {
  title: 'UI/FramedEditor',
  component: FramedEditor,
  parameters: { layout: 'padded' },
  args: {
    children: <p className="text-sm leading-6">Near the station.</p>,
    saveState: 'saved',
    onRetry: fn(),
    onDone: fn(),
  },
} satisfies Meta<typeof FramedEditor>

export default meta
type Story = StoryObj<typeof meta>

export const Saved: Story = {
  name: 'shows that the text is saved next to "done"',
}

export const Failed: Story = {
  name: 'offers a retry when the text cannot be saved',
  args: { saveState: 'failed' },
}
