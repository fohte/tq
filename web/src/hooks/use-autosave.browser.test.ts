import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useAutosave } from '#hooks/use-autosave'

describe('useAutosave', () => {
  it('saves a value that arrived while saving after the running save', async () => {
    const saved: string[] = []
    let finishFirst = () => {}
    const { result } = renderHook(() =>
      useAutosave((value: string) => {
        saved.push(value)
        if (saved.length > 1) return Promise.resolve(true)
        return new Promise<boolean>((resolve) => {
          finishFirst = () => {
            resolve(true)
          }
        })
      }),
    )

    await act(async () => {
      result.current.onChange('a')
      const first = result.current.flush()
      await Promise.resolve()
      result.current.onChange('ab')
      const second = result.current.flush()
      finishFirst()
      await Promise.all([first, second])
    })

    const read = () => ({ saved, state: result.current.state })
    expect(read()).toEqual({
      saved: ['a', 'ab'],
      state: 'saved',
    })
  })
})
