import type { Meta, StoryObj } from '@storybook/react-vite'

import { SidebarParentFieldAppearance } from '#components/task/sidebar-parent-field-appearance'
import { makeTask } from '#components/task/task-row-test-fixtures'
import { DetailSidebarPanel } from '#components/ui/detail-sidebar-panel'

const existingParentTask = makeTask({
  number: 5,
  title: 'Existing parent',
})

const searchCandidate = makeTask({
  number: 20,
  title: 'Deploy to production',
})

const meta = {
  title: 'Task/TaskDetail/SidebarParentFieldAppearance',
  component: SidebarParentFieldAppearance,
  parameters: {
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <div className="flex h-64">
        <DetailSidebarPanel>
          <Story />
        </DetailSidebarPanel>
      </div>
    ),
  ],
  args: {
    currentParent: null,
    isEditing: false,
    onOpenChange: () => {},
    query: '',
    onQueryChange: () => {},
    isSearching: false,
    candidates: [],
    onClear: () => {},
    onSelectCandidate: () => {},
  },
} satisfies Meta<typeof SidebarParentFieldAppearance>

export default meta
type Story = StoryObj<typeof meta>

export const WithParent: Story = {
  name: 'the parent field shows the selected parent task',
  args: {
    currentParent: {
      number: existingParentTask.number,
      title: existingParentTask.title,
    },
  },
}

export const Editing: Story = {
  name: 'the parent field waits for a search to be typed',
  args: {
    isEditing: true,
  },
}

export const Searching: Story = {
  name: 'the parent picker says it is still searching',
  args: {
    isEditing: true,
    query: 'Deploy',
    isSearching: true,
  },
}

export const NoMatch: Story = {
  name: 'the parent picker says no task matches the query',
  args: {
    isEditing: true,
    query: 'Deploy',
  },
}

export const EditingWithCandidates: Story = {
  name: 'the parent picker highlights the first matching task',
  args: {
    isEditing: true,
    query: 'Deploy',
    candidates: [searchCandidate],
  },
}
