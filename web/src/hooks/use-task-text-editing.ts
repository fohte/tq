import { ResultAsync } from 'neverthrow'
import { useCallback, useEffect, useRef, useState } from 'react'

import { useAutosave } from '#hooks/use-autosave'
import type { UpdateTaskInput } from '#hooks/use-task-mutations'
import type { TaskDetail } from '#hooks/use-tasks'
import { useUpdateTask } from '#hooks/use-tasks'
import { usesMetaKey } from '#lib/keybindings'

// Marks the parts of the page where Escape and ⌘Enter end the editing.
const TASK_TEXT_EDITING_ATTRIBUTE = 'data-task-text-editing'

export type TaskTextField = 'title' | 'description'

interface TaskText {
  title?: string
  description?: string
}

// Editing the title and the description of a task together, saved as typed.
export function useTaskTextEditing(
  task: Pick<TaskDetail, 'id' | 'title' | 'description'>,
  initiallyEditing = false,
) {
  const updateTask = useUpdateTask()
  // The field that takes focus; null while not editing.
  const [focusField, setFocusField] = useState<TaskTextField | null>(
    initiallyEditing ? 'title' : null,
  )
  const [title, setTitle] = useState(task.title)
  const savedRef = useRef(task)
  const typedRef = useRef<TaskText>({})

  const autosave = useAutosave(async (typed: TaskText) => {
    const saved = savedRef.current
    const input: Pick<UpdateTaskInput, 'title' | 'description'> = {}
    const nextTitle = typed.title?.trim()
    // An emptied title is not saved: the task keeps the previous one.
    if (nextTitle != null && nextTitle !== '' && nextTitle !== saved.title) {
      input.title = nextTitle
    }
    if (typed.description != null) {
      const description = typed.description.trim() || null
      if (description !== saved.description) input.description = description
    }
    if (Object.keys(input).length === 0) return true

    return ResultAsync.fromPromise(
      updateTask.mutateAsync({ id: saved.id, input }),
      (error) => error,
    ).match(
      () => {
        savedRef.current = { ...savedRef.current, ...input }
        return true
      },
      () => false,
    )
  })
  const { onChange, flush, reset } = autosave

  const start = (field: TaskTextField) => {
    savedRef.current = task
    typedRef.current = {}
    setTitle(task.title)
    reset()
    setFocusField(field)
  }

  const finish = useCallback(async () => {
    if (await flush()) setFocusField(null)
  }, [flush])

  const changeTitle = (value: string) => {
    setTitle(value)
    typedRef.current = { ...typedRef.current, title: value }
    onChange(typedRef.current)
  }

  // Stable: the Markdown editor keeps the callback it was created with.
  const changeDescription = useCallback(
    (description: string) => {
      typedRef.current = { ...typedRef.current, description }
      onChange(typedRef.current)
    },
    [onChange],
  )

  const editing = focusField != null

  useEffect(() => {
    if (!editing) return
    const handleKeyDown = (e: KeyboardEvent) => {
      // The editor's menus, code blocks, and tables claim these keys first.
      // Safari reports the Enter that ends an IME composition as 229.
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- no replacement covers that Safari case
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return
      const modifier = usesMetaKey(navigator.platform) ? e.metaKey : e.ctrlKey
      if (e.key !== 'Escape' && !(e.key === 'Enter' && modifier)) return

      const target = e.target instanceof Element ? e.target : null
      if (
        target !== document.body &&
        target?.closest(`[${TASK_TEXT_EDITING_ATTRIBUTE}]`) == null
      )
        return
      e.preventDefault()

      // The code block's language list has no Escape handling of its own.
      const languagePicker = target.closest('.language-picker')
      if (e.key === 'Escape' && languagePicker != null) {
        languagePicker.parentElement
          ?.querySelector<HTMLElement>('.language-button')
          ?.click()
        return
      }
      void finish()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [editing, finish])

  return {
    focusField,
    title,
    saveState: autosave.state,
    start,
    finish,
    retry: () => void flush(),
    changeTitle,
    changeDescription,
  }
}
