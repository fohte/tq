import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { makeMentionSuggestion } from '#components/task/task-mention-test-fixtures'
import { MarkdownEditor } from '#components/ui/markdown-editor'
import { assertDefined, waitForEditorFocus } from '#lib/test-utils'

beforeAll(async () => {
  await import('#components/ui/markdown-editor-crepe')
}, 20_000)

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('task mention autocomplete', () => {
  it('replaces the typed `#` query with `tq-N`', async () => {
    // The only request this editor makes is the mention suggestion search.
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json([makeMentionSuggestion({ number: 120 })]),
        ),
      ),
    )
    const user = userEvent.setup()
    const onChange = vi.fn<(markdown: string) => void>()
    const { container } = render(
      <MarkdownEditor focusAtEnd onChange={onChange} />,
    )
    const editor = await waitFor(() =>
      assertDefined(
        container.querySelector('.milkdown .ProseMirror'),
        'MarkdownEditor always renders its root',
      ),
    )
    await waitForEditorFocus(editor)

    await user.keyboard('see #dep')
    await screen.findByRole('option', { name: /Deploy to production/ })
    await user.keyboard('{Enter}done')

    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith('see tq-120 done\n')
    })
  })
})
