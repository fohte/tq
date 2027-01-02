import { useState } from 'react'

import { SidebarDateFieldAppearance } from '#components/task/sidebar-date-field-appearance'
import type { SidebarRowProps } from '#components/task/sidebar-row-props'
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
  const [query, setQuery] = useState('')
  const typing = query.trim() !== ''
  const presetDates = useParsedDates(open ? DATE_PRESETS : [], parseDateInput)
  const typedDates = useParsedDates(
    open && typing ? [query] : [],
    parseDateInput,
  )
  const typedDate = typedDates?.[0]

  const handleOpenChange = (next: boolean) => {
    setQuery('')
    onOpenChange(next)
  }

  const commit = (date: Date | null) => {
    const next = date == null ? null : formatLocalDate(date)
    if (next !== value) {
      save(updateTask.mutateAsync({ id: taskId, input: { [field]: next } }))
    }
    handleOpenChange(false)
  }

  const label = field === 'startDate' ? 'start' : 'due'

  return (
    <SidebarDateFieldAppearance
      label={label}
      inputLabel={field === 'startDate' ? 'Start date' : 'Due date'}
      placeholder="明日, 12/4"
      value={value == null ? '' : formatShortDate(value)}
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
                  label: formatDateCandidate(typedDate),
                  onSelect: () => {
                    commit(typedDate)
                  },
                },
              ]
          : DATE_PRESETS.map((preset, index) => {
              const date = presetDates?.[index]
              return {
                label: preset,
                hint:
                  date == null
                    ? undefined
                    : formatShortDate(formatLocalDate(date)),
                onSelect: () => {
                  void parseDateInput(preset).then((parsed) => {
                    if (parsed != null) commit(parsed)
                  })
                },
              }
            })
      }
      unrecognized={typing && typedDate === null}
      onClear={() => {
        commit(null)
      }}
      failure={failure}
    />
  )
}
