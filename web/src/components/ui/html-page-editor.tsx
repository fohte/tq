import { SegmentedControl } from '@fohte/ui/segmented-control'
import { useState } from 'react'

import { HtmlPageViewer } from '#components/ui/html-page-viewer'
import { Textarea } from '#components/ui/textarea'
import { cn } from '#lib/utils'

type HtmlEditorMode = 'preview' | 'source'

export interface HtmlPageEditorProps {
  defaultValue?: string
  onChange?: (value: string) => void
  placeholder?: string
  className?: string
  /** Called right before switching from source back to preview; hook up a debounced save's `flush` here. */
  onExitSourceMode?: () => void
  /** The view shown first. */
  defaultMode?: HtmlEditorMode
}

/** Takes the height of its parent, which has to define one. */
export function HtmlPageEditor({
  defaultValue = '',
  onChange,
  placeholder,
  className,
  onExitSourceMode,
  defaultMode = 'preview',
}: HtmlPageEditorProps) {
  const [mode, setMode] = useState<HtmlEditorMode>(defaultMode)
  const [value, setValue] = useState(defaultValue)

  return (
    <div
      data-slot="html-page-editor"
      className={cn('flex h-full flex-col gap-2', className)}
    >
      <div className="self-end shrink-0">
        <SegmentedControl
          value={mode}
          options={[
            { value: 'preview', label: 'Preview' },
            { value: 'source', label: 'Source' },
          ]}
          onValueChange={(next) => {
            if (mode === 'source' && next === 'preview') onExitSourceMode?.()
            setMode(next)
          }}
        />
      </div>
      {mode === 'source' ? (
        <Textarea
          variant="monospace"
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            setValue(e.target.value)
            onChange?.(e.target.value)
          }}
          className="min-h-0 flex-1 resize-none"
        />
      ) : (
        <HtmlPageViewer content={value} size="fill" />
      )}
    </div>
  )
}
