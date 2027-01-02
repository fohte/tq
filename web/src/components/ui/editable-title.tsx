import { Textarea } from '@fohte/ui/textarea'
import { useEffect, useRef } from 'react'

import { cn } from '#lib/utils'

const titleText =
  'col-start-1 row-start-1 text-xl leading-7 font-bold text-pretty wrap-anywhere [word-break:auto-phrase] md:text-2xl md:leading-8'

export function EditableTitle({
  title,
  savedTitle,
  editing,
  autoFocus,
  onChange,
  onEnter,
}: {
  // The text being edited.
  title: string
  // Shown while not editing, and faintly while the text is emptied.
  savedTitle: string
  editing: boolean
  autoFocus: boolean
  onChange: (title: string) => void
  onEnter: () => void
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const input = inputRef.current
    if (!editing || !autoFocus || input == null) return
    input.focus()
    input.setSelectionRange(input.value.length, input.value.length)
  }, [editing, autoFocus])

  if (!editing) {
    return <h1 className={cn(titleText, 'min-w-0 flex-1')}>{savedTitle}</h1>
  }

  return (
    <div className="grid min-w-0 flex-1 self-start">
      {/* Sizes the textarea to its wrapped text */}
      <span
        aria-hidden="true"
        className={cn(titleText, 'invisible whitespace-pre-wrap')}
      >
        {title || savedTitle}
      </span>
      <Textarea
        ref={inputRef}
        aria-label="Title"
        rows={1}
        value={title}
        placeholder={savedTitle}
        onChange={(e) => {
          onChange(e.target.value.replaceAll(/[\r\n]+/g, ' '))
        }}
        onKeyDown={(e) => {
          // Safari reports the Enter that ends an IME composition as 229.
          // eslint-disable-next-line @typescript-eslint/no-deprecated -- no replacement covers that Safari case
          if (e.nativeEvent.isComposing || e.keyCode === 229) return
          if (e.key !== 'Enter' || e.metaKey || e.ctrlKey) return
          e.preventDefault()
          onEnter()
        }}
        className={cn(
          titleText,
          'min-h-0 scroll-mt-12 resize-none overflow-hidden border-0 p-0 inset-shadow-underline placeholder:text-muted-foreground-faint focus-visible:ring-0 md:text-2xl dark:bg-transparent',
        )}
      />
    </div>
  )
}
