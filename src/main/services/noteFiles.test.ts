import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readNoteFile, saveNoteFile } from './noteFiles'

describe('note files', () => {
  let dir: string
  let note: string
  beforeEach(async () => {
    dir = await fs.mkdtemp(join(tmpdir(), 'omni-editor-'))
    note = join(dir, 'note.md')
  })
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true })
  })

  it('distinguishes missing sidecars, empty notes, and errors opening notes', async () => {
    await expect(readNoteFile(note, true)).resolves.toBeNull()
    await expect(readNoteFile(note)).rejects.toMatchObject({ code: 'ENOENT' })
    await saveNoteFile(note, '', true)
    await expect(readNoteFile(note, true)).resolves.toBe('')
  })

  it('never overwrites an existing note when creating a sidecar', async () => {
    note = join(dir, 'VideoNotes', 'Library', 'recording', 'note.md')
    await saveNoteFile(note, 'Original', true)
    await expect(saveNoteFile(note, 'Video note', true)).rejects.toMatchObject({ code: 'EEXIST' })
    expect(await readNoteFile(note)).toBe('Original')
    expect(await fs.readdir(join(dir, 'VideoNotes', 'Library', 'recording'))).toEqual(['note.md'])
  })

  it('round-trips a shorter Unicode edit and never recreates a moved note', async () => {
    await saveNoteFile(note, 'Original with a longer paragraph', true)
    await saveNoteFile(note, '# 笔记', false)
    const moved = join(dir, 'moved.md')
    await fs.rename(note, moved)
    await expect(saveNoteFile(note, 'stale', false)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readNoteFile(moved)).toBe('# 笔记')
    expect(await fs.readdir(dir)).toEqual(['moved.md'])
  })
})
