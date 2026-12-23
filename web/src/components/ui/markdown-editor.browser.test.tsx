import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { userEvent as browserUserEvent } from 'vitest/browser'

import { MarkdownEditor } from '#components/ui/markdown-editor'
import {
  assertDefined,
  findEditorText,
  waitForEditorFocus,
} from '#lib/test-utils'

const TRAILING_BLOCKQUOTE_CONTENT =
  'Some intro text.\n\n> A blockquote at the very end.'

beforeAll(async () => {
  await import('#components/ui/markdown-editor-crepe')
}, 20_000)

const TRAILING_BLOCK_CONTENTS = [
  {
    kind: 'list',
    markdown: '- First item\n- A list item.',
    visibleText: 'First item',
    selector: '.milkdown .ProseMirror ul',
  },
  {
    kind: 'code block',
    markdown: 'Some intro text.\n\n```text\nA code block.\n```',
    visibleText: 'Some intro text.',
    selector: '.milkdown .ProseMirror .cm-editor',
  },
  {
    kind: 'table',
    markdown:
      'Some intro text.\n\n| Column A | Column B |\n| --- | --- |\n| Value A | Value B |',
    visibleText: 'Some intro text.',
    selector: '.milkdown .ProseMirror table',
  },
  {
    kind: 'blockquote',
    markdown: TRAILING_BLOCKQUOTE_CONTENT,
    visibleText: 'Some intro text.',
    selector: '.milkdown .ProseMirror blockquote',
  },
] as const

async function waitForMarkdownUpdateNotifications() {
  // Milkdown's listener debounces document updates for 200 ms.
  await new Promise((resolve) => setTimeout(resolve, 300))
}

function getEditorRoot(container: Element) {
  return assertDefined(
    container.querySelector('.milkdown .ProseMirror'),
    'MarkdownEditor always renders its root',
  )
}

// ProseMirror places the caret from the pointer's coordinates, which synthetic
// clicks do not carry.
async function clickPastEndOfLine(element: Element) {
  await browserUserEvent.click(element, {
    position: { x: element.clientWidth - 1, y: element.clientHeight / 2 },
  })
}

function getEditSessionResult(
  wrapper: Element,
  events: string[],
  changes: readonly (readonly string[])[],
) {
  return {
    mode: wrapper.getAttribute('data-view-mode'),
    events,
    changes,
  }
}

describe('MarkdownEditor size', () => {
  // Regression check: 'compact' (a few-lines inline editor, e.g. a
  // task/project description) must render its own min-height (120px) rather
  // than the 'default' size's 400px or collapsing to the content's own
  // height.
  it("renders the compact size's own min-height", async () => {
    const { container } = render(
      <MarkdownEditor placeholder="Write something..." size="compact" />,
    )
    await waitFor(() => {
      expect(container.querySelector('.milkdown-wrapper')).not.toBeNull()
    })

    const wrapper = assertDefined(
      container.querySelector('.milkdown-wrapper'),
      'MarkdownEditor always renders its wrapper',
    )
    const height = wrapper.getBoundingClientRect().height
    expect(height).toBeGreaterThanOrEqual(120)
    expect(height).toBeLessThan(200)
  })

  it('lets the fit size follow its rendered content height', async () => {
    const { container } = render(
      <MarkdownEditor defaultValue="A short preview." size="fit" />,
    )
    await findEditorText('A short preview.')

    const wrapper = assertDefined(
      container.querySelector('.milkdown-wrapper'),
      'MarkdownEditor always renders its wrapper',
    )
    expect(wrapper.getBoundingClientRect().height).toBeLessThan(120)
  })
})

describe('MarkdownEditor focus', () => {
  it('starts typing at the end of the document when focus is requested', async () => {
    const user = userEvent.setup()
    const { container } = render(
      <MarkdownEditor
        defaultValue={'The first paragraph.\n\nThe last paragraph.'}
        focusAtEnd
      />,
    )
    await findEditorText('The last paragraph.')

    const editor = getEditorRoot(container)
    await waitForEditorFocus(editor)
    await user.keyboard('!')
    await findEditorText('The last paragraph.!')

    expect(
      Array.from(editor.querySelectorAll('p'))
        .map((paragraph) => paragraph.textContent)
        .filter((text) => text !== ''),
    ).toEqual(['The first paragraph.', 'The last paragraph.!'])
  })

  it('does not report a markdown change when focusing after a trailing list', async () => {
    const onChange = vi.fn<(markdown: string) => void>()
    render(
      <MarkdownEditor
        defaultValue={'## Checklist\n\n- First item'}
        focusAtEnd
        onChange={onChange}
      />,
    )
    await findEditorText('First item')
    await waitForMarkdownUpdateNotifications()

    expect(onChange.mock.calls).toEqual([])
  })
})

describe('MarkdownEditor view mode spacing', () => {
  it('hides the trailing empty paragraph after a final list', async () => {
    const { container } = render(
      <MarkdownEditor
        defaultValue={'## Checklist\n\n- First item'}
        editing={false}
        onEditingChange={() => {}}
        size="fit"
      />,
    )
    await findEditorText('First item')

    const trailingParagraph = assertDefined(
      container.querySelector('.ProseMirror > p:last-child'),
      'a final list is followed by the editor trailing paragraph',
    )
    expect(window.getComputedStyle(trailingParagraph).display).toEqual('none')
  })

  it('keeps the empty placeholder paragraph visible', async () => {
    const { container } = render(
      <MarkdownEditor
        defaultValue=""
        editing={false}
        onEditingChange={() => {}}
        placeholder="Add description..."
        size="fit"
      />,
    )

    const placeholderParagraph = await waitFor(() =>
      assertDefined(
        container.querySelector('.ProseMirror > p:last-child'),
        'the empty editor renders its placeholder paragraph',
      ),
    )
    expect(window.getComputedStyle(placeholderParagraph).display).toEqual(
      'block',
    )
  })
})

function ControlledEditingHarness({
  events,
  initiallyEditing = false,
  defaultValue = TRAILING_BLOCKQUOTE_CONTENT,
  onChange,
}: {
  events: string[]
  initiallyEditing?: boolean
  defaultValue?: string
  onChange?: (markdown: string) => void
}) {
  const [editing, setEditing] = useState(initiallyEditing)

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setEditing(true)
        }}
      >
        open editor
      </button>
      <button type="button">outside editor</button>
      <MarkdownEditor
        defaultValue={defaultValue}
        editing={editing}
        onEditingChange={(nextEditing) => {
          events.push(`editing:${String(nextEditing)}`)
          setEditing(nextEditing)
        }}
        onExitEditMode={() => events.push('flush')}
        {...(onChange == null ? {} : { onChange })}
      />
    </>
  )
}

describe('MarkdownEditor edit sessions', () => {
  it.each(TRAILING_BLOCK_CONTENTS)(
    'does not autosave when opening and exiting a trailing $kind without editing',
    async ({ markdown, selector, visibleText }) => {
      const events: string[] = []
      const onChange = vi.fn<(markdown: string) => void>()
      const { container } = render(
        <ControlledEditingHarness
          events={events}
          defaultValue={markdown}
          onChange={onChange}
        />,
      )
      await screen.findByText(visibleText, {}, { timeout: 5000 })

      const wrapper = assertDefined(
        container.querySelector('.milkdown-wrapper'),
        'MarkdownEditor always renders its wrapper',
      )
      // CodeMirror initializes after the surrounding text renders.
      await waitFor(() =>
        assertDefined(
          container.querySelector(selector),
          'the editor renders the trailing block',
        ),
      )
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: 'open editor' }))
      await waitFor(() =>
        expect(wrapper).toHaveAttribute('data-view-mode', 'edit'),
      )
      await waitForEditorFocus(getEditorRoot(container))
      await user.keyboard('{Escape}')
      await waitForMarkdownUpdateNotifications()

      expect(
        getEditSessionResult(wrapper, events, onChange.mock.calls),
      ).toEqual({
        mode: 'view',
        events: ['flush', 'editing:false'],
        changes: [],
      })
    },
  )

  it('does not enter edit mode when the body is clicked', async () => {
    const events: string[] = []
    const { container } = render(<ControlledEditingHarness events={events} />)
    await findEditorText('Some intro text.')

    const wrapper = assertDefined(
      container.querySelector('.milkdown-wrapper'),
      'MarkdownEditor always renders its wrapper',
    )
    const paragraph = assertDefined(
      container.querySelector('.milkdown .ProseMirror p'),
      'editor always renders a paragraph',
    )
    await userEvent.setup().click(paragraph)

    expect(getModeAndEvents(wrapper, events)).toEqual({
      mode: 'view',
      events: [],
    })
  })

  it('autosaves changes when rendered in edit mode', async () => {
    const onChange = vi.fn<(markdown: string) => void>()
    const events: string[] = []
    const { container } = render(
      <ControlledEditingHarness
        events={events}
        initiallyEditing
        onChange={onChange}
      />,
    )
    await screen.findByText('Some intro text.')
    await waitForEditorFocus(getEditorRoot(container))

    const blockquote = assertDefined(
      container.querySelector('.milkdown .ProseMirror blockquote'),
      'editor renders the blockquote',
    )
    const user = userEvent.setup()
    await user.click(blockquote)
    await user.keyboard('!')
    await screen.findByText('A blockquote at the very end.!')

    await waitFor(() => {
      expect(onChange.mock.calls).toEqual([
        [`${TRAILING_BLOCKQUOTE_CONTENT}!\n`],
      ])
    })
  })

  it('reports empty Markdown after removing the only paragraph content', async () => {
    const onChange = vi.fn<(markdown: string) => void>()
    const { container } = render(
      <MarkdownEditor
        defaultValue=""
        editing={true}
        onEditingChange={() => {}}
        onChange={onChange}
      />,
    )
    await waitFor(() => {
      expect(container.querySelector('.milkdown .ProseMirror p')).not.toBeNull()
    })
    await waitForEditorFocus(getEditorRoot(container))

    const paragraph = assertDefined(
      container.querySelector('.milkdown .ProseMirror p'),
      'an empty document renders its paragraph',
    )
    const user = userEvent.setup()
    await user.click(paragraph)
    await user.keyboard('x')
    await findEditorText('x')
    await waitForMarkdownUpdateNotifications()
    await user.keyboard('{Backspace}')
    await waitForMarkdownUpdateNotifications()

    expect(onChange.mock.calls).toEqual([['x\n'], ['']])
  })

  it('autosaves a change that is reverted before exiting edit mode', async () => {
    const onChange = vi.fn<(markdown: string) => void>()
    const { container } = render(
      <MarkdownEditor
        defaultValue={TRAILING_BLOCKQUOTE_CONTENT}
        editing={true}
        onEditingChange={() => {}}
        onChange={onChange}
      />,
    )
    await findEditorText('Some intro text.')
    await waitForEditorFocus(getEditorRoot(container))

    const blockquote = assertDefined(
      container.querySelector('.milkdown .ProseMirror blockquote'),
      'editor renders the blockquote',
    )
    await clickPastEndOfLine(blockquote)
    await browserUserEvent.keyboard('!')
    await screen.findByText('A blockquote at the very end.!')
    await waitFor(() => {
      expect(onChange.mock.calls).toEqual([
        [`${TRAILING_BLOCKQUOTE_CONTENT}!\n`],
      ])
    })

    await browserUserEvent.keyboard('{Backspace}')
    await screen.findByText('A blockquote at the very end.')

    await waitFor(() => {
      expect(onChange.mock.calls).toEqual([
        [`${TRAILING_BLOCKQUOTE_CONTENT}!\n`],
        [`${TRAILING_BLOCKQUOTE_CONTENT}\n`],
      ])
    })
  })

  it('continues notifying changes in an always-editable editor', async () => {
    const onChange = vi.fn<(markdown: string) => void>()
    const { container } = render(
      <MarkdownEditor defaultValue="Editable content." onChange={onChange} />,
    )
    await screen.findByText('Editable content.')

    const paragraph = assertDefined(
      container.querySelector('.milkdown .ProseMirror p'),
      'editor renders a paragraph',
    )
    await clickPastEndOfLine(paragraph)
    await browserUserEvent.keyboard('!')
    await screen.findByText('Editable content.!')

    await waitFor(() => {
      expect(onChange.mock.calls).toEqual([['Editable content.!\n']])
    })
  })
})

function getModeAndEvents(wrapper: Element, events: string[]) {
  return { mode: wrapper.getAttribute('data-view-mode'), events }
}

function getEditorFocusState(
  wrapper: Element,
  root: Element,
  text: string | null,
) {
  return {
    mode: wrapper.getAttribute('data-view-mode'),
    focused: document.activeElement === root,
    text,
  }
}

describe('MarkdownEditor controlled editing', () => {
  it('focuses the editor when the caller opens edit mode', async () => {
    const events: string[] = []
    const { container } = render(<ControlledEditingHarness events={events} />)
    await findEditorText('Some intro text.')

    const wrapper = assertDefined(
      container.querySelector('.milkdown-wrapper'),
      'MarkdownEditor always renders its wrapper',
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'open editor' }))
    const proseMirrorRoot = getEditorRoot(container)
    await waitForEditorFocus(proseMirrorRoot)
    await user.keyboard('!')

    const editedText = await findEditorText('!Some intro text.')
    expect(
      getEditorFocusState(wrapper, proseMirrorRoot, editedText.textContent),
    ).toEqual({
      mode: 'edit',
      focused: true,
      text: '!Some intro text.',
    })
  })

  it('flushes and notifies the caller when Escape exits edit mode', async () => {
    const events: string[] = []
    const { container } = render(<ControlledEditingHarness events={events} />)
    await findEditorText('Some intro text.')

    const wrapper = assertDefined(
      container.querySelector('.milkdown-wrapper'),
      'MarkdownEditor always renders its wrapper',
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'open editor' }))
    await waitForEditorFocus(getEditorRoot(container))
    await user.keyboard('{Escape}')

    expect(getModeAndEvents(wrapper, events)).toEqual({
      mode: 'view',
      events: ['flush', 'editing:false'],
    })
  })

  it('flushes and notifies the caller when focus leaves edit mode', async () => {
    const events: string[] = []
    const { container } = render(<ControlledEditingHarness events={events} />)
    await findEditorText('Some intro text.')

    const wrapper = assertDefined(
      container.querySelector('.milkdown-wrapper'),
      'MarkdownEditor always renders its wrapper',
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'open editor' }))
    await waitForEditorFocus(getEditorRoot(container))
    await user.click(screen.getByRole('button', { name: 'outside editor' }))

    expect(getModeAndEvents(wrapper, events)).toEqual({
      mode: 'view',
      events: ['flush', 'editing:false'],
    })
  })
})

// Simulates a `defaultValue` update arriving from outside the editor (e.g.
// another tab), without pulling in React Query and a real task/page fixture.
function ExternalUpdateHarness({
  initialValue,
  updatedValue,
}: {
  initialValue: string
  updatedValue: string
}) {
  const [value, setValue] = useState(initialValue)
  const [editing, setEditing] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setEditing(true)
        }}
      >
        open editor
      </button>
      <button
        type="button"
        // Prevents moving focus to this button so the editor doesn't
        // blur/exit edit mode.
        onMouseDown={(e) => {
          e.preventDefault()
        }}
        onClick={() => {
          setValue(updatedValue)
        }}
      >
        simulate external update
      </button>
      <MarkdownEditor
        defaultValue={value}
        editing={editing}
        onEditingChange={setEditing}
      />
    </>
  )
}

describe('MarkdownEditor external updates', () => {
  it('replaces content when an external update arrives in view mode', async () => {
    render(
      <ExternalUpdateHarness
        initialValue="Original content."
        updatedValue="Updated from another tab."
      />,
    )
    await findEditorText('Original content.')

    const user = userEvent.setup()
    await user.click(
      screen.getByRole('button', { name: 'simulate external update' }),
    )

    await findEditorText('Updated from another tab.')
    expect(screen.queryByText('Original content.')).not.toBeInTheDocument()
  })

  it('does not disrupt typing when an external update arrives mid-edit', async () => {
    const { container } = render(
      <ExternalUpdateHarness
        initialValue={TRAILING_BLOCKQUOTE_CONTENT}
        updatedValue="Overwritten from outside while editing."
      />,
    )
    await findEditorText('Some intro text.')
    const blockquote = assertDefined(
      container.querySelector('.milkdown .ProseMirror blockquote'),
      'editor always renders the blockquote',
    )

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'open editor' }))
    await waitForEditorFocus(getEditorRoot(container))
    await user.click(blockquote)
    await user.keyboard('!')

    await findEditorText('A blockquote at the very end.!')

    await user.click(
      screen.getByRole('button', { name: 'simulate external update' }),
    )

    await findEditorText('A blockquote at the very end.!')
    expect(
      screen.queryByText('Overwritten from outside while editing.'),
    ).not.toBeInTheDocument()
  })

  it('applies a deferred external update once Escape returns to view mode', async () => {
    const { container } = render(
      <ExternalUpdateHarness
        initialValue={TRAILING_BLOCKQUOTE_CONTENT}
        updatedValue="Overwritten from outside while editing."
      />,
    )
    await findEditorText('Some intro text.')
    const wrapper = assertDefined(
      container.querySelector('.milkdown-wrapper'),
      'MarkdownEditor always renders its wrapper',
    )
    const blockquote = assertDefined(
      container.querySelector('.milkdown .ProseMirror blockquote'),
      'editor always renders the blockquote',
    )

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'open editor' }))
    await waitForEditorFocus(getEditorRoot(container))
    await user.click(blockquote)
    await user.keyboard('!')

    await user.click(
      screen.getByRole('button', { name: 'simulate external update' }),
    )
    await user.keyboard('?')

    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(wrapper).toHaveAttribute('data-view-mode', 'view'),
    )

    await findEditorText('Overwritten from outside while editing.')
    expect(
      screen.queryByText('A blockquote at the very end.!?'),
    ).not.toBeInTheDocument()
  })
})

function getRevealResult(revealed: string | null, changes: [string][]) {
  return { revealed, changes }
}

describe('MarkdownEditor images and lists', () => {
  it('keeps the alt text of an image while its source is revealed and left', async () => {
    const onChange = vi.fn<(markdown: string) => void>()
    const { container } = render(
      <ControlledEditingHarness
        events={[]}
        defaultValue={'Some intro text.\n\n![A red barn](/barn.png)'}
        onChange={onChange}
        initiallyEditing
      />,
    )
    const image = await screen.findByRole(
      'img',
      { name: 'A red barn' },
      { timeout: 10_000 },
    )
    // Only real input makes ProseMirror select the image node.
    await browserUserEvent.click(image)
    const source = await waitFor(() =>
      assertDefined(
        container.querySelector('.image-source-text'),
        'selecting an image reveals its source',
      ),
    )
    const revealed = source.textContent
    await browserUserEvent.keyboard('{Enter}')
    await waitForMarkdownUpdateNotifications()

    expect(getRevealResult(revealed, onChange.mock.calls)).toEqual({
      revealed: '![A red barn](/barn.png)',
      changes: [],
    })
  })

  it('numbers every level of a nested ordered list with digits', async () => {
    const { container } = render(
      <MarkdownEditor defaultValue={'1. One\n   1. Two\n      1. Three'} />,
    )

    await waitFor(
      () => {
        expect(
          Array.from(
            container.querySelectorAll('.label.ordered'),
            (label) => label.textContent,
          ),
        ).toEqual(['1.', '1.', '1.'])
      },
      { timeout: 10_000 },
    )
  })
})

const APP_SCHEME_LINK = '[memo](obsidian://open?file=note)'

function dispatchClipboardEvent(
  target: Element,
  type: 'cut' | 'paste',
  clipboardData: DataTransfer,
) {
  target.dispatchEvent(
    new ClipboardEvent(type, {
      clipboardData,
      bubbles: true,
      cancelable: true,
    }),
  )
}

describe('MarkdownEditor pasting links', () => {
  it('keeps the destination of a link pasted as HTML from another page', async () => {
    const onChange = vi.fn<(markdown: string) => void>()
    const { container } = render(
      <MarkdownEditor defaultValue="" onChange={onChange} />,
    )
    await waitFor(() => {
      expect(container.querySelector('.milkdown .ProseMirror p')).not.toBeNull()
    })
    const clipboardData = new DataTransfer()
    clipboardData.setData(
      'text/html',
      '<a href="https://example.com/memo">memo</a>',
    )

    dispatchClipboardEvent(getEditorRoot(container), 'paste', clipboardData)

    await waitFor(() => {
      expect(onChange.mock.calls).toEqual([
        ['[memo](https://example.com/memo)\n'],
      ])
    })
  })

  // The display `href` of an app scheme link is empty, so the tests below
  // check that the pasted link does not take its destination from it.
  it('keeps the destination of a link pasted as plain Markdown', async () => {
    const onChange = vi.fn<(markdown: string) => void>()
    const { container } = render(
      <MarkdownEditor defaultValue="" onChange={onChange} />,
    )
    await waitFor(() => {
      expect(container.querySelector('.milkdown .ProseMirror p')).not.toBeNull()
    })
    const root = getEditorRoot(container)
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', APP_SCHEME_LINK)

    dispatchClipboardEvent(root, 'paste', clipboardData)

    await waitFor(() => {
      expect(onChange.mock.calls).toEqual([[`${APP_SCHEME_LINK}\n`]])
    })
  })

  it('keeps the destination of a link cut and pasted within the editor', async () => {
    const onChange = vi.fn<(markdown: string) => void>()
    const { container } = render(
      <MarkdownEditor defaultValue={APP_SCHEME_LINK} onChange={onChange} />,
    )
    await findEditorText('memo')
    const root = getEditorRoot(container)
    assertDefined(
      root instanceof HTMLElement ? root : null,
      'the editor root is an HTML element',
    ).focus()
    await waitForEditorFocus(root)
    const paragraph = assertDefined(
      root.querySelector('p'),
      'editor renders the link in a paragraph',
    )
    document.getSelection()?.selectAllChildren(paragraph)
    // ProseMirror reads the DOM selection on `selectionchange`.
    await new Promise((resolve) => setTimeout(resolve, 50))
    const clipboardData = new DataTransfer()

    dispatchClipboardEvent(root, 'cut', clipboardData)
    await waitFor(() => {
      expect(onChange.mock.calls).toEqual([['']])
    })
    dispatchClipboardEvent(root, 'paste', clipboardData)

    await waitFor(() => {
      expect(onChange.mock.calls).toEqual([[''], [`${APP_SCHEME_LINK}\n`]])
    })
  })
})
