import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let encryptionAvailable = true

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => encryptionAvailable,
    encryptString: (plain: string) => Buffer.from(`enc:${plain}`, 'utf8'),
    decryptString: (buf: Buffer) => {
      const text = buf.toString('utf8')
      if (!text.startsWith('enc:')) throw new Error('corrupt ciphertext')
      return text.slice(4)
    }
  }
}))

import { SecretStore } from './SecretStore'

describe('SecretStore', () => {
  let dir: string

  beforeEach(async () => {
    encryptionAvailable = true
    dir = await fs.mkdtemp(join(tmpdir(), 'omni-secrets-'))
  })

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true })
  })

  it('never leaks raw ciphertext when encrypted key cannot be decrypted', async () => {
    const store = new SecretStore(join(dir, 'nested-userdata'))
    await store.setKey('text', 'sk-real-secret-1234', 'https://api.openai.com/v1')
    expect(await store.getKey('text')).toBe('sk-real-secret-1234')
    expect(await store.hasKey('text')).toBe(true)

    // Simulate OS keyring locked / unavailable on next read
    encryptionAvailable = false
    const reloaded = new SecretStore(join(dir, 'nested-userdata'))
    expect(await reloaded.getKey('text')).toBe('')
    expect(await reloaded.hasKey('text')).toBe(false)
    expect(await reloaded.keyHint('text')).toBe('')
  })

  it('blocks forwarding a saved key to a different endpoint origin', async () => {
    const store = new SecretStore(dir)
    await store.setKey('vlm', 'sk-openai-key', 'https://api.openai.com/v1')

    await expect(
      store.getKeyForUrl('vlm', 'https://api.openai.com/v1/chat/completions')
    ).resolves.toBe('sk-openai-key')
    await expect(store.getKeyForUrl('vlm', 'https://attacker.example/v1')).rejects.toThrow(
      /bound to https:\/\/api\.openai\.com/
    )
    expect(await store.hasKey('vlm', 'https://attacker.example/v1')).toBe(false)
    expect(await store.keyHint('vlm', 'https://attacker.example/v1')).toBe('')
  })

  it('binds an unbound key once when user sets an endpoint URL', async () => {
    const store = new SecretStore(dir)
    await store.setKey('text', 'sk-early-key')
    await store.bindOriginIfUnbound('text', 'https://api.deepseek.com/v1')
    await expect(store.getKeyForUrl('text', 'https://api.deepseek.com/v1')).resolves.toBe(
      'sk-early-key'
    )
    await expect(store.getKeyForUrl('text', 'https://evil.example/v1')).rejects.toThrow(
      /bound to https:\/\/api\.deepseek\.com/
    )
  })
})
