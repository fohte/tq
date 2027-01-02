import { Button } from '@fohte/ui/button'
import { Input } from '@fohte/ui/input'
import { Popover, PopoverContent } from '@fohte/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@fohte/ui/select'
import { Link } from '@tanstack/react-router'
import { useRef } from 'react'

import { WeekdayToggleRow } from '#components/schedule/create-schedule-modal'
import { SidebarField } from '#components/task/sidebar-field'
import { SidebarValueButton } from '#components/ui/sidebar-value-button'
import { formatLocalDate } from '#lib/date-range'
import { selectValueHandler } from '#lib/form-utils'
import {
  buildRecurrenceRule,
  computeNextOccurrence,
  formatRecurrenceSummary,
  intervalUnitLabel,
  type RecurrenceRule,
  type RecurrenceTypeOption,
} from '#lib/recurrence'
import { formatShortDate } from '#lib/task-due-date'

const recurrenceTypeOptions: readonly RecurrenceTypeOption[] = [
  '',
  'daily',
  'weekly',
  'monthly',
]

export function SidebarRecurrenceFieldAppearance({
  templateId,
  recurrenceRule,
  isEditing,
  onOpenChange,
  type,
  onTypeChange,
  intervalInput,
  onIntervalInputChange,
  daysOfWeek,
  onToggleDay,
  dayOfMonth,
  onDayOfMonthChange,
  shorthandInput,
  onShorthandInputChange,
  dueDate,
  canSave,
  onSave,
  failure,
}: {
  templateId: string | null
  recurrenceRule: RecurrenceRule | null
  isEditing: boolean
  onOpenChange: (open: boolean) => void
  type: RecurrenceTypeOption
  onTypeChange: (type: RecurrenceTypeOption) => void
  intervalInput: string
  onIntervalInputChange: (value: string) => void
  daysOfWeek: number[]
  onToggleDay: (day: number) => void
  dayOfMonth: string
  onDayOfMonthChange: (value: string) => void
  shorthandInput: string
  onShorthandInputChange: (value: string) => void
  dueDate: string | null
  canSave: boolean
  onSave: () => void
  failure?: string | undefined
}) {
  const anchorRef = useRef<HTMLButtonElement>(null)

  // A template-generated task can't PATCH recurrenceRule (the API rejects
  // it with 400), so this renders a read-only summary instead of the
  // editable popup below.
  if (templateId != null) {
    return (
      <SidebarField label="repeat" failure={failure} alignTop>
        <div className="flex flex-wrap items-center gap-x-3">
          <span className="flex min-h-11 items-center md:min-h-8">
            {recurrenceRule != null
              ? formatRecurrenceSummary(recurrenceRule)
              : '—'}
          </span>
          <Link
            to="/recurring/$templateId"
            params={{ templateId }}
            className="flex min-h-11 items-center text-xs/4 text-muted-foreground-strong underline decoration-muted-foreground-faint underline-offset-4 md:min-h-6"
          >
            edit template →
          </Link>
        </div>
      </SidebarField>
    )
  }

  const parsedInterval = Number.parseInt(intervalInput, 10)
  const intervalValue =
    Number.isInteger(parsedInterval) && parsedInterval > 0
      ? parsedInterval
      : null

  const draftRule = buildRecurrenceRule(
    type,
    intervalValue,
    daysOfWeek,
    dayOfMonth,
  )

  const nextOccurrence =
    draftRule != null
      ? computeNextOccurrence(dueDate ?? formatLocalDate(new Date()), draftRule)
      : null

  return (
    <SidebarField label="repeat" failure={failure}>
      <SidebarValueButton
        ref={anchorRef}
        expanded={isEditing}
        onClick={() => {
          onOpenChange(true)
        }}
      >
        {recurrenceRule != null ? formatRecurrenceSummary(recurrenceRule) : '—'}
      </SidebarValueButton>
      <Popover open={isEditing} onOpenChange={onOpenChange} anchor={anchorRef}>
        <PopoverContent
          padding="md"
          align="end"
          className="w-72"
          aria-label="Repeat"
        >
          <div className="flex flex-col gap-3">
            <Input
              type="text"
              variant="ghost"
              aria-label="Repeat shorthand"
              value={shorthandInput}
              onChange={(e) => {
                onShorthandInputChange(e.target.value)
              }}
              placeholder="*weekly, *sun, *毎週 ..."
              className="w-full"
            />

            <Select
              value={type}
              onValueChange={selectValueHandler(
                onTypeChange,
                recurrenceTypeOptions,
              )}
            >
              <SelectTrigger
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                aria-label="Repeat type"
              >
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">None</SelectItem>
                <SelectItem value="daily">Daily</SelectItem>
                <SelectItem value="weekly">Weekly</SelectItem>
                <SelectItem value="monthly">Monthly</SelectItem>
              </SelectContent>
            </Select>

            {type !== '' && (
              <div className="flex items-center gap-1.5 text-xs text-foreground">
                Every
                <Input
                  type="number"
                  variant="ghost"
                  min="1"
                  aria-label="Interval"
                  value={intervalInput}
                  onChange={(e) => {
                    onIntervalInputChange(e.target.value)
                  }}
                  className="w-12"
                />
                {intervalUnitLabel(type, intervalValue ?? 1)}
                {type === 'monthly' && (
                  <>
                    <span>on day</span>
                    <Input
                      type="number"
                      variant="ghost"
                      min="1"
                      max="31"
                      aria-label="Day of month"
                      value={dayOfMonth}
                      onChange={(e) => {
                        onDayOfMonthChange(e.target.value)
                      }}
                      className="w-12"
                    />
                  </>
                )}
              </div>
            )}

            {type === 'weekly' && (
              <WeekdayToggleRow
                daysOfWeek={daysOfWeek}
                toggleDay={onToggleDay}
              />
            )}

            {nextOccurrence != null && (
              <p className="text-2xs text-muted-foreground">
                Next: {formatShortDate(nextOccurrence)}
              </p>
            )}

            <Button
              size="sm"
              onClick={onSave}
              disabled={!canSave}
              className="self-end"
            >
              Save
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </SidebarField>
  )
}
