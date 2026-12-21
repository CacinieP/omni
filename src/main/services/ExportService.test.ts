import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { pathToFileURL } from 'node:url'

// ExportService imports electron at module level; mock just the app surface.
vi.mock('electron', () => ({
  app: {
    getPath: () => tmpdir(),
    isPackaged: false,
    getAppPath: () => process.cwd()
  }
}))

import { resolveMarpEntry, findChromeExecutable, preprocessExportMarkdown } from './ExportService'

let tmp: string
let vault: string

beforeAll(() => {
  tmp = realpathSync(mkdtempSync(join(tmpdir(), 'omni-export-')))
  vault = join(tmp, 'My Vault')
  mkdirSync(join(vault, 'VideoNotes', 'Library', 'My Video 演示.mp4', 'Snapshots'), {
    recursive: true
  })
  writeFileSync(
    join(vault, 'VideoNotes', 'Library', 'My Video 演示.mp4', 'Snapshots', 'Snap 1.png'),
    'png'
  )
})

afterAll(() => {
  rmSync(tmp, { recursive: true, force: true })
})

function plantMarp(base: string): string {
  const dir = join(base, 'node_modules', '@marp-team', 'marp-cli')
  mkdirSync(dir, { recursive: true })
  const entry = join(dir, 'marp-cli.js')
  writeFileSync(entry, '// marp')
  return entry
}

describe('resolveMarpEntry', () => {
  it('dev: resolves from the app path, not process.cwd()', () => {
    const appPath = join(tmp, 'dev-app')
    const entry = plantMarp(appPath)
    expect(resolveMarpEntry({ isPackaged: false, resourcesPath: '', appPath })).toBe(entry)
  })

  it('packaged: resolves from app.asar.unpacked (plain Node cannot read asar)', () => {
    const resourcesPath = join(tmp, 'Resources')
    const entry = plantMarp(join(resourcesPath, 'app.asar.unpacked'))
    expect(resolveMarpEntry({ isPackaged: true, resourcesPath, appPath: '/nonexistent' })).toBe(
      entry
    )
  })

  it('throws an actionable error when marp is missing', () => {
    expect(() =>
      resolveMarpEntry({
        isPackaged: true,
        resourcesPath: join(tmp, 'empty'),
        appPath: join(tmp, 'empty')
      })
    ).toThrow(/Marp CLI not found/)
  })
})

describe('findChromeExecutable', () => {
  const none = (): boolean => false

  it('honors an existing CHROME_PATH override', () => {
    const fake = join(tmp, 'my-chrome')
    const onlyFake = (p: string): boolean => p === fake
    expect(findChromeExecutable('darwin', { CHROME_PATH: fake }, tmp, onlyFake)).toBe(fake)
  })

  it('ignores a CHROME_PATH that does not exist', () => {
    expect(findChromeExecutable('linux', { CHROME_PATH: join(tmp, 'nope') }, tmp, none)).toBeNull()
  })

  it('returns null when nothing is installed', () => {
    expect(findChromeExecutable('linux', {}, tmp, none)).toBeNull()
    expect(findChromeExecutable('darwin', {}, tmp, none)).toBeNull()
    expect(findChromeExecutable('win32', {}, tmp, none)).toBeNull()
  })

  it('finds the first existing platform candidate', () => {
    const edge = '/usr/bin/microsoft-edge'
    expect(findChromeExecutable('linux', {}, tmp, (p) => p === edge)).toBe(edge)
  })
})

describe('preprocessExportMarkdown', () => {
  const encodedAtom =
    'atom://VideoNotes/Library/My%20Video%20%E6%BC%94%E7%A4%BA.mp4/Snapshots/Snap%201.png'

  it('decodes percent-encoded CJK/space atom:// paths for both PPTX and DOCX', () => {
    const snapFile = join(
      vault,
      'VideoNotes',
      'Library',
      'My Video 演示.mp4',
      'Snapshots',
      'Snap 1.png'
    )
    const md = `![Snapshot](${encodedAtom})`
    expect(preprocessExportMarkdown(md, vault, 'pptx')).toBe(
      `![Snapshot](${pathToFileURL(snapFile).href})`
    )
    expect(preprocessExportMarkdown(md, vault, 'docx')).toBe(
      `![Snapshot](<${snapFile.replace(/\\/g, '/')}>)`
    )
  })

  it('preserves data: and http(s): image URIs untouched', () => {
    const md =
      '![inline](data:image/png;base64,iVBORw0KGgo=)\n![web](https://example.com/a.png "title")'
    expect(preprocessExportMarkdown(md, vault, 'pptx')).toBe(md)
    expect(preprocessExportMarkdown(md, vault, 'docx')).toBe(md)
  })

  it('rejects vault-escaping paths, absolute paths, and raw file:// references', () => {
    expect(() => preprocessExportMarkdown('![x](../../etc/passwd)', vault, 'pptx')).toThrow(
      /Access Denied/
    )
    expect(() => preprocessExportMarkdown('![x](file:///etc/passwd)', vault, 'pptx')).toThrow(
      /Access Denied/
    )
    expect(() => preprocessExportMarkdown('![x](/etc/passwd)', vault, 'docx')).toThrow(
      /Access Denied/
    )
    expect(() => preprocessExportMarkdown('<img src="file:///etc/passwd">', vault, 'pptx')).toThrow(
      /Access Denied/
    )
  })
})
