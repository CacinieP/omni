import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, realpathSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { validatePath, isInsideRoot } from './paths'

// Regression coverage for the P0 IPC path-traversal / symlink-escape fix (#1).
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
  // A symlink inside the vault pointing outside of it.
  symlinkSync(join(outside, 'secret.txt'), join(root, 'Notes', 'escape.md'))
  // A symlinked directory pointing outside.
  symlinkSync(outside, join(root, 'LinkedDir'))
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
  rmSync(outside, { recursive: true, force: true })
})

describe('validatePath', () => {
  it('allows normal relative paths inside the vault', () => {
    expect(validatePath(root, 'Notes/a.md')).toBe(join(root, 'Notes', 'a.md'))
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
    // join(root, '/abs') concatenates instead of escaping, so an absolute
    // input can never reach outside the vault.
    const out = validatePath(root, join(outside, 'secret.txt'))
    expect(out.startsWith(root)).toBe(true)
  })

  it('rejects symlinks that escape the vault (file)', () => {
    expect(() => validatePath(root, 'Notes/escape.md')).toThrow(/traversal/)
  })

  it('rejects symlinks that escape the vault (directory)', () => {
    expect(() => validatePath(root, 'LinkedDir/secret.txt')).toThrow(/traversal/)
  })
})

describe('isInsideRoot', () => {
  it('accepts descendants', () => {
    expect(isInsideRoot(root, join(root, 'Notes', 'a.md'))).toBe(true)
    expect(isInsideRoot(root, root)).toBe(true)
  })
  it('rejects outsiders and siblings with a shared prefix', () => {
    expect(isInsideRoot(root, outside)).toBe(false)
    expect(isInsideRoot(root, root + '-sibling')).toBe(false)
  })
})
