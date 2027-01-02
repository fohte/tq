import {
  Select,
  SelectContent,
  SelectItem,
  SelectValue,
} from '@fohte/ui/select'

import { SidebarField } from '#components/task/sidebar-field'
import type { SidebarRowProps } from '#components/task/sidebar-row-props'
import { SidebarSelectTrigger } from '#components/ui/sidebar-select-trigger'
import { ALL_PROJECTS_FILTER, useProjects } from '#hooks/use-projects'
import { useUpdateTask } from '#hooks/use-tasks'
import { selectValueHandler } from '#lib/form-utils'

const NO_PROJECT = '__none__'

export function SidebarProjectField({
  taskId,
  projectId,
  open,
  onOpenChange,
  save,
  failure,
}: SidebarRowProps & {
  taskId: string
  projectId: string | null
}) {
  const { data: projects } = useProjects(ALL_PROJECTS_FILTER)
  const updateTask = useUpdateTask()

  const projectItems = (projects ?? []).map((project) => ({
    value: project.id,
    label: project.title,
  }))
  // While useProjects() is still loading, projectId may not be in
  // projectItems yet — without an entry for it, Base UI's Select falls back
  // to rendering the raw UUID until the list arrives.
  const items = [
    { value: NO_PROJECT, label: '—' },
    ...projectItems,
    ...(projectId != null && !projectItems.some((p) => p.value === projectId)
      ? [{ value: projectId, label: '…' }]
      : []),
  ]

  return (
    <SidebarField label="project" failure={failure}>
      <Select
        items={items}
        value={projectId ?? NO_PROJECT}
        open={open}
        onOpenChange={onOpenChange}
        // A modal popup would swallow the click that drops a blank row.
        modal={projectId != null}
        onValueChange={selectValueHandler(
          (value) => {
            const next = value === NO_PROJECT ? null : value
            if (next === projectId) return
            save(
              updateTask.mutateAsync({
                id: taskId,
                input: { projectId: next },
              }),
            )
          },
          [NO_PROJECT, ...projectItems.map((p) => p.value)],
        )}
      >
        <SidebarSelectTrigger>
          <SelectValue />
        </SidebarSelectTrigger>
        <SelectContent>
          <SelectItem value={NO_PROJECT}>—</SelectItem>
          {(projects ?? []).map((project) => (
            <SelectItem key={project.id} value={project.id}>
              {project.title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SidebarField>
  )
}
