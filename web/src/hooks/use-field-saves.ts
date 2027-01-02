import { useState } from 'react'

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

  const fail = (key: string) => {
    setFailed((keys) => withKey(keys, key, true))
  }
  const clear = (key: string) => {
    setFailed((keys) => withKey(keys, key, false))
  }
  const save = (key: string, saving: Promise<unknown>, isAdd: boolean) => {
    clear(key)
    if (isAdd) setAdding((keys) => withKey(keys, key, true))
    const settle = () => {
      setAdding((keys) => withKey(keys, key, false))
    }
    void saving.then(settle, () => {
      settle()
      fail(key)
    })
  }

  return { adding, failed, save, fail, clear }
}
