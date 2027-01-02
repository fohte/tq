import { useRef, useState } from 'react'

function withKey(
  keys: ReadonlySet<string>,
  key: string,
  present: boolean,
): ReadonlySet<string> {
  if (keys.has(key) === present) return keys
  const next = new Set(keys)
  if (present) next.add(key)
  else next.delete(key)
  return next
}

/** Which attribute saves failed, and which new values are still being saved. */
export function useFieldSaves(initialFailed: readonly string[] = []) {
  const [adding, setAdding] = useState<ReadonlySet<string>>(() => new Set())
  const [failed, setFailed] = useState<ReadonlySet<string>>(
    () => new Set(initialFailed),
  )

  // Only the save started last for an attribute reports its result.
  const latest = useRef(new Map<string, Promise<unknown>>())

  const clear = (key: string) => {
    setFailed((keys) => withKey(keys, key, false))
  }
  const save = (key: string, saving: Promise<unknown>, isAdd: boolean) => {
    clear(key)
    if (isAdd) setAdding((keys) => withKey(keys, key, true))
    latest.current.set(key, saving)
    const settle = (ok: boolean) => {
      if (latest.current.get(key) !== saving) return
      setAdding((keys) => withKey(keys, key, false))
      if (!ok) setFailed((keys) => withKey(keys, key, true))
    }
    void saving.then(
      () => {
        settle(true)
      },
      () => {
        settle(false)
      },
    )
  }

  return { adding, failed, save, clear }
}
