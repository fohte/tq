import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { DetailListRow } from '#components/ui/detail-list-row'

/** Whether a press in the middle of `target` lands on `element`. */
function isPressedThrough(element: HTMLElement, target: HTMLElement) {
  const { x, y, width, height } = target.getBoundingClientRect()
  const hit = document.elementFromPoint(x + width / 2, y + height / 2)
  return element.contains(hit)
}

describe('DetailListRow', () => {
  it('stays under a bar stuck to the bottom of the screen', () => {
    render(
      <div style={{ height: 200, overflow: 'auto' }}>
        <div>
          <DetailListRow
            label="Sample row"
            icon={null}
            title="Sample title"
            link={{ href: 'https://example.com/row' }}
            meta={[
              <a key="meta" href="https://example.com/meta">
                Sample meta
              </a>,
            ]}
            action={{
              label: 'resolve',
              ariaLabel: 'Resolve',
              onClick: () => {},
            }}
            menu={<button type="button">More actions</button>}
          />
          <div
            data-testid="bar"
            className="sticky bottom-0 bg-background"
            style={{ height: 200 }}
          />
        </div>
      </div>,
    )

    const bar = screen.getByTestId('bar')
    const readActual = () => ({
      title: isPressedThrough(bar, screen.getByText('Sample title')),
      meta: isPressedThrough(bar, screen.getByText('Sample meta')),
      action: isPressedThrough(
        bar,
        screen.getByRole('button', { name: 'Resolve' }),
      ),
      menu: isPressedThrough(
        bar,
        screen.getByRole('button', { name: 'More actions' }),
      ),
    })

    expect(readActual()).toEqual({
      title: true,
      meta: true,
      action: true,
      menu: true,
    })
  })
})
