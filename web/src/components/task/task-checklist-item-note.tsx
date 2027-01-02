import { Button } from '@fohte/ui/button'
import { ResultAsync } from 'neverthrow'
import { useCallback, useEffect, useRef, useState } from 'react'

import { FramedEditor } from '#components/ui/framed-editor'
import { MarkdownEditor } from '#components/ui/markdown-editor'
import { useAutosave } from '#hooks/use-autosave'
import {
  type TaskChecklistItem,
  useUpdateTaskChecklistItem,
} from '#hooks/use-task-checklists'
import { cn } from '#lib/utils'

// Three lines of the note's text.
const CLAMP_HEIGHT = 54

export function ChecklistItemNote({
  taskId,
  item,
  editing,
  onDone,
  defaultExpanded = false,
}: {
  taskId: string
  item: TaskChecklistItem
  editing: boolean
  onDone: () => void
  defaultExpanded?: boolean | undefined
}) {
  if (editing) {
    return <NoteEditor taskId={taskId} item={item} onDone={onDone} />
  }
  if (item.note == null || item.note === '') return null
  return <NoteText note={item.note} defaultExpanded={defaultExpanded} />
}

function NoteText({
  note,
  defaultExpanded,
}: {
  note: string
  defaultExpanded: boolean
}) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [long, setLong] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)

  // The editor loads lazily, so the height is known only later.
  useEffect(() => {
    const content = contentRef.current
    if (content == null) return
    const observer = new ResizeObserver(() => {
      setLong(content.offsetHeight > CLAMP_HEIGHT + 1)
    })
    observer.observe(content)
    return () => {
      observer.disconnect()
    }
  }, [])

  return (
    <div>
      <div className={cn(!expanded && 'max-h-13.5 overflow-hidden')}>
        <div
          ref={contentRef}
          data-markdown-flow="note"
          className="text-xs leading-4.5 wrap-anywhere text-muted-foreground"
        >
          <MarkdownEditor
            defaultValue={note}
            editing={false}
            onEditingChange={() => {}}
            size="fit"
          />
        </div>
      </div>
      {long && (
        <Button
          type="button"
          variant="plain"
          onClick={() => {
            setExpanded((value) => !value)
          }}
          className="min-h-10 md:min-h-6"
        >
          <span className="font-mono text-xs leading-4 text-muted-foreground-strong">
            {expanded ? 'show less' : 'show more'}
          </span>
        </Button>
      )}
    </div>
  )
}

function NoteEditor({
  taskId,
  item,
  onDone,
}: {
  taskId: string
  item: TaskChecklistItem
  onDone: () => void
}) {
  const updateItem = useUpdateTaskChecklistItem(taskId)
  // Once the screen is left nobody can retry, so the save waits for the
  // connection instead.
  const updateItemLater = useUpdateTaskChecklistItem(taskId, {
    networkMode: 'online',
  })
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  const savedRef = useRef(item.note ?? '')
  const autosave = useAutosave(async (note: string) => {
    if (note === savedRef.current) return true
    return ResultAsync.fromPromise(
      (mountedRef.current ? updateItem : updateItemLater).mutateAsync({
        itemId: item.id,
        input: { note },
      }),
      (error) => error,
    ).match(
      () => {
        savedRef.current = note
        return true
      },
      () => false,
    )
  })
  const { flush } = autosave

  // Stable: the Markdown editor keeps the callbacks it was created with.
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  const finish = useCallback(async () => {
    if (await flush()) onDoneRef.current()
  }, [flush])

  return (
    <FramedEditor
      saveState={autosave.state}
      onRetry={() => void flush()}
      onDone={() => void finish()}
    >
      <div className="text-sm leading-6 [&_.ProseMirror]:p-0! max-md:[&_.ProseMirror]:text-base! max-md:[&_.ProseMirror_p]:text-base!">
        <MarkdownEditor
          defaultValue={item.note ?? ''}
          placeholder="Add details..."
          editing
          // A blur must not end the editing; `done` does.
          onEditingChange={() => {}}
          onChange={autosave.onChange}
          reportChangesImmediately
          onEndKey={() => void finish()}
          size="fit"
        />
      </div>
    </FramedEditor>
  )
}
