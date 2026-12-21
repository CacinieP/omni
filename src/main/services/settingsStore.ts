import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { mergeAiSettings } from './aiSettings'

export interface VaultSettings {
  pomodoro: {
    dailyTime: string
    weeklyTime: string
    weeklyDay: number
    focusGoal?: number
    lastDaily: string
    lastWeekly: string
  }
  ai: {
    vlm: { url: string; modelName: string; ocrPrompt: string }
    text: { url: string; modelName: string }
    asr: { language: string }
  }
}

export function defaultVaultSettings(): VaultSettings {
  return {
    pomodoro: {
      dailyTime: '22:00',
      weeklyTime: '20:00',
      weeklyDay: 0,
      lastDaily: '',
      lastWeekly: ''
    },
    ai: {
      vlm: { url: '', modelName: '', ocrPrompt: '' },
      text: { url: '', modelName: '' },
      asr: { language: '' }
    }
  }
}

export type LegacyKeyMigrator = (
  section: 'vlm' | 'text',
  apiKey: string,
  url: string
) => Promise<void>

/**
 * Serialized, atomic store for vault-level Settings.json (#73).
 * - Never silently overwrites a corrupt Settings.json with empty defaults.
 * - Deep-merges subsections over defaults so null/missing sections never throw.
 * - Strips secrets and host-local binary paths before persisting to the vault.
 */
export class SettingsStore {
  private pending: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly root: string,
    private readonly onLegacyKey?: LegacyKeyMigrator
  ) {}

  private get file(): string {
    return join(this.root, 'Settings.json')
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.pending.then(work)
    this.pending = result.catch(() => {})
    return result
  }

  private normalize(parsed: any): {
    settings: VaultSettings
    migrated: boolean
    legacyKeys: { section: 'vlm' | 'text'; apiKey: string; url: string }[]
  } {
    const defaults = defaultVaultSettings()
    const rawPomodoro =
      parsed?.pomodoro && typeof parsed.pomodoro === 'object' ? parsed.pomodoro : {}
    const rawAi = parsed?.ai && typeof parsed.ai === 'object' ? parsed.ai : {}
    const rawVlm = rawAi.vlm && typeof rawAi.vlm === 'object' ? { ...rawAi.vlm } : {}
    const rawText = rawAi.text && typeof rawAi.text === 'object' ? { ...rawAi.text } : {}
    const rawAsr = rawAi.asr && typeof rawAi.asr === 'object' ? { ...rawAi.asr } : {}

    let migrated = false
    const legacyKeys: { section: 'vlm' | 'text'; apiKey: string; url: string }[] = []

    for (const [section, sectionData] of [
      ['vlm', rawVlm],
      ['text', rawText]
    ] as const) {
      if (typeof sectionData.apiKey === 'string' && sectionData.apiKey !== '') {
        legacyKeys.push({
          section,
          apiKey: sectionData.apiKey,
          url: typeof sectionData.url === 'string' ? sectionData.url : ''
        })
        migrated = true
      }
      for (const secretField of ['apiKey', 'hasKey', 'keyHint'] as const) {
        if (secretField in sectionData) {
          delete sectionData[secretField]
          migrated = true
        }
      }
    }

    for (const localField of ['localModelPath', 'enginePath', 'modelPath'] as const) {
      if (localField in rawAsr) {
        delete rawAsr[localField]
        migrated = true
      }
    }

    const settings: VaultSettings = {
      pomodoro: { ...defaults.pomodoro, ...rawPomodoro },
      ai: {
        vlm: { ...defaults.ai.vlm, ...rawVlm },
        text: { ...defaults.ai.text, ...rawText },
        asr: { ...defaults.ai.asr, ...rawAsr }
      }
    }
    return { settings, migrated, legacyKeys }
  }

  private async readStrict(): Promise<VaultSettings> {
    let raw: string
    try {
      raw = await fs.readFile(this.file, 'utf8')
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return defaultVaultSettings()
      }
      throw err
    }
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid Settings.json format')
    }
    const { settings, migrated, legacyKeys } = this.normalize(parsed)
    for (const item of legacyKeys) {
      await this.onLegacyKey?.(item.section, item.apiKey, item.url)
    }
    if (migrated) {
      await this.writeAtomic(settings)
    }
    return settings
  }

  private async writeAtomic(settings: VaultSettings): Promise<void> {
    const dir = dirname(this.file)
    await fs.mkdir(dir, { recursive: true })
    const temp = join(dir, `.omni-settings-${randomUUID()}.tmp`)
    try {
      await fs.writeFile(temp, JSON.stringify(settings, null, 2), { flag: 'wx', encoding: 'utf8' })
      await fs.rename(temp, this.file)
    } finally {
      await fs.rm(temp, { force: true }).catch(() => {})
    }
  }

  get(): Promise<VaultSettings> {
    return this.serial(async () => {
      try {
        return await this.readStrict()
      } catch (err) {
        // Keep the unreadable file untouched on disk while keeping the UI usable.
        console.warn('Cannot read Settings.json in this vault:', err)
        return defaultVaultSettings()
      }
    })
  }

  updatePomodoro(updates: Partial<VaultSettings['pomodoro']>): Promise<VaultSettings> {
    return this.serial(async () => {
      const settings = await this.readStrict()
      settings.pomodoro = { ...settings.pomodoro, ...updates }
      await this.writeAtomic(settings)
      return settings
    })
  }

  updateAi(incoming: Record<string, any>): Promise<VaultSettings> {
    return this.serial(async () => {
      const settings = await this.readStrict()
      const merged = mergeAiSettings(settings.ai, incoming)
      delete merged.asr.enginePath
      delete merged.asr.modelPath
      settings.ai = {
        vlm: { ...defaultVaultSettings().ai.vlm, ...merged.vlm },
        text: { ...defaultVaultSettings().ai.text, ...merged.text },
        asr: { ...defaultVaultSettings().ai.asr, ...merged.asr }
      }
      await this.writeAtomic(settings)
      return settings
    })
  }
}
