import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { VaultFiles } from './vaultFiles'

describe('vault file changes', () => {
  let root: string
  let vault: VaultFiles
  const noop = (): void => {}
  beforeEach(async () => {
    root = await fs.mkdtemp(join(tmpdir(), 'omni-files-'))
    await fs.mkdir(join(root, 'Notes'))
    await fs.writeFile(join(root, 'Notes/A.md'), 'first')
    await fs.writeFile(join(root, 'Notes/B.md'), 'second')
    vault = new VaultFiles(root)
  })
  afterEach(async () => fs.rm(root, { recursive: true, force: true }))

  it('rejects renaming onto another note and preserves both contents and tags', async () => {
    await vault.addTag('Notes/A.md', 'one')
    await expect(vault.changeFile('Notes/A.md', 'Notes/B.md', noop)).rejects.toThrow(
      'already exists'
    )
    expect(await fs.readFile(join(root, 'Notes/A.md'), 'utf8')).toBe('first')
    expect(await fs.readFile(join(root, 'Notes/B.md'), 'utf8')).toBe('second')
    expect(await vault.getTags()).toEqual({ 'Notes/A.md': ['one'] })
  })

  it('preserves simultaneous tag additions and their new path after a restart', async () => {
    await Promise.all([
      vault.addTag('Notes/A.md', 'one'),
      vault.addTag('Notes/B.md', 'two'),
      vault.addTag('Notes/A.md', 'three')
    ])
    await vault.changeFile('Notes/A.md', 'Notes/New.md', noop)
    expect(await fs.readFile(join(root, 'Notes/New.md'), 'utf8')).toBe('first')
    expect(await new VaultFiles(root).getTags()).toEqual({
      'Notes/New.md': ['one', 'three'],
      'Notes/B.md': ['two']
    })
    await vault.changeFile('Notes/New.md', undefined, noop)
    expect(await new VaultFiles(root).getTags()).toEqual({ 'Notes/B.md': ['two'] })
  })

  it('finishes a save that races a rename and refuses subsequent stale writes', async () => {
    const save = vault.saveNote('Notes/A.md', 'latest draft', false)
    const rename = vault.changeFile('Notes/A.md', 'Notes/New.md', noop)
    await Promise.all([save, rename])
    await expect(vault.saveNote('Notes/A.md', 'late edit', false)).rejects.toMatchObject({
      code: 'ENOENT'
    })
    expect(await fs.readFile(join(root, 'Notes/New.md'), 'utf8')).toBe('latest draft')
    expect(await fs.readdir(join(root, 'Notes'))).not.toContain('A.md')
  })

  it('keeps files discoverable and preserves an unreadable legacy index', async () => {
    const index = join(root, 'Tags.json')
    await fs.writeFile(index, '{"truncated"')
    expect(await vault.getTags()).toEqual({})
    await expect(vault.addTag('Notes/A.md', 'new')).rejects.toThrow('Tags.json')
    expect(await fs.readFile(index, 'utf8')).toBe('{"truncated"')
  })

  it('can change only the spelling of a filename', async () => {
    await vault.changeFile('Notes/A.md', 'Notes/a.md', noop)
    expect(await fs.readdir(join(root, 'Notes'))).toContain('a.md')
    expect(await fs.readdir(join(root, 'Notes'))).not.toContain('A.md')
  })
})
