import { describe, expect, it } from 'vitest'
import {
  VIDEO_TIMESTAMP_RE,
  formatVideoTime,
  parseStandaloneTimestamp,
  parseVideoTimestampMatch
} from './videoTime'

describe('videoTime helpers', () => {
  it('handles Infinity, NaN, and negative durations cleanly (Lens WebM files)', () => {
    expect(formatVideoTime(Infinity)).toBe('--:--')
    expect(formatVideoTime(NaN)).toBe('--:--')
    expect(formatVideoTime(-5)).toBe('--:--')
  })

  it('formats short and multi-hour videos and matches both HH:MM:SS and >=100m timestamps', () => {
    expect(formatVideoTime(65)).toBe('01:05')
    expect(formatVideoTime(6005)).toBe('1:40:05')
    const samples = ['[01:05]', '[1:40:05]', '[100:05]']
    const parsed = samples.map((s) => {
      VIDEO_TIMESTAMP_RE.lastIndex = 0
      const m = VIDEO_TIMESTAMP_RE.exec(s)
      return m ? parseVideoTimestampMatch(m) : -1
    })
    expect(parsed).toEqual([65, 6005, 6005])
  })

  it('matches only standalone timestamp badges and rejects normal prose paragraphs', () => {
    expect(parseStandaloneTimestamp('[02:15]')).toBe(135)
    expect(parseStandaloneTimestamp('SNAPSHOT [1:02:15]')).toBe(3735)
    expect(parseStandaloneTimestamp('Discussed key concept at [02:15] in lecture')).toBeNull()
  })
})
