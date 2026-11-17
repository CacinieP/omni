import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

// ExportService imports electron at module level; mock just the app surface.
vi.mock('electron', () => ({
  app: {
    getPath: () => tmpdir(),
    isPackaged: false,
    getAppPath: () => process.cwd()
  }
}))

import { resolveMarpEntry, findChromeExecutable } from './ExportService'

let tmp: string

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'omni-export-'))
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
  // Hermetic: existence is injected, so results don't depend on what the
  // machine/CI runner happens to have installed (GitHub runners ship Chrome).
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
