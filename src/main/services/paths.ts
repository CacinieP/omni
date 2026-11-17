import { join, relative, isAbsolute, dirname, basename } from 'path'
import { realpathSync } from 'fs'

/**
 * Vault path containment checks (extracted from main/index.ts so the security
 * logic from the P0 IPC traversal fix is unit-testable without Electron).
 */

export function isInsideRoot(root: string, fullPath: string): boolean {
  const rel = relative(root, fullPath)
  if (!(rel.startsWith('..') || isAbsolute(rel))) return true
  // The root itself may be reached through a symlink; compare against its
  // resolved form before rejecting.
  try {
    const relReal = relative(realpathSync(root), fullPath)
    return !(relReal.startsWith('..') || isAbsolute(relReal))
  } catch {
    return false
  }
}

export function validatePath(root: string, targetPath: string): string {
  const fullPath = join(root, targetPath)
  if (!isInsideRoot(root, fullPath)) {
    throw new Error('Access Denied: Path traversal detected')
  }
  // Resolve symlinks on the deepest existing ancestor so a link inside the
  // vault cannot reach files outside of it.
  let current = fullPath
  const missing: string[] = []
  for (;;) {
    try {
      const resolved = join(realpathSync(current), ...missing)
      if (!isInsideRoot(root, resolved)) {
        throw new Error('Access Denied: Path traversal detected')
      }
      return resolved
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
      missing.unshift(basename(current))
      const parent = dirname(current)
      if (parent === current) return fullPath
      current = parent
    }
  }
}
