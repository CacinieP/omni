import { extname } from 'node:path'

/**
 * Strip `atom://` scheme, drop query/hash, and decode percent-encoding (#73).
 */
export function decodeVaultMediaPath(rawPath: string): string {
  const withoutScheme = rawPath.startsWith('atom://')
    ? rawPath.slice('atom://'.length).split(/[?#]/)[0]
    : rawPath
  try {
    return decodeURIComponent(withoutScheme)
  } catch {
    return withoutScheme
  }
}

/**
 * Detect actual image MIME type from file header magic bytes with extension
 * fallback so VLM endpoints do not reject JPEG/WebP/GIF labeled as image/png (#73).
 */
export function detectImageMime(filePath: string, buffer: Buffer): string {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png'
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg'
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  if (buffer.length >= 6 && /^GIF8[79]a/.test(buffer.subarray(0, 6).toString('ascii'))) {
    return 'image/gif'
  }
  switch (extname(filePath).toLowerCase()) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    default:
      return 'image/png'
  }
}
