import { describe, expect, it } from 'vitest'
import { addChildHeading, parseMarkdownToMap, renameHeading } from './markdown-map'

describe('markdown-map heading operations', () => {
  it('does not split fenced code blocks containing # comments when adding a child', () => {
    const md = [
      '# Section A',
      '',
      '```python',
      '# python comment that looks like H1',
      'print("hi")',
      '```',
      '',
      '# Section B'
    ].join('\n')

    const updated = addChildHeading(md, 'heading-0', 'Sub A')
    expect(updated).not.toBeNull()
    expect(updated).toContain('```python\n# python comment that looks like H1\nprint("hi")\n```')
    expect(updated!.indexOf('## Sub A')).toBeGreaterThan(updated!.indexOf('print("hi")\n```'))
    expect(updated!.indexOf('## Sub A')).toBeLessThan(updated!.indexOf('# Section B'))
  })

  it('clamps child heading level to H6 instead of generating 7 hashes', () => {
    const md = '###### Deepest\n\nBody'
    const updated = addChildHeading(md, 'heading-0', 'Leaf')
    expect(updated).toContain('###### Leaf')
    expect(updated).not.toContain('#######')
  })

  it('ignores code fence comments when parsing map nodes', () => {
    const md = '# Top\n```bash\n# comment\n```\n## Child'
    const { nodes } = parseMarkdownToMap(md)
    expect(nodes.map((n) => n.data.label)).toEqual(['Note', 'Top', 'Child'])
  })

  it('sanitizes newlines and rejects empty labels in renameHeading', () => {
    expect(renameHeading('# Old', 'heading-0', '   ')).toBeNull()
    expect(renameHeading('# Old', 'heading-0', 'Line1\nLine2')).toBe('# Line1 Line2')
  })
})
