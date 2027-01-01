import { ProjectFieldsLoadError } from '#components/project/project-fields-load-error'
import { SidebarCustomField } from '#components/task/sidebar-custom-field'
import { useProjectFields } from '#hooks/use-project-fields'

export function SidebarProjectCustomFields({
  taskId,
  projectId,
  fieldValues,
}: {
  taskId: string
  projectId: string | null
  fieldValues: Array<{ fieldId: string; optionId: string }>
}) {
  if (projectId == null) return null
  return (
    <SidebarProjectCustomFieldsForProject
      taskId={taskId}
      projectId={projectId}
      fieldValues={fieldValues}
    />
  )
}

function SidebarProjectCustomFieldsForProject({
  taskId,
  projectId,
  fieldValues,
}: {
  taskId: string
  projectId: string
  fieldValues: Array<{ fieldId: string; optionId: string }>
}) {
  const fields = useProjectFields(projectId)

  return (
    <>
      {fields.isError && (
        <ProjectFieldsLoadError
          onRetry={() => {
            void fields.refetch()
          }}
        />
      )}
      {(fields.data ?? []).map((field) => (
        <div key={field.id}>
          <SidebarCustomField
            taskId={taskId}
            field={field}
            optionId={
              fieldValues.find((value) => value.fieldId === field.id)?.optionId
            }
          />
        </div>
      ))}
    </>
  )
}
