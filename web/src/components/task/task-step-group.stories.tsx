import type { Meta, StoryObj } from '@storybook/react-vite'
import { Ellipsis } from 'lucide-react'
import { fn } from 'storybook/test'

import { TaskStepGroup } from '#components/task/task-step-group'
import { InlineNameInput } from '#components/ui/inline-name-input'

const meta = {
  title: 'Task/TaskStepGroup',
  component: TaskStepGroup,
  parameters: { layout: 'padded' },
  args: {
    label: 'Release',
    name: 'Release',
    count: { completed: 2, total: 5 },
    progressBar: true,
    menu: <Ellipsis aria-hidden="true" className="h-7 w-9 p-1.5" />,
    children: <p className="py-1.25 text-sm leading-5">Announce the release</p>,
  },
} satisfies Meta<typeof TaskStepGroup>

export default meta
type Story = StoryObj<typeof meta>

export const Named: Story = {
  name: 'shows the name, the count and the progress beside the rows',
}

export const Unnamed: Story = {
  name: 'shows only the count and the menu without a name',
  args: { name: null, progressBar: false },
}

export const NameNotSaved: Story = {
  name: 'keeps a renamed checklist that could not be saved in its field',
  args: {
    nameEditor: (
      <InlineNameInput
        label="Checklist name"
        defaultValue="Post-launch"
        defaultFailed
        variant="label"
        onSave={fn(() => Promise.resolve(false))}
        onClose={fn()}
      />
    ),
  },
}

export const NotMoved: Story = {
  name: 'says under the head that the checklist could not be saved',
  args: { errors: ['Could not save this checklist.'] },
}

export const NotDeleted: Story = {
  name: 'says under the head that the checklist could not be deleted',
  args: { errors: ['Could not delete this checklist.'] },
}
