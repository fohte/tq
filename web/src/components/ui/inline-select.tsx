import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@fohte/ui/select'

import { selectValueHandler } from '#lib/form-utils'

/** A select that reads as one more word of the line of text it sits in. */
export function InlineSelect<T extends string>({
  'aria-label': ariaLabel,
  options,
  value,
  disabled,
  onChange,
}: {
  'aria-label': string
  options: ReadonlyArray<{ value: T; label: string }>
  value: T
  disabled: boolean
  onChange: (value: T) => void
}) {
  return (
    <Select
      items={options}
      value={value}
      onValueChange={selectValueHandler(
        onChange,
        options.map((option) => option.value),
      )}
    >
      <SelectTrigger
        aria-label={ariaLabel}
        variant="ghost"
        size="sm"
        disabled={disabled}
        // Above the stretched link of a row that holds it.
        className="relative z-10 mx-0 gap-1 border-0 p-0 font-mono text-xs leading-4.5 text-muted-foreground-strong data-[size=sm]:h-4.5"
        iconClassName="size-3"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        align="end"
        alignItemWithTrigger={false}
        className="w-36 font-mono"
      >
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            className="text-xs"
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
