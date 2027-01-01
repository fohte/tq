import { type RefObject, useEffect, useState } from 'react'

// Whether the element has left the viewport, treating the top `topInset`
// pixels as covered.
export function useScrolledOut(
  ref: RefObject<Element | null>,
  topInset: number,
): boolean {
  const [scrolledOut, setScrolledOut] = useState(false)

  useEffect(() => {
    const element = ref.current
    if (element == null) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        setScrolledOut(entry?.isIntersecting === false)
      },
      { rootMargin: `-${String(topInset)}px 0px 0px 0px` },
    )
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [ref, topInset])

  return scrolledOut
}
