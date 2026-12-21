import { describe, expect, it } from 'vitest'
import {
  escapeMarkdownCell,
  formatLocalDate,
  formatLocalTime,
  isSummaryDue,
  splitMarkdownTableRow,
  unescapeMarkdownCell
} from './pomodoro'

describe('pomodoro helpers', () => {
  it('formats local date and 24h time consistently without UTC drift or locale separators', () => {
    const earlyMorning = new Date(2026, 11, 21, 0, 5)
    expect(formatLocalDate(earlyMorning)).toBe('2026-12-21')
    expect(formatLocalTime(earlyMorning)).toBe('00:05')
  })

  it('triggers daily/weekly summaries on or after target time once per local day', () => {
    const before = new Date(2026, 11, 20, 21, 59) // Sunday
    const exact = new Date(2026, 11, 20, 22, 0)
    const afterJitter = new Date(2026, 11, 20, 22, 3)
    expect(isSummaryDue(before, '22:00', '')).toBe(false)
    expect(isSummaryDue(exact, '22:00', '')).toBe(true)
    expect(isSummaryDue(afterJitter, '22:00', '')).toBe(true)
    expect(isSummaryDue(afterJitter, '22:00', '2026-12-20')).toBe(false)
    expect(isSummaryDue(afterJitter, '20:00', '', 0)).toBe(true) // Sunday
    expect(isSummaryDue(afterJitter, '20:00', '', 1)).toBe(false) // Monday
  })

  it('round-trips Markdown table cells containing pipes and newlines', () => {
    const task = 'Read A | B'
    const review = 'Line 1\nLine 2 | Done'
    const row = `| 09:00 | 09:25 | ${escapeMarkdownCell(task)} | tag1 | 25m | ${escapeMarkdownCell(review)} |`
    expect(row).not.toContain('\n')
    const parts = splitMarkdownTableRow(row)
    expect(parts.length).toBe(8)
    expect(unescapeMarkdownCell(parts[3])).toBe(task)
    expect(parts[5]).toBe('25m')
    expect(unescapeMarkdownCell(parts[6])).toBe(review)
  })
})
