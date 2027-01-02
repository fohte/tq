import type { Meta, StoryObj } from '@storybook/react-vite'

import { DescriptionField } from '#components/ui/description-field'

const meta = {
  title: 'UI/DescriptionField',
  component: DescriptionField,
  args: {
    description:
      'Signing in again always lands on the top page.\n\n- Reproduce: let the session expire on the settings page\n- Expected: return to the settings page',
    editing: false,
    autoFocus: false,
    onChange: () => {},
    onEndKey: () => {},
    onAdd: () => {},
  },
  decorators: [
    (Story) => (
      <div className="flex max-w-2xl flex-col px-6">
        <Story />
      </div>
    ),
  ],
  parameters: { layout: 'padded' },
} satisfies Meta<typeof DescriptionField>

export default meta
type Story = StoryObj<typeof meta>

export const View: Story = {
  name: 'shows the description without a frame',
}

export const Editing: Story = {
  name: 'frames the description while it is being edited',
  args: { editing: true },
}

export const Empty: Story = {
  name: 'offers to add a description when there is none',
  args: { description: null },
}

export const EditingEmpty: Story = {
  name: 'frames an empty description being written',
  args: { description: null, editing: true },
}
