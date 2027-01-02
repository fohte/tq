import { useEffect, useRef } from 'react'

/** False once the component is gone, for what continues after an await. */
export function useMountedRef() {
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  return mountedRef
}
