import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LocalAiConfig } from './localAiConfig'

describe('LocalAiConfig', () => {
  let dir: string

  beforeEach(async () => {
    dir = await fs.mkdtemp(join(tmpdir(), 'omni-local-ai-'))
  })

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true })
  })

  it('rejects unpicked arbitrary binary paths and allows picker-authorized paths', async () => {
    const cfg = new LocalAiConfig(dir)
    await expect(cfg.updateAsrPaths({ enginePath: '/bin/sh' })).rejects.toThrow(/file picker/i)

    cfg.authorize('engine', '/opt/homebrew/bin/whisper-cli')
    cfg.authorize('model', '/models/ggml-base.bin')
    const saved = await cfg.updateAsrPaths({
      enginePath: '/opt/homebrew/bin/whisper-cli',
      modelPath: '/models/ggml-base.bin'
    })
    expect(saved).toEqual({
      enginePath: '/opt/homebrew/bin/whisper-cli',
      modelPath: '/models/ggml-base.bin'
    })

    // Persists across reload and permits clearing back to empty
    const reloaded = new LocalAiConfig(dir)
    expect(await reloaded.getAsrPaths()).toEqual(saved)
    expect(await reloaded.updateAsrPaths({ enginePath: '' })).toEqual({
      enginePath: '',
      modelPath: '/models/ggml-base.bin'
    })
  })
})
