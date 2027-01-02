import { SidebarDateFieldAppearance } from '#components/task/sidebar-date-field-appearance'
import type { SidebarRowProps } from '#components/task/sidebar-row-props'
import { useDateDraft } from '#hooks/use-date-draft'
import { useUpdateTask } from '#hooks/use-tasks'
import {
  formatAbsoluteReminder,
  formatReminderSummary,
  parseReminderInput,
  REMINDER_PRESETS,
} from '#lib/reminder-input'

export function SidebarRemindField({
  taskId,
  remindAt,
  open,
  onOpenChange,
  save,
  failure,
}: SidebarRowProps & {
  taskId: string
  remindAt: string | null
}) {
  const updateTask = useUpdateTask()
  const draft = useDateDraft({
    open,
    onOpenChange,
    value: remindAt,
    parse: parseReminderInput,
    serialize: (date) => date.toISOString(),
    formatCandidate: formatAbsoluteReminder,
    presets: REMINDER_PRESETS.map((preset) => ({ label: preset })),
    onSave: (next) => {
      save(updateTask.mutateAsync({ id: taskId, input: { remindAt: next } }))
    },
  })

  return (
    <SidebarDateFieldAppearance
      {...draft}
      label="remind"
      inputLabel="Remind at"
      placeholder="in 1h, 明日9時"
      value={remindAt == null ? '' : formatReminderSummary(new Date(remindAt))}
      failure={failure}
    />
  )
}
