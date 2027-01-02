import { Button } from '@fohte/ui/button'
import { Chip } from '@fohte/ui/chip'
import { Input } from '@fohte/ui/input'
import { useRef, useState } from 'react'

import { TagSuggestionList } from '#components/task/tag-suggestion-list'
import type { LabelFilter } from '#hooks/use-labels'
import { useTagInput } from '#hooks/use-tag-input'

export function TagsInput({
  labels,
  onLabelsChange,
  context,
  defaultIsAdding = false,
  defaultInput = '',
}: {
  labels: string[]
  onLabelsChange: (next: string[]) => void
  context?: LabelFilter['context'] | ''
  /** Lets a story render the "adding a tag" state without a play function. */
  defaultIsAdding?: boolean
  defaultInput?: string
}) {
  const [isAdding, setIsAdding] = useState(defaultIsAdding)
  const inputRef = useRef<HTMLInputElement>(null)
  const tagInput = useTagInput({
    labels,
    onLabelsChange,
    context,
    defaultInput,
    onClose: () => {
      setIsAdding(false)
    },
  })

  return (
    <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
      {labels.map((label) => (
        <Chip
          key={label}
          size="sm"
          onRemove={() => {
            tagInput.removeTag(label)
          }}
          removeLabel={`Remove ${label}`}
        >
          <span className="text-primary font-bold">#</span>
          {label}
        </Chip>
      ))}

      {isAdding ? (
        <>
          <div className="px-1">
            <Input
              ref={inputRef}
              type="text"
              variant="ghost"
              value={tagInput.input}
              onChange={(e) => {
                tagInput.changeInput(e.target.value)
              }}
              onKeyDown={tagInput.handleKeyDown}
              onBlur={tagInput.close}
              placeholder="tag name"
              autoFocus
              className="w-24"
            />
          </div>
          <TagSuggestionList
            anchor={inputRef}
            tree={tagInput.suggestionTree}
            indexByName={tagInput.suggestionIndexByName}
            selectedIndex={tagInput.selectedIndex}
            onSelect={tagInput.addTag}
          />
        </>
      ) : (
        <Button
          type="button"
          variant="plain"
          className="w-fit"
          onClick={() => {
            setIsAdding(true)
          }}
        >
          + add tag
        </Button>
      )}
    </div>
  )
}
