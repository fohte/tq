import { useState } from 'react'

import { SidebarDateFieldAppearance } from '#components/task/sidebar-date-field-appearance'
import type { SidebarRowProps } from '#components/task/sidebar-row-props'
import { useParsedDates } from '#hooks/use-parsed-dates'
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
  const [query, setQuery] = useState('')
  const typing = query.trim() !== ''
  const typedDate = useParsedDates(
    open && typing ? [query] : [],
    parseReminderInput,
  )?.[0]

  const handleOpenChange = (next: boolean) => {
    setQuery('')
    onOpenChange(next)
  }

  const commit = (date: Date | null) => {
    const next = date?.toISOString() ?? null
    if (next !== remindAt) {
      save(updateTask.mutateAsync({ id: taskId, input: { remindAt: next } }))
    }
    handleOpenChange(false)
  }

  return (
    <SidebarDateFieldAppearance
      label="remind"
      inputLabel="Remind at"
      placeholder="in 1h, 明日9時"
      value={remindAt == null ? '' : formatReminderSummary(new Date(remindAt))}
      open={open}
      onOpenChange={handleOpenChange}
      query={query}
      onQueryChange={setQuery}
      candidates={
        typing
          ? typedDate == null
            ? []
            : [
                {
                  label: formatAbsoluteReminder(typedDate),
                  onSelect: () => {
                    commit(typedDate)
                  },
                },
              ]
          : REMINDER_PRESETS.map((preset) => ({
              label: preset,
              onSelect: () => {
                void parseReminderInput(preset).then((date) => {
                  if (date != null) commit(date)
                })
              },
            }))
      }
      unrecognized={typing && typedDate === null}
      onClear={() => {
        commit(null)
      }}
      failure={failure}
    />
  )
}
