import { useCallback, useEffect, useRef, useState } from 'react'

import { DEBOUNCED_SAVE_DELAY_MS } from '#hooks/use-debounced-save'

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed'

/**
 * A debounced save that reports its state. `save` must resolve (never reject)
 * with whether it succeeded. A value that failed to save is retried by `flush`
 * until it succeeds, `onChange` replaces it, or `reset` discards it. Unsaved
 * values are flushed on unmount. Saves run one at a time.
 */
export function useAutosave<T>(save: (value: T) => Promise<boolean>) {
  const [state, setState] = useState<SaveState>('idle')
  const saveRef = useRef(save)
  saveRef.current = save
  const unsavedRef = useRef<{ value: T } | null>(null)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  const queueRef = useRef(Promise.resolve(true))

  const saveUnsaved = useCallback(() => {
    queueRef.current = queueRef.current.then(async () => {
      const unsaved = unsavedRef.current
      if (unsaved == null) return true
      setState('saving')
      const ok = await saveRef.current(unsaved.value)
      // A value that arrived while saving stays unsaved.
      if (ok && unsavedRef.current === unsaved) unsavedRef.current = null
      setState(!ok ? 'failed' : unsavedRef.current != null ? 'saving' : 'saved')
      return ok
    })
    return queueRef.current
  }, [])

  const onChange = useCallback(
    (value: T) => {
      unsavedRef.current = { value }
      setState('saving')
      clearTimeout(timeoutRef.current)
      timeoutRef.current = setTimeout(() => {
        void saveUnsaved()
      }, DEBOUNCED_SAVE_DELAY_MS)
    },
    [saveUnsaved],
  )

  /** Saves everything unsaved now; resolves with false if that failed. */
  const flush = useCallback(async () => {
    clearTimeout(timeoutRef.current)
    let ok = await saveUnsaved()
    while (ok && unsavedRef.current != null) ok = await saveUnsaved()
    return ok
  }, [saveUnsaved])

  const reset = useCallback(() => {
    clearTimeout(timeoutRef.current)
    unsavedRef.current = null
    setState('idle')
  }, [])

  useEffect(() => {
    return () => {
      void flush()
    }
  }, [flush])

  return { state, onChange, flush, reset }
}
