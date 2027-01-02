import { Textarea } from '@fohte/ui/textarea'
import { useEffect, useRef, useState } from 'react'

import { isImeKeyEvent } from '#lib/keybindings'
import { cn } from '#lib/utils'

const titleText =
  'col-start-1 row-start-1 text-xl leading-7 font-bold text-pretty wrap-anywhere [word-break:auto-phrase] md:text-2xl md:leading-8'

interface TitleFieldProps {
  // Shown faintly while the text is emptied.
  savedTitle: string
  // The text the field starts with, if not the saved title.
  defaultValue?: string | undefined
  autoFocus: boolean
  onChange: (title: string) => void
  onEnter: () => void
}

export function EditableTitle({
  editing,
  ...field
}: TitleFieldProps & { editing: boolean }) {
  if (!editing) {
    return (
      <h1 className={cn(titleText, 'min-w-0 flex-1')}>{field.savedTitle}</h1>
    )
  }
  return <TitleField {...field} />
}

// Holds the typed text, so that a keystroke re-renders only the title.
function TitleField({
  savedTitle,
  defaultValue,
  autoFocus,
  onChange,
  onEnter,
}: TitleFieldProps) {
  const [value, setValue] = useState(defaultValue ?? savedTitle)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const input = inputRef.current
    if (!autoFocus || input == null) return
    input.focus()
    input.setSelectionRange(input.value.length, input.value.length)
  }, [autoFocus])

  return (
    <div className="grid min-w-0 flex-1 self-start">
      {/* Sizes the textarea to its wrapped text */}
      <span
        aria-hidden="true"
        className={cn(titleText, 'invisible whitespace-pre-wrap')}
      >
        {value || savedTitle}
      </span>
      <Textarea
        ref={inputRef}
        aria-label="Title"
        rows={1}
        value={value}
        placeholder={savedTitle}
        onChange={(e) => {
          const next = e.target.value.replaceAll(/[\r\n]+/g, ' ')
          setValue(next)
          onChange(next)
        }}
        onKeyDown={(e) => {
          if (isImeKeyEvent(e.nativeEvent)) return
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
