import { PrioritySelect } from '#components/task/priority-select'
import { SidebarField } from '#components/task/sidebar-field'
import type { TaskPriority } from '#hooks/use-priority-settings'
import { usePrioritySettings } from '#hooks/use-priority-settings'
import { useUpdateTask } from '#hooks/use-tasks'

export function SidebarPriorityField({
  taskId,
  priority,
  save,
  failure,
}: {
  taskId: string
  priority: TaskPriority
  save: (saving: Promise<unknown>) => void
  failure?: string | undefined
}) {
  const settings = usePrioritySettings()
  const updateTask = useUpdateTask()

  return (
    <SidebarField label="priority" failure={failure}>
      <PrioritySelect
        value={priority}
        settings={settings.data}
        onValueChange={(nextPriority) => {
          save(
            updateTask.mutateAsync({
              id: taskId,
              input: { priority: nextPriority },
            }),
          )
        }}
        inSidebar
      />
    </SidebarField>
  )
}
