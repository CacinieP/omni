// These constructs have no faithful editable representation in the installed
// TipTap schema. A source document bypasses HTML conversion entirely.
export function needsMarkdownSource(markdown: string): boolean {
  const text = markdown.replace(/^\uFEFF/, '')
  return (
    /^---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.test(text) ||
    /^\s*(?:[-+*]|\d+[.)])[ \t]+\[[ xX]\](?:\s|$)/m.test(text) ||
    /^ *(?=[^\n\r]*\|)\|? *:?-+:? *(?:\| *:?-+:? *)*\|? *\r?$/m.test(text) ||
    /\$\$|\\\[|\\\(|(?:^|[^\\\w])\$(?=[^\s$])[^$\r\n]+?\$/.test(text) ||
    /^\s{0,3}\[[^\]]+\]:/m.test(text)
  )
}

export function textareaText(source: string): string {
  return source.replace(/\r\n?/g, '\n')
}

// Browsers normalize textarea values to LF. Keep the untouched prefix and
// suffix in their original form, including mixed line endings.
export function applySourceEdit(previous: string, next: string): string {
  if (!previous.includes('\r')) return next
  const normalized = textareaText(previous)
  let start = 0
  while (start < normalized.length && start < next.length && normalized[start] === next[start])
    start++
  let end = normalized.length
  let nextEnd = next.length
  while (end > start && nextEnd > start && normalized[end - 1] === next[nextEnd - 1]) {
    end--
    nextEnd--
  }
  function offset(index: number): number {
    let original = 0
    for (let i = 0; i < index; i++) original += previous.startsWith('\r\n', original) ? 2 : 1
    return original
  }
  const eol = previous.match(/\r\n|\r|\n/)?.[0] ?? '\n'
  const inserted = next.slice(start, nextEnd).replace(/\n/g, eol)
  return previous.slice(0, offset(start)) + inserted + previous.slice(offset(end))
}
