import { describe, expect, it } from 'vitest'

import { omit } from '#lib/omit'

describe('omit', () => {
  it('returns a copy without the given keys', () => {
    expect(omit({ id: 1, title: 'a', note: null }, 'title', 'note')).toEqual({
      id: 1,
    })
  })
})
