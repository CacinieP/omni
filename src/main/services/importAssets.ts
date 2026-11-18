import { constants } from 'node:fs'
import { copyFile, mkdir } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { assetKind, importExtensions, type ImportTarget } from '../../shared/assets'
import { validatePath } from './paths'

export async function importAssets(root: string, target: ImportTarget, paths: string[]) {
  const allowed = importExtensions(target)
  const names: string[] = []
  const failures: string[] = []
  for (const source of paths) {
    const name = basename(source)
    const ext = extname(name)
    try {
      if (!allowed.includes(ext.slice(1).toLowerCase())) {
        throw new Error('Unsupported file type for this section')
      }
      const directory = validatePath(root, assetKind(name) === 'note' ? 'Notes' : 'Library')
      await mkdir(directory, { recursive: true })
      const stem = basename(name, ext)
      for (let i = 0; ; i++) {
        const candidate = i ? `${stem} (${i})${ext}` : name
        try {
          await copyFile(source, join(directory, candidate), constants.COPYFILE_EXCL)
          names.push(candidate)
          break
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        }
      }
    } catch (error) {
      failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { imported: names.length, names, failures }
}
