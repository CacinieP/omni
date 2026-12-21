/**
 * Local-timezone Pomodoro formatting, summary scheduling, and Markdown table
 * escaping helpers shared between main and renderer (#73).
 */

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function formatLocalTime(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

/**
 * Determine whether a daily (targetDay === undefined) or weekly summary
 * notification should fire at `now`. Uses `>=` instead of exact `===` so timer
 * jitter or brief system sleep across a minute boundary never drops a reminder,
 * while `lastSentDate !== today` prevents duplicate firing on the same day.
 */
export function isSummaryDue(
  now: Date,
  targetTime: string,
  lastSentDate: string,
  targetDay?: number
): boolean {
  if (!/^\d{2}:\d{2}$/.test(targetTime)) return false
  if (targetDay !== undefined && now.getDay() !== targetDay) return false
  const today = formatLocalDate(now)
  if (lastSentDate === today) return false
  return formatLocalTime(now) >= targetTime
}

export function escapeMarkdownCell(value: string): string {
  return value.replace(/\r?\n/g, '<br>').replace(/\|/g, '\\|').trim()
}

export function unescapeMarkdownCell(value: string): string {
  return value
    .replace(/\\\|/g, '|')
    .replace(/<br\s*\/?>/gi, '\n')
    .trim()
}

export function splitMarkdownTableRow(line: string): string[] {
  const cells: string[] = []
  let current = ''
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\' && line[i + 1] === '|') {
      current += '\\|'
      i++
      continue
    }
    if (line[i] === '|') {
      cells.push(current.trim())
      current = ''
      continue
    }
    current += line[i]
  }
  cells.push(current.trim())
  return cells
}
