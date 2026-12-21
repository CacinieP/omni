import { describe, it, expect } from 'vitest'
import {
  htmlToMarkdown,
  markdownToHtml,
  markdownToHtmlSync,
  looksLikeHtml,
  looksLikeMarkdown,
  noteToEditorHtml,
  sanitizeHtml
} from './markdown'

describe('markdown round-trip', () => {
  it('preserves headings, bold and lists', async () => {
    const md = '# Title\n\nSome **bold** text\n\n- item a\n- item b\n'
    const html = await markdownToHtml(md)
    expect(html).toContain('<h1>')
    expect(html).toContain('<strong>bold</strong>')
    const back = htmlToMarkdown(html)
    expect(back).toContain('# Title')
    expect(back).toContain('**bold**')
    expect(back).toMatch(/-\s+item a/)
    expect(back).toMatch(/-\s+item b/)
  })

  it('preserves fenced code blocks', async () => {
    const md = '```js\nconst x = 1\n```\n'
    const back = htmlToMarkdown(await markdownToHtml(md))
    expect(back).toContain('```')
    expect(back).toContain('const x = 1')
  })

  it('keeps atom:// image sources (video snapshots / VLM analyses)', async () => {
    const md = '![Snapshot](atom://Assets/My.Video/Snap-1.png)'
    const html = await markdownToHtml(md)
    expect(html).toContain('src="atom://Assets/My.Video/Snap-1.png"')
    const back = htmlToMarkdown(html)
    expect(back).toContain('![Snapshot](atom://Assets/My.Video/Snap-1.png)')
  })

  it('round-trips an <img> inserted by the video editor', () => {
    const html = '<img src="atom://Assets/v/Snap-2.png" alt="Snapshot">'
    expect(htmlToMarkdown(html)).toContain('![Snapshot](atom://Assets/v/Snap-2.png)')
  })

  it('preserves blockquotes (transcripts / OCR blocks)', async () => {
    const md = '> **OCR EXTRACTION**\n>\n> line one\n'
    const back = htmlToMarkdown(await markdownToHtml(md))
    expect(back).toContain('> ')
    expect(back).toContain('line one')
  })

  it('sync variant matches async variant for paste handling', async () => {
    const md = '## Hello\n\n- a\n'
    expect(markdownToHtmlSync(md)).toBe(await markdownToHtml(md))
  })
})

describe('looksLikeHtml (legacy note detection)', () => {
  it('detects TipTap HTML storage', () => {
    expect(looksLikeHtml('<p>hello</p>')).toBe(true)
    expect(looksLikeHtml('<h1>Title</h1><ul><li>x</li></ul>')).toBe(true)
  })

  it('does not flag real markdown, comments, autolinks, or fenced HTML code blocks', () => {
    expect(looksLikeHtml('# Title\n\n- item')).toBe(false)
    expect(looksLikeHtml('plain text')).toBe(false)
    expect(looksLikeHtml('<!-- draft note -->\n# Title\n\n**bold**')).toBe(false)
    expect(looksLikeHtml('<https://example.com>\n\n# Title')).toBe(false)
    expect(looksLikeHtml('# Title\n\n```html\n<div>hello</div>\n```\n')).toBe(false)
    expect(looksLikeHtml('<div align="center">intro</div>\n\n# Heading')).toBe(false)
  })
})

describe('sanitizeHtml', () => {
  it('strips scripts, iframes, inline event handlers, and javascript: links', () => {
    const dirty =
      '<p>ok</p><script>alert(1)</script><iframe src="atom://x"></iframe><img src="x" onerror="alert(2)"><a href="javascript:alert(3)">bad</a><img src="atom://Assets/a.png">'
    const clean = sanitizeHtml(dirty)
    expect(clean).toContain('<p>ok</p>')
    expect(clean).toContain('atom://Assets/a.png')
    expect(clean).not.toMatch(/<script/i)
    expect(clean).not.toMatch(/<iframe/i)
    expect(clean).not.toMatch(/onerror/i)
    expect(clean).not.toMatch(/javascript:/i)
  })
})

describe('looksLikeMarkdown (paste heuristic)', () => {
  it('accepts markdown constructs', () => {
    expect(looksLikeMarkdown('# Heading')).toBe(true)
    expect(looksLikeMarkdown('- [x] task')).toBe(true)
    expect(looksLikeMarkdown('```js\ncode\n```')).toBe(true)
    expect(looksLikeMarkdown('> quote')).toBe(true)
    expect(looksLikeMarkdown('1. first')).toBe(true)
  })
  it('rejects plain prose', () => {
    expect(looksLikeMarkdown('just a sentence')).toBe(false)
    expect(looksLikeMarkdown('hello world\nanother line')).toBe(false)
  })
})

describe('noteToEditorHtml', () => {
  it('passes legacy HTML through sanitized', async () => {
    const html = '<p>legacy</p>'
    expect(await noteToEditorHtml(html)).toBe(html)
  })
  it('converts markdown notes (including fenced HTML blocks) to HTML', async () => {
    expect(await noteToEditorHtml('# Hi')).toContain('<h1>')
    const withHtmlBlock = await noteToEditorHtml('# Guide\n\n```html\n<div>hi</div>\n```\n')
    expect(withHtmlBlock).toContain('<h1>Guide</h1>')
    expect(withHtmlBlock).toContain('<pre><code')
  })
})
