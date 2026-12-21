import TurndownService from 'turndown'
import { marked } from 'marked'
import { DOMParser as ProseMirrorDOMParser } from '@tiptap/pm/model'

// Single shared instances: the Mind-Nexus view used to construct a fresh
// TurndownService on every render.
const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  hr: '---',
  bulletListMarker: '-'
})

const FORBIDDEN_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'form',
  'meta',
  'base',
  'link',
  'svg',
  'math',
  'template'
])

function isSafeUrl(raw: string): boolean {
  const value = raw.trim()
  if (
    !value ||
    value.startsWith('#') ||
    value.startsWith('/') ||
    value.startsWith('./') ||
    value.startsWith('../')
  ) {
    return true
  }
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(value)
  if (!schemeMatch) return true
  const scheme = schemeMatch[1].toLowerCase()
  return scheme === 'http' || scheme === 'https' || scheme === 'mailto' || scheme === 'atom'
}

/**
 * Sanitize untrusted HTML before feeding it into TipTap/ProseMirror (#71).
 * Uses a detached DOMParser document when available (never mutates or fetches
 * resources in the live document).
 */
export function sanitizeHtml(html: string): string {
  if (!html) return ''
  if (typeof globalThis.DOMParser === 'function') {
    const doc = new globalThis.DOMParser().parseFromString(html, 'text/html')
    const walk = (root: Element): void => {
      for (const child of Array.from(root.children)) {
        const tag = child.tagName.toLowerCase()
        if (FORBIDDEN_TAGS.has(tag)) {
          child.remove()
          continue
        }
        for (const attr of Array.from(child.attributes)) {
          const name = attr.name.toLowerCase()
          if (name.startsWith('on') || name === 'srcdoc' || name === 'style') {
            child.removeAttribute(attr.name)
            continue
          }
          if ((name === 'href' || name === 'src') && !isSafeUrl(attr.value)) {
            child.removeAttribute(attr.name)
          }
        }
        walk(child)
      }
    }
    walk(doc.body)
    return doc.body.innerHTML
  }
  // Fallback for Node test environments without DOMParser
  return html
    .replace(/<(script|style|iframe|object|embed|svg|math|form)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|meta|base|link)\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data|file):[^"']*\2/gi, '')
}

export function htmlToMarkdown(html: string): string {
  return turndown.turndown(html)
}

export async function markdownToHtml(markdown: string): Promise<string> {
  return sanitizeHtml((await marked.parse(markdown)) as string)
}

// Synchronous variant for paste handling: no promise in the paste path means
// a conversion failure can never be swallowed as an unhandled rejection.
export function markdownToHtmlSync(markdown: string): string {
  return sanitizeHtml(marked.parse(markdown) as string)
}

const HTML_BLOCK_START = /^<(?:p|h[1-6]|div|ul|ol|li|blockquote|pre|hr|img|table)\b[^>]*>/i
const HTML_BLOCK_END = /<\/(?:p|h[1-6]|div|ul|ol|blockquote|pre|table)>\s*$/i
const HTML_VOID_ONLY = /^<(?:hr|img)\b[^>]*\/?>$/i

// Notes authored before markdown-native storage keep TipTap HTML on disk.
// Detect them strictly so real Markdown containing comments (<!-- ... -->),
// autolinks (<https://...>), or fenced ```html code blocks is never flattened.
export function looksLikeHtml(content: string): boolean {
  const trimmed = content.trim()
  if (!trimmed) return false
  if (/^<!--/.test(trimmed) || /^<[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) return false
  // Strip fenced code blocks before testing for HTML structure.
  const withoutFences = trimmed
    .replace(/(^|\r?\n)[ \t]*(```+|~~~+)[^\n]*\r?\n[\s\S]*?\r?\n[ \t]*\2[ \t]*(?=\r?\n|$)/g, '')
    .trim()
  if (!withoutFences) return false
  if (!HTML_BLOCK_START.test(withoutFences)) return false
  if (!HTML_BLOCK_END.test(withoutFences) && !HTML_VOID_ONLY.test(withoutFences)) return false
  // Markdown block headings outside HTML indicate a Markdown document with embedded HTML.
  if (/(?:^|\n)[ \t]*#{1,6}[ \t]+\S/.test(withoutFences)) return false
  return true
}

export async function noteToEditorHtml(content: string): Promise<string> {
  if (looksLikeHtml(content)) return sanitizeHtml(content)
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
// instead of literal "# ..." text. Uses a detached DOMParser document so
// unsanitized HTML can never touch or fetch inside the active document (#71).
export function markdownPasteHandler() {
  return {
    handlePaste: (view: any, event: ClipboardEvent): boolean => {
      const text = event.clipboardData?.getData('text/plain') ?? ''
      if (!text || !looksLikeMarkdown(text)) return false
      event.preventDefault()
      try {
        if (view.destroyed) return false
        const html = markdownToHtmlSync(text)
        const parsed = new window.DOMParser().parseFromString(html, 'text/html')
        const slice = ProseMirrorDOMParser.fromSchema(view.state.schema).parse(parsed.body)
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
