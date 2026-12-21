import { safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'path'
import fs from 'fs/promises'
import { normalizeApiBase } from './apiBase'

/**
 * Persists AI API keys outside the vault (userData/ai-secrets.json), encrypted
 * with the OS-provided safeStorage (Keychain on macOS) when available.
 *
 * Security invariants (#23, #70):
 * - Never returns raw ciphertext when a key was stored encrypted and encryption
 *   is temporarily unavailable.
 * - Binds each key to its endpoint origin so a tampered/synced vault Settings.json
 *   cannot redirect stored credentials to an attacker-controlled host.
 * - Persists atomically (mkdir + temp file 0o600 + chmod + rename) under a serial queue.
 */

export function endpointOrigin(rawUrl: string | undefined): string {
  if (!rawUrl || !rawUrl.trim()) return ''
  try {
    const parsed = new URL(normalizeApiBase(rawUrl))
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
    return parsed.origin.toLowerCase()
  } catch {
    return ''
  }
}

export class SecretStore {
  private file: string
  private cache: Record<string, string | boolean> | null = null
  private pending: Promise<unknown> = Promise.resolve()

  constructor(userDataPath: string) {
    this.file = join(userDataPath, 'ai-secrets.json')
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.pending.then(work)
    this.pending = result.catch(() => {})
    return result
  }

  private async load(): Promise<Record<string, string | boolean>> {
    if (this.cache) return this.cache
    try {
      const parsed = JSON.parse(await fs.readFile(this.file, 'utf-8'))
      this.cache = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch {
      this.cache = {}
    }
    return this.cache!
  }

  private async persist(store: Record<string, string | boolean>): Promise<void> {
    const dir = dirname(this.file)
    await fs.mkdir(dir, { recursive: true })
    const temp = join(dir, `.ai-secrets-${randomUUID()}.tmp`)
    try {
      await fs.writeFile(temp, JSON.stringify(store, null, 2), { mode: 0o600, flag: 'wx' })
      await fs.chmod(temp, 0o600).catch(() => {})
      await fs.rename(temp, this.file)
      this.cache = store
    } finally {
      await fs.rm(temp, { force: true }).catch(() => {})
    }
  }

  private decryptFromStore(store: Record<string, string | boolean>, section: string): string {
    const value = store[section]
    if (typeof value !== 'string' || !value) return ''
    if (store[`${section}Encrypted`] === true) {
      // Never fall through and return base64 ciphertext when OS encryption is unavailable.
      if (!safeStorage.isEncryptionAvailable()) return ''
      try {
        return safeStorage.decryptString(Buffer.from(value, 'base64'))
      } catch {
        return ''
      }
    }
    return value
  }

  setKey(section: string, plain: string, endpointUrl?: string): Promise<void> {
    return this.serial(async () => {
      const store = { ...(await this.load()) }
      if (safeStorage.isEncryptionAvailable()) {
        store[section] = safeStorage.encryptString(plain).toString('base64')
        store[`${section}Encrypted`] = true
      } else {
        store[section] = plain
        store[`${section}Encrypted`] = false
      }
      const origin = endpointOrigin(endpointUrl)
      if (origin) store[`${section}Origin`] = origin
      else delete store[`${section}Origin`]
      await this.persist(store)
    })
  }

  /**
   * Bind an existing unbound key (e.g., key entered before URL, or legacy key
   * migrated before origin binding) when the user explicitly saves a URL in UI.
   */
  bindOriginIfUnbound(section: string, endpointUrl: string): Promise<void> {
    return this.serial(async () => {
      const origin = endpointOrigin(endpointUrl)
      if (!origin) return
      const store = { ...(await this.load()) }
      if (!store[section] || store[`${section}Origin`]) return
      store[`${section}Origin`] = origin
      await this.persist(store)
    })
  }

  getKey(section: string): Promise<string> {
    return this.serial(async () => {
      const store = await this.load()
      return this.decryptFromStore(store, section)
    })
  }

  getKeyForUrl(section: string, endpointUrl: string): Promise<string> {
    return this.serial(async () => {
      const store = await this.load()
      const key = this.decryptFromStore(store, section)
      if (!key) return ''
      const boundOrigin =
        typeof store[`${section}Origin`] === 'string' ? store[`${section}Origin`] : ''
      const targetOrigin = endpointOrigin(endpointUrl)
      if (!targetOrigin) {
        throw new Error('Endpoint URL must be a valid http:// or https:// URL')
      }
      if (boundOrigin && boundOrigin !== targetOrigin) {
        throw new Error(
          `Saved API key is bound to ${boundOrigin}, not ${targetOrigin}. Re-enter your API key in Settings → AI Models to authorize this endpoint.`
        )
      }
      return key
    })
  }

  hasKey(section: string, endpointUrl?: string): Promise<boolean> {
    return this.serial(async () => {
      const store = await this.load()
      const key = this.decryptFromStore(store, section)
      if (!key) return false
      if (endpointUrl) {
        const boundOrigin =
          typeof store[`${section}Origin`] === 'string' ? store[`${section}Origin`] : ''
        const targetOrigin = endpointOrigin(endpointUrl)
        if (boundOrigin && targetOrigin && boundOrigin !== targetOrigin) return false
      }
      return true
    })
  }

  deleteKey(section: string): Promise<void> {
    return this.serial(async () => {
      const store = { ...(await this.load()) }
      delete store[section]
      delete store[`${section}Encrypted`]
      delete store[`${section}Origin`]
      await this.persist(store)
    })
  }

  // test hook used by scripts only
  get filePath(): string {
    return this.file
  }

  async keyHint(section: string, endpointUrl?: string): Promise<string> {
    if (!(await this.hasKey(section, endpointUrl))) return ''
    const key = await this.getKey(section)
    return key ? `····${key.slice(-4)}` : ''
  }
}
