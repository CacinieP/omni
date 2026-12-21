import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'

export interface LocalAsrPaths {
  enginePath: string
  modelPath: string
}

/**
 * Stores machine-local binary/model paths outside the synced vault
 * (userData/local-ai.json). Paths must be cleared ('') or authorized through a
 * native file picker in the main process so neither a tampered vault nor a
 * compromised renderer can execute arbitrary binaries via ASR (#70).
 */
export class LocalAiConfig {
  private readonly file: string
  private pending: Promise<unknown> = Promise.resolve()
  private authorized = new Map<'engine' | 'model', Set<string>>([
    ['engine', new Set()],
    ['model', new Set()]
  ])

  constructor(userDataPath: string) {
    this.file = join(userDataPath, 'local-ai.json')
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.pending.then(work)
    this.pending = result.catch(() => {})
    return result
  }

  authorize(kind: 'engine' | 'model', filePath: string): void {
    if (filePath && isAbsolute(filePath)) {
      this.authorized.get(kind)!.add(filePath)
    }
  }

  private async readRaw(): Promise<LocalAsrPaths> {
    try {
      const parsed = JSON.parse(await fs.readFile(this.file, 'utf8'))
      return {
        enginePath: typeof parsed?.enginePath === 'string' ? parsed.enginePath : '',
        modelPath: typeof parsed?.modelPath === 'string' ? parsed.modelPath : ''
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return { enginePath: '', modelPath: '' }
      }
      throw err
    }
  }

  private async writeRaw(data: LocalAsrPaths): Promise<void> {
    const dir = dirname(this.file)
    await fs.mkdir(dir, { recursive: true })
    const temp = join(dir, `.local-ai-${randomUUID()}.tmp`)
    try {
      await fs.writeFile(temp, JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600 })
      await fs.rename(temp, this.file)
    } finally {
      await fs.rm(temp, { force: true }).catch(() => {})
    }
  }

  getAsrPaths(): Promise<LocalAsrPaths> {
    return this.serial(async () => {
      try {
        return await this.readRaw()
      } catch {
        return { enginePath: '', modelPath: '' }
      }
    })
  }

  updateAsrPaths(updates: Partial<LocalAsrPaths>): Promise<LocalAsrPaths> {
    return this.serial(async () => {
      const current = await this.readRaw()
      const next: LocalAsrPaths = { ...current }
      for (const [field, kind] of [
        ['enginePath', 'engine'],
        ['modelPath', 'model']
      ] as const) {
        if (updates[field] === undefined) continue
        const incoming = typeof updates[field] === 'string' ? updates[field]!.trim() : ''
        if (incoming === '' || incoming === current[field]) {
          next[field] = incoming
          continue
        }
        if (!this.authorized.get(kind)!.has(incoming)) {
          throw new Error(
            `ASR ${kind} path must be selected via the native file picker in Settings → AI Models.`
          )
        }
        next[field] = incoming
      }
      if (next.enginePath !== current.enginePath || next.modelPath !== current.modelPath) {
        await this.writeRaw(next)
      }
      return next
    })
  }
}
