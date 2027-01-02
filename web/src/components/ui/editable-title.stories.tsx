import type { Meta, StoryObj } from '@storybook/react-vite'

import { EditableTitle } from '#components/ui/editable-title'

const title = 'Return to the page that was open after signing in again'

const meta = {
  title: 'UI/EditableTitle',
  component: EditableTitle,
  args: {
    title,
    savedTitle: title,
    editing: false,
    autoFocus: false,
    onChange: () => {},
    onEnter: () => {},
  },
  decorators: [
    (Story) => (
      <div className="flex max-w-xl">
        <Story />
      </div>
    ),
  ],
  parameters: { layout: 'padded' },
} satisfies Meta<typeof EditableTitle>

export default meta
type Story = StoryObj<typeof meta>

export const View: Story = {
  name: 'shows the title as a heading',
}

export const LongView: Story = {
  name: 'wraps a long title onto several lines',
  args: {
    savedTitle: `${title}, including its query and filters, on every screen of the app`,
  },
}

export const Editing: Story = {
  name: 'underlines the title while it is being edited',
  args: { editing: true, autoFocus: true },
}

export const Blank: Story = {
  name: 'shows the previous title faintly while the field is emptied',
  args: { editing: true, autoFocus: true, title: '' },
}
