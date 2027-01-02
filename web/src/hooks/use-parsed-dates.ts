import { useEffect, useState } from 'react'

/**
 * Reads each text as a date. Returns undefined until the dates of these exact
 * texts are ready, so a result for earlier input is never shown or picked.
 * `parse` must keep the same identity across renders; an inline function
 * re-parses forever.
 */
export function useParsedDates(
  texts: readonly string[],
  parse: (text: string) => Promise<Date | null>,
): ReadonlyArray<Date | null> | undefined {
  // Inputs are single-line, so a newline can't occur inside a text.
  const key = texts.join('\n')
  const [result, setResult] = useState<{
    key: string
    dates: Array<Date | null>
  }>()

  useEffect(() => {
    if (key === '') return
    let stale = false
    void Promise.all(key.split('\n').map((text) => parse(text))).then(
      (dates) => {
        if (!stale) setResult({ key, dates })
      },
    )
    return () => {
      stale = true
    }
  }, [key, parse])

  return result?.key === key ? result.dates : undefined
}
