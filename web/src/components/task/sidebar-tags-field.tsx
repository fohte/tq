import { Link } from '@tanstack/react-router'
import { Check, Pencil, X } from 'lucide-react'
import { useRef } from 'react'

import { SidebarField } from '#components/task/sidebar-field'
import type { SidebarRowProps } from '#components/task/sidebar-row-props'
import { TagSuggestionList } from '#components/task/tag-suggestion-list'
import { SidebarButton } from '#components/ui/sidebar-button'
import { SidebarInput } from '#components/ui/sidebar-input'
import { useTagInput } from '#hooks/use-tag-input'
import { useUpdateTask } from '#hooks/use-tasks'
import { isImeKeyEvent } from '#lib/keybindings'
import { tagFilterSearch } from '#lib/tasks-query'

export function SidebarTagsField({
  taskId,
  context,
  labels,
  open,
  onOpenChange,
  save,
  failure,
  defaultInput,
}: SidebarRowProps & {
  taskId: string
  context: 'work' | 'personal'
  labels: string[]
  /** Lets a story render typed suggestions without a play function. */
  defaultInput?: string
}) {
  const updateTask = useUpdateTask()
  const inputRef = useRef<HTMLInputElement>(null)
  const tagInput = useTagInput({
    labels,
    context,
    defaultInput,
    onLabelsChange: (next) => {
      save(updateTask.mutateAsync({ id: taskId, input: { labels: next } }))
    },
    onClose: () => {
      onOpenChange(false)
    },
  })

  return (
    <SidebarField label="tags" failure={failure}>
      {open ? (
        <div
          className="flex items-start"
          // Pressing × must not take the focus from the input.
          onMouseDown={(e) => {
            if (e.target !== inputRef.current) e.preventDefault()
          }}
          onBlur={(e) => {
            // The draft is dropped on reopen, so the suggestions don't resize
            // in the middle of the press that closes them.
            if (!e.currentTarget.contains(e.relatedTarget)) onOpenChange(false)
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            // Escape ends tag editing only, never the screen around it.
            e.stopPropagation()
            if (!isImeKeyEvent(e.nativeEvent)) tagInput.close()
          }}
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5">
            {labels.map((label) => (
              <span key={label} className="inline-flex min-w-0 items-center">
                <span className="text-primary">#</span>
                <span className="min-w-0 break-all">{label}</span>
                <SidebarButton
                  look="remove"
                  aria-label={`Remove ${label}`}
                  onClick={() => {
                    tagInput.removeTag(label)
                    inputRef.current?.focus()
                  }}
                >
                  <X className="size-3" />
                </SidebarButton>
              </span>
            ))}
            <SidebarInput
              ref={inputRef}
              narrow
              type="text"
              aria-label="Tag name"
              placeholder="tag name"
              value={tagInput.input}
              onChange={(e) => {
                tagInput.changeInput(e.target.value)
              }}
              onKeyDown={(e) => {
                // The wrapper handles Escape for every control in the row.
                if (e.key !== 'Escape') tagInput.handleKeyDown(e)
              }}
              autoFocus
            />
          </span>
          <SidebarButton
            look="done"
            aria-label="Finish editing tags"
            onClick={tagInput.close}
          >
            <Check className="size-3.5" />
          </SidebarButton>
          <TagSuggestionList
            anchor={inputRef}
            tree={tagInput.suggestionTree}
            indexByName={tagInput.suggestionIndexByName}
            selectedIndex={tagInput.selectedIndex}
            onSelect={tagInput.addTag}
          />
        </div>
      ) : (
        <div className="flex items-start">
          <span className="flex min-w-0 flex-1 flex-wrap gap-x-3.5">
            {labels.map((label) => (
              <Link
                key={label}
                to="/tasks"
                search={tagFilterSearch(label)}
                // Positioned to stay above the pencil button, which reaches over
                // the end of the line.
                className="relative inline-flex min-h-11 min-w-0 items-center break-all underline decoration-muted-foreground-faint underline-offset-4 md:min-h-8"
              >
                <span className="text-primary">#</span>
                {label}
              </Link>
            ))}
          </span>
          <SidebarButton
            look="corner"
            aria-label="Edit tags"
            onClick={() => {
              tagInput.changeInput('')
              onOpenChange(true)
            }}
          >
            <Pencil className="size-3.5" />
          </SidebarButton>
        </div>
      )}
    </SidebarField>
  )
}
