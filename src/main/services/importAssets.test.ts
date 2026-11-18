import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { assetUrl, listAssets } from '../../shared/assets'
import { importAssets } from './importAssets'

describe('import and find workspace assets', () => {
  let temp: string
  let root: string
  beforeEach(async () => {
    temp = await mkdtemp(join(tmpdir(), 'omni-import-'))
    root = join(temp, 'vault')
    await mkdir(root)
  })
  afterEach(() => rm(temp, { recursive: true, force: true }))

  async function source(name: string, data: string, subdir = 'input') {
    const folder = join(temp, subdir)
    await mkdir(folder, { recursive: true })
    const path = join(folder, name)
    await writeFile(path, data)
    return path
  }

  it('routes a mixed selection by type and reports individual failures without losing later files', async () => {
    const note = await source('日记.MD', '# one')
    const pdf = await source('报告.PDF', 'pdf bytes')
    const unsupported = await source('unlisted.zip', 'zip bytes')
    const result = await importAssets(root, 'Library', [note, unsupported, pdf])
    expect(result).toMatchObject({ imported: 2, names: ['日记.MD', '报告.PDF'] })
    expect(result.failures).toHaveLength(1)
    expect(await readdir(join(root, 'Notes'))).toEqual(['日记.MD'])
    expect(await readdir(join(root, 'Library'))).toEqual(['报告.PDF'])
    expect(await readFile(join(root, 'Library', '报告.PDF'), 'utf8')).toBe('pdf bytes')
    expect((await importAssets(root, 'Bookshelf', [note])).imported).toBe(0)
  })

  it('keeps the original and both simultaneous imports of the same name', async () => {
    const first = await source('Meeting.md', 'one', 'A')
    const second = await source('Meeting.md', 'two', 'B')
    await mkdir(join(root, 'Notes'), { recursive: true })
    await writeFile(join(root, 'Notes', 'Meeting.md'), 'original')
    const results = await Promise.all([first, second].map((p) => importAssets(root, 'Notes', [p])))
    expect(results.flatMap((r) => r.names).sort()).toEqual(['Meeting (1).md', 'Meeting (2).md'])
    expect(await readFile(join(root, 'Notes', 'Meeting.md'), 'utf8')).toBe('original')
    const copies = await Promise.all(
      results.map((r) => readFile(join(root, 'Notes', r.names[0]), 'utf8'))
    )
    expect(copies).toEqual(['one', 'two'])
  })

  it('indexes existing misplaced notes, recordings and mixed-case books, ignoring folders and unknown formats', () => {
    const entries = [
      'Library/draft.MD',
      'Inbox/demo.WEBM',
      'Library/数学.EPUB',
      'Notes/folder.md',
      'Library/unlisted.zip'
    ].map((path) => ({ path, name: path.split('/')[1], isDirectory: path.includes('folder') }))
    expect(listAssets(entries).map(({ path, type }) => [path, type])).toEqual([
      ['Library/draft.MD', 'note'],
      ['Inbox/demo.WEBM', 'video'],
      ['Library/数学.EPUB', 'book']
    ])
  })

  it('preserves reserved characters and Chinese file names in media URLs', () => {
    const path = 'Library/第 1 课 #2? 50%.PNG'
    const url = new URL(assetUrl(path))
    expect(url.hash).toBe('')
    expect(url.search).toBe('')
    expect(decodeURIComponent(url.href.slice('atom://'.length))).toBe(path)
  })
})
