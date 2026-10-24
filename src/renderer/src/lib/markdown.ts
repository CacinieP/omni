import TurndownService from 'turndown'
import { marked } from 'marked'

// Single shared instances: the Mind-Nexus view used to construct a fresh
// TurndownService on every render.
const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  hr: '---',
  bulletListMarker: '-'
})

export function htmlToMarkdown(html: string): string {
  return turndown.turndown(html)
}

export async function markdownToHtml(markdown: string): Promise<string> {
  return (await marked.parse(markdown)) as string
}

// Notes authored before markdown-native storage keep TipTap HTML on disk.
// Detect them so opening doesn't flatten real Markdown, and let the next
// save convert them naturally.
export function looksLikeHtml(content: string): boolean {
  const trimmed = content.trimStart()
  if (trimmed.startsWith('<')) return true
  return /<\/(p|h[1-6]|div|ul|ol|blockquote|pre)>/i.test(content)
}

export async function noteToEditorHtml(content: string): Promise<string> {
  if (looksLikeHtml(content)) return content
  return markdownToHtml(content)
}
