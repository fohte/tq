import { ResultAsync } from 'neverthrow'
import { useCallback, useEffect, useRef, useState } from 'react'

import { useAutosave } from '#hooks/use-autosave'
import type { UpdateTaskInput } from '#hooks/use-task-mutations'
import type { TaskDetail } from '#hooks/use-tasks'
import { useUpdateTask } from '#hooks/use-tasks'
import { isEndEditingKey, isImeKeyEvent } from '#lib/keybindings'
import { leaveMathInputEvent, openMathInputSelector } from '#lib/math-input'
import { taskTextEditingSelector } from '#lib/task-text-editing'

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
  const updateTask = useUpdateTask({ networkMode: 'always' })
  // Once the screen is left nobody can retry, so the save waits for the
  // connection instead.
  const updateTaskLater = useUpdateTask()
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  // The field that takes focus; null while not editing.
  const [focusField, setFocusField] = useState<TaskTextField | null>(
    initiallyEditing ? 'title' : null,
  )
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
      (mountedRef.current ? updateTask : updateTaskLater).mutateAsync({
        id: saved.id,
        input,
      }),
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
    reset()
    setFocusField(field)
  }

  // Stable: the Markdown editor keeps the callback it was created with.
  const finish = useCallback(async () => {
    // A formula still being typed is not in the description yet.
    document
      .querySelector(`${taskTextEditingSelector} ${openMathInputSelector}`)
      ?.dispatchEvent(new CustomEvent(leaveMathInputEvent, { bubbles: true }))
    if (await flush()) setFocusField(null)
  }, [flush])

  const changeTitle = (value: string) => {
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
      // ProseMirror prevents these keys in the description; its `onEndKey`
      // handles them.
      if (e.defaultPrevented || isImeKeyEvent(e)) return
      if (!isEndEditingKey(e, navigator.platform)) return

      const target = e.target instanceof Element ? e.target : null
      if (
        target !== document.body &&
        target?.closest(taskTextEditingSelector) == null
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
    saveState: autosave.state,
    start,
    finish,
    retry: () => void flush(),
    changeTitle,
    changeDescription,
  }
}
