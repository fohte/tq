import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@fohte/ui/select'

import { SidebarSelectTrigger } from '#components/ui/sidebar-select-trigger'
import type {
  PrioritySetting,
  TaskPriority,
} from '#hooks/use-priority-settings'
import { priorityName } from '#lib/priority-settings'

export { findPrioritySettingName, priorityName } from '#lib/priority-settings'

export function PrioritySelect({
  value,
  settings,
  onValueChange,
  onValueChangeComplete,
  className,
  inSidebar = false,
  autoFocusTrigger = false,
}: {
  value: TaskPriority
  settings: PrioritySetting[] | undefined
  onValueChange: (priority: TaskPriority) => void
  onValueChangeComplete?: (() => void) | undefined
  className?: string | undefined
  /** Looks like the other values of the task detail rows. */
  inSidebar?: boolean | undefined
  autoFocusTrigger?: boolean | undefined
}) {
  const selectedValue = value === null ? 'inbox' : String(value)
  const items = (settings ?? []).map((setting) => ({
    value: setting.priority === null ? 'inbox' : String(setting.priority),
    label: setting.name,
  }))

  return (
    <Select
      items={items}
      value={selectedValue}
      onValueChange={(nextValue) => {
        if (nextValue === 'inbox') {
          onValueChange(null)
          onValueChangeComplete?.()
          return
        }
        const setting = settings?.find(
          (candidate) =>
            candidate.priority !== null &&
            String(candidate.priority) === nextValue,
        )
        if (setting) {
          onValueChange(setting.priority)
          onValueChangeComplete?.()
        }
      }}
    >
      {inSidebar ? (
        <SidebarSelectTrigger aria-label="Priority">
          <SelectValue>{priorityName(settings, value)}</SelectValue>
        </SidebarSelectTrigger>
      ) : (
        <SelectTrigger
          aria-label="Priority"
          variant="ghost"
          size="sm"
          className={className}
          autoFocus={autoFocusTrigger}
        >
          <SelectValue>{priorityName(settings, value)}</SelectValue>
        </SelectTrigger>
      )}
      <SelectContent>
        {[...(settings ?? [])]
          .sort((left, right) => left.sortOrder - right.sortOrder)
          .map((setting) => (
            <SelectItem
              key={setting.priority ?? 'inbox'}
              value={
                setting.priority === null ? 'inbox' : String(setting.priority)
              }
            >
              {setting.name}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  )
}
