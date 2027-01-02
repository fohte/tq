import { SidebarDateFieldAppearance } from '#components/task/sidebar-date-field-appearance'
import type { SidebarRowProps } from '#components/task/sidebar-row-props'
import { useDateDraft } from '#hooks/use-date-draft'
import { useParsedDates } from '#hooks/use-parsed-dates'
import { useUpdateTask } from '#hooks/use-tasks'
import { formatLocalDate } from '#lib/date-range'
import { formatDateCandidate, parseDateInput } from '#lib/reminder-input'
import { formatShortDate } from '#lib/task-due-date'

const DATE_PRESETS = ['today', 'tomorrow', 'next monday', 'next friday']

export function SidebarDateField({
  taskId,
  field,
  value,
  open,
  onOpenChange,
  save,
  failure,
}: SidebarRowProps & {
  taskId: string
  field: 'startDate' | 'dueDate'
  value: string | null
}) {
  const updateTask = useUpdateTask()
  const presetDates = useParsedDates(open ? DATE_PRESETS : [], parseDateInput)
  const draft = useDateDraft({
    open,
    onOpenChange,
    value,
    parse: parseDateInput,
    serialize: formatLocalDate,
    formatCandidate: formatDateCandidate,
    presets: DATE_PRESETS.map((preset, index) => {
      const date = presetDates?.[index]
      return {
        label: preset,
        hint: date == null ? undefined : formatShortDate(formatLocalDate(date)),
      }
    }),
    onSave: (next) => {
      save(updateTask.mutateAsync({ id: taskId, input: { [field]: next } }))
    },
  })

  return (
    <SidebarDateFieldAppearance
      {...draft}
      label={field === 'startDate' ? 'start' : 'due'}
      inputLabel={field === 'startDate' ? 'Start date' : 'Due date'}
      placeholder="明日, 12/4"
      value={value == null ? '' : formatShortDate(value)}
      failure={failure}
    />
  )
}
