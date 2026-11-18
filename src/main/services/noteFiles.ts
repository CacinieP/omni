import { randomUUID } from 'node:crypto'
import { constants, renameSync, statSync } from 'node:fs'
import fs from 'node:fs/promises'
import { dirname, join } from 'node:path'

export async function readNoteFile(path: string, allowMissing = false): Promise<string | null> {
  try {
    return await fs.readFile(path, 'utf8')
  } catch (error) {
    if (allowMissing && (error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

// Stage in the same directory so a failed write doesn't truncate the original.
// New sidecars must never overwrite an existing note with the same name.
export async function saveNoteFile(path: string, text: string, create: boolean): Promise<void> {
  if (create) await fs.mkdir(dirname(path), { recursive: true })
  const original = create ? null : await fs.stat(path)
  if (original) {
    if (!original.isFile()) throw new Error('Expected a regular note file')
    await fs.access(path, constants.W_OK)
  }
  const tempPath = join(dirname(path), `.omni-note-${randomUUID()}.tmp`)
  const temp = await fs.open(tempPath, 'wx', original?.mode)
  try {
    try {
      await temp.writeFile(text, 'utf8')
      if (original) await temp.chmod(original.mode)
    } finally {
      await temp.close()
    }
    if (original) {
      // Keep the final existence and identity check adjacent to the rename.
      // A note moved or deleted while the write was staged must not reappear.
      const current = statSync(path)
      if (
        current.ino !== original.ino ||
        current.dev !== original.dev ||
        current.size !== original.size ||
        current.mtimeMs !== original.mtimeMs
      ) {
        throw new Error('The note changed on disk while saving. Reopen it before retrying.')
      }
      renameSync(tempPath, path)
    } else {
      await fs.copyFile(tempPath, path, constants.COPYFILE_EXCL)
    }
  } finally {
    await fs.rm(tempPath, { force: true })
  }
}
