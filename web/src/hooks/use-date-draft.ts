import { useState } from 'react'

import { useParsedDates } from '#hooks/use-parsed-dates'

/**
 * The text being typed into a date row and what it offers to pick. `parse`
 * must keep the same identity across renders.
 */
export function useDateDraft({
  open,
  onOpenChange,
  value,
  parse,
  serialize,
  formatCandidate,
  presets,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string | null
  parse: (text: string) => Promise<Date | null>
  serialize: (date: Date) => string
  formatCandidate: (date: Date) => string
  presets: Array<{ label: string; hint?: string | undefined }>
  onSave: (next: string | null) => void
}) {
  const [query, setQuery] = useState('')
  const typing = query.trim() !== ''
  const typedDate = useParsedDates(open && typing ? [query] : [], parse)?.[0]

  const handleOpenChange = (next: boolean) => {
    // Dropping the draft on close would resize the candidates in the middle of
    // the press that closes them.
    if (next) setQuery('')
    onOpenChange(next)
  }

  const commit = (date: Date | null) => {
    const next = date == null ? null : serialize(date)
    if (next !== value) onSave(next)
    handleOpenChange(false)
  }

  const typedCandidates =
    typedDate == null
      ? []
      : [
          {
            label: formatCandidate(typedDate),
            onSelect: () => {
              commit(typedDate)
            },
          },
        ]

  return {
    open,
    onOpenChange: handleOpenChange,
    query,
    onQueryChange: setQuery,
    candidates: typing
      ? typedCandidates
      : presets.map((preset) => ({
          ...preset,
          onSelect: () => {
            void parse(preset.label).then((date) => {
              if (date != null) commit(date)
            })
          },
        })),
    unrecognized: typing && typedDate === null,
    onClear: () => {
      commit(null)
    },
  }
}
