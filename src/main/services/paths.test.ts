import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, realpathSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { validatePath, isInsideRoot, assertNotInternalVaultFile } from './paths'

// Regression coverage for IPC path-traversal / symlink-escape defenses (#1, #70).
let root: string
let outside: string

beforeAll(() => {
  // macOS tmpdir is a symlink (/var → /private/var); validatePath resolves
  // realpaths, so compare against the resolved root.
  root = realpathSync(mkdtempSync(join(tmpdir(), 'omni-vault-')))
  outside = realpathSync(mkdtempSync(join(tmpdir(), 'omni-outside-')))
  mkdirSync(join(root, 'Notes'), { recursive: true })
  writeFileSync(join(root, 'Notes', 'a.md'), '# a')
  writeFileSync(join(outside, 'secret.txt'), 'secret')
  // Existing symlink escapes
  symlinkSync(join(outside, 'secret.txt'), join(root, 'Notes', 'escape.md'))
  symlinkSync(outside, join(root, 'LinkedDir'))
  // Dangling symlink escapes (targets do not exist yet)
  symlinkSync(join(outside, 'not-yet-created.md'), join(root, 'Notes', 'dangling.md'))
  symlinkSync(join(outside, 'missing-dir'), join(root, 'DanglingDir'))
  symlinkSync('../../outside-relative.txt', join(root, 'Notes', 'rel-dangling.md'))
  // Symlink loop
  symlinkSync(join(root, 'Notes', 'loop-b'), join(root, 'Notes', 'loop-a'))
  symlinkSync(join(root, 'Notes', 'loop-a'), join(root, 'Notes', 'loop-b'))
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
  rmSync(outside, { recursive: true, force: true })
})

describe('validatePath', () => {
  it('allows normal relative paths inside the vault', () => {
    expect(validatePath(root, 'Notes/a.md')).toBe(join(root, 'Notes', 'a.md'))
  })

  it('allows valid vault filenames starting with ".."', () => {
    expect(validatePath(root, '..draft.md')).toBe(join(root, '..draft.md'))
    expect(validatePath(root, 'Notes/..notes.md')).toBe(join(root, 'Notes', '..notes.md'))
  })

  it('allows not-yet-existing files (deepest existing ancestor is checked)', () => {
    expect(validatePath(root, 'Notes/new/deep/file.md')).toBe(
      join(root, 'Notes', 'new', 'deep', 'file.md')
    )
  })

  it('rejects ../ traversal', () => {
    expect(() => validatePath(root, '../outside.txt')).toThrow(/traversal/)
    expect(() => validatePath(root, 'Notes/../../outside.txt')).toThrow(/traversal/)
  })

  it('re-roots absolute paths under the vault (path.join semantics)', () => {
    const out = validatePath(root, join(outside, 'secret.txt'))
    expect(out.startsWith(root)).toBe(true)
  })

  it('rejects symlinks that escape the vault (file)', () => {
    expect(() => validatePath(root, 'Notes/escape.md')).toThrow(/traversal/)
  })

  it('rejects symlinks that escape the vault (directory)', () => {
    expect(() => validatePath(root, 'LinkedDir/secret.txt')).toThrow(/traversal/)
  })

  it('rejects dangling symlinks pointing outside the vault (file, dir, relative)', () => {
    expect(() => validatePath(root, 'Notes/dangling.md')).toThrow(/traversal/)
    expect(() => validatePath(root, 'DanglingDir/sub/new.md')).toThrow(/traversal/)
    expect(() => validatePath(root, 'Notes/rel-dangling.md')).toThrow(/traversal/)
  })

  it('rejects symlink loops', () => {
    expect(() => validatePath(root, 'Notes/loop-a')).toThrow(/Symlink loop/)
  })
})

describe('isInsideRoot', () => {
  it('accepts descendants including ".." prefixed filenames', () => {
    expect(isInsideRoot(root, join(root, 'Notes', 'a.md'))).toBe(true)
    expect(isInsideRoot(root, root)).toBe(true)
    expect(isInsideRoot(root, join(root, '..draft.md'))).toBe(true)
  })
  it('rejects outsiders and siblings with a shared prefix', () => {
    expect(isInsideRoot(root, outside)).toBe(false)
    expect(isInsideRoot(root, root + '-sibling')).toBe(false)
  })
})

describe('assertNotInternalVaultFile', () => {
  it('blocks direct access to Settings.json and Tags.json at vault root', () => {
    expect(() => assertNotInternalVaultFile(root, join(root, 'Settings.json'))).toThrow(
      /Access Denied/
    )
    expect(() => assertNotInternalVaultFile(root, join(root, 'tags.json'))).toThrow(/Access Denied/)
  })

  it('allows normal vault notes and logs', () => {
    expect(() =>
      assertNotInternalVaultFile(root, join(root, 'Notes', 'Settings.json'))
    ).not.toThrow()
    expect(() => assertNotInternalVaultFile(root, join(root, 'Logs', 'Pomodoro.md'))).not.toThrow()
  })
})
