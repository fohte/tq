import { describe, expect, it } from 'vitest'

import { taskMentionProvider } from '#lib/inline-reference/providers/task-mention'

// These mirror api/src/services/task-links.test.ts's extractMentionedNumbers
// cases exactly: this pattern must match the server's boundary rules, or a
// mention would render as a chip without being linked (or vice versa).
describe('taskMentionProvider.findMatches', () => {
  function numbers(text: string): number[] {
    return taskMentionProvider.findMatches(text).map((m) => m.data.number)
  }

  it('finds a single mention', () => {
    expect(numbers('see tq-123 for context')).toEqual([123])
  })

  it('finds multiple distinct mentions', () => {
    expect(numbers('blocked by tq-1 and tq-2')).toEqual([1, 2])
  })

  it('does not dedupe repeated mentions (each occurrence gets its own chip)', () => {
    expect(numbers('tq-5 again, see tq-5')).toEqual([5, 5])
  })

  it('returns no matches when there are none', () => {
    expect(taskMentionProvider.findMatches('no references here')).toEqual([])
  })

  it('finds a mention at the start of the text', () => {
    expect(numbers('tq-42 is done')).toEqual([42])
  })

  it('finds a mention wrapped in punctuation', () => {
    expect(numbers('(tq-7)')).toEqual([7])
  })

  it.each([
    ['see tq-123.', [123]],
    ['TQ-123', [123]],
    ['タスクtq-123を', [123]],
    ['https://example.com and tq-8', [8]],
    ['https://example.comとtq-8', [8]],
    ['tq-999999999', [999999999]],
  ])('finds the mentions in %j', (text, expected) => {
    expect(numbers(text)).toEqual(expected)
  })

  it.each([
    'feature/tq-123',
    'https://example.com/tq-123',
    'https://example.com/search?q=tq-123',
    'https://example.com/page#tq-123',
    'tq-123-fix-foo',
    'my-tq-123',
    'footq-123',
    'tq-123abc',
    'tq-infra',
    'tq-1234567890',
    'tq-20300102030405',
    '#123',
    '(#7)',
    '#42 is done',
  ])('finds nothing in %j', (text) => {
    expect(numbers(text)).toEqual([])
  })

  it('reports the raw text and start/end offsets of the match', () => {
    expect(taskMentionProvider.findMatches('see tq-123 and tq-45')).toEqual([
      { start: 4, end: 10, raw: 'tq-123', data: { number: 123 } },
      { start: 15, end: 20, raw: 'tq-45', data: { number: 45 } },
    ])
  })
})
