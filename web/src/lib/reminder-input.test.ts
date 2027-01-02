import { describe, expect, it } from 'vitest'

import {
  formatAbsoluteReminder,
  formatReminderSummary,
  parseDateInput,
  parseReminderInput,
} from '#lib/reminder-input'

describe('formatAbsoluteReminder', () => {
  const now = new Date(2026, 8, 8, 10, 0)

  it('formats a date of this year without the year', () => {
    expect(formatAbsoluteReminder(new Date(2026, 11, 4, 10, 0), now)).toBe(
      'Dec 4 (Fri) 10:00',
    )
  })

  it('adds the year to a date of another year', () => {
    expect(formatAbsoluteReminder(new Date(2028, 11, 4, 10, 0), now)).toBe(
      'Dec 4, 2028 (Mon) 10:00',
    )
  })
})

describe('parseDateInput', () => {
  const now = new Date(2026, 8, 8, 10, 0)

  it.each([
    ['today', 'Tue Sep 08 2026'],
    // "next" means the week after this one, even before this week's Friday.
    ['next friday', 'Fri Sep 18 2026'],
    ['明日', 'Wed Sep 09 2026'],
    ['今日 9時', 'Tue Sep 08 2026'],
    ['2028-12-04', 'Mon Dec 04 2028'],
    ['あいうえお', undefined],
  ])('reads %s', async (text, expected) => {
    const date = await parseDateInput(text, now)
    expect(date?.toDateString()).toBe(expected)
  })
})

describe('formatReminderSummary', () => {
  const now = new Date(2026, 8, 8, 10, 0)

  it('labels a same-day reminder as "today"', () => {
    expect(formatReminderSummary(new Date(2026, 8, 8, 18, 0), now)).toBe(
      'today 18:00',
    )
  })

  it('labels a next-day reminder as "tomorrow"', () => {
    expect(formatReminderSummary(new Date(2026, 8, 9, 9, 0), now)).toBe(
      'tomorrow 09:00',
    )
  })

  it('falls back to the full absolute format further out', () => {
    expect(formatReminderSummary(new Date(2026, 8, 14, 9, 0), now)).toBe(
      'Sep 14 (Mon) 09:00',
    )
  })
})

describe('parseReminderInput', () => {
  const now = new Date(2026, 8, 8, 10, 0)

  it('returns null for empty input', async () => {
    expect(await parseReminderInput('', now)).toBeNull()
  })

  it('returns null for unrecognized text', async () => {
    expect(await parseReminderInput('あいうえお', now)).toBeNull()
  })

  it('parses "N分後" as a relative duration', async () => {
    expect(await parseReminderInput('30分後', now)).toEqual(
      new Date(2026, 8, 8, 10, 30),
    )
  })

  it('returns null for a relative duration large enough to overflow Date', async () => {
    expect(await parseReminderInput('99999999999時間後', now)).toBeNull()
  })

  it('parses "N時間後" as a relative duration', async () => {
    expect(await parseReminderInput('1時間後', now)).toEqual(
      new Date(2026, 8, 8, 11, 0),
    )
  })

  it('parses a Japanese natural-language date via chrono-node', async () => {
    expect(await parseReminderInput('明日9時', now)).toEqual(
      new Date(2026, 8, 9, 9, 0),
    )
  })

  it('parses an English relative date via chrono-node', async () => {
    expect(await parseReminderInput('in 7 days', now)).toEqual(
      new Date(2026, 8, 15, 10, 0),
    )
  })

  it('parses the short English duration example from the placeholder', async () => {
    expect(await parseReminderInput('in 1h', now)).toEqual(
      new Date(2026, 8, 8, 11, 0),
    )
  })

  it('uses the longer English match for a weekday and time', async () => {
    expect(await parseReminderInput('next monday 09:00', now)).toEqual(
      new Date(2026, 8, 14, 9, 0),
    )
  })

  it('uses the longer Japanese match instead of the English time-only match', async () => {
    expect(await parseReminderInput('今日18:00', now)).toEqual(
      new Date(2026, 8, 8, 18, 0),
    )
  })

  it('uses the longer Japanese weekday match instead of the English time-only match', async () => {
    expect(await parseReminderInput('来週月曜09:00', now)).toEqual(
      new Date(2026, 8, 14, 9, 0),
    )
  })

  it('parses a specific date and time', async () => {
    expect(await parseReminderInput('2026年9月12日 9時', now)).toEqual(
      new Date(2026, 8, 12, 9, 0),
    )
  })

  it('rolls an already-passed time forward to the next occurrence', async () => {
    // `now` is 10:00, so a bare "9時" would be in the past without
    // forwardDate — a reminder must never resolve to a past instant.
    expect(await parseReminderInput('9時', now)).toEqual(
      new Date(2026, 8, 9, 9, 0),
    )
  })
})
