import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import {
  makeProjectField,
  makeProjectFieldOption,
} from '#components/project/project-test-fixtures'
import { SidebarProjectCustomFields } from '#components/task/sidebar-project-custom-fields'
import type { ProjectField } from '#hooks/use-project-fields'
import { projectKeys } from '#hooks/use-projects'

const projectId = '00000000-0000-0000-0000-000000000301'
const categoryField = makeProjectField({
  id: 'field-category',
  projectId,
  name: 'DeliveryStage',
  options: [makeProjectFieldOption({ id: 'option-ready', name: 'Ready' })],
})

function SidebarProjectCustomFieldsStory({
  fields,
  fieldValues,
}: {
  fields: ProjectField[]
  fieldValues: Array<{ fieldId: string; optionId: string }>
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  queryClient.setQueryData(projectKeys.fields(projectId), fields)
  return (
    <QueryClientProvider client={queryClient}>
      <div className="w-60 p-4">
        <SidebarProjectCustomFields
          taskId="00000000-0000-0000-0000-000000000302"
          projectId={projectId}
          fieldValues={fieldValues}
        />
      </div>
    </QueryClientProvider>
  )
}

const meta = {
  title: 'Task/TaskDetail/SidebarProjectCustomFields',
  component: SidebarProjectCustomFieldsStory,
  args: {
    fields: [categoryField],
    fieldValues: [{ fieldId: categoryField.id, optionId: 'option-ready' }],
  },
  parameters: { layout: 'centered' },
} satisfies Meta<typeof SidebarProjectCustomFieldsStory>

export default meta
type Story = StoryObj<typeof meta>

export const Configured: Story = {
  name: 'the fields list shows configured project fields',
}
