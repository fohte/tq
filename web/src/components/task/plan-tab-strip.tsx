import { SegmentedControl } from '@fohte/ui/segmented-control'

import {
  planLabels,
  type PlanValue,
  planValues,
} from '#components/task/create-task-modal-fields'

export function PlanTabStrip({
  value,
  onChange,
  disabled,
  noneLabel = '—',
}: {
  value: PlanValue | ''
  onChange: (value: PlanValue | '') => void
  disabled?: boolean
  noneLabel?: string
}) {
  const options: ReadonlyArray<{ value: PlanValue | ''; label: string }> =
    planValues.map((plan) => ({
      value: plan,
      label: plan === '' ? noneLabel : planLabels[plan],
    }))

  return (
    <SegmentedControl
      value={value}
      options={options}
      onValueChange={onChange}
      {...(disabled != null ? { disabled } : {})}
    />
  )
}
