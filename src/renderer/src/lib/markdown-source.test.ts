import { expect, it } from 'vitest'
import { applySourceEdit, needsMarkdownSource } from './markdown-source'

it.each([
  '| column | other |\n| --- | :---: |\n| a | b |',
  'col1 | col2\n---|---\n1|2',
  '- [x] done',
  '---\r\ntitle: YAML\r\n---\r\nBody',
  '$$\nE=mc^2\n$$',
  'The variable $x_i$',
  'An aside[^1]\n\n[^1]: note'
])('recognizes Markdown that needs source editing', (text) =>
  expect(needsMarkdownSource(text)).toBe(true)
)

it('keeps a normal heading and list in the rich editor', () => {
  expect(needsMarkdownSource('# Notes\n\n- item\n\n---\n')).toBe(false)
})

it('preserves mixed line endings outside the edited region', () => {
  expect(applySourceEdit('one\r\ntwo\nthree\r\n', 'one\nnew\nline\nthree\n')).toBe(
    'one\r\nnew\r\nline\nthree\r\n'
  )
})
