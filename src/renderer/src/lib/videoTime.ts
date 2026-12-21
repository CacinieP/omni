/**
 * Video timestamp formatting and parsing helpers (#74).
 * Handles MediaRecorder WebM files with Infinity/NaN duration and long videos
 * (>= 60m / >= 100m).
 */

export const VIDEO_TIMESTAMP_RE = /\[(?:(\d+):)?(\d{1,3}):(\d{2})\]/g

export function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--'
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

export function parseVideoTimestampMatch(match: RegExpExecArray | RegExpMatchArray): number {
  const h = match[1] ? parseInt(match[1], 10) : 0
  const m = parseInt(match[2], 10)
  const s = parseInt(match[3], 10)
  return h * 3600 + m * 60 + s
}

/**
 * Only treat standalone timestamp tokens or snapshot labels as clickable jump
 * targets so clicking ordinary prose or editor whitespace never hijacks playback.
 */
export function parseStandaloneTimestamp(text: string): number | null {
  const trimmed = text.trim()
  const exact = /^(?:SNAPSHOT\s+)?\[(?:(\d+):)?(\d{1,3}):(\d{2})\]$/i.exec(trimmed)
  if (!exact) return null
  return parseVideoTimestampMatch(exact)
}
