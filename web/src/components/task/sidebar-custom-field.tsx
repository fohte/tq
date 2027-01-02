import {
  Select,
  SelectContent,
  SelectItem,
  SelectValue,
} from '@fohte/ui/select'

import { SidebarField } from '#components/task/sidebar-field'
import type { SidebarRowProps } from '#components/task/sidebar-row-props'
import { SidebarSelectTrigger } from '#components/ui/sidebar-select-trigger'
import type { ProjectField } from '#hooks/use-project-fields'
import { useUpdateTask } from '#hooks/use-tasks'

const UNSET_VALUE = '__unset__'

export function SidebarCustomField({
  taskId,
  field,
  optionId,
  open,
  onOpenChange,
  save,
  failure,
}: SidebarRowProps & {
  taskId: string
  field: ProjectField
  optionId: string | undefined
}) {
  const updateTask = useUpdateTask()
  const selectedOption = field.options.find(({ id }) => id === optionId)

  return (
    <SidebarField label={field.name} failure={failure}>
      <Select
        value={optionId ?? UNSET_VALUE}
        open={open}
        onOpenChange={onOpenChange}
        // A modal popup would swallow the click that drops a blank row.
        modal={optionId != null}
        disabled={updateTask.isPending}
        onValueChange={(nextValue) => {
          const next =
            nextValue == null || nextValue === UNSET_VALUE ? null : nextValue
          if (next === (optionId ?? null)) return
          save(
            updateTask.mutateAsync({
              id: taskId,
              input: { fieldValues: { [field.id]: next } },
            }),
          )
        }}
      >
        <SidebarSelectTrigger aria-label={field.name}>
          <SelectValue>{selectedOption?.name ?? '—'}</SelectValue>
        </SidebarSelectTrigger>
        <SelectContent>
          <SelectItem value={UNSET_VALUE}>—</SelectItem>
          {field.options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SidebarField>
  )
}
