import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { assertVideoRenameAllowed, cleanupVideoNotes, videoNoteContext } from './videoNotes'
import { readNoteFile, saveNoteFile } from './noteFiles'

let root: string
async function file(path: string, text = '') {
  const target = join(root, path)
  await mkdir(join(target, '..'), { recursive: true })
  await writeFile(target, text)
}
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'omni-videos-'))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('video note associations', () => {
  it('keeps videos distinct by full filename and source directory', async () => {
    const paths = ['Library/Lecture.mp4', 'Library/Lecture.mov', 'Inbox/Lecture.mp4']
    await Promise.all(paths.map((path) => file(path)))
    const contexts = await Promise.all(paths.map((path) => videoNoteContext(root, path)))
    expect(new Set(contexts.map((c) => c.notePath)).size).toBe(3)
    expect(new Set(contexts.map((c) => c.assetFolder)).size).toBe(3)
  })

  it('saves a new video note for the first time and reopens it from its own directory', async () => {
    const path = 'Inbox/课程 #1.WEBM'
    await file(path)
    const first = await videoNoteContext(root, path)
    const target = join(root, first.notePath)
    expect(await readNoteFile(target, true)).toBeNull()
    await saveNoteFile(target, '我的笔记', true)
    const reopened = await videoNoteContext(root, path)
    expect(await readNoteFile(join(root, reopened.notePath))).toBe('我的笔记')
  })

  it('copies an unambiguous earlier note once, preserving the original and subsequent edits', async () => {
    await file('Inbox/Topic #1.mp4')
    await file('Inbox/Topic #1.md', 'original')
    await file('Assets/Topic #1/Snap-1.png')
    const [first, second] = await Promise.all(
      Array.from({ length: 2 }, () => videoNoteContext(root, 'Inbox/Topic #1.mp4'))
    )
    expect(second).toEqual(first)
    expect(first.legacyAssetFolder).toBe('Assets/Topic #1')
    expect(await readFile(join(root, first.notePath), 'utf8')).toBe('original')
    await file(first.notePath, 'edited')
    await videoNoteContext(root, 'Inbox/Topic #1.mp4')
    expect(await readFile(join(root, first.notePath), 'utf8')).toBe('edited')
    expect(await readFile(join(root, 'Inbox/Topic #1.md'), 'utf8')).toBe('original')
  })

  it('exposes ambiguous earlier files separately without attaching them to either video', async () => {
    await Promise.all(
      ['Library/same.mov', 'Library/same.MP4', 'Assets/same/Snap-2.png'].map((path) => file(path))
    )
    await file('Library/same.md', 'unattributed')
    for (const path of ['Library/same.mov', 'Library/same.MP4']) {
      const ctx = await videoNoteContext(root, path)
      expect(ctx.ambiguousNotePath).toBe('Library/same.md')
      expect(ctx.ambiguousAssetFolder).toBe('Assets/same')
      expect(ctx.legacyAssetFolder).toBeUndefined()
      await expect(readFile(join(root, ctx.notePath))).rejects.toMatchObject({ code: 'ENOENT' })
    }
    expect(await readFile(join(root, 'Library/same.md'), 'utf8')).toBe('unattributed')
  })

  it('disambiguates notes locally and snapshots across Library and Inbox', async () => {
    await Promise.all(
      ['Library/same.mov', 'Inbox/same.mov', 'Inbox/same.md', 'Assets/same/Snap-1.png'].map(
        (path) => file(path)
      )
    )
    const ctx = await videoNoteContext(root, 'Inbox/same.mov')
    expect(ctx.ambiguousNotePath).toBeUndefined()
    expect(ctx.ambiguousAssetFolder).toBe('Assets/same')
    expect(await readFile(join(root, ctx.notePath), 'utf8')).toBe('')
  })

  it('blocks renaming when either end already has notes or snapshots', async () => {
    await file('Library/a.mp4')
    await expect(
      assertVideoRenameAllowed(root, 'Library/a.mp4', 'Library/b.mp4')
    ).resolves.toBeUndefined()
    await file('Assets/b/Snap.png')
    await expect(assertVideoRenameAllowed(root, 'Library/a.mp4', 'Library/b.mp4')).rejects.toThrow(
      'Assets/b'
    )
    const ctx = await videoNoteContext(root, 'Library/a.mp4')
    await file(ctx.notePath, 'new note')
    await expect(assertVideoRenameAllowed(root, 'Library/a.mp4', 'Library/c.mp4')).rejects.toThrow(
      ctx.notePath
    )
  })

  it('cleans up dedicated VideoNotes directory when a video is deleted while leaving legacy files intact', async () => {
    await file('Library/clip.mp4')
    await file('Assets/clip/legacy.png', 'old')
    const ctx = await videoNoteContext(root, 'Library/clip.mp4')
    await file(ctx.notePath, 'private notes')
    await file(`${ctx.assetFolder}/Snap-1.png`, 'snap')
    await cleanupVideoNotes(root, 'Library/clip.mp4')
    await expect(readFile(join(root, ctx.notePath))).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readFile(join(root, 'Assets/clip/legacy.png'), 'utf8')).toBe('old')
  })
})
