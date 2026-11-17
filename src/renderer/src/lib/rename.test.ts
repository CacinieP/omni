import { describe, it, expect } from 'vitest'
import { buildRenamePath, nameWithoutExtension } from './rename'

describe('nameWithoutExtension', () => {
  it('strips only the last extension (dots in the stem survive)', () => {
    expect(nameWithoutExtension('My.Notes.md')).toBe('My.Notes')
    expect(nameWithoutExtension('archive.tar.gz')).toBe('archive.tar')
  })
  it('leaves extension-less names alone', () => {
    expect(nameWithoutExtension('README')).toBe('README')
  })
})

describe('buildRenamePath', () => {
  it('keeps the directory and the extension', () => {
    expect(buildRenamePath('Notes/My.Notes.md', 'My.Notes v2')).toBe('Notes/My.Notes v2.md')
  })
  it('does not double the extension when the user typed it', () => {
    expect(buildRenamePath('Notes/a.md', 'b.md')).toBe('Notes/b.md')
    expect(buildRenamePath('Notes/a.md', 'b.MD')).toBe('Notes/b.MD')
  })
  it('works without a directory', () => {
    expect(buildRenamePath('a.md', 'b')).toBe('b.md')
  })
  it('works without an extension', () => {
    expect(buildRenamePath('Notes/noext', 'new')).toBe('Notes/new')
  })
  it('neutralizes path separators so a rename cannot escape the folder', () => {
    const out = buildRenamePath('Notes/a.md', '../evil')
    expect(out.startsWith('Notes/')).toBe(true)
    expect(out.slice('Notes/'.length)).not.toContain('/')
    expect(out.slice('Notes/'.length)).not.toContain('\\')
    expect(buildRenamePath('Notes/a.md', 'sub/dir')).toBe('Notes/sub-dir.md')
  })
  it('trims whitespace', () => {
    expect(buildRenamePath('Notes/a.md', '  b  ')).toBe('Notes/b.md')
  })
})
