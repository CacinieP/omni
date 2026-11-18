import fs from 'node:fs/promises'
import { constants } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { validatePath } from './paths'
import { saveNoteFile } from './noteFiles'

type Tags = Record<string, string[]>

/** Files in one vault share a tag index across all renderer windows. */
export class VaultFiles {
  private pending: Promise<unknown> = Promise.resolve()

  constructor(private readonly root: string) {}

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.pending.then(work)
    this.pending = result.catch(() => {})
    return result
  }

  private async readTags(): Promise<Tags> {
    try {
      const data = JSON.parse(await fs.readFile(validatePath(this.root, 'Tags.json'), 'utf8'))
      if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data) ||
        !Object.values(data).every(
          (tags) => Array.isArray(tags) && tags.every((tag) => typeof tag === 'string')
        )
      ) {
        throw new Error('Invalid tag list')
      }
      return data
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
      throw new Error(`Cannot read Tags.json in this vault: ${error}`)
    }
  }

  private async writeTags(tags: Tags): Promise<void> {
    const path = validatePath(this.root, 'Tags.json')
    const temp = join(dirname(path), `.omni-tags-${randomUUID()}.tmp`)
    try {
      await fs.writeFile(temp, JSON.stringify(tags, null, 2), { flag: 'wx' })
      await fs.rename(temp, path)
    } finally {
      await fs.rm(temp, { force: true })
    }
  }

  saveNote(path: string, content: string, create: boolean): Promise<void> {
    return this.serial(() => saveNoteFile(validatePath(this.root, path), content, create))
  }

  getTags(): Promise<Tags> {
    return this.serial(async () => {
      try {
        return await this.readTags()
      } catch (error) {
        // An unreadable index must not hide otherwise usable notes or media.
        // Mutations still read strictly so an existing index is never erased.
        console.warn(error)
        return {}
      }
    })
  }

  addTag(path: string, input: string): Promise<Tags> {
    return this.serial(async () => {
      await fs.access(validatePath(this.root, path))
      const tags = await this.readTags()
      const tag = input.trim()
      if (tag && !tags[path]?.includes(tag)) {
        tags[path] = [...(tags[path] || []), tag]
        await this.writeTags(tags)
      }
      return tags
    })
  }

  changeFile(path: string, newPath: string | undefined, changed: () => void): Promise<void> {
    return this.serial(async () => {
      if (newPath === path) return
      const tags = await this.readTags()
      const source = validatePath(this.root, path)
      if (newPath !== undefined) {
        if (dirname(newPath) !== dirname(path))
          throw new Error('Rename must stay in the same folder.')
        // Preserve the requested spelling for case-only renames on macOS/Windows.
        const target = join(validatePath(this.root, dirname(newPath)), basename(newPath))
        await renameFileExclusive(source, target)
      } else {
        await fs.unlink(source)
      }
      changed()
      if (!Object.hasOwn(tags, path)) return
      if (newPath !== undefined) tags[newPath] = tags[path]
      delete tags[path]
      try {
        await this.writeTags(tags)
      } catch (error) {
        throw new Error(
          `The file was ${newPath ? 'renamed' : 'deleted'}, but its tags could not be saved: ${error}`
        )
      }
    })
  }
}

async function renameFileExclusive(source: string, target: string): Promise<void> {
  if (!(await fs.stat(source)).isFile()) throw new Error('Select a file to rename.')
  try {
    await fs.link(source, target)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'EEXIST') {
      // On a case-insensitive volume the lookup already resolves to the source.
      // Distinct directory entries (even hard links) must never be replaced.
      const names = await fs.readdir(dirname(target))
      if (
        !names.includes(basename(target)) &&
        (await fs.realpath(source)) === (await fs.realpath(target))
      ) {
        await fs.rename(source, target)
        return
      }
      throw new Error(`A file named "${basename(target)}" already exists. Choose another name.`)
    }
    if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EXDEV', 'EMLINK', 'ENOSYS'].includes(code || ''))
      throw error
    // Removable and network volumes may not support hard links.
    await fs.copyFile(source, target, constants.COPYFILE_EXCL)
  }
  try {
    await fs.unlink(source)
  } catch (error) {
    // Keep the original name if deleting it fails.
    await fs.unlink(target)
    throw error
  }
}
