import TurndownService from 'turndown'
import { marked } from 'marked'
import { DOMParser } from '@tiptap/pm/model'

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

// Synchronous variant for paste handling: no promise in the paste path means
// a conversion failure can never be swallowed as an unhandled rejection.
export function markdownToHtmlSync(markdown: string): string {
  return marked.parse(markdown) as string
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

// Heuristic from LiFEBOOK's editorSerialization (with its two fixed bugs:
// `$$` display-math must be escaped so empty lines don't match, and task
// lists `- [x]` are covered). Does pasted plain text look like Markdown
// worth converting instead of inserting literally?
export function looksLikeMarkdown(text: string): boolean {
  return /^#{1,3}\s|^-{3,}$|^\*{3,}$|^```|^\$\$|^>\s|^\*\s|^\d+\.\s|^- \[[x ]\]|^\[[x ]\]/m.test(
    text
  )
}

// TipTap editorProps.handlePaste: pasted Markdown becomes rich content
// instead of literal "# ..." text. Spread into useEditor's editorProps.
export function markdownPasteHandler() {
  return {
    handlePaste: (view: any, event: ClipboardEvent): boolean => {
      const text = event.clipboardData?.getData('text/plain') ?? ''
      if (!text || !looksLikeMarkdown(text)) return false
      event.preventDefault()
      try {
        if (view.destroyed) return false
        const holder = document.createElement('div')
        holder.innerHTML = markdownToHtmlSync(text)
        const slice = DOMParser.fromSchema(view.state.schema).parse(holder)
        view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView())
        return true
      } catch {
        // Conversion failed - fall back to the literal paste instead of
        // silently swallowing the clipboard content.
        return false
      }
    }
  }
}
