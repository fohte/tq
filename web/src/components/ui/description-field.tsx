import { Button } from '@fohte/ui/button'
import type { Ref } from 'react'

import { MarkdownEditor } from '#components/ui/markdown-editor'
import { taskTextEditingProps } from '#lib/task-text-editing'
import { cn } from '#lib/utils'

const PLACEHOLDER = 'Add description...'

export function DescriptionField({
  ref,
  description,
  editing,
  autoFocus,
  onChange,
  onEndKey,
  onAdd,
}: {
  ref?: Ref<HTMLDivElement>
  description: string | null
  editing: boolean
  autoFocus: boolean
  onChange: (markdown: string) => void
  onEndKey: () => void
  onAdd: () => void
}) {
  if (!editing && (description ?? '').trim() === '') {
    return (
      <Button
        type="button"
        variant="plain"
        onClick={onAdd}
        className="min-h-6 self-start text-sm leading-6"
      >
        {PLACEHOLDER}
      </Button>
    )
  }

  return (
    <div
      ref={ref}
      {...(editing ? taskTextEditingProps : {})}
      // The frame sits outside the text column, so the text keeps its left
      // edge when editing starts. The quarter steps cancel the 1px border.
      className={cn(
        'text-sm leading-relaxed [&_.ProseMirror]:p-0!',
        editing &&
          '-mx-4.25 min-h-24 border border-primary p-4 max-md:-mr-2 max-md:pr-1.75 [&_.ProseMirror]:min-h-15.5 max-md:[&_.ProseMirror]:text-base! max-md:[&_.ProseMirror_p]:text-base!',
      )}
    >
      <MarkdownEditor
        defaultValue={description ?? ''}
        placeholder={PLACEHOLDER}
        onChange={onChange}
        editing={editing}
        // A blur must not end the editing; the caller decides when it ends.
        onEditingChange={() => {}}
        autoFocus={autoFocus}
        reportChangesImmediately
        onEndKey={onEndKey}
        size="fit"
      />
    </div>
  )
}
