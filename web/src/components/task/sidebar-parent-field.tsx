import { useState } from 'react'

import { SidebarParentFieldAppearance } from '#components/task/sidebar-parent-field-appearance'
import type { SidebarRowProps } from '#components/task/sidebar-row-props'
import { useSearchTasks } from '#hooks/use-search'
import { useSelfAndDescendantIds, useUpdateTaskParent } from '#hooks/use-tasks'

export function SidebarParentField({
  taskId,
  parentNumber,
  parentTitle,
  open,
  onOpenChange,
  save,
  failure,
}: SidebarRowProps & {
  taskId: string
  parentNumber: number | null
  parentTitle: string | null
}) {
  const [query, setQuery] = useState('')

  const invalidParentIds = useSelfAndDescendantIds(taskId, open)
  const updateParent = useUpdateTaskParent()

  const currentParent =
    parentNumber != null && parentTitle != null
      ? { number: parentNumber, title: parentTitle }
      : null

  const {
    data: searchResults,
    isFetching,
    isDebouncing,
  } = useSearchTasks(query)
  const candidates = (searchResults ?? []).filter(
    (t) => !invalidParentIds.has(t.id),
  )

  const handleOpenChange = (next: boolean) => {
    // Dropping the draft on close would resize the candidates in the middle of
    // the press that closes them.
    if (next) setQuery('')
    onOpenChange(next)
  }

  return (
    <SidebarParentFieldAppearance
      currentParent={currentParent}
      isEditing={open}
      onOpenChange={handleOpenChange}
      query={query}
      onQueryChange={setQuery}
      isSearching={isFetching || isDebouncing}
      candidates={candidates}
      onClear={() => {
        if (parentNumber != null) {
          save(
            updateParent.mutateAsync({
              id: taskId,
              parentId: null,
              parent: null,
            }),
          )
        }
        handleOpenChange(false)
      }}
      onSelectCandidate={(candidate) => {
        save(
          updateParent.mutateAsync({
            id: taskId,
            parentId: candidate.id,
            parent: { number: candidate.number, title: candidate.title },
          }),
        )
        handleOpenChange(false)
      }}
      failure={failure}
    />
  )
}
