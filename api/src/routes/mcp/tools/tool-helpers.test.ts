import { describe, expect, it } from 'vitest'

import { toolResult } from '#routes/mcp/tools/tool-helpers'

describe('toolResult', () => {
  it('preserves existing text values when renaming content keys', () => {
    expect(
      toolResult({
        content: 'page body',
        text: 'page label',
        nested: [{ content: 'comment body', text: 'comment label' }],
      }),
    ).toEqual({
      content: [
        {
          type: 'text',
          text: '{"text":"page body","textValue":"page label","nested":[{"text":"comment body","textValue":"comment label"}]}',
        },
      ],
    })
  })
})
