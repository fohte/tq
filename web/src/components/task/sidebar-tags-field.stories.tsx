import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { makeLabel } from '#components/label/label-test-fixtures'
import { SidebarTagsField } from '#components/task/sidebar-tags-field'
import { labelKeys } from '#lib/query-keys'
import { StoryRouter } from '#storybook-config/story-router'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: Infinity },
    mutations: { retry: false },
  },
})
queryClient.setQueryData(labelKeys.list({ context: 'personal' }), [
  makeLabel({ id: 'label-dev', name: 'dev' }),
  makeLabel({ id: 'label-dev-web', name: 'dev/web' }),
])

const meta = {
  title: 'Task/SidebarTagsField',
  component: SidebarTagsField,
  parameters: {
    layout: 'centered',
  },
  decorators: [
    (Story) => (
      <QueryClientProvider client={queryClient}>
        <StoryRouter
          paths={['/tasks']}
          component={() => (
            <div className="dark w-80 bg-background">
              <Story />
            </div>
          )}
        />
      </QueryClientProvider>
    ),
  ],
  args: {
    taskId: '550e8400-e29b-41d4-a716-446655440000',
    context: 'personal',
    open: false,
    onOpenChange: () => {},
    save: () => {},
  },
} satisfies Meta<typeof SidebarTagsField>

export default meta
type Story = StoryObj<typeof meta>

export const WithTags: Story = {
  name: 'the tags row links each tag and offers editing',
  args: {
    labels: ['dev:tq', 'chore'],
  },
}

export const Editing: Story = {
  name: 'the tags row lets each tag be removed and shows suggestions',
  args: {
    labels: ['dev:tq', 'chore'],
    open: true,
  },
}

export const AddingFirst: Story = {
  name: 'the tags row waits for the first tag with typed text',
  args: {
    labels: [],
    open: true,
    defaultInput: 'web',
  },
}
