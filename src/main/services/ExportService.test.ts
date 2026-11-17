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
    expect(
      resolveMarpEntry({ isPackaged: true, resourcesPath, appPath: '/nonexistent' })
    ).toBe(entry)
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
  it('honors an existing CHROME_PATH override', () => {
    const fake = join(tmp, 'my-chrome')
    writeFileSync(fake, '#!/bin/sh\n')
    expect(findChromeExecutable('darwin', { CHROME_PATH: fake }, tmp)).toBe(fake)
  })

  it('ignores a CHROME_PATH that does not exist', () => {
    // Linux candidate paths are absent on macOS dev machines and CI containers.
    expect(
      findChromeExecutable('linux', { CHROME_PATH: join(tmp, 'nope') }, tmp)
    ).toBeNull()
  })

  it('returns null when nothing is installed (linux candidates)', () => {
    expect(findChromeExecutable('linux', {}, tmp)).toBeNull()
  })
})
