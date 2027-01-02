import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { HtmlPageEditor } from '#components/ui/html-page-editor'
import { assertDefined } from '#lib/test-utils'

const SAMPLE_HTML =
  '<!doctype html><html><body style="font-family: sans-serif; margin: 0; padding: 16px;"><h1>Hello from HTML page</h1><p>This is rendered inside a sandboxed iframe.</p></body></html>'

describe('HtmlPageEditor', () => {
  it('shows raw HTML source when switching to Source', async () => {
    const user = userEvent.setup()
    render(<HtmlPageEditor defaultValue={SAMPLE_HTML} onChange={vi.fn()} />)

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Source' }))

    expect(screen.getByRole('textbox')).toHaveValue(SAMPLE_HTML)
  })

  it('stretches to match a sized flex ancestor', () => {
    render(
      <div className="flex h-70 flex-col">
        <HtmlPageEditor defaultValue={SAMPLE_HTML} onChange={vi.fn()} />
      </div>,
    )

    const iframe = assertDefined(
      document.querySelector('iframe'),
      'HtmlPageEditor always renders the preview iframe',
    )
    const height = iframe.getBoundingClientRect().height
    expect(height).toBeGreaterThan(200)
    expect(height).toBeLessThan(280)
  })
})
