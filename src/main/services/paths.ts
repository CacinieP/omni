import { join, relative, isAbsolute, dirname, basename, resolve, sep } from 'path'
import { lstatSync, readlinkSync, realpathSync } from 'fs'

/**
 * Vault path containment checks (extracted from main/index.ts so the security
 * logic is unit-testable without Electron).
 */

const MAX_SYMLINK_DEPTH = 40
const INTERNAL_VAULT_FILES = new Set(['settings.json', 'tags.json'])

function escapesRelative(rel: string): boolean {
  return rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)
}

export function isInsideRoot(root: string, fullPath: string): boolean {
  const rel = relative(root, fullPath)
  if (!escapesRelative(rel)) return true
  // The root itself may be reached through a symlink; compare against its
  // resolved form before rejecting.
  try {
    const relReal = relative(realpathSync(root), fullPath)
    return !escapesRelative(relReal)
  } catch {
    return false
  }
}

function resolveFollowingDanglingSymlinks(target: string, depth = 0): string {
  if (depth > MAX_SYMLINK_DEPTH) {
    throw new Error('Access Denied: Symlink loop detected')
  }
  let current = target
  const missing: string[] = []
  for (;;) {
    try {
      const stat = lstatSync(current)
      if (stat.isSymbolicLink()) {
        const linkTarget = readlinkSync(current)
        const nextTarget = isAbsolute(linkTarget)
          ? linkTarget
          : resolve(dirname(current), linkTarget)
        return resolveFollowingDanglingSymlinks(join(nextTarget, ...missing), depth + 1)
      }
      // Existing non-symlink entry: resolve any parent symlinks via realpathSync.
      return join(realpathSync(current), ...missing)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
      missing.unshift(basename(current))
      const parent = dirname(current)
      if (parent === current) return join(current, ...missing)
      current = parent
    }
  }
}

export function validatePath(root: string, targetPath: string): string {
  const fullPath = join(root, targetPath)
  if (!isInsideRoot(root, fullPath)) {
    throw new Error('Access Denied: Path traversal detected')
  }
  // Resolve symlinks (including dangling symlinks whose target does not yet
  // exist) so a link inside the vault can never read or create files outside it.
  const resolved = resolveFollowingDanglingSymlinks(fullPath)
  if (!isInsideRoot(root, resolved)) {
    throw new Error('Access Denied: Path traversal detected')
  }
  return resolved
}

/**
 * Block generic renderer file IPCs (fs:read-file, fs:write-file, atom://, etc.)
 * from reading or tampering with main-managed metadata files at the vault root.
 */
export function assertNotInternalVaultFile(root: string, resolvedPath: string): void {
  let rel = relative(root, resolvedPath)
  if (escapesRelative(rel)) {
    try {
      rel = relative(realpathSync(root), resolvedPath)
    } catch {
      // keep rel
    }
  }
  const normalized = rel.replace(/\\/g, '/').toLowerCase()
  if (INTERNAL_VAULT_FILES.has(normalized)) {
    throw new Error('Access Denied: Internal vault configuration cannot be accessed directly')
  }
}
