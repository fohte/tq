import { List, ListItem } from '@fohte/ui/list'

import { SidebarField } from '#components/task/sidebar-field'
import { SidebarSearchInput } from '#components/task/sidebar-search-input'
import { SidebarValueButton } from '#components/ui/sidebar-value-button'

export interface DateCandidate {
  label: string
  hint?: string | undefined
  onSelect: () => void
}

export function SidebarDateFieldAppearance({
  label,
  inputLabel,
  placeholder,
  value,
  open,
  onOpenChange,
  query,
  onQueryChange,
  candidates,
  unrecognized,
  onClear,
  failure,
}: {
  label: string
  inputLabel: string
  placeholder: string
  value: string
  open: boolean
  onOpenChange: (open: boolean) => void
  query: string
  onQueryChange: (query: string) => void
  candidates: DateCandidate[]
  unrecognized: boolean
  onClear: () => void
  failure?: string | undefined
}) {
  return (
    <SidebarField label={label} failure={failure}>
      {open ? (
        <SidebarSearchInput
          inputLabel={inputLabel}
          placeholder={placeholder}
          query={query}
          onQueryChange={onQueryChange}
          count={candidates.length + 1}
          onSelect={(index) => {
            if (index === 0) onClear()
            else candidates[index - 1]?.onSelect()
          }}
          onClose={() => {
            onOpenChange(false)
          }}
        >
          {(highlighted) => (
            <List role="listbox" aria-label={label}>
              <ListItem highlighted={highlighted === 0} onSelect={onClear}>
                None
              </ListItem>
              <div role="presentation" className="border-t border-border" />
              {candidates.map((candidate, index) => (
                <ListItem
                  key={candidate.label}
                  highlighted={highlighted === index + 1}
                  onSelect={candidate.onSelect}
                >
                  {candidate.label}
                  {candidate.hint != null && (
                    <span className="ms-auto text-xs text-muted-foreground-faint">
                      {candidate.hint}
                    </span>
                  )}
                </ListItem>
              ))}
              {unrecognized && (
                <div
                  role="presentation"
                  className="px-3 py-1.5 text-sm text-muted-foreground"
                >
                  Unrecognized date
                </div>
              )}
            </List>
          )}
        </SidebarSearchInput>
      ) : (
        <SidebarValueButton
          onClick={() => {
            onOpenChange(true)
          }}
        >
          {value}
        </SidebarValueButton>
      )}
    </SidebarField>
  )
}
