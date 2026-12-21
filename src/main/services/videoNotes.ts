import { constants } from 'node:fs'
import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises'
import { basename, extname, posix } from 'node:path'
import { assetKind } from '../../shared/assets'
import type { VideoNoteContext } from '../../preload'
import { validatePath } from './paths'

const mediaFolders = ['Library', 'Inbox']

function associationPaths(path: string) {
  const [folder, name, ...rest] = path.split('/')
  if (!mediaFolders.includes(folder) || !name || rest.length || assetKind(name) !== 'video') {
    return undefined
  }
  const stem = basename(name, extname(name))
  const directory = `VideoNotes/${folder}/${name}`
  return {
    folder,
    stem,
    directory,
    notePath: `${directory}/note.md`,
    assetFolder: `${directory}/Snapshots`,
    legacyNote: `${folder}/${stem}.md`,
    legacyAssets: `Assets/${stem}`
  }
}

async function exists(root: string, path: string): Promise<boolean> {
  try {
    await stat(validatePath(root, path))
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

async function videosWithStem(root: string, folder: string, stem: string) {
  const dir = validatePath(root, folder)
  if (!(await exists(root, folder))) return 0
  const entries = await readdir(dir, { withFileTypes: true })
  const normalized = stem.normalize('NFC').toLowerCase()
  // Conservatively treat case variants as ambiguous on mixed-filesystem vaults.
  return entries.filter(
    (entry) =>
      !entry.isDirectory() &&
      assetKind(entry.name) === 'video' &&
      basename(entry.name, extname(entry.name)).normalize('NFC').toLowerCase() === normalized
  ).length
}

export async function videoNoteContext(root: string, path: string): Promise<VideoNoteContext> {
  const paths = associationPaths(path)
  if (!paths || !(await stat(validatePath(root, path))).isFile()) {
    throw new Error('Select a video in Library or Inbox.')
  }
  const context: VideoNoteContext = { notePath: paths.notePath, assetFolder: paths.assetFolder }
  const [oldNote, oldAssets] = await Promise.all([
    exists(root, paths.legacyNote),
    exists(root, paths.legacyAssets)
  ])
  if (!oldNote && !oldAssets) return context

  const localCount = await videosWithStem(root, paths.folder, paths.stem)
  if (oldNote) {
    if (localCount === 1) {
      // Keep the original intact. An existing per-video note always wins, even
      // if two windows discover the legacy draft at the same time.
      if (!(await exists(root, paths.notePath))) {
        await mkdir(validatePath(root, paths.directory), { recursive: true })
        try {
          await copyFile(
            validatePath(root, paths.legacyNote),
            validatePath(root, paths.notePath),
            constants.COPYFILE_EXCL
          )
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        }
      }
    } else {
      context.ambiguousNotePath = paths.legacyNote
    }
  }
  if (oldAssets) {
    const otherFolder = paths.folder === 'Library' ? 'Inbox' : 'Library'
    const otherCount = await videosWithStem(root, otherFolder, paths.stem)
    if (localCount + otherCount === 1) context.legacyAssetFolder = paths.legacyAssets
    else context.ambiguousAssetFolder = paths.legacyAssets
  }
  return context
}

/**
 * Remove the per-video note/snapshot directory (`VideoNotes/<folder>/<name>`)
 * when a video is deleted so a future video with the same name never silently
 * inherits the deleted video's notes or screenshots (#74). Legacy shared
 * `Assets/<stem>` and `<folder>/<stem>.md` are intentionally left untouched.
 */
export async function cleanupVideoNotes(root: string, videoPath: string): Promise<void> {
  const paths = associationPaths(videoPath)
  if (!paths) return
  await rm(validatePath(root, paths.directory), { recursive: true, force: true })
}

/** Keep both old and new associations intact during a media rename. */
export async function assertVideoRenameAllowed(root: string, oldPath: string, newPath: string) {
  if (oldPath === newPath) return
  for (const path of [oldPath, newPath]) {
    const paths = associationPaths(path)
    if (!paths) continue
    for (const attachment of [
      paths.notePath,
      paths.assetFolder,
      paths.legacyNote,
      paths.legacyAssets
    ]) {
      if (await exists(root, attachment)) {
        throw new Error(
          `Cannot rename ${posix.basename(oldPath)}: ${attachment} is linked to a video with this name. Keep the current video name to preserve its notes and snapshots.`
        )
      }
    }
  }
}
