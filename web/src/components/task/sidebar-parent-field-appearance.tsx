import { List, ListItem } from '@fohte/ui/list'

import { SidebarField } from '#components/task/sidebar-field'
import { SidebarSearchInput } from '#components/task/sidebar-search-input'
import { TaskCandidateList } from '#components/task/task-candidate-list'
import { SidebarValueButton } from '#components/ui/sidebar-value-button'
import type { SearchResult } from '#hooks/use-search'

export function SidebarParentFieldAppearance({
  currentParent,
  isEditing,
  onOpenChange,
  query,
  onQueryChange,
  isSearching,
  candidates,
  onClear,
  onSelectCandidate,
  failure,
}: {
  currentParent: { number: number; title: string } | null
  isEditing: boolean
  onOpenChange: (open: boolean) => void
  query: string
  onQueryChange: (value: string) => void
  isSearching: boolean
  candidates: SearchResult[]
  onClear: () => void
  onSelectCandidate: (candidate: SearchResult) => void
  failure?: string | undefined
}) {
  // Results of earlier text must not be pickable while a search is running.
  const shown = query === '' || isSearching ? [] : candidates
  const note =
    query === ''
      ? 'Type to search...'
      : isSearching
        ? 'Searching...'
        : shown.length === 0
          ? 'No matching tasks'
          : null

  return (
    <SidebarField label="parent" failure={failure}>
      {isEditing ? (
        <SidebarSearchInput
          inputLabel="Parent task"
          placeholder="Search tasks..."
          query={query}
          onQueryChange={onQueryChange}
          count={shown.length + 1}
          onSelect={(index) => {
            if (index === 0) {
              onClear()
              return
            }
            const candidate = shown[index - 1]
            if (candidate != null) onSelectCandidate(candidate)
          }}
          onClose={() => {
            onOpenChange(false)
          }}
          popoverClassName="w-72"
        >
          {(highlighted) => (
            <>
              <List>
                <ListItem highlighted={highlighted === 0} onSelect={onClear}>
                  —
                </ListItem>
              </List>
              <div className="mt-1 border-t border-border pt-1">
                {note != null ? (
                  <div className="px-3 py-1.5 text-sm text-muted-foreground">
                    {note}
                  </div>
                ) : (
                  <TaskCandidateList
                    candidates={shown}
                    highlightedIndex={highlighted}
                    indexOffset={1}
                    onSelectCandidate={onSelectCandidate}
                  />
                )}
              </div>
            </>
          )}
        </SidebarSearchInput>
      ) : (
        <SidebarValueButton
          onClick={() => {
            onOpenChange(true)
          }}
        >
          {currentParent != null
            ? `#${String(currentParent.number)} ${currentParent.title}`
            : ''}
        </SidebarValueButton>
      )}
    </SidebarField>
  )
}
