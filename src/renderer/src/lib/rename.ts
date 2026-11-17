// Shared rename path helpers.
// Flow used to call prompt() (unsupported in Electron renderers) and passed a
// bare base name to fs:rename-file, which moved the file to the vault root and
// dropped its extension; `My.Notes.md` also truncated to `My` via split('.')[0].
// These helpers keep the directory, keep the extension, and tolerate dots.

/** Strip only the LAST extension: "My.Notes.md" -> "My.Notes". */
export function nameWithoutExtension(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '')
}

/**
 * Build the new vault-relative path for a rename.
 * "Notes/My.Notes.md" + "My.Notes v2" -> "Notes/My.Notes v2.md".
 * Path separators typed into the new name are neutralized so a rename can
 * never move the file out of its folder (or traverse).
 */
export function buildRenamePath(oldPath: string, newName: string): string {
  const trimmed = newName.trim().replace(/[\\/]/g, '-')
  const lastSlash = Math.max(oldPath.lastIndexOf('/'), oldPath.lastIndexOf('\\'))
  const dir = lastSlash !== -1 ? oldPath.substring(0, lastSlash) : ''
  const oldName = oldPath.substring(lastSlash + 1)
  const extMatch = oldName.match(/\.[^.]+$/)
  const ext = extMatch ? extMatch[0] : ''
  // Don't double the extension when the user typed it themselves.
  const baseName =
    ext && trimmed.toLowerCase().endsWith(ext.toLowerCase()) ? trimmed : `${trimmed}${ext}`
  return dir ? `${dir}/${baseName}` : baseName
}
