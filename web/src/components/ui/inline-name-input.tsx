import { useEffect, useRef, useState } from 'react'

import { SaveStateLabel } from '#components/ui/save-state'
import { isImeKeyEvent } from '#lib/keybindings'
import { cn } from '#lib/utils'

// Whether a mouse button (or the press a tap turns into) is down.
function usePressing() {
  const pressingRef = useRef(false)

  useEffect(() => {
    const down = () => {
      pressingRef.current = true
    }
    const up = () => {
      pressingRef.current = false
    }
    window.addEventListener('mousedown', down, true)
    window.addEventListener('mouseup', up, true)
    return () => {
      window.removeEventListener('mousedown', down, true)
      window.removeEventListener('mouseup', up, true)
    }
  }, [])

  return pressingRef
}

const VARIANTS = {
  body: 'text-sm',
  strong: 'text-sm font-bold',
  label: 'font-bold md:font-mono md:text-xs md:font-medium',
}

/**
 * A name edited in place. Enter or leaving the field saves and closes it,
 * Escape closes it unsaved, and a failed save keeps it open.
 */
export function InlineNameInput({
  label,
  defaultValue = '',
  placeholder,
  defaultFailed = false,
  variant,
  className,
  focusRequest,
  onSave,
  onClose,
  onTab,
}: {
  label: string
  defaultValue?: string
  placeholder?: string
  defaultFailed?: boolean
  variant: keyof typeof VARIANTS
  className?: string
  /** Changing it moves the focus back to the field. */
  focusRequest?: number
  /** Receives the trimmed value; resolves with whether it is saved. */
  onSave: (value: string) => Promise<boolean>
  onClose: () => void
  /** Returns what Tab (or Shift+Tab) does once the value is saved, if anything. */
  onTab?: (shift: boolean) => (() => void) | undefined
}) {
  const [value, setValue] = useState(defaultValue)
  const [failed, setFailed] = useState(defaultFailed)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const cancelledRef = useRef(false)
  const pressingRef = usePressing()
  const inputRef = useRef<HTMLInputElement>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    inputRef.current?.focus()
  }, [focusRequest])

  // Closing moves what is below, which would take the press away from the
  // button it started on.
  const close = () => {
    // A save that ends after the field is gone must not close its successor.
    const closeIfOpen = () => {
      if (mountedRef.current) onClose()
    }
    if (!pressingRef.current) {
      closeIfOpen()
      return
    }
    window.addEventListener(
      'mouseup',
      () => {
        setTimeout(closeIfOpen)
      },
      { capture: true, once: true },
    )
  }

  const save = async (followUp?: () => void) => {
    if (savingRef.current || cancelledRef.current) return
    savingRef.current = true
    setSaving(true)
    const saved = await onSave(value.trim())
    savingRef.current = false
    setSaving(false)
    setFailed(!saved)
    if (!saved) return
    followUp?.()
    close()
  }

  return (
    <div className="w-full">
      <input
        ref={inputRef}
        type="text"
        aria-label={label}
        placeholder={placeholder}
        autoFocus
        readOnly={saving}
        value={value}
        onChange={(event) => {
          setValue(event.currentTarget.value)
        }}
        onBlur={() => void save()}
        onKeyDown={(event) => {
          if (isImeKeyEvent(event.nativeEvent)) return

          if (event.key === 'Enter') {
            event.preventDefault()
            void save()
            return
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            cancelledRef.current = true
            onClose()
            return
          }
          if (event.key !== 'Tab') return
          const followUp = onTab?.(event.shiftKey)
          if (followUp == null) return
          event.preventDefault()
          void save(followUp)
        }}
        // A field under 16px makes iOS zoom in when it is focused.
        className={cn(
          'block h-6 w-full min-w-0 border-b border-primary bg-transparent text-foreground outline-none placeholder:text-muted-foreground max-md:text-base',
          VARIANTS[variant],
          className,
        )}
      />
      {failed && (
        // Keeps the focus in the field, so that pressing retry does not also
        // save by leaving it.
        <div
          className="pt-0.5"
          onMouseDown={(event) => {
            event.preventDefault()
          }}
        >
          <SaveStateLabel state="failed" onRetry={() => void save()} />
        </div>
      )}
    </div>
  )
}
