import { safeStorage } from 'electron'
import { join } from 'path'
import fs from 'fs/promises'

/**
 * Persists AI API keys outside the vault (userData/ai-secrets.json), encrypted
 * with the OS-provided safeStorage (Keychain on macOS) when available. Falls
 * back to plaintext in userData — still out of the synced/backed-up vault —
 * with a flag so readers know which form they are holding.
 */
export class SecretStore {
  private file: string
  private cache: Record<string, string | boolean> | null = null

  constructor(userDataPath: string) {
    this.file = join(userDataPath, 'ai-secrets.json')
  }

  private async load(): Promise<Record<string, string | boolean>> {
    if (this.cache) return this.cache
    try {
      this.cache = JSON.parse(await fs.readFile(this.file, 'utf-8'))
    } catch {
      this.cache = {}
    }
    return this.cache!
  }

  private async persist(store: Record<string, string | boolean>): Promise<void> {
    this.cache = store
    // 0600: only the current user may read the secrets file (POSIX)
    await fs.writeFile(this.file, JSON.stringify(store, null, 2), { mode: 0o600 })
  }

  async setKey(section: string, plain: string): Promise<void> {
    const store = await this.load()
    if (safeStorage.isEncryptionAvailable()) {
      store[section] = safeStorage.encryptString(plain).toString('base64')
      store[`${section}Encrypted`] = true
    } else {
      store[section] = plain
      store[`${section}Encrypted`] = false
    }
    await this.persist(store)
  }

  async getKey(section: string): Promise<string> {
    const store = await this.load()
    const value = store[section]
    if (typeof value !== 'string' || !value) return ''
    if (store[`${section}Encrypted`] === true && safeStorage.isEncryptionAvailable()) {
      try {
        return safeStorage.decryptString(Buffer.from(value, 'base64'))
      } catch {
        return ''
      }
    }
    return value
  }

  async hasKey(section: string): Promise<boolean> {
    return Boolean((await this.load())[section])
  }

  async deleteKey(section: string): Promise<void> {
    const store = await this.load()
    delete store[section]
    delete store[`${section}Encrypted`]
    await this.persist(store)
  }

  // test hook used by scripts only
  get filePath(): string {
    return this.file
  }

  async keyHint(section: string): Promise<string> {
    const key = await this.getKey(section)
    return key ? `····${key.slice(-4)}` : ''
  }
}
