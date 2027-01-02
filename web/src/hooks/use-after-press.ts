import { useEffect, useRef } from 'react'

/**
 * Runs a callback once no pointer is pressed, after the press's click has been
 * dispatched. A layout change made before the click would move the pressed
 * element away from the pointer.
 */
export function useAfterPress() {
  const pressed = useRef(false)
  const pending = useRef<Array<() => void>>([])

  useEffect(() => {
    const controller = new AbortController()
    const options = { capture: true, signal: controller.signal }
    const release = () => {
      pressed.current = false
      // The click is dispatched in the same task as the event listened to.
      setTimeout(() => {
        for (const run of pending.current.splice(0)) run()
      })
    }

    window.addEventListener(
      'pointerdown',
      () => {
        pressed.current = true
      },
      options,
    )
    // A finger lifts before the browser sends mousedown, so a tap ends only at
    // mouseup.
    window.addEventListener('mouseup', release, options)
    // A scroll or a long press ends without mouseup.
    window.addEventListener('pointercancel', release, options)
    // A key press must not wait for a release that never arrived.
    window.addEventListener('keydown', release, options)
    // mouseup is not sent when pointerdown was prevented.
    window.addEventListener(
      'pointerup',
      (e) => {
        if (e.pointerType === 'mouse') release()
      },
      options,
    )
    return () => {
      controller.abort()
    }
  }, [])

  return (run: () => void) => {
    if (pressed.current) pending.current.push(run)
    else run()
  }
}
