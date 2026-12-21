import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SettingsStore } from './settingsStore'

describe('SettingsStore', () => {
  let root: string

  beforeEach(async () => {
    root = await fs.mkdtemp(join(tmpdir(), 'omni-settings-'))
  })

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true })
  })

  it('serializes concurrent partial updates without dropping sibling fields', async () => {
    const store = new SettingsStore(root)
    await Promise.all([
      store.updateAi({ vlm: { url: 'https://vlm.example/v1' } }),
      store.updateAi({ vlm: { modelName: 'gpt-4o' } }),
      store.updateAi({ text: { url: 'https://text.example/v1', modelName: 'deepseek-chat' } }),
      store.updatePomodoro({ dailyTime: '21:30', focusGoal: 180 })
    ])
    const loaded = await new SettingsStore(root).get()
    expect(loaded.ai.vlm).toEqual({
      url: 'https://vlm.example/v1',
      modelName: 'gpt-4o',
      ocrPrompt: ''
    })
    expect(loaded.ai.text).toEqual({
      url: 'https://text.example/v1',
      modelName: 'deepseek-chat'
    })
    expect(loaded.pomodoro.dailyTime).toBe('21:30')
    expect(loaded.pomodoro.focusGoal).toBe(180)
  })

  it('preserves a corrupt Settings.json instead of overwriting it with defaults', async () => {
    const file = join(root, 'Settings.json')
    await fs.writeFile(file, '{"broken":')
    const store = new SettingsStore(root)
    const fallback = await store.get()
    expect(fallback.ai.vlm.url).toBe('')
    await expect(store.updatePomodoro({ dailyTime: '20:00' })).rejects.toThrow()
    expect(await fs.readFile(file, 'utf8')).toBe('{"broken":')
  })

  it('migrates legacy plaintext apiKey and drops local ASR binary paths from vault file', async () => {
    const migrated = vi.fn(async () => {})
    await fs.writeFile(
      join(root, 'Settings.json'),
      JSON.stringify({
        ai: {
          vlm: { url: 'https://api.openai.com/v1', apiKey: 'sk-legacy' },
          asr: { enginePath: '/bin/sh', modelPath: '/tmp/m.bin', language: 'zh' }
        }
      })
    )
    const store = new SettingsStore(root, migrated)
    const loaded = await store.get()
    expect(migrated).toHaveBeenCalledWith('vlm', 'sk-legacy', 'https://api.openai.com/v1')
    expect(loaded.ai.asr.language).toBe('zh')
    const onDisk = JSON.parse(await fs.readFile(join(root, 'Settings.json'), 'utf8'))
    expect(onDisk.ai.vlm.apiKey).toBeUndefined()
    expect(onDisk.ai.asr.enginePath).toBeUndefined()
    expect(onDisk.ai.asr.modelPath).toBeUndefined()
  })

  it('deep-merges defaults when subsections are missing or null', async () => {
    await fs.writeFile(join(root, 'Settings.json'), JSON.stringify({ ai: { vlm: null } }))
    const loaded = await new SettingsStore(root).get()
    expect(loaded.ai.vlm).toEqual({ url: '', modelName: '', ocrPrompt: '' })
    expect(loaded.ai.text).toEqual({ url: '', modelName: '' })
  })
})
